// audio/apprentissage/suites.ts — Du corpus aux lots de signes qu'un pas d'apprentissage reçoit.
//
// UNE PIÈCE SE COUPE EN EXTRAITS quand elle dépasse ce que le modèle voit, toujours entre deux mesures.
// Chaque extrait porte la demande et la fiche de sa pièce, puis un signe qui dit « ceci est une suite » :
// le modèle apprend à reprendre une pièce en son milieu, et sait donc composer plus long que sa vue.
//
// LA DEMANDE CHANGE À CHAQUE LECTURE : une des phrases de la pièce, ou, une fois sur quatre, quelques-unes
// de ses étiquettes dans le désordre. Un quart des étiquettes y est tu, au hasard : le modèle apprend à
// choisir seul ce qu'on ne lui dit pas. Trois mots sur cent deviennent un mot inconnu, pour qu'un mot
// qu'il n'a jamais vu ne le déroute pas.
//
// LA FICHE PÈSE PLUS QUE LES NOTES. Chaque étiquette est dite une fois par pièce, au milieu de centaines
// de notes : à poids égal, le modèle la négligeait (essai du 2026-12-21, 10 % des demandes tenues ; à
// trente fois, 95 %).

import { creerAleatoire } from "../../core/hasard";
import type { PieceDuCorpus } from "../corpus";
import { phraseDesEtiquettes } from "./etiquettes";
import { poserSurGrille } from "./grille";
import { SANS_JEU } from "./jeu";
import { FIN, INCONNU, SANS_VALEUR, SUITE, type Codeur, type PieceAEcrire } from "./vocabulaire";

/** Une cible muette : la place ne compte pas dans la perte. */
export const MUETTE = 0xffffffff;
/** La place gardée à la demande, au plus, dans un extrait. */
export const DEMANDE_AU_PLUS = 40;
const PART_DES_ETIQUETTES = 0.25, PART_TUE = 0.25, PART_INCONNUE = 0.03;

/** Une pièce en numéros, avec de quoi formuler sa demande. */
export interface PieceEnSignes {
  tete: number[];
  barres: number[][];
  phrases: string[];
  etiquettes: Record<string, string>;
  perdus: number;
  /** Le jeu des notes de chaque mesure, pour un transformeur probabiliste : voir `Codeur.piece`. */
  jeux?: number[][];
}

/** Ce qu'un pas reçoit : les jetons lus, pour chacun celui qui suit, et le jeu des notes finies. */
export interface Lot { jetons: Uint32Array; cibles: Uint32Array; jeux?: Float32Array; /** De quoi tirer l'idée de chaque extrait. */ graine: number }

/** Un extrait : les mesures `debut` à `fin` (exclue) d'une pièce. */
export interface Extrait { piece: number; debut: number; fin: number }

export const aEcrire = (p: PieceDuCorpus): PieceAEcrire => ({ etiquettes: p.etiquettes ?? {}, grille: poserSurGrille(p) });

export function enSignes(co: Codeur, p: PieceDuCorpus, ecrite: PieceAEcrire = aEcrire(p)): PieceEnSignes {
  return { ...co.piece(ecrite), phrases: (p.phrases ?? []).filter((x) => x.trim()), etiquettes: ecrite.etiquettes };
}

/** Découpe chaque pièce en extraits qui tiennent dans `place` signes, la demande comprise. */
export function decouper(pieces: readonly PieceEnSignes[], place: number): Extrait[] {
  return pieces.flatMap((p, piece) => {
    const extraits: Extrait[] = [];
    const reste = Math.max(16, place - DEMANDE_AU_PLUS - p.tete.length - 3);
    for (let debut = 0; debut < p.barres.length;) {
      let fin = debut, n = 0;
      while (fin < p.barres.length && (fin === debut || n + p.barres[fin].length <= reste)) n += p.barres[fin++].length;
      extraits.push({ piece, debut, fin });
      debut = fin;
    }
    return extraits;
  });
}

/** Le plus grand nombre de signes qu'un extrait peut demander, demande la plus longue comprise. */
export function longueurDesExtraits(pieces: readonly PieceEnSignes[], extraits: readonly Extrait[], co: Codeur): number {
  let plus = 0;
  const demandes = pieces.map((p) => Math.min(DEMANDE_AU_PLUS, Math.max(
    co.demande(phraseDesEtiquettes(p.etiquettes)).length, ...p.phrases.map((x) => co.demande(x).length))));
  for (const e of extraits) {
    const p = pieces[e.piece];
    let n = demandes[e.piece] + p.tete.length + 2;
    for (let b = e.debut; b < e.fin; b++) n += p.barres[b].length;
    plus = Math.max(plus, n);
  }
  return plus;
}

