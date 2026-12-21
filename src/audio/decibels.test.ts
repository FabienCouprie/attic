// audio/decibels.test.ts — Les canoniques rendent les bits des formules qu'ils remplacent.
//
// DEUX CHOSES À TENIR. Que `versDb` et `depuisDb` soient la formule, au bit près, c'est l'évidence
// qu'un témoin recopié vérifie. Que `Math.pow` rende les mêmes bits que `**`, ce n'en est pas une :
// onze sites écrivaient `2 ** x` ou `10 ** x` et appellent désormais une fonction qui écrit
// `Math.pow`. La spécification permet aux deux de différer ; V8 les a alignés, et ce cas le MESURE
// sur les arguments que le dépôt leur donne, au lieu de le croire.
import { describe, expect, it, vi } from "vitest";
import { depuisDb, depuisDbParEchantillon, versDb } from "./decibels";
import { frequenceDeNoteMidi, noteMidiDeFrequence } from "./commun";

describe("décibels", () => {
  it("versDb et depuisDb sont la formule, au bit près", () => {
    for (let i = 0; i <= 2000; i++) {
      const x = i / 1000 + 1e-7;
      expect(versDb(x)).toBe(20 * Math.log10(x));
      const db = -120 + i * 0.07;
      expect(depuisDb(db)).toBe(Math.pow(10, db / 20));
    }
    expect(versDb(0)).toBe(-Infinity);
  });

  it("`**` ET `Math.pow` RENDENT LES MÊMES BITS sur ce que le dépôt leur donne", () => {
    // Les exposants des sites migrés : (note - 69) / 12 pour les hauteurs, db / 20 pour les gains.
    for (let note = -24; note <= 160; note++) {
      for (const frac of [0, 0.25, 0.5, 1 / 3, 0.99]) {
        const e = (note + frac - 69) / 12;
        expect(Math.pow(2, e)).toBe(2 ** e);
      }
    }
    for (let d = -240; d <= 60; d++) {
      for (const frac of [0, 0.1, 0.5, 0.75]) {
        const e = (d + frac) / 20;
        expect(Math.pow(10, e)).toBe(10 ** e);
      }
    }
  });

  it("Hz ↔ MIDI : les deux écritures de l'addition rendent les mêmes bits", () => {
    for (let i = 1; i <= 3000; i++) {
      const f = i * 7.3;
      expect(noteMidiDeFrequence(f)).toBe(12 * Math.log2(f / 440) + 69);
      expect(noteMidiDeFrequence(f)).toBe(69 + 12 * Math.log2(f / 440));
    }
    for (let n = 0; n <= 127; n++) {
      expect(frequenceDeNoteMidi(n)).toBe(440 * 2 ** ((n - 69) / 12));
      expect(frequenceDeNoteMidi(n + 0.37)).toBe(440 * Math.pow(2, (n + 0.37 - 69) / 12));
    }
  });
});

// LE GEL DE L'« AMPLIFICATEUR », mesuré le 2026-12-21 dans la page d'Electron sur 3 min 56 à 44,1 kHz :
// `Float32Array.from(decibels, (db) => Math.pow(10, db / 20))` tenait le fil 1,85 s, la boucle 0,25 s. Le témoin est
// cette écriture d'avant, et la boucle doit en rendre les octets.
describe("les décibels d'un son, échantillon par échantillon", () => {
  /** Des paliers, une rampe, un saut, et les valeurs que la puissance traite à part. */
  const decibels = Float32Array.from([
    ...Array(300).fill(-6), ...Array.from({ length: 400 }, (_, i) => -60 + i * 0.17), ...Array(50).fill(12.5),
    0, -0, 0, Number.NaN, Number.NaN, -Infinity, Infinity, -6, -6, 3, -6,
  ]);

  it("SONT `depuisDb` DE CHAQUE ÉCHANTILLON, au bit près, NaN et infinis compris", () => {
    const temoin = Float32Array.from(decibels, depuisDb);
    const r = depuisDbParEchantillon(decibels);
    expect(r).toBeInstanceOf(Float32Array);
    expect(r.length).toBe(decibels.length);
    for (let i = 0; i < r.length; i++) expect(Object.is(r[i], temoin[i]), `échantillon ${i}, ${decibels[i]} dB`).toBe(true);
  });

  it("UN PALIER NE CALCULE QU'UNE PUISSANCE : un gain constant, le cas sans courbe, n'en calcule qu'une", () => {
    const puissance = vi.spyOn(Math, "pow");
    try {
      depuisDbParEchantillon(new Float32Array(100_000).fill(-6));
      expect(puissance).toHaveBeenCalledTimes(1);
      puissance.mockClear();
      depuisDbParEchantillon([...Array(1000).fill(-6), ...Array(500).fill(3), ...Array(10).fill(-6)]);
      expect(puissance).toHaveBeenCalledTimes(3);
    } finally {
      puissance.mockRestore();
    }
  });
});
