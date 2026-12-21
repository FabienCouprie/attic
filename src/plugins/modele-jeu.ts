// plugins/modele-jeu.ts — Le jeu d'une pièce composée, mis en nombres pour sa vue et pour son rapport.
//
// EN MILLISECONDES, et non en pas de grille : une avance de dix millisecondes s'entend ou non selon l'oreille,
// un quart de pas ne dit rien à personne. La pièce a un seul tempo, et la conversion est donc la même partout.

import { nomDInstrument, type Langue } from "../audio/apprentissage/etiquettes";
import { NUANCES, PAS_PAR_NOIRE, pasDeLaMesure, type NoteSurGrille, type PieceSurGrille } from "../audio/apprentissage/grille";
import type { Jeu, Loi } from "../audio/apprentissage/jeu";
import { dire, nombre } from "./corpus-recu";
import type { AffichageDuJeu } from "./formes-des-canaux";

/** Les notes montrées par instrument : au-delà, elles se toucheraient. */
const NOTES_MONTREES = 300;

const jeuDe = (n: NoteSurGrille): Jeu => n.jeu ?? { force: (n.nuance + 0.5) * (128 / NUANCES), retard: 0 };

/** Ce que « Composer avec un modèle » montre : par instrument, chaque note, la loi que le modèle en a donnée, et ce qui a été tiré. */
export function montrerLeJeu(g: PieceSurGrille, l: Langue): AffichageDuJeu {
  const pas = pasDeLaMesure(g.mesure) ?? 48, ms = 60000 / g.tempo / PAS_PAR_NOIRE, parVoix = new Map<number, AffichageDuJeu["voix"][number]["notes"]>();
  g.barres.forEach((barre, m) => barre.forEach((n) => {
    const { force, retard } = jeuDe(n), lois = n.jeu?.lois, loi = (x: Loi, k: number) => [x.moyenne * k, x.ecart * k] as [number, number];
    const siennes = parVoix.get(n.inst) ?? [];
    parVoix.set(n.inst, siennes);
    siennes.push({ t: ((m * pas + n.pos) * ms) / 1000, force, retard: retard * ms, ...(lois ? { lois: { force: loi(lois.force, 1), retard: loi(lois.retard, ms) } } : {}) });
  }));
  // L'instrument qui a le plus de notes d'abord : c'est là que le jeu se voit le mieux.
  const voix = [...parVoix].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]).map(([inst, notes]) => ({ nom: nomDInstrument(inst, l), notes }));
  return { voix: voix.map((v) => ({ ...v, notes: v.notes.slice(0, NOTES_MONTREES) })) };
}

/** Le jeu d'une pièce en une ligne : de quelle force à quelle force, et de combien en avance ou en retard. */
export function direLeJeu(g: PieceSurGrille): string {
  const jeux = g.barres.flat().map(jeuDe), ms = 60000 / g.tempo / PAS_PAR_NOIRE, bornes = (l: number[]) => [l.reduce((a, b) => Math.min(a, b), Infinity), l.reduce((a, b) => Math.max(a, b), -Infinity)];
  const [bas, haut] = bornes(jeux.map((j) => j.force)), [avance, retard] = bornes(jeux.map((j) => j.retard * ms)), signe = (x: number) => (Math.round(x) > 0 ? `+${Math.round(x)}` : String(Math.round(x)));
  return dire(`jeu : force de ${Math.round(bas)} à ${Math.round(haut)}, placement de ${signe(avance)} à ${signe(retard)} ms`, `playing: velocity from ${Math.round(bas)} to ${Math.round(haut)}, placement from ${signe(avance)} to ${signe(retard)} ms`);
}

/** Un retard en pas de grille, dit en pour cent de noire. */
export const enPourCent = (pas: number): string => nombre((pas * 100) / PAS_PAR_NOIRE, 1);

/** Un corpus dont toutes les notes tombent sur la grille : il n'y a pas de placement à y apprendre. */
export const surLaGrille = (variation: Jeu): boolean => variation.retard < 0.005;

/** Ce qu'un transformeur probabiliste prévoit du jeu, à côté de ce que le corpus en fait varier. */
export function precisionDuJeu(prevu: Jeu, variation: Jeu): string {
  const force = `± ${Math.round(prevu.force)}`, du = `± ${Math.round(variation.force)}`;
  return dire(
    `jeu prévu à la validation : force à ${force} sur 127, quand le corpus varie de ${du}`
      + (surLaGrille(variation) ? " · les notes du corpus tombent toutes sur la grille, le modèle jouera de même" : ` ; placement à ± ${enPourCent(prevu.retard)} % de noire, quand il varie de ± ${enPourCent(variation.retard)}`),
    `playing predicted on validation: velocity within ${force} out of 127, while the corpus varies by ${du}`
      + (surLaGrille(variation) ? " · every note of the corpus falls on the grid, the model will play likewise" : `; placement within ± ${enPourCent(prevu.retard)} % of a quarter note, while it varies by ± ${enPourCent(variation.retard)}`));
}