/** La demande d'une lecture. Sans `r`, la plus complète : la première phrase, ou toutes les étiquettes. */
export function formuler(p: Pick<PieceEnSignes, "phrases" | "etiquettes">, r?: () => number): string {
  if (!r) return p.phrases[0] ?? phraseDesEtiquettes(p.etiquettes);
  if (p.phrases.length > 0 && r() >= PART_DES_ETIQUETTES) return p.phrases[Math.floor(r() * p.phrases.length)];
  const cles = Object.keys(p.etiquettes).filter(() => r() >= PART_TUE);
  for (let i = cles.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cles[i], cles[j]] = [cles[j], cles[i]]; }
  return phraseDesEtiquettes(p.etiquettes, cles);
}

/** Un extrait en une suite de signes, le rang du premier que le modèle doit prédire, et le jeu de chaque note : deux nombres par signe. */
export function ecrireExtrait(co: Codeur, p: PieceEnSignes, e: Extrait, r?: () => number): { suite: number[]; des: number; jeux?: Float32Array } {
  const demande = co.demande(formuler(p, r)).slice(-DEMANDE_AU_PLUS)
    .map((s) => (r && co.signes[s].famille === "mot" && r() < PART_INCONNUE ? INCONNU : s));
  const suite = [...demande, ...p.tete, ...(e.debut > 0 ? [SUITE] : [])];
  for (let b = e.debut; b < e.fin; b++) suite.push(...p.barres[b]);
  if (e.fin === p.barres.length) suite.push(FIN);
  if (!p.jeux) return { suite, des: demande.length };
  const paires = p.jeux.slice(e.debut, e.fin).flat(), jeux = new Float32Array(2 * suite.length).fill(SANS_JEU);
  let k = 0;
  suite.forEach((s, i) => { if (co.finitUneNote(s)) { jeux[2 * i] = paires[k++]; jeux[2 * i + 1] = paires[k++]; } });
  return { suite, des: demande.length, jeux };
}

/** Un lot : les jetons lus, et pour chacun celui qui suit, avec son poids dans ses seize bits hauts. */
export function monterLot(
  co: Codeur, pieces: readonly PieceEnSignes[], extraits: readonly Extrait[],
  { rangee, lot, poidsDeLaFiche }: { rangee: number; lot: number; poidsDeLaFiche: number }, r?: () => number,
): Lot {
  const jetons = new Uint32Array(rangee * lot), cibles = new Uint32Array(rangee * lot).fill(MUETTE);
  const jeux = co.voc.jeu ? new Float32Array(2 * rangee * lot).fill(SANS_JEU) : undefined;
  extraits.slice(0, lot).forEach((e, i) => {
    const { suite, des, jeux: siens } = ecrireExtrait(co, pieces[e.piece], e, r), places = Math.min(rangee, suite.length - 1);
    if (jeux && siens) jeux.set(siens.subarray(0, 2 * places), 2 * i * rangee);
    for (let j = 0; j < places; j++) {
      jetons[i * rangee + j] = suite[j];
      const suivant = suite[j + 1], s = co.signes[suivant];
      // LA DEMANDE NE SE PRÉDIT PAS : elle vient de la personne. Ni une étiquette absente, qui n'apprend
      // rien ; ni « ceci est une suite », que la composition pose elle-même.
      if (j + 1 < des || suivant === SUITE || (s.famille === "fiche" && s.valeur === SANS_VALEUR)) continue;
      const deLaFiche = s.famille === "fiche" || s.famille === "TEMPO" || s.famille === "MESURE";
      cibles[i * rangee + j] = suivant + (deLaFiche && poidsDeLaFiche > 1 ? Math.min(65535, Math.round(poidsDeLaFiche)) * 65536 : 0);
    }
  });
  // LE HASARD DE L'IDÉE SE TIRE EN DERNIER : les demandes d'un lot ne dépendent pas de lui.
  return { jetons, cibles, ...(jeux ? { jeux } : {}), graine: r ? Math.floor(r() * 2 ** 32) : 1 };
}

/** L'ordre des extraits d'une passe : tous une fois, mélangés, et toujours de même pour une graine donnée. */
export function ordreDeLaPasse(n: number, graine: number, passe: number): number[] {
  const r = creerAleatoire((graine * 7919 + passe * 104729) >>> 0), ordre = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ordre[i], ordre[j]] = [ordre[j], ordre[i]]; }
  return ordre;
}
