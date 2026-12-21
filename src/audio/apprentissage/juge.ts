// audio/apprentissage/juge.ts — Reconnaître dans les notes une étiquette que rien ne mesure.
//
// LE TEMPO SE LIT, « VALSE » NON : c'est la personne qui l'a dit. Pour savoir si une pièce composée est
// bien une valse, il faut quelqu'un qui en ait entendu. Ce juge apprend, sur le même corpus que le
// modèle, à relier quelques mesures simples (où tombent les attaques, à quelle vitesse, dans quel
// registre) à chaque étiquette libre.
//
// IL EST VOLONTAIREMENT PETIT : une régression, sans couche cachée, apprise en une seconde sur le
// processeur. Et IL DIT CE QU'IL VAUT : sa justesse se mesure sur les vraies pièces de validation, puis
// sur celles du test. Un juge qui se trompe une fois sur trois ne prouve rien, et cela se voit.

import { BATTERIE, pasDeLaMesure, type PieceSurGrille } from "./grille";
import { estMesuree } from "./etiquettes";
import type { Juge } from "./modele-valeur";
import type { PieceAEcrire } from "./vocabulaire";

export type { Juge } from "./modele-valeur";

const CASES = 12, FAMILLES_GM = 16;
/** Au-delà, une étiquette est un nom plus qu'une catégorie : il n'y a rien à reconnaître. */
export const VALEURS_AU_PLUS = 24;
const PIECES_AU_PLUS = 2000, TOURS = 150;

/** Les traits d'une pièce : tous entre zéro et quelques unités, sans rien d'un mot. */
export function traitsDe(p: PieceSurGrille): number[] {
  const pas = pasDeLaMesure(p.mesure) ?? 48, mesures = Math.max(1, p.barres.length);
  const notes = p.barres.flat(), melodiques = notes.filter((n) => n.inst !== BATTERIE);
  const registres = [...new Set(melodiques.map((n) => n.hauteur))].sort((a, b) => a - b);
  const milieu = registres[Math.floor(registres.length / 2)] ?? 60;
  const attaques = Array.from({ length: 3 }, () => new Array<number>(CASES).fill(0));
  const chroma = new Array<number>(12).fill(0), familles = new Array<number>(FAMILLES_GM).fill(0);
  let duree = 0;
  for (const n of notes) {
    const c = Math.min(CASES - 1, Math.floor((n.pos * CASES) / pas));
    attaques[n.inst === BATTERIE ? 2 : n.hauteur < milieu ? 0 : 1][c]++;
    if (n.inst === BATTERIE) continue;
    chroma[n.hauteur % 12] += n.dur;
    familles[Math.floor(n.inst / 8)]++;
    duree += n.dur;
  }
  const m = Math.max(1, melodiques.length), somme = Math.max(1, duree);
  return [
    ...attaques.flat().map((x) => x / mesures),
    ...chroma.map((x) => x / somme), ...familles.map((x) => x / m),
    pas / 48, p.mesure.endsWith("/8") ? 1 : 0, p.tempo / 120, notes.length / mesures / 10, duree / m / 12,
    melodiques.reduce((s, n) => s + n.hauteur, 0) / m / 60, ((registres.at(-1) ?? 0) - (registres[0] ?? 0)) / 24,
    melodiques.reduce((s, n) => s + n.nuance, 0) / m / 8, new Set(notes.map((n) => n.inst)).size / 4,
  ];
}

/** L'avis d'un juge : la valeur qu'il croit entendre. */
export function juger(j: Juge, p: PieceSurGrille): string {
  const x = normaliser(j, traitsDe(p));
  let choix = 0, haut = -Infinity;
  j.poids.forEach((w, i) => {
    let s = w[x.length];
    for (let k = 0; k < x.length; k++) s += w[k] * x[k];
    if (s > haut) { haut = s; choix = i; }
  });
  return j.valeurs[choix];
}

const normaliser = (j: Pick<Juge, "moyennes" | "ecarts">, x: readonly number[]) => x.map((v, k) => (v - j.moyennes[k]) / j.ecarts[k]);

