// @vitest-environment jsdom
// vues-domaine/ClavierIsomorphe.test.ts — Le clavier reprend un contexte audio suspendu (D15-A).
//
// CE QUE CE FICHIER TIENT. La mort du service audio de Chromium suspend un contexte ouvert (mesuré le
// 2026-12-12 sur le contexte du moteur), et le Clavier isomorphe gardait le sien sans jamais le
// reprendre : muet jusqu'au remontage de la vue. Il le reprend désormais à la note suivante. Un
// contexte factice remplace celui du navigateur : jsdom n'en a pas.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { ClavierIsomorphe } from "./ClavierIsomorphe";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const contextes: ContexteFactice[] = [];
const parametre = () => ({ value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() });
const noeud = () => ({ connect: vi.fn((cible: unknown) => cible), start: vi.fn(), stop: vi.fn(), type: "", frequency: parametre(), gain: parametre() });
class ContexteFactice {
  state: AudioContextState = "running";
  currentTime = 0;
  destination = {};
  resume = vi.fn(() => { this.state = "running"; return Promise.resolve(); });
  close = vi.fn(() => Promise.resolve());
  createOscillator = vi.fn(noeud);
  createGain = vi.fn(noeud);
  constructor() { contextes.push(this); }
}
vi.stubGlobal("AudioContext", ContexteFactice);

let racine: Root | null = null;
let hote: HTMLElement;

function monter() {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  const props = { id: "clavier-iso", data: { parametres: {} }, def: undefined } as unknown as Parameters<typeof ClavierIsomorphe>[0];
  // Le clavier jouable lit le canevas de React Flow : la vue vit dans un nœud.
  act(() => racine!.render(createElement(ReactFlowProvider, null, createElement(ClavierIsomorphe, props))));
  const cases = [...hote.querySelectorAll<HTMLElement>(".iso-case")];
  const jouer = (i: number) => act(() => {
    cases[i].dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
  });
  return { cases, jouer };
}

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  contextes.length = 0;
});

describe("ClavierIsomorphe et son contexte audio", () => {
  it("reprend son contexte suspendu à la note suivante, et ne touche pas à un contexte qui tourne", () => {
    const { cases, jouer } = monter();
    expect(cases.length).toBeGreaterThan(1);
    jouer(0);
    expect(contextes).toHaveLength(1);
    const ctx = contextes[0];
    expect(ctx.createOscillator).toHaveBeenCalled();
    expect(ctx.resume).not.toHaveBeenCalled();
    ctx.state = "suspended";
    jouer(1);
    expect(contextes).toHaveLength(1);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(ctx.state).toBe("running");
  });
});
