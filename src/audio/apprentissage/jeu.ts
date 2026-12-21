// audio/apprentissage/jeu.ts — Le jeu d'une note : sa force exacte, et son avance ou son retard sur la grille.
//
// CE QUE LA GRILLE ARRONDIT. Une note posée sur la grille tombe pile sur un pas, à l'une des huit nuances.
// Un musicien ne joue pas ainsi. Le transformeur probabiliste, demandé par Fabien le 2026-12-21, apprend
// cette part-là par une LOI NORMALE : pour chaque note il rend une moyenne et un écart, et l'on tire dedans.
//
// LES NOTES, ELLES, GARDENT LEUR LISTE DE CHANCES. Mesuré le même jour : une loi normale sur la hauteur, à qui
// hésite entre do et sol, propose mi ; 28 % de ses tirages tombaient sur une note que le modèle tenait pour
// presque impossible, contre 3 % avec la liste. Une force ou un retard n'a qu'une bosse, et s'y prête.
//
// LE MODÈLE COMPTE EN UNITÉS RÉDUITES, voisines de un : la force depuis 64 par tranches de 32, le retard en
// demi-pas de grille.

/** La force d'une note, de 1 à 127, et son retard en pas de grille : négatif, elle est en avance. */
export interface Jeu { force: number; retard: number }
/** Une loi normale. */
export interface Loi { moyenne: number; ecart: number }
/** Un jeu, et les deux lois dont il est tiré quand un modèle l'a composé. */
export interface JeuDeNote extends Jeu { lois?: { force: Loi; retard: Loi } }

/** Ce que le modèle rend pour une note : la moyenne de la force, son écart brut, puis de même le retard. */
export const SORTIES_DU_JEU = 4;
/** La valeur d'une place qui ne finit pas une note, dans les tableaux que la carte reçoit. */
export const SANS_JEU = 1e9;
/**
 * Le plus petit écart appris, en unités réduites : deux points de force sur 127, un quarantième de pas.
 * Sans lui, la loi d'un corpus joué à force égale se resserrerait sans fin.
 */
export const PLANCHERS = [1 / 16, 0.05] as const;
/**
 * Ce que pèse le jeu d'une note dans ce que le modèle corrige, quand un signe vaut un. La perte affichée le compte entier.
 *
 * À POIDS ÉGAL, LE JEU ÉTOUFFAIT LES NOTES : la force et le retard d'un musicien gardent toujours une part de surprise, et
 * le modèle s'y usait. Mesuré le 2026-12-21 sur 1 174 vrais MIDI, à durée égale : 7,49 de surprise par note à poids
 * égal, 6,53 à ce poids-ci, et 6,94 pour un transformeur simple. Le jeu lui-même n'y perd que 7 %.
 */
export const POIDS_DU_JEU = 0.25;
/** Au-delà de tant d'écarts, une surprise compte par sa taille et non par son carré : une note folle ne renverse pas le modèle. */
export const COUDE = 4;

export const reduire = (j: Jeu): [number, number] => [(j.force - 64) / 32, j.retard * 2];
const borner = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const agrandir = (force: number, retard: number): Jeu =>
  ({ force: Math.round(borner(force * 32 + 64, 1, 127)), retard: borner(retard / 2, -0.5, 0.5) });

const ecartDe = (brut: number, k: 0 | 1) => PLANCHERS[k] + Math.exp(borner(brut, -20, 3));

/** De combien le modèle s'étonne de la force et du retard d'une note : zéro au mieux. Le même calcul que `loiNormale` de `nuanceurs.ts`. */
export function surpriseDuJeu(sortie: ArrayLike<number>, force: number, retard: number): [number, number] {
  const de = (k: 0 | 1, y: number) => {
    const s = ecartDe(sortie[2 * k + 1], k), r = Math.abs(y - sortie[2 * k]) / s;
    return Math.log(s / PLANCHERS[k]) + (r > COUDE ? COUDE * (r - COUDE / 2) : (r * r) / 2);
  };
  return [de(0, force), de(1, retard)];
}

/** Une surprise moyenne, dite par l'écart de la loi normale qui en donnerait autant : la force sur 127, le retard en pas. */
export const ecartsEquivalents = ([force, retard]: readonly [number, number]): Jeu => {
  const e = (p: number, k: 0 | 1) => PLANCHERS[k] * Math.max(1, Math.exp(p - 0.5));
  return { force: e(force, 0) * 32, retard: e(retard, 1) / 2 };
};

/** Une loi normale centrée, d'écart un, tirée par Box et Muller. */
export const normale = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/**
 * Tire le jeu d'une note. `largeur` multiplie les deux écarts : à zéro, chaque note a sa moyenne.
 *
 * LE PLANCHER S'EFFACE : un écart appris au plancher se tire à zéro, et un corpus joué sans écart se rend sans
 * écart. Il ne s'efface que là. Retranché en carrés, il rognait partout : sur le corpus d'exercice joué à la
 * main, un placement appris à 0,050 pas se tirait à 0,043. À la puissance quatre, le double du plancher perd 3 %.
 */
export function tirerLeJeu(sortie: ArrayLike<number>, largeur: number, r: () => number): JeuDeNote {
  const ecart = (k: 0 | 1) => { const s = ecartDe(sortie[2 * k + 1], k); return largeur * s * Math.sqrt(1 - (PLANCHERS[k] / s) ** 4); };
  const [ef, er] = [ecart(0), ecart(1)];
  return {
    ...agrandir(sortie[0] + ef * normale(r), sortie[2] + er * normale(r)),
    lois: { force: { moyenne: sortie[0] * 32 + 64, ecart: ef * 32 }, retard: { moyenne: sortie[2] / 2, ecart: er / 2 } },
  };
}

/** L'écart type de la force et du retard de toutes ces notes : ce dont le jeu d'un corpus varie. */
export function variationDuJeu(notes: Iterable<{ jeu?: Jeu }>): Jeu {
  let n = 0;
  const s = { force: [0, 0], retard: [0, 0] };
  for (const { jeu } of notes) {
    if (!jeu) continue;
    n++;
    for (const k of ["force", "retard"] as const) { s[k][0] += jeu[k]; s[k][1] += jeu[k] ** 2; }
  }
  const e = ([a, b]: number[]) => (n ? Math.sqrt(Math.max(0, b / n - (a / n) ** 2)) : 0);
  return { force: e(s.force), retard: e(s.retard) };
}
