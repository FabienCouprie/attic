// audio/synthe-ondes.ts — Les ondes du synthétiseur soustractif, lues dans des tables bornées sous
// Nyquist.
//
// DÉCISION 2 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « option C ») : deux oscillateurs, dont l'onde est
// une dent de scie, un carré à largeur d'impulsion, un triangle, un sinus ou une table d'onde.
//
// TOUTES LES ONDES SE LISENT DANS DES TABLES BORNÉES, par le procédé de `audio/table-onde.ts` : un
// cycle gardé en harmoniques se refait en points pour la fréquence la plus haute que la note atteindra,
// sans aucune harmonique au-dessus de Nyquist. Ce qui est lu ne replie donc pas, à toute hauteur et
// sous le vibrato du LFO, et la lecture ne coûte qu'une interpolation par échantillon. Le carré se
// fait de deux dents de scie décalées de sa largeur, ce qui le borne de même.
//
// LES TABLES SE GARDENT, par cycle et par rang le plus haut, et ce rang est arrondi vers le bas à une
// marche d'une suite fixe : une note n'y perd que des harmoniques qu'elle avait le droit de garder, et
// un morceau entier ne refait qu'une vingtaine de tables par onde.

import { CASES, type Cycle, type FamilleId, RANGS, banqueEngendree, cycleBorne } from "./table-onde";

export type Onde = "sawtooth" | "square" | "triangle" | "sine" | "table";

/** Points d'une table du synthé : assez pour qu'une interpolation linéaire y reste sous −80 dB. */
export const POINTS = 4096;

const MARCHES = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, RANGS];

/** Le rang le plus haut qu'une fréquence garde sous Nyquist, arrondi à la marche du dessous. */
export function rangPour(frequenceMax: number, echantillonnage: number): number {
  const rang = Math.min(RANGS, Math.ceil(echantillonnage / 2 / Math.max(1e-6, frequenceMax)) - 1);
  let m = 1;
  for (const x of MARCHES) if (x <= rang) m = x;
  return Math.max(1, m);
}

/** Un cycle par ses harmoniques, de rang 1 à `RANGS`. */
function cycle(amplitude: (h: number) => number): Cycle {
  const c: Cycle = { amplitudes: new Float64Array(RANGS + 1), phases: new Float64Array(RANGS + 1) };
  for (let h = 1; h <= RANGS; h++) c.amplitudes[h] = amplitude(h);
  return c;
}

/**
 * LA DENT DE SCIE descend de 1 à −1 sur la période : la somme des sinus de rang h sur h, mise à
 * l'échelle de deux sur pi. Le triangle ne garde que les rangs impairs, sur leur carré, en alternant
 * le signe ; le sinus, le seul rang un.
 */
const CYCLES: Record<"sawtooth" | "triangle" | "sine", Cycle> = {
  sawtooth: cycle((h) => 2 / Math.PI / h),
  triangle: cycle((h) => (h % 2 === 1 ? ((((h - 1) / 2) % 2 === 0 ? 1 : -1) * 8) / (Math.PI * Math.PI * h * h) : 0)),
  sine: cycle((h) => (h === 1 ? 1 : 0)),
};

const banques = new Map<FamilleId, Cycle[]>();
const tables = new Map<string, Float32Array>();

/** La table d'un cycle bornée à un rang, ramenée à une crête de 1 pour une famille de table d'onde. */
function tableDe(cle: string, c: Cycle, rang: number, normaliser: boolean): Float32Array {
  const k = `${cle}|${rang}`;
  const deja = tables.get(k);
  if (deja) return deja;
  // LE RANG PASSE POUR UNE FRÉQUENCE : celle qui garde exactement `rang` harmoniques sous Nyquist.
  const points = cycleBorne(c, 0.5 / (rang + 0.5), 1, POINTS);
  if (normaliser) {
    let crete = 0;
    for (const x of points) crete = Math.max(crete, Math.abs(x));
    if (crete > 0) for (let i = 0; i < points.length; i++) points[i] /= crete;
  }
  tables.set(k, points);
  return points;
}

/** La table d'une onde à un rang ; la dent de scie sert aussi au carré. */
export function tableOnde(onde: Exclude<Onde, "table" | "square">, rang: number): Float32Array {
  return tableDe(onde, CYCLES[onde], rang, false);
}

/**
 * Les deux tables voisines d'une famille de table d'onde, et le poids de la seconde, pour une position
 * de 0 à 1 : la position glisse d'un cycle de la banque au suivant.
 */
export function tablesDeFamille(famille: FamilleId, position: number, rang: number): { a: Float32Array; b: Float32Array; poids: number } {
  let banque = banques.get(famille);
  if (!banque) { banque = banqueEngendree(famille); banques.set(famille, banque); }
  const p = Math.min(1, Math.max(0, position)) * (CASES - 1);
  const i = Math.min(CASES - 2, Math.floor(p));
  return {
    a: tableDe(`${famille}:${i}`, banque[i], rang, true),
    b: tableDe(`${famille}:${i + 1}`, banque[i + 1], rang, true),
    poids: p - i,
  };
}

/** Un point d'une table, la phase en tours de 0 à 1, par interpolation linéaire. */
export function lire(table: Float32Array, phase: number): number {
  const p = (phase - Math.floor(phase)) * POINTS;
  const i = Math.floor(p);
  const f = p - i;
  const a = table[i];
  return a + f * (table[i + 1 === POINTS ? 0 : i + 1] - a);
}

/** Ce qu'il faut pour lire une onde d'une note : ses tables et sa manière de les lire. */
export interface LectureOnde {
  lire(phase: number): number;
}

/**
 * La lecture d'une onde à un rang. Le carré est la différence de deux dents de scie décalées de sa
 * largeur, ramenée à une crête de 1 ; sa moyenne est nulle à toute largeur.
 */
export function lectureOnde(onde: Onde, rang: number, largeur: number, famille: FamilleId, position: number): LectureOnde {
  if (onde === "square") {
    const scie = tableOnde("sawtooth", rang);
    const w = Math.min(0.95, Math.max(0.05, largeur));
    const echelle = 1 / (2 * Math.max(w, 1 - w));
    return { lire: (ph) => (lire(scie, ph) - lire(scie, ph + w)) * echelle };
  }
  if (onde === "table") {
    const { a, b, poids } = tablesDeFamille(famille, position, rang);
    return { lire: (ph) => lire(a, ph) * (1 - poids) + lire(b, ph) * poids };
  }
  const t = tableOnde(onde, rang);
  return { lire: (ph) => lire(t, ph) };
}
