// audio/courbe-libre.ts — La courbe que l'on dessine en déplaçant ses points de contrôle.
//
// Une courbe libre part plate à 0,5. Ses points de contrôle sont rangés par abscisse croissante
// dans [0, 1], avec une valeur dans [0, 1] : c'est la convention de toutes les courbes d'Attic, le
// consommateur décidant de ce que zéro et un veulent dire chez lui.
//
// L'INTERPOLATION EST UN HERMITE CUBIQUE MONOTONE, à la Fritsch et Carlson (« Monotone Piecewise
// Cubic Interpolation », SIAM Journal on Numerical Analysis, 17(2), 1980). Elle passe exactement
// par chaque point, reste entre les valeurs de ses deux points voisins, et n'overshoote donc
// jamais hors de zéro et un même quand les points alternent. Une spline naturelle aurait dépassé
// les points extrêmes et fait clipper la courbe ; une suite de segments droits aurait produit des
// angles à chaque point. Les tangentes sont posées à zéro partout où la pente change de signe,
// ce qui donne un sommet ou un creux lisse au lieu d'un crochet.
//
// LE FORMAT TEXTE EST CANONIQUE ET INDÉPENDANT DE LA LANGUE : « x:y;x:y » avec le point décimal,
// arrondi à quatre décimales. C'est ce texte qui vit dans le réglage caché « Points », de sorte
// qu'il se sauvegarde avec le projet, suive une copie et soit relu tel quel à l'ouverture.

import { CADENCE, type Courbe } from "./courbe";

export interface PointCourbe {
  /** Position sur la durée, de zéro à un. */
  x: number;
  /** Valeur de la courbe à cette position, de zéro à un. */
  y: number;
}

/** Les cinq points de la courbe plate d'origine : deux extrémités et trois points intérieurs. */
export const POINTS_COURBE_LIBRE: readonly PointCourbe[] = [
  { x: 0, y: 0.5 },
  { x: 0.25, y: 0.5 },
  { x: 0.5, y: 0.5 },
  { x: 0.75, y: 0.5 },
  { x: 1, y: 0.5 },
];

/** Arrondit une valeur de coordonnée à la précision écrite dans « Points », et la borne. */
export function arrondirPoint(valeur: number): number {
  return Math.round(Math.min(1, Math.max(0, valeur)) * 10000) / 10000;
}

/** Écrit les points dans leur forme texte canonique. */
export function formaterPoints(points: readonly PointCourbe[]): string {
  return points.map((p) => `${arrondirPoint(p.x)}:${arrondirPoint(p.y)}`).join(";");
}

/** Le texte de la courbe plate de départ, écrit par `formaterPoints`. */
export const TEXTE_POINTS_PAR_DEFAUT = formaterPoints(POINTS_COURBE_LIBRE);

const pointsParDefaut = (): PointCourbe[] => POINTS_COURBE_LIBRE.map((p) => ({ ...p }));

/**
 * Range les points dans l'ordre, les borne et complète les extrémités.
 *
 * Un texte abîmé ou qui porte moins de deux abscisses distinctes retombe sur la courbe plate :
 * une courbe libre illisible ne doit pas faire lever le composant qui la lit.
 */
function normaliserPoints(points: readonly PointCourbe[]): PointCourbe[] {
  const propres = points
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({ x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) }))
    .sort((a, b) => a.x - b.x);
  const uniques: PointCourbe[] = [];
  for (const p of propres) {
    if (uniques.length && Math.abs(p.x - uniques[uniques.length - 1].x) < 1e-6) continue;
    uniques.push(p);
  }
  if (uniques.length < 2) return pointsParDefaut();
  if (uniques[0].x > 0) uniques.unshift({ x: 0, y: uniques[0].y });
  if (uniques[uniques.length - 1].x < 1) uniques.push({ x: 1, y: uniques[uniques.length - 1].y });
  return uniques;
}

/** Lit le texte canonique de « Points ». Un texte vide ou illisible rend la courbe plate. */
export function lirePoints(texte: string): PointCourbe[] {
  const lus: PointCourbe[] = [];
  for (const morceau of texte.split(";")) {
    const parts = morceau.trim().split(":");
    if (parts.length !== 2) continue;
    const x = Number(parts[0]), y = Number(parts[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    lus.push({ x, y });
  }
  return normaliserPoints(lus);
}

interface Hermite { xs: number[]; ys: number[]; ms: number[]; hs: number[] }

/** Tangentes de l'hermite monotone de Fritsch et Carlson pour des points triés. */
function preparerHermite(points: readonly PointCourbe[]): Hermite {
  const n = points.length;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const hs = new Array<number>(n - 1), pentes = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    hs[i] = Math.max(1e-9, xs[i + 1] - xs[i]);
    pentes[i] = (ys[i + 1] - ys[i]) / hs[i];
  }
  const ms = new Array<number>(n);
  ms[0] = pentes[0];
  ms[n - 1] = pentes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    const avant = pentes[i - 1], apres = pentes[i];
    if (avant === 0 || apres === 0 || avant * apres <= 0) { ms[i] = 0; continue; }
    const w1 = 2 * hs[i] + hs[i - 1];
    const w2 = hs[i] + 2 * hs[i - 1];
    ms[i] = (w1 + w2) / (w1 / avant + w2 / apres);
  }
  return { xs, ys, ms, hs };
}

function evaluerAvec(h: Hermite, u: number): number {
  const n = h.xs.length;
  if (u <= h.xs[0]) return h.ys[0];
  if (u >= h.xs[n - 1]) return h.ys[n - 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (h.xs[mid] <= u) lo = mid; else hi = mid;
  }
  const t = (u - h.xs[lo]) / h.hs[lo];
  const t2 = t * t, t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
  const y = h00 * h.ys[lo] + h10 * h.hs[lo] * h.ms[lo]
    + h01 * h.ys[hi] + h11 * h.hs[lo] * h.ms[hi];
  return Math.min(1, Math.max(0, y));
}

/** Valeur de la courbe libre à la position `u`, de zéro à un. */
export function evaluerCourbeLibre(points: readonly PointCourbe[], u: number): number {
  const propres = normaliserPoints(points);
  return evaluerAvec(preparerHermite(propres), Math.min(1, Math.max(0, u)));
}

/** La courbe libre tracée sur `dureeSec`, à la cadence demandée. */
export function courbeLibre(
  points: readonly PointCourbe[], dureeSec: number, cadence = CADENCE,
): Courbe {
  const propres = normaliserPoints(points);
  const h = preparerHermite(propres);
  const n = Math.max(1, Math.round(dureeSec * cadence));
  const valeurs = new Float32Array(n);
  for (let i = 0; i < n; i++) valeurs[i] = evaluerAvec(h, n > 1 ? i / (n - 1) : 0);
  return { valeurs, cadence };
}
