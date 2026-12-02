// audio/filtre-echelle.test.ts — Le filtre en échelle du synthétiseur soustractif, mesuré sur ce qu'il rend.
//
// DÉCISION 8 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : la coupure à 5 % près, la pente de
// 24 dB par octave à 3 dB près et 12 dB pour l'autre prise, le pic de résonance, et le sifflement borné.
// Chaque mesure joue un sinus à faible niveau, là où la saturation reste droite, et lit le gain en régime
// établi.

import { describe, expect, it } from "vitest";
import { ECHELLE, FiltreEchelle, RESONANCE_MAX } from "./filtre-echelle";

const SR = 44100;

/** Le gain en décibels d'un sinus à une fréquence, sur une prise, en régime établi. */
function gainDb(coupure: number, resonance: number, f: number, prise: 12 | 24 = 24): number {
  const filtre = new FiltreEchelle();
  filtre.regler(coupure, resonance, SR);
  const n = SR, amplitude = 0.02;
  let entree = 0, sortie = 0;
  for (let i = 0; i < n; i++) {
    const x = amplitude * Math.sin((2 * Math.PI * f * i) / SR);
    const y4 = filtre.traiter(x);
    const y = prise === 24 ? y4 : filtre.sortie12;
    if (i >= n / 2) { entree += x * x; sortie += y * y; }
  }
  return 10 * Math.log10(sortie / entree);
}

describe("le filtre en échelle", () => {
  it("LA COUPURE TOMBE À 5 % PRÈS : chaque étage y perd 3 dB, 12 dB après quatre, 6 dB après deux", () => {
    for (const fc of [200, 1000, 5000]) {
      // La fréquence où la prise à 24 dB passe sous −12 dB, cherchée par dichotomie sur un octave et demi.
      let bas = fc / 1.6, haut = fc * 1.6;
      for (let k = 0; k < 18; k++) {
        const milieu = Math.sqrt(bas * haut);
        if (gainDb(fc, 0, milieu) > -12) bas = milieu; else haut = milieu;
      }
      expect(Math.abs(bas / fc - 1), `coupure ${fc} Hz : ${bas.toFixed(0)} Hz`).toBeLessThan(0.05);
      expect(gainDb(fc, 0, fc, 12), `prise à 12 dB, ${fc} Hz`).toBeCloseTo(-6, 0);
    }
  });

  it("LA PENTE : 24 dB par octave à 3 dB près au-dessus de la coupure, 12 dB sur la prise du milieu", () => {
    const fc = 500;
    expect(gainDb(fc, 0, 4 * fc) - gainDb(fc, 0, 8 * fc)).toBeGreaterThan(21);
    expect(gainDb(fc, 0, 4 * fc) - gainDb(fc, 0, 8 * fc)).toBeLessThan(27);
    expect(gainDb(fc, 0, 4 * fc, 12) - gainDb(fc, 0, 8 * fc, 12)).toBeGreaterThan(9);
    expect(gainDb(fc, 0, 4 * fc, 12) - gainDb(fc, 0, 8 * fc, 12)).toBeLessThan(15);
  });

  it("LA RÉSONANCE RELÈVE LA COUPURE comme l'échelle le dit : (1 + k) sur (4 − k) au-dessus du grave", () => {
    // À LA COUPURE, LES QUATRE ÉTAGES TOURNENT LA PHASE D'UN DEMI-TOUR et rendent un quart chacun au carré :
    // la boucle y retranche k au lieu de l'ajouter. Le gain y vaut 1 sur (4 − k), celui du grave 1 sur (1 + k).
    const fc = 1000;
    for (const k of [1, 2, 3.2]) {
      const releve = gainDb(fc, k, fc) - gainDb(fc, k, 30);
      const attendu = 20 * Math.log10((1 + k) / (4 - k));
      expect(Math.abs(releve - attendu), `k = ${k} : ${releve.toFixed(2)} dB, attendu ${attendu.toFixed(2)} dB`).toBeLessThan(1);
    }
  });

  it("À RÉSONANCE PLEINE, LE FILTRE SIFFLE DE LUI-MÊME à la coupure, et la saturation en borne l'amplitude", () => {
    const fc = 800, filtre = new FiltreEchelle();
    filtre.regler(fc, RESONANCE_MAX, SR);
    const sortie = new Float32Array(2 * SR);
    for (let i = 0; i < sortie.length; i++) sortie[i] = filtre.traiter(i < 32 ? 0.5 : 0);
    const fin = sortie.subarray(SR);
    let crete = 0, passages = 0;
    for (let i = 0; i < fin.length; i++) {
      crete = Math.max(crete, Math.abs(fin[i]));
      if (i > 0 && fin[i - 1] < 0 && fin[i] >= 0) passages++;
    }
    expect(crete, "il siffle encore une seconde après l'impulsion").toBeGreaterThan(0.1);
    // LA TANGENTE NE REND PAS PLUS QUE UN : l'entrée des étages reste sous l'inverse de sa mise à l'échelle.
    expect(crete, "et reste borné").toBeLessThan(1 / ECHELLE);
    expect(Math.abs(passages / fc - 1), `${passages} périodes en une seconde`).toBeLessThan(0.05);
  });
});
