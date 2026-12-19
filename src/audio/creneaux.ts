// audio/creneaux.ts — Où se pose, dans la pièce, ce qu'une passe a calculé pour son créneau.
//
// LES TROIS FINS DE BOUCLE PAR CRÉNEAU S'EN SERVENT (2026-12-19). La règle est ici, en secondes, pour
// qu'elles posent la même passe au même endroit. Celle d'une séquence pose par `maquette.ts`, et n'en prend
// que le compte du temps.
//
// DEUX FAÇONS DE COMPTER LE TEMPS ARRIVENT AUX FINS, selon la chaîne :
// • une chaîne qui ne consulte pas sa place, un générateur par exemple, commence à zéro. Son zéro est le
//   début du créneau ;
// • une chaîne qui joue la note que le début publie la trouve à l'instant du créneau dans la pièce : un
//   créneau qui commence à 4 s rend 4 s de silence, puis la musique. Son zéro est le début de la pièce.
// Posée au début du créneau, la seconde arriverait deux fois trop tard. Mesuré le 2026-12-19 sur quatre
// créneaux à 0, 2, 4 et 6 s : les notes sortaient à 0, 4, 8 et 12 s.

import { dureeSequence, type Sequence } from "./sequence";

/** Le zéro de ce que les passes ont rendu : choisi par l'utilisateur, ou reconnu. */
export type DepartDuContenu = "automatique" | "creneau" | "piece";

/**
 * L'écart toléré entre le début d'un créneau et ce qui s'y joue, en secondes : une attaque humanisée ou le
 * pré-écho d'un filtre commence un peu avant l'heure. En deçà, les deux comptes se confondent.
 */
const TOLERANCE = 0.05;

/**
 * Vrai quand les passes comptent depuis le début de la pièce.
 *
 * TOUTES LES PASSES À LA FOIS, et non une par une. Une phrase qui commence par un silence ressemble, sur un
 * créneau, à une phrase déjà à sa place ; sur tous les créneaux ensemble, il faudrait que chacune commence
 * par un silence aussi long que l'instant du sien. `premiers` donne l'instant du premier son de chaque
 * passe, ou `null` quand elle n'en a pas. Un créneau qui commence à zéro ne dit rien, les deux comptes y
 * étant le même.
 */
export function compteDepuisLaPiece(debuts: readonly number[], premiers: readonly (number | null)[]): boolean {
  const parlants = debuts.map((debut, i) => ({ debut, premier: premiers[i] })).filter((p) => p.debut > TOLERANCE && p.premier !== null);
  return parlants.length > 0 && parlants.every((p) => p.premier! >= p.debut - TOLERANCE);
}

/**
 * La même séquence, comptée depuis `origine` : ce qui jouait à cet instant joue à zéro, et le silence d'avant
 * n'est plus de sa durée. Une note partie en avance le reste, et commence donc un peu avant zéro.
 */
export const compterDepuis = (s: Sequence, origine: number): Sequence => ({
  ...s,
  duree: Math.max(0, dureeSequence(s) - origine),
  notes: s.notes.map((n) => ({ ...n, debut: n.debut - origine, fin: n.fin - origine })),
});

/** Une passe posée : l'instant `t` de ce qu'elle a rendu joue à `debut + (t - origine) * facteur`. */
export interface PassePosee {
  debut: number;
  origine: number;
  facteur: number;
}

/**
 * Où poser une passe de `duree` secondes dans le créneau qui commence à `debut` et dure `largeur`.
 *
 * PLIER ÉTIRE OU RESSERRE pour que la passe occupe exactement son créneau. Sa durée se compte depuis son
 * origine : le silence qui la précède, quand elle compte depuis le début de la pièce, n'en est pas.
 */
export function poserLaPasse(
  creneau: { debut: number; largeur: number }, duree: number, o: { depuisLaPiece: boolean; plier: boolean },
): PassePosee {
  const origine = o.depuisLaPiece ? creneau.debut : 0;
  const propre = duree - origine;
  // MOINS D'UN MILLIÈME D'ÉCART N'EST PAS UN PLI : un son se retaille à l'échantillon, et un son étiré pour
  // rien perd plus qu'il ne gagne.
  const plie = o.plier && propre > 0 && creneau.largeur > 0 && Math.abs(creneau.largeur - propre) > 1e-3;
  return { debut: creneau.debut, origine, facteur: plie ? creneau.largeur / propre : 1 };
}
