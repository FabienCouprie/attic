// audio/boucle-sequence-assemblage.test.ts — Les tours d'une boucle de séquences, réunis.
//
// CE QUE CE FICHIER TIENT : les instants, les voix et l'écriture. Les trois se perdent sans un mot, et
// une séquence dont l'arbre ne décrit plus les notes se grave faux tout en sonnant juste.
import { describe, expect, it } from "vitest";

import { dureeArbre, lireArbre } from "./arbre-rythmique";
import { empilerSequences, mettreSequencesBoutABout, poserBoutABout } from "./boucle-sequence-assemblage";
import type { Note } from "./note";
import type { Sequence } from "./sequence";
import { arbreDe, voixDe } from "./voix";

const note = (hauteur: number, debut: number, fin = debut + 0.5, voix?: number): Note =>
  ({ note: hauteur, velocite: 90, debut, fin, ...(voix === undefined ? {} : { voix }) });
const tour = (rang: number) => `Tour ${rang + 1}`;
const suite = (tours: Sequence[], o: { silence?: number; voix?: "continuees" | "par-tour" } = {}) =>
  mettreSequencesBoutABout(tours, { silence: o.silence ?? 0, voix: o.voix ?? "continuees", nomDuTour: tour });
const lues = (s: Sequence) => s.notes.map((n) => [n.note, n.debut, n.fin]);

describe("poser bout à bout", () => {
  it("LE SILENCE FINAL EST GARDÉ, et rien ne s'ajoute après la dernière", () => {
    const r = poserBoutABout([{ notes: [note(60, 0)], duree: 2 }, { notes: [note(62, 0)], duree: 1 }], 0.25);
    expect(r.posees.map((s) => s.notes[0].debut)).toEqual([0, 2.25]);
    expect(r.duree).toBeCloseTo(3.25, 9);
  });

  it("UNE NOTE QUI DÉPASSE LA DURÉE DÉCLARÉE REPOUSSE LA SUIVANTE", () => {
    const r = poserBoutABout([{ notes: [note(60, 0, 3)], duree: 1 }, { notes: [note(62, 0)] }], 0);
    expect(r.posees[1].notes[0].debut).toBe(3);
  });

  it("LE TEMPO EST CELUI DU PREMIER QUI EN DÉCLARE UN, et les autres se comptent", () => {
    const s = (tempo?: number): Sequence => ({ notes: [note(60, 0)], tempo });
    expect(poserBoutABout([s(), s(90), s(90), s(120)], 0)).toMatchObject({ tempo: 90, divergents: 1 });
  });

  it("AUCUNE SÉQUENCE NE DONNE RIEN, plutôt qu'une durée négative", () => {
    expect(poserBoutABout([], 2)).toEqual({ posees: [], duree: 0, tempo: undefined, divergents: 0 });
  });
});

describe("les tours bout à bout, voix continuées", () => {
  it("LES HAUTEURS FRACTIONNAIRES PASSENT TELLES QUELLES", () => {
    const { sequence } = suite([{ notes: [note(60.5, 0)] }, { notes: [note(61, 0)] }, { notes: [note(61.5, 0)] }]);
    expect(lues(sequence)).toEqual([[60.5, 0, 0.5], [61, 0.5, 1], [61.5, 1, 1.5]]);
  });

  it("UNE SÉQUENCE SIMPLE LE RESTE : aucune voix inventée", () => {
    const { sequence } = suite([{ notes: [note(60, 0)] }, { notes: [note(62, 0)] }]);
    expect(Object.keys(sequence).sort()).toEqual(["duree", "notes"]);
    expect(sequence.notes.every((n) => n.voix === undefined)).toBe(true);
  });

  it("DEUX VOIX EN RESTENT DEUX, sous leurs noms, d'un tour à l'autre", () => {
    const duo = (de: number): Sequence => ({
      notes: [note(72 + de, 0, 1, 0), note(48 + de, 0, 1, 1)], voix: [{ numero: 0, nom: "Flûte" }, { numero: 1, nom: "Basse" }],
    });
    const { sequence } = suite([duo(0), duo(1), duo(2)]);
    expect(voixDe(sequence).map((v) => [v.nom, v.notes.map((n) => n.note)])).toEqual([["Flûte", [72, 73, 74]], ["Basse", [48, 49, 50]]]);
  });

  it("UNE VOIX QUI PARAÎT AU DEUXIÈME TOUR EST NOMMÉE, et n'a pas d'écriture", () => {
    const seule: Sequence = { notes: [note(60, 0, 1, 0)], tempo: 60, arbre: "(1/4 (1))" };
    const deux: Sequence = { ...seule, notes: [note(60, 0, 1, 0), note(40, 0, 1, 1)], arbre: undefined, voix: [{ numero: 0, arbre: "(1/4 (1))" }, { numero: 1, nom: "Basse", arbre: "(1/4 (1))" }] };
    const { sequence } = suite([seule, deux]);
    expect(sequence.voix).toEqual([{ numero: 0, arbre: "((1/4 (1)) (1/4 (1)))" }, { numero: 1, nom: "Basse" }]);
  });

  it("LE TITRE COMMUN RESTE, un titre qui change d'un tour à l'autre s'efface", () => {
    const s = (titre?: string): Sequence => ({ notes: [note(60, 0)], titre });
    expect(suite([s("Thème"), s("Thème")]).sequence.titre).toBe("Thème");
    expect(suite([s("Thème"), s("Autre")]).sequence.titre).toBeUndefined();
  });
});

