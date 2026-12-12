// audio/zones-sequence.test.ts — `extraireZonesSequence` garde d'une séquence les passages désignés.
//
// CE QUE CE FICHIER GARDE (D10 du lot 4, Fabien, 2026-12-12) :
// - chaque règle des notes à cheval, aux deux bords, comme pour le MIDI ;
// - bout à bout et à leur place, un recouvrement répété ou réuni ;
// - le silence final : la durée de l'extrait est celle de ses passages, pas celle de sa dernière note ;
// - le mode inversé jusqu'à la durée voulue de la séquence, la zone k, aucune zone, une zone vide ;
// - une hauteur hors du demi-ton, le canal, la voix et l'écart gardés ;
// - l'écriture mesurée perdue, le tempo, le titre et le nom des voix gardés ;
// - une attaque calculée à un cheveu du bord, tenue pour sur le bord.
import { describe, expect, it } from "vitest";
import type { Note } from "./note";
import type { Sequence } from "./sequence";
import type { OptionsZones } from "./zones-passages";
import { extraireZonesSequence } from "./zones-sequence";

const note = (debut: number, fin: number, h = 60, plus: Partial<Note> = {}): Note => ({ note: h, velocite: 90, debut, fin, ...plus });
const OPTIONS: OptionsZones = { mode: "selected", notesACheval: "raccourcies", placement: "bout-a-bout", zone: 0 };
const extraire = (s: Sequence, zones: { debut: number; duree: number }[], o: Partial<OptionsZones> = {}) => {
  const r = extraireZonesSequence(s, zones, { ...OPTIONS, ...o });
  if (!r.ok) throw new Error(`échec inattendu : ${r.raison}`);
  return r;
};
const bornes = (notes: readonly Note[]) => notes.map((n) => [n.note, +n.debut.toFixed(6), +n.fin.toFixed(6)]);

// Quatre notes autour de la zone [1, 2[ : une qui la traverse depuis avant, une dedans, une qui en
// sort, une après.
const QUATRE: Sequence = { notes: [note(0.5, 1.5, 60), note(1.2, 1.4, 62), note(1.8, 2.6, 64), note(2.5, 3, 65)] };

describe("les notes à cheval sur un bord", () => {
  it("RACCOURCIES : la note de l'attaque, coupée au bord ; celle d'avant n'est pas prise", () => {
    expect(bornes(extraire(QUATRE, [{ debut: 1, duree: 1 }]).sequence.notes)).toEqual([[62, 0.2, 0.4], [64, 0.8, 1]]);
  });
  it("ENTIÈRES : même appartenance, longueur d'origine", () => {
    expect(bornes(extraire(QUATRE, [{ debut: 1, duree: 1 }], { notesACheval: "entieres" }).sequence.notes)).toEqual([[62, 0.2, 0.4], [64, 0.8, 1.6]]);
  });
  it("COUPÉES AUX BORDS : tout ce qui sonne, la note d'avant rattaquée au début", () => {
    expect(bornes(extraire(QUATRE, [{ debut: 1, duree: 1 }], { notesACheval: "coupees" }).sequence.notes))
      .toEqual([[60, 0, 0.5], [62, 0.2, 0.4], [64, 0.8, 1]]);
  });
  it("CONTENUES : seulement ce qui est entièrement dedans", () => {
    expect(bornes(extraire(QUATRE, [{ debut: 1, duree: 1 }], { notesACheval: "contenues" }).sequence.notes)).toEqual([[62, 0.2, 0.4]]);
  });
});

