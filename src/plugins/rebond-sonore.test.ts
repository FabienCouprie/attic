// plugins/rebond-sonore.test.ts — La fiche « Rebond sonore » : séquence, audio et animation.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { estSequence, type Sequence } from "../audio/sequence";
import { fiches } from "./rebond-sonore";
import type { AffichageAnimation } from "./formes-des-canaux";

const fiche = fiches.find((f) => f.id === "rebond-sonore")!;

async function lancer(parametres: Record<string, string | number> = {}) {
  return fiche.executer(ctxDEssai([], parametres, { ficheId: "rebond-sonore" }) as never);
}

async function avecLangue<T>(langue: string, f: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} },
    configurable: true, writable: true,
  });
  try { return await f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

describe("la fiche Rebond sonore", () => {
  it("déclare un générateur sans entrée, une sortie Séquence et une sortie Audio", () => {
    expect(fiche.nom).toBe("Rebond sonore");
    expect(fiche.nomEn).toBe("Sound Bounce");
    expect(fiche.univers).toBe("Autres");
    expect(fiche.famille).toBe("Génération");
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["sequence", "audio"]);
    expect(fiche.sorties[0].nom).toBe("Séquence");
    const vitesse = fiche.parametres.find((p) => p.nom === "Vitesse")!;
    expect(vitesse.type).toBe("choix");
    expect(vitesse.options).toEqual(["Aléatoire", "Décroissante", "Croissante"]);
    expect(vitesse.optionsEn).toEqual(["Random", "Decreasing", "Increasing"]);
    expect(vitesse.optionIds).toEqual(["aleatoire", "decroissante", "croissante"]);
    const duree = fiche.parametres.find((p) => p.nom === "Durée")!;
    expect(duree.type).toBe("curseur");
    expect(duree.plage).toEqual([10, 60]);
    expect(duree.defaut).toBe(30);
    const graine = fiche.parametres.find((p) => p.nom === "Graine")!;
    expect(graine.graine).toBe(true);
    expect(graine.defaut).toBe(0);
    for (const nom of ["Vitesse", "Aléatoire", "Décroissante", "Croissante", "Durée", "Graine", "Séquence", "Audio"]) {
      expect(fiche.notice).toContain(nom);
    }
    for (const nom of ["Speed", "Random", "Decreasing", "Increasing", "Duration", "Seed", "Sequence", "Audio"]) {
      expect(fiche.noticeEn).toContain(nom);
    }
  });

  it("rend une séquence, son audio et son animation depuis une graine fixe", async () => {
    const r = await lancer({ Graine: 1, Durée: 10 });
    expect(r.erreur).toBeUndefined();
    const [sequence, audio] = r.valeurs as [Sequence, AudioBuffer];
    expect(estSequence(sequence)).toBe(true);
    expect(sequence.duree).toBe(10);
    expect(sequence.notes.length).toBeGreaterThan(1);
    for (const note of sequence.notes) {
      expect(note.debut).toBeGreaterThan(0);
      expect(note.debut).toBeLessThan(10);
      expect(note.fin).toBeGreaterThan(note.debut);
      expect(note.fin).toBeLessThanOrEqual(10);
    }
    expect(audio).toBeInstanceOf(AudioBuffer);
    expect(audio.duration).toBeGreaterThanOrEqual(10);
    expect(audio.duration).toBeLessThan(10.1);
    const affichage = r.affichage as AffichageAnimation;
    expect(affichage.animationSvg).toContain("<svg");
    expect(affichage.animationSvg).toContain('<animate attributeName="cx"');
    expect(r.message).toBe(`${sequence.notes.length} rebonds · 10.0 s · graine 1`);
  });

  it("rejoue la même séquence avec la même graine et change avec le mode ou la durée", async () => {
    const a = await lancer({ Graine: 42, Durée: 10 });
    const b = await lancer({ Graine: 42, Durée: 10 });
    expect(a.valeurs[0]).toEqual(b.valeurs[0]);
    const autre = await lancer({ Graine: 43, Durée: 10 });
    expect(autre.valeurs[0]).not.toEqual(a.valeurs[0]);
    const decroissant = await lancer({ Graine: 42, Durée: 10, Vitesse: "Décroissante" });
    const croissant = await lancer({ Graine: 42, Durée: 10, Vitesse: "Croissante" });
    expect(decroissant.valeurs[0]).not.toEqual(a.valeurs[0]);
    expect(croissant.valeurs[0]).not.toEqual(a.valeurs[0]);
    const court = await lancer({ Graine: 42, Durée: 10 });
    const long = await lancer({ Graine: 42, Durée: 60 });
    expect((court.valeurs[0] as Sequence).duree).toBe(10);
    expect((long.valeurs[0] as Sequence).duree).toBe(60);
    expect((long.valeurs[1] as AudioBuffer).duration).toBeGreaterThanOrEqual(60);
  });

  it("tire une graine au sort quand elle vaut zéro, et la dit dans le message", async () => {
    const r = await lancer({ Graine: 0, Durée: 10 });
    const m = /· graine (\d+)$/.exec(r.message ?? "");
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(0);
    expect(Number(m![1])).toBeLessThanOrEqual(999999);
  });

  it("écrit son message en anglais quand l'interface est anglaise", async () => {
    const r = await avecLangue("en", () => lancer({ Graine: 1, Durée: 10 }));
    expect(r.message).toMatch(/^\d+ bounces · 10\.0 s · seed 1$/);
  });
});