describe("l'écriture rythmique, d'un tour à l'autre", () => {
  // À 120, « (3/4 (1 1 -1)) » pose deux noires et un soupir : le silence de fin fait partie du tour.
  const ecrit = (hauteur: number, tempo = 120): Sequence => {
    const noire = 60 / tempo;
    return { notes: [note(hauteur, 0, noire), note(hauteur, noire, 2 * noire)], tempo, duree: 3 * noire, arbre: "(3/4 (1 1 -1))" };
  };

  it("LES ARBRES SE SUIVENT, et décrivent encore les notes", () => {
    const { sequence } = suite([ecrit(60), ecrit(62)]);
    expect(sequence.arbre).toBe("((3/4 (1 1 -1)) (3/4 (1 1 -1)))");
    expect(arbreDe(sequence)?.mesures).toHaveLength(2);
    expect(dureeArbre(lireArbre(sequence.arbre!), 120)).toBeCloseTo(sequence.duree!, 9);
  });

  it.each([
    ["un silence entre deux tours", [ecrit(60), ecrit(62)], 0.25],
    ["un tour d'un autre tempo", [ecrit(60), ecrit(62, 90)], 0],
    ["un tour sans écriture", [ecrit(60), { ...ecrit(62), arbre: undefined }], 0],
    ["un tour plus court que son écriture", [{ ...ecrit(60), duree: undefined }, ecrit(62)], 0],
  ] as [string, Sequence[], number][])("%s : L'ÉCRITURE S'EFFACE plutôt que de mentir", (_cas, tours, silence) => {
    const { sequence } = suite(tours, { silence });
    expect(sequence.arbre).toBeUndefined();
    expect(sequence.notes).toHaveLength(4);
  });
});

describe("une voix par tour", () => {
  const duo: Sequence = { notes: [note(72, 0, 1, 0), note(48, 0, 1, 1)], voix: [{ numero: 0, nom: "Flûte" }, { numero: 1, nom: "Basse" }] };

  it("BOUT À BOUT : chaque tour a la sienne, à son nom, et la durée reste celle de la suite", () => {
    const { sequence } = suite([{ notes: [note(60, 0)], duree: 1 }, { notes: [note(62, 0)], duree: 1 }], { voix: "par-tour", silence: 1 });
    expect(sequence.notes.map((n) => [n.note, n.debut, n.voix])).toEqual([[60, 0, 0], [62, 2, 1]]);
    expect(sequence.voix?.map((v) => v.nom)).toEqual(["Tour 1", "Tour 2"]);
    expect(sequence.duree).toBe(3);
  });

  it("EMPILÉS : tous à zéro, la durée du plus long, les écritures gardées", () => {
    const un: Sequence = { notes: [note(60, 0, 1)], tempo: 60, duree: 1, arbre: "(1/4 (1))" };
    const { sequence, divergents } = empilerSequences([un, { ...un, notes: [note(64, 0, 1)], duree: 4 }, { ...un, tempo: 90, arbre: undefined }], tour);
    expect(sequence.notes.map((n) => [n.note, n.debut, n.voix])).toEqual([[60, 0, 0], [64, 0, 1], [60, 0, 2]]);
    expect(sequence.voix?.map((v) => v.arbre)).toEqual(["(1/4 (1))", "(1/4 (1))", undefined]);
    expect([sequence.duree, sequence.tempo, divergents]).toEqual([4, 60, 1]);
  });

  it("UN TOUR À PLUSIEURS VOIX LES GARDE TOUTES, chacune à son nom derrière celui du tour", () => {
    expect(empilerSequences([duo, duo], tour).sequence.voix?.map((v) => v.nom))
      .toEqual(["Tour 1 · Flûte", "Tour 1 · Basse", "Tour 2 · Flûte", "Tour 2 · Basse"]);
  });

  it("LES TOURS REÇUS NE SONT PAS MODIFIÉS", () => {
    const avant = structuredClone(duo);
    empilerSequences([duo, duo], tour);
    suite([duo, duo], { silence: 1 });
    suite([duo, duo], { voix: "par-tour" });
    expect(duo).toEqual(avant);
  });
});
