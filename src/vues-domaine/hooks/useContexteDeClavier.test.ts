// @vitest-environment jsdom
// vues-domaine/hooks/useContexteDeClavier.test.ts — Un clavier reprend son contexte audio suspendu, et le ferme en partant.
//
// LE DÉFAUT, MESURÉ LE 2026-12-20 dans Electron : le service audio de Chromium meurt, le contexte ouvert reste
// suspendu, et « Clavier mélodie » ne sonnait plus. Un contexte factice remplace celui du navigateur : jsdom
// n'en a pas.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { useContexteDeClavier } from "./useContexteDeClavier";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const contextes: ContexteFactice[] = [];
class ContexteFactice {
  state: AudioContextState = "running";
  resume = vi.fn(() => { this.state = "running"; return Promise.resolve(); });
  close = vi.fn(() => { this.state = "closed"; return Promise.resolve(); });
  constructor() { contextes.push(this); }
}
vi.stubGlobal("AudioContext", ContexteFactice);

let racine: Root | null = null;
function monter() {
  let prendre!: () => AudioContext;
  function Clavier() { prendre = useContexteDeClavier(); return null; }
  racine = createRoot(document.createElement("div"));
  act(() => racine!.render(createElement(Clavier)));
  return () => prendre() as unknown as ContexteFactice;
}
const demonter = () => { act(() => racine?.unmount()); racine = null; };

afterEach(() => { demonter(); contextes.length = 0; });

describe("le contexte audio d'un clavier", () => {
  it("s'ouvre à la première note et sert les suivantes", () => {
    const prendre = monter();
    expect(contextes).toHaveLength(0);
    const ctx = prendre();
    expect(prendre()).toBe(ctx);
    expect(contextes).toHaveLength(1);
    expect(ctx.resume, "un contexte qui tourne n'a rien à reprendre").not.toHaveBeenCalled();
  });

  it("suspendu, il reprend à la note suivante", () => {
    const prendre = monter();
    const ctx = prendre();
    ctx.state = "suspended";
    expect(prendre()).toBe(ctx);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe("running");
  });

  it("se ferme avec la vue", () => {
    const ctx = monter()();
    demonter();
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("CHAQUE CLAVIER JOUABLE PREND LE SIEN ICI, et n'en ouvre aucun à côté", () => {
    const dossier = resolve(process.cwd(), "src/vues-domaine");
    const compter = (texte: string, motif: RegExp) => (texte.match(motif) ?? []).length;
    let claviers = 0;
    for (const f of readdirSync(dossier).filter((n) => /\.tsx$/.test(n))) {
      const texte = readFileSync(resolve(dossier, f), "utf8");
      const ici = compter(texte, /= useClavierJouable\(/g);
      if (!ici) continue;
      claviers += ici;
      expect(compter(texte, /= useContexteDeClavier\(\)/g), f).toBe(ici);
      expect(compter(texte, /new AudioContext\(/g), f).toBe(0);
    }
    expect(claviers, "les claviers ont changé de forme : ce cas ne vérifierait plus rien").toBeGreaterThanOrEqual(3);
  });
});
