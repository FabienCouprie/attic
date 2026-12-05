// audio/pic-en-cents-essai.ts — La hauteur d'un son à un sinus, au millième de cent, pour les tests
// qui vérifient qu'une transposition fractionnaire arrive au son.
//
// LA MESURE. On cherche le pic du spectre autour de la hauteur attendue, sur une fenêtre de Hann, par
// balayage d'un cent puis par section dorée jusqu'au millième de cent. Un pic isolé se localise bien
// plus finement que la largeur de son lobe : sur deux secondes à 44,1 kHz, la mesure d'un sinus pur
// tombe à quelques millièmes de cent de sa fréquence. Le balayage borne la recherche, ce qui écarte
// un autre partiel, ou l'original qu'un harmoniseur garde sous sa voix.

import { fft } from "./fft";

/** L'amplitude du spectre d'un segment fenêtré, à une fréquence quelconque. */
function amplitude(x: Float32Array, sr: number, hz: number): number {
  const w = (2 * Math.PI * hz) / sr;
  let re = 0, im = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1)));
    re += v * Math.cos(w * i);
    im -= v * Math.sin(w * i);
  }
  return Math.hypot(re, im);
}

/** La hauteur du pic le plus fort entre `bas` et `haut` cents au-dessus de `reference` Hz, en cents. */
export function picEnCents(x: Float32Array, sr: number, reference: number, bas: number, haut: number): number {
  const hz = (c: number) => reference * 2 ** (c / 1200);
  let meilleur = bas;
  for (let c = bas; c <= haut; c += 1) if (amplitude(x, sr, hz(c)) > amplitude(x, sr, hz(meilleur))) meilleur = c;
  let a = meilleur - 1, b = meilleur + 1;
  const r = (Math.sqrt(5) - 1) / 2;
  while (b - a > 0.001) {
    const c1 = b - r * (b - a), c2 = a + r * (b - a);
    if (amplitude(x, sr, hz(c1)) > amplitude(x, sr, hz(c2))) b = c2; else a = c1;
  }
  return (a + b) / 2;
}

/**
 * Le pic le plus fort entre `fMin` et `fMax` Hz, en cents au-dessus de `reference` Hz, au millième.
 *
 * LA RECHERCHE GROSSIÈRE SE FAIT PAR UNE TRANSFORMÉE, et l'affinage par `picEnCents` dans les cinq
 * cents autour. Balayer cinq octaves cent par cent avec `amplitude` coûtait six mille sommes sur tout
 * le segment, soit plusieurs secondes par mesure. Le segment est complété de zéros jusqu'à quatre fois
 * sa longueur, ce qui place les cases à moins d'un cent l'une de l'autre dès 200 Hz pour une seconde.
 */
export function picLePlusFort(x: Float32Array, sr: number, reference: number, fMin: number, fMax: number): number {
  let n = 1;
  while (n < 4 * x.length) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < x.length; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1)));
  fft(re, im, false);
  let meilleur = Math.ceil((fMin * n) / sr), fort = -1;
  for (let k = meilleur; k <= Math.min(n / 2, Math.floor((fMax * n) / sr)); k++) {
    const a = re[k] * re[k] + im[k] * im[k];
    if (a > fort) { fort = a; meilleur = k; }
  }
  const cents = 1200 * Math.log2((meilleur * sr) / n / reference);
  return picEnCents(x, sr, reference, Math.round(cents) - 5, Math.round(cents) + 5);
}