/** Les étiquettes libres d'un corpus qu'un juge peut apprendre : deux valeurs au moins, et peu de rares. */
export function clesJugeables(pieces: readonly PieceAEcrire[]): string[] {
  const comptes = new Map<string, Map<string, number>>();
  for (const p of pieces) for (const [k, v] of Object.entries(p.etiquettes)) {
    if (estMesuree(k)) continue;
    const c = comptes.get(k) ?? new Map<string, number>();
    comptes.set(k, c.set(v, (c.get(v) ?? 0) + 1));
  }
  return [...comptes].filter(([, c]) => c.size >= 2 && c.size <= VALEURS_AU_PLUS && [...c.values()].every((n) => n >= 3)).map(([k]) => k).sort();
}

/** Forme un juge pour une étiquette, par descente sur toutes les pièces à la fois. */
export function formerUnJuge(cle: string, pieces: readonly PieceAEcrire[], validation: readonly PieceAEcrire[]): Juge {
  const toutes = pieces.filter((p) => p.etiquettes[cle]);
  const ecart = Math.max(1, toutes.length / PIECES_AU_PLUS);
  const siennes = Array.from({ length: Math.min(toutes.length, PIECES_AU_PLUS) }, (_, i) => toutes[Math.floor(i * ecart)]);
  const valeurs = [...new Set(siennes.map((p) => p.etiquettes[cle]))].sort();
  const bruts = siennes.map((p) => traitsDe(p.grille)), n = bruts[0].length;
  const moyennes = Array.from({ length: n }, (_, k) => bruts.reduce((s, x) => s + x[k], 0) / bruts.length);
  // Un trait qui ne varie pas n'apprend rien : son écart mis à un le laisse à zéro.
  const ecarts = Array.from({ length: n }, (_, k) => Math.sqrt(bruts.reduce((s, x) => s + (x[k] - moyennes[k]) ** 2, 0) / bruts.length) || 1);
  const xs = bruts.map((x) => [...normaliser({ moyennes, ecarts }, x), 1]), ys = siennes.map((p) => valeurs.indexOf(p.etiquettes[cle]));
  const poids = valeurs.map(() => new Array<number>(n + 1).fill(0)), elan = valeurs.map(() => new Array<number>(n + 1).fill(0));
  for (let t = 0; t < TOURS; t++) {
    const g = valeurs.map(() => new Array<number>(n + 1).fill(0));
    xs.forEach((x, i) => {
      const s = poids.map((w) => w.reduce((a, v, k) => a + v * x[k], 0)), haut = Math.max(...s);
      const e = s.map((v) => Math.exp(v - haut)), total = e.reduce((a, b) => a + b, 0);
      e.forEach((v, c) => { const d = v / total - (c === ys[i] ? 1 : 0); for (let k = 0; k <= n; k++) g[c][k] += d * x[k]; });
    });
    poids.forEach((w, c) => { for (let k = 0; k <= n; k++) { elan[c][k] = 0.9 * elan[c][k] + g[c][k] / xs.length + 1e-3 * w[k]; w[k] -= 0.1 * elan[c][k]; } });
  }
  const arrondi = (l: number[]) => l.map((x) => Math.round(x * 1e5) / 1e5);
  const juge: Juge = { cle, valeurs, moyennes: arrondi(moyennes), ecarts: arrondi(ecarts).map((x) => x || 1), poids: poids.map(arrondi), justesse: null };
  return { ...juge, justesse: justesseDu(juge, validation) };
}

/** La part des pièces dont un juge retrouve l'étiquette, ou `null` si aucune ne la porte. */
export function justesseDu(j: Juge, pieces: readonly PieceAEcrire[]): number | null {
  const siennes = pieces.filter((p) => j.valeurs.includes(p.etiquettes[j.cle] ?? ""));
  return siennes.length ? siennes.filter((p) => juger(j, p.grille) === p.etiquettes[j.cle]).length / siennes.length : null;
}