describe("le placement des passages", () => {
  const DEUX: Sequence = { notes: [note(0, 1, 60), note(2, 3, 62), note(4, 5, 64)], duree: 6 };
  it("BOUT À BOUT : dans l'ordre reçu, à partir de zéro, la durée est la somme des passages", () => {
    const r = extraire(DEUX, [{ debut: 4, duree: 1.5 }, { debut: 0, duree: 1 }]);
    expect(bornes(r.sequence.notes)).toEqual([[64, 0, 1], [60, 1.5, 2.5]]);
    expect(r.zones).toEqual([{ debut: 0, duree: 1.5 }, { debut: 1.5, duree: 1 }]);
    expect(r.duree).toBe(2.5);
    expect(r.sequence.duree, "le silence de fin du premier passage est gardé dans la durée").toBe(2.5);
  });
  it("BOUT À BOUT : une zone qui en recouvre une autre répète le passage", () => {
    const r = extraire(DEUX, [{ debut: 0, duree: 1 }, { debut: 0, duree: 1 }]);
    expect(bornes(r.sequence.notes)).toEqual([[60, 0, 1], [60, 1, 2]]);
  });
  it("À LEUR PLACE : chaque passage garde son instant, deux zones qui se recouvrent sont réunies", () => {
    const r = extraire(DEUX, [{ debut: 4, duree: 1.5 }, { debut: 0, duree: 1 }, { debut: 0.5, duree: 1 }], { placement: "a-leur-place" });
    expect(bornes(r.sequence.notes)).toEqual([[60, 0, 1], [64, 4, 5]]);
    expect(r.zones).toEqual([{ debut: 0, duree: 1.5 }, { debut: 4, duree: 1.5 }]);
    expect(r.duree).toBe(5.5);
  });
  it("LE MODE INVERSÉ va jusqu'à la durée voulue, silence final compris", () => {
    const r = extraire(DEUX, [{ debut: 1, duree: 3 }], { mode: "unselected" });
    expect(r.zones).toEqual([{ debut: 0, duree: 1 }, { debut: 1, duree: 2 }]);
    expect(bornes(r.sequence.notes)).toEqual([[60, 0, 1], [64, 1, 2]]);
    expect(r.duree, "4 à 6 s : la dernière note finit à 5, la séquence à 6").toBe(3);
  });
  it("LA ZONE K seule, comptée à partir de un ; une zone absente le dit avec le nombre", () => {
    expect(bornes(extraire(DEUX, [{ debut: 0, duree: 1 }, { debut: 2, duree: 1 }], { zone: 2 }).sequence.notes)).toEqual([[62, 0, 1]]);
    expect(extraireZonesSequence(DEUX, [{ debut: 0, duree: 1 }], { ...OPTIONS, zone: 3 })).toEqual({ ok: false, raison: "zone-absente", nombre: 1 });
  });
  it("AUCUNE ZONE dans la séquence est un échec ; une zone sans note rend une séquence vide de sa durée", () => {
    expect(extraireZonesSequence(DEUX, [{ debut: 7, duree: 1 }], OPTIONS)).toEqual({ ok: false, raison: "aucune-zone" });
    expect(extraireZonesSequence(DEUX, [], OPTIONS)).toEqual({ ok: false, raison: "aucune-zone" });
    const vide = extraire(DEUX, [{ debut: 1.2, duree: 0.5 }]);
    expect(vide.sequence).toEqual({ notes: [], duree: 0.5 });
    expect(vide.notes).toBe(0);
  });
});

describe("ce que la séquence porte", () => {
  it("UNE HAUTEUR HORS DU DEMI-TON, le canal, la voix et l'écart restent sur la note", () => {
    const s: Sequence = { notes: [note(0, 1, 69.5, { canal: 3, voix: 1, ecart: 0.25 })] };
    expect(extraire(s, [{ debut: 0, duree: 1 }]).sequence.notes).toEqual([{ note: 69.5, velocite: 90, debut: 0, fin: 1, canal: 3, voix: 1, ecart: 0.25 }]);
  });
  it("L'ÉCRITURE MESURÉE EST PERDUE ; le tempo, le titre et le nom des voix sont gardés", () => {
    const s: Sequence = { notes: [note(0, 1)], tempo: 90, titre: "Air", arbre: "(4/4 (1 1 1 1))", voix: [{ numero: 0, nom: "Soprano", arbre: "(4/4 (1))" }, { numero: 1 }] };
    const r = extraire(s, [{ debut: 0, duree: 1 }]).sequence;
    expect(r).toEqual({ notes: [note(0, 1)], duree: 1, tempo: 90, titre: "Air", voix: [{ numero: 0, nom: "Soprano" }, { numero: 1 }] });
  });
  it("UNE ZONE BORNÉE EN HAUTEUR (D6 C) se lit sur la touche, écart de pitch bend non compris", () => {
    const s: Sequence = { notes: [note(0, 1, 64, { ecart: 1.5 }), note(0, 1, 65), note(0, 1, 62.5)] };
    const r = extraire(s, [{ debut: 0, duree: 1, basse: 62, haute: 64 } as never]);
    expect(r.sequence.notes.map((n) => n.note)).toEqual([64, 62.5]);
  });

  it("UNE ATTAQUE À UN CHEVEU DU BORD est sur le bord : ni perdue au début, ni prise à la fin", () => {
    const s: Sequence = { notes: [note(0.3, 0.5, 60), note(0.6 - 1e-12, 0.9, 62)] };
    // LA ZONE COMMENCE À 0,1 + 0,2, qui vaut 0,30000000000000004, et finit à 0,6000000000000001 : sans
    // tolérance, la première note tomberait avant elle et la seconde y entrerait pour une picoseconde.
    expect(bornes(extraire(s, [{ debut: 0.1 + 0.2, duree: 0.3 }]).sequence.notes)).toEqual([[60, 0, 0.2]]);
  });
});
