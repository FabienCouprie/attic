// plugins/billard-sonore.test.ts — La fiche « Billard sonore » : billes, chocs, séquence et audio.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { estSequence, type Sequence } from "../audio/sequence";
import { COULEURS_BILLARD } from "../audio/billard-sonore";
import { fiches } from "./billard-sonore";
import type { AffichageAnimation } from "./formes-des-canaux";

const fiche = fiches.find((f) => f.id === "billard-sonore")!;

async function lancer(parametres: Record<string, string | number> = {}) {
  return fiche.executer(ctxDEssai([], parametres, { ficheId: "billard-sonore" }) as never);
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

describe("la fiche Billard sonore", () => {
  it("déclare un générateur sans entrée, les mêmes réglages que Rebond sonore et le nombre de billes", () => {
    expect(fiche.nom).toBe("Billard sonore");
    expect(fiche.nomEn).toBe("Sound Billiards");
    expect(fiche.univers).toBe("Autres");
    expect(fiche.famille).toBe("Génération");
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties.map((s) => s.type)).toEqual(["sequence", "audio"]);
    const billes = fiche.parametres.find((p) => p.nom === "Billes")!;
    expect(billes.type).toBe("curseur");
    expect(billes.plage).toEqual([2, 10]);
    expect(billes.defaut).toBe(4);
    const vitesse = fiche.parametres.find((p) => p.nom === "Vitesse")!;
    expect(vitesse.options).toEqual(["Aléatoire", "Décroissante", "Croissante"]);
    expect(vitesse.optionIds).toEqual(["aleatoire", "decroissante", "croissante"]);
    const duree = fiche.parametres.find((p) => p.nom === "Durée")!;
    expect(duree.plage).toEqual([10, 60]);
    expect(duree.defaut).toBe(30);
    expect(fiche.parametres.find((p) => p.nom === "Graine")?.graine).toBe(true);
    for (const terme of ["Billes", "Vitesse", "Aléatoire", "Décroissante", "Croissante", "Durée", "Graine", "Séquence", "Audio"]) {
      expect(fiche.notice).toContain(terme);
    }
    for (const terme of ["Balls", "Speed", "Random", "Decreasing", "Increasing", "Duration", "Seed", "Sequence", "Audio"]) {
      expect(fiche.noticeEn).toContain(terme);
    }
  });

  it("rend une séquence, son audio et une animation à quatre billes de couleurs distinctes", async () => {
    const r = await lancer({ Graine: 1, Durée: 10, Billes: 4 });
    expect(r.erreur).toBeUndefined();
    const [sequence, audio] = r.valeurs as [Sequence, AudioBuffer];
    expect(estSequence(sequence)).toBe(true);
    expect(sequence.duree).toBe(10);
    expect(sequence.notes.length).toBeGreaterThan(5);
    expect(audio).toBeInstanceOf(AudioBuffer);
    expect(audio.duration).toBeGreaterThanOrEqual(10);
    expect(audio.duration).toBeLessThan(10.1);
    const svg = (r.affichage as AffichageAnimation).animationSvg!;
    expect(svg).toContain("<svg");
    expect(svg.match(/class="billard-bille"/g)?.length).toBe(4);
    for (const couleur of COULEURS_BILLARD.slice(0, 4)) expect(svg).toContain(`fill="${couleur}"`);
    expect(r.message).toMatch(/^4 billes · \d+ impacts · 10\.0 s · graine 1$/);
  });

  it("rejoue la même chose à graine égale, et chaque réglage change le résultat", async () => {
    const a = await lancer({ Graine: 42, Durée: 10, Billes: 4 });
    const b = await lancer({ Graine: 42, Durée: 10, Billes: 4 });
    expect(a.valeurs[0]).toEqual(b.valeurs[0]);
    const autreGraine = await lancer({ Graine: 43, Durée: 10, Billes: 4 });
    expect(autreGraine.valeurs[0]).not.toEqual(a.valeurs[0]);

    const deux = await lancer({ Graine: 42, Durée: 10, Billes: 2 });
    const six = await lancer({ Graine: 42, Durée: 10, Billes: 6 });
    expect((deux.affichage as AffichageAnimation).animationSvg!.match(/class="billard-bille"/g)?.length).toBe(2);
    expect((six.affichage as AffichageAnimation).animationSvg!.match(/class="billard-bille"/g)?.length).toBe(6);
    expect(six.message).toMatch(/^6 billes/);
    expect(deux.valeurs[0]).not.toEqual(six.valeurs[0]);

    const decroissante = await lancer({ Graine: 42, Durée: 10, Billes: 4, Vitesse: "Décroissante" });
    const croissante = await lancer({ Graine: 42, Durée: 10, Billes: 4, Vitesse: "Croissante" });
    expect(decroissante.valeurs[0]).not.toEqual(a.valeurs[0]);
    expect(croissante.valeurs[0]).not.toEqual(a.valeurs[0]);

    const longue = await lancer({ Graine: 42, Durée: 60, Billes: 4 });
    expect((longue.valeurs[0] as Sequence).duree).toBe(60);
    expect((longue.valeurs[1] as AudioBuffer).duration).toBeGreaterThanOrEqual(60);
  });

  it("tire une graine au sort quand elle vaut zéro, et écrit son message en anglais", async () => {
    const r = await lancer({ Graine: 0, Durée: 10, Billes: 3 });
    expect(r.message).toMatch(/· graine \d+$/);
    expect(r.message).not.toContain("graine 0");
    const en = await avecLangue("en", () => lancer({ Graine: 1, Durée: 10, Billes: 4 }));
    expect(en.message).toMatch(/^4 balls · \d+ hits · 10\.0 s · seed 1$/);
  });
});
