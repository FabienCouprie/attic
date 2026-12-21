// audio/parole-melodie/phrases.test.ts — Les phrases d'une mélodie, et son passage au registre de la voix.
import { describe, expect, it } from "vitest";
import type { Note } from "../note";
import { auRegistreDeLaVoix, notesADire, phrasesMusicales, REGISTRE, type NoteADire } from "./phrases";

const note = (debut: number, fin: number, midi = 55, plus: Partial<Note> = {}): Note => ({ note: midi, velocite: 80, debut, fin, ...plus });
const dites = (...n: [number, number, number?][]): NoteADire[] => n.map(([debut, fin, midi = 55]) => ({ debut, fin, midi }));

describe("ce qui ne se dit pas", () => {
  it.each([
    ["une séquence vide", [], "sequence-vide"],
    ["deux voix", [note(0, 1), note(1, 2, 57, { voix: 1 })], "plusieurs-voix"],
    ["un accord", [note(0, 1), note(0, 1, 59)], "notes-chevauchantes"],
    ["deux notes tenues ensemble", [note(0, 1), note(0.5, 1.5)], "notes-chevauchantes"],
    ["une note sans durée", [note(0, 0)], "note-invalide"],
    ["une hauteur absente", [note(0, 1, NaN)], "note-invalide"],
  ] as const)("%s", (_, notes, code) => {
    expect(notesADire(notes)).toBe(code);
  });

  it("UN JEU LIÉ PASSE : un recouvrement de 50 ms finit la note où la suivante commence", () => {
    expect(notesADire([note(1, 2, 57), note(0, 1.05)])).toEqual(dites([0, 1], [1, 2, 57]));
  });
});

describe("les phrases", () => {
  const nombres = (n: NoteADire[]) => phrasesMusicales(n).map((p) => p.length);

  it("se séparent aux silences", () => {
    expect(nombres(dites([0, 0.4], [0.4, 0.8], [0.8, 1.1], [1.2, 1.6], [1.6, 2]))).toEqual([3, 2]);
  });

  it("SANS UN SILENCE, une longue mélodie se coupe après ses notes longues", () => {
    // « Au clair de la lune, mon ami Pierrot », deux fois, liée d'un bout à l'autre.
    let t = 0;
    const lie = [1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 4, 1, 1, 1, 1, 2, 2, 1, 1, 1, 1, 4].map((d) => { t += d; return [t - d, t] as [number, number]; });
    expect(nombres(dites(...lie))).toEqual([6, 5, 6, 5]);
    // La même, une seule fois, tient dans un souffle ; et des notes égales n'ont pas où se couper.
    expect(nombres(dites(...lie.slice(0, 11)))).toEqual([11]);
    expect(nombres(dites(...Array.from({ length: 40 }, (_, i) => [i, i + 1] as [number, number])))).toEqual([40]);
  });

  it("NE NAISSENT PAS D'UN JEU DÉTACHÉ, dont chaque silence est pareil", () => {
    const pique = Array.from({ length: 8 }, (_, i) => [0.4 * i, 0.4 * i + 0.25] as [number, number]);
    expect(nombres(dites(...pique))).toEqual([8]);
    // Le même jeu, avec une vraie respiration au milieu.
    expect(nombres(dites(...pique.map(([a, b], i) => (i < 4 ? [a, b] : [a + 0.4, b + 0.4]) as [number, number])))).toEqual([4, 4]);
  });
});

describe("le registre de la voix", () => {
  it("DESCEND PAR OCTAVES ENTIÈRES une mélodie de violon, et garde ses intervalles", () => {
    const r = auRegistreDeLaVoix(dites([0, 1, 81], [1, 2, 78], [2, 3, 74]), 1);
    expect(r.octaves).toBe(-2);
    expect(r.notes.map((n) => n.midi)).toEqual([57, 54, 50]);
    expect(r.repliees).toBe(0);
  });

  it("LE SOMMET À 67 TIENT, 68 FAIT DESCENDRE toute la mélodie : la voix s'y brise", () => {
    // Le milieu est 72 : une octave plus bas, il est à 5 demi-tons du centre de la voix, deux plus bas à 7.
    expect(auRegistreDeLaVoix(dites([0, 1, 72], [1, 2, 67], [2, 2.2, 79]), 1).octaves).toBe(-1);
    expect(auRegistreDeLaVoix(dites([0, 1, 72], [1, 2, 67], [2, 2.2, 80]), 1).octaves).toBe(-2);
  });

  it("ne touche pas à une mélodie déjà placée", () => {
    const n = dites([0, 1, 50], [1, 2, 57], [2, 3, 62]);
    expect(auRegistreDeLaVoix(n, 1)).toEqual({ notes: n, octaves: 0, repliees: 0 });
  });

  it("AUCUNE NOTE N'EN SORT, même sur quatre octaves, et celles qui changent seules se comptent", () => {
    const r = auRegistreDeLaVoix(dites([0, 1, 40], [1, 2, 55], [2, 3, 60], [3, 4, 88]), 1);
    for (const n of r.notes) {
      expect(n.midi).toBeGreaterThanOrEqual(REGISTRE.bas);
      expect(n.midi).toBeLessThanOrEqual(REGISTRE.haut);
    }
    expect(r.repliees).toBe(1);
    expect(r.notes[3].midi).toBe(64);
  });

  it("LES INTERVALLES SE RESSERRENT autour de la hauteur médiane, jusqu'à une seule", () => {
    const n = dites([0, 1, 50], [1, 2, 55], [2, 3, 60]);
    expect(auRegistreDeLaVoix(n, 0.6).notes.map((x) => x.midi)).toEqual([52, 55, 58]);
    expect(auRegistreDeLaVoix(n, 0).notes.map((x) => x.midi)).toEqual([55, 55, 55]);
  });
});
