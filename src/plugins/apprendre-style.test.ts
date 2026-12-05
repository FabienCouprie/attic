// plugins/apprendre-style.test.ts — « Apprendre un style », par son exécuteur, sur le corpus d'essai.
import { describe, expect, it } from "vitest";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { corpusDEssai } from "../audio/valeurs-essai";
import { apprendreStyle, estStyleAppris, jetonsDeSequence, type ModeleDeStyle } from "../audio/text2midi-style";
import { estAnnulation } from "../core/annulation";
import type { Corpus } from "../audio/corpus";
import { fiches } from "./apprendre-style";

const fiche = fiches[0] as unknown as FicheLancable;
const lancer = (reglages: Record<string, number>, corpus: unknown = corpusDEssai()) => lancerFiche(fiche, reglages, { entrees: [corpus] });

describe("Apprendre un style", () => {
  it("rend le style du corpus, son rapport et son message", async () => {
    const r = await lancer({});
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    const style = r.valeurs[0] as ModeleDeStyle;
    expect(estStyleAppris(style)).toBe(true);
    expect([style.ordre, style.registre, style.suites]).toEqual([8, true, 2]);
    expect(r.message).toMatch(/^2 pièces · \d+ jetons · \d+ contextes$/);
    expect(String(r.valeurs[1])).toMatch(new RegExp([
      "^2 pièces apprises · 0 écartées · \\d+ jetons",
      "ordre 8 · avec l'octave · \\d+ symboles · \\d+ contextes",
      "mesures : 4/4 × 2",
      "2 pièces sans mesure, lues en 4/4$",
    ].join("\n")));
  });

  it("apprend ce que le module pur apprend des mêmes pièces, à l'ordre et sous la vue réglés", async () => {
    const r = await lancer({ Ordre: 3, Octave: 0 });
    const style = r.valeurs[0] as ModeleDeStyle;
    const attendu = apprendreStyle(corpusDEssai().pieces.map((p) => jetonsDeSequence(p.sequence, { programme: 0 })), 3, false);
    expect(style.tables).toEqual(attendu.tables);
    expect(style.symboles).toEqual(attendu.symboles);
    expect(style.symboles.some((s) => s.includes("@"))).toBe(false);
    expect(String(r.valeurs[1])).toContain("ordre 3 · intervalles seuls");
  });

  it("écrit chaque pièce sous la mesure de son fichier, et 4/4 pour celle que le modèle ne sait pas écrire", async () => {
    // Douze noires : les barres tombent tous les quatre temps en 4/4 et tous les six en 6/4. La mesure
    // elle-même n'est qu'un symbole « Mesure » pour le style ; ce sont les barres qui la disent.
    const douze = { tempo: 60, notes: Array.from({ length: 12 }, (_, i) => ({ note: 60 + (i % 5), velocite: 80, debut: i, fin: i + 1 })) };
    const [a, b] = [0, 1].map((k) => ({ source: `douze-${k}`, tonalite: null, sequence: douze }));
    const r = await lancer({}, { pieces: [{ ...a, metrique: "3/2" }, { ...b, metrique: "7/4" }] } satisfies Corpus);
    const rapport = String(r.valeurs[1]);
    expect(rapport).toContain("mesures : 6/4 × 1, 4/4 × 1");
    expect(rapport).not.toContain("sans mesure");
    const attendu = apprendreStyle([
      jetonsDeSequence(a.sequence, { programme: 0, mesure: "6/4" }), jetonsDeSequence(b.sequence, { programme: 0, mesure: "4/4" }),
    ], 8, true);
    expect((r.valeurs[0] as ModeleDeStyle).tables).toEqual(attendu.tables);
  });

  it("écarte une pièce sans note en le disant, et refuse un corpus sans pièce à apprendre", async () => {
    const [a] = corpusDEssai().pieces;
    const vide = { ...a, source: "vide", sequence: { notes: [] } };
    const r = await lancer({}, { pieces: [a, vide] });
    expect(String(r.valeurs[1])).toMatch(/^1 pièces apprises · 1 écartées/);
    expect(String(r.valeurs[1])).toContain("écartée : vide · aucune note");
    const rien = await lancer({}, { pieces: [vide] });
    expect(rien.erreurRendue).toBe(true);
    expect(rien.valeurs[0]).toBe(null);
    expect(rien.message).toBe("Aucune pièce à apprendre.");
    const sansCorpus = await lancer({}, null);
    expect([sansCorpus.erreurRendue, sansCorpus.message]).toEqual([true, "Aucun corpus sur l'entrée Corpus."]);
  });

  it("attend la dernière pièce d'un corpus en fabrication, sans erreur", async () => {
    const r = await lancer({}, { ...corpusDEssai(), enCours: { piece: 1, pieces: 3 } });
    expect(r.erreurRendue).toBe(false);
    expect(r.valeurs).toEqual([null, null]);
    expect(r.message).toBe("corpus en fabrication, pièce 1/3 : l'apprentissage attend la dernière");
  });

  it("s'arrête entre deux pièces quand l'exécution est annulée", async () => {
    const arret = new AbortController();
    arret.abort();
    const ctx = {
      entree: () => corpusDEssai(), paramNombre: (_n: string, d: number) => d, paramTexte: (_n: string, d: string) => d,
      onProgress: () => {}, signal: arret.signal,
    };
    const levee = await (fiche.executer as (c: unknown) => Promise<unknown>)(ctx).then(() => null, (e: unknown) => e);
    expect(estAnnulation(levee)).toBe(true);
  });
});
