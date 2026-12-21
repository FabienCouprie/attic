// audio/apprentissage/idee.ts — L'idée d'une pièce : quelques nombres tirés avant la première note.
//
// CE QU'UN MODÈLE SIMPLE NE FAIT PAS. Il tire chaque signe pour lui-même, sans plan d'ensemble : deux pièces nées
// de la même demande diffèrent note par note, et non par leur caractère. Le transformeur variationnel, demandé par
// Fabien le 2026-12-21, tire d'abord une idée, puis écrit toute la pièce avec elle.
//
// COMMENT IL APPREND CE QU'EST UNE IDÉE. Un second petit réseau lit la pièce entière et la résume en `idee`
// nombres. Chacun est la moyenne d'une loi normale où l'on tire, et le modèle doit réécrire la pièce avec ce tirage.
//
// LES PIÈCES SE RANGENT D'OFFICE LÀ OÙ L'ON TIRERA. D'une pièce à l'autre, chaque nombre est ramené à une moyenne
// de zéro et à une largeur de `LARGEUR_LUE` ; le tirage y ajoute `BRUIT`. Toutes les pièces ensemble font alors la
// loi normale centrée, celle où l'on tire pour composer, et chaque nombre porte un bit, ni plus ni moins.
//
// CHAQUE NOMBRE DIT AUTRE CHOSE QUE LES AUTRES. Ramenés un à un, les seize finissaient par se répéter (0,55 de
// corrélation au carré, mesuré sur 40 pièces) : l'idée ne portait qu'un ou deux bits, et un tirage de seize nombres
// indépendants tombait loin de toute pièce. Ce que les nombres d'avant disaient déjà d'un nombre en est donc ôté.
//
// LA VOIE HABITUELLE A ÉTÉ ESSAYÉE D'ABORD, le 2026-12-21 : des lois libres, tenues près de la loi centrée par un
// prix, faible, ou nul jusqu'à douze nats. Le modèle y rangeait toutes les pièces au même endroit, loin du centre :
// l'idée portait dix-sept bits, les mêmes pour toutes, et une pièce coûtait trois fois plus avec une idée neuve.
//
// L'IDÉE NE REDIT PAS LA FICHE. Laissée libre, elle apprenait d'abord le genre et la batterie, que la fiche dit déjà,
// et une idée tirée au sort les contredisait : 26 demandes sur 40 étaient tenues. Ce que les mots de la demande et de
// la fiche font attendre d'une idée se relève donc au fil des lots, et en est retranché ; il n'en reste que ce que la
// fiche tait. Une idée au hasard dans un extrait sur quatre, essayée avant, apprenait au modèle à ne plus la croire :
// elle ne portait plus que trois bits.
//
// ELLE PENCHE CHAQUE CHOIX. Ajoutée aux signes que le modèle lit, elle se perdait dans ses couches : encore vide, elle
// n'y était que du bruit, et la perte en souffrait ; apprise, elle n'y changeait pas la musique composée. Elle
// s'ajoute donc à la toute fin, là où le modèle choisit le signe suivant, et rend plus probables ceux de sa pièce.
//
// POUR COMPOSER, ELLE EST APPUYÉE (`FORCE_DE_L_IDEE`). Sur de vrais MIDI elle porte dix bits par pièce : vrais, mais
// couverts par le hasard du tirage. À force trois, sur 64 demandes, deux pièces d'une même idée ont plus en commun que
// deux pièces de deux idées, de 3 à 5 points selon la mesure et trois à quatre fois la marge ; à un, rien de tel.
//
// ELLE N'APPUIE QUE SUR CE QUI ÉTAIT DÉJÀ PLAUSIBLE (`appuyer`). Grossie partout, elle peut rendre probables des signes
// que le modèle tenait pour absurdes. Ainsi retenue, elle s'appuie plus fort sans charger la pièce davantage : à force
// six, 11 à 13 points de ressemblance pour 6,5 instruments par mesure ; grossie trois fois partout, 1 à 7 points pour 6,2.
// Cela n'ôte pas les instruments en trop, que les trois transformeurs jouent sur de vrais MIDI (3,4 dans les vraies pièces).
//
// Une idée de 64 nombres moins bruités s'entendait sans être appuyée, mais le modèle en apprenait moins bien.

import { creerAleatoire } from "../../core/hasard";
import { normale } from "./jeu";
import { MUETTE, type Lot } from "./suites";
import { BARRE, SUITE } from "./vocabulaire";

/** Combien de nombres font une idée, et combien de couches la lisent dans la pièce. */
export const NOMBRES_DE_L_IDEE = 16, COUCHES_DE_LECTURE = 2;
/** Ce qu'un nombre de l'idée varie d'une pièce à l'autre, et ce que le tirage y ajoute : à eux deux, une largeur de un. */
export const BRUIT = 0.5, LARGEUR_LUE = Math.sqrt(1 - BRUIT ** 2);
/** Combien l'idée penche les choix pour composer, si l'on ne dit rien : trois fois plus que pour apprendre. */
export const FORCE_DE_L_IDEE = 3;
/** Un signe est plausible quand sa chance vaut au moins cette part de celle du signe le plus probable. */
export const PART_PLAUSIBLE = 0.05;
/** Ce qu'un nombre dit d'avance de la pièce, en nats : un bit, pour ces deux largeurs. */
export const PRIX_D_UN_NOMBRE = -Math.log(BRUIT);
/** La part que chaque lot prend dans l'échelle gardée avec le modèle, une fois passés les premiers. */
export const PART_D_UN_LOT = 0.02;
/** Ce qui s'ajoute à la variation propre de chaque nombre : de quoi rester calculable quand l'un d'eux répète les autres. */
export const RETRAIT = 0.01;

/** Le signe où les notes commencent : la première mesure, ou « ceci est une suite ». */
export const ouvreLesNotes = (signe: number): boolean => signe === BARRE || signe === SUITE;

/**
 * Une idée ramenée à son échelle : de chaque nombre, on ôte sa moyenne d'une pièce à l'autre, puis ce que les nombres
 * d'avant en disaient déjà, et l'on divise par la largeur de ce qui reste. `echelle` porte les moyennes, puis les
 * covariances ; la carte fait le même calcul (`tirerIdee`).
 */
export function aLEchelle(lue: Float32Array, echelle: ArrayLike<number>): Float32Array {
  const n = lue.length, R = new Float64Array(n * n), y = new Float64Array(n);
  for (let j = 0; j < n; j++) for (let k = 0; k <= j; k++) {
    let s = echelle[n + j * n + k] * (j === k ? 1 + RETRAIT : 1);
    for (let p = 0; p < k; p++) s -= R[j * n + p] * R[k * n + p];
    R[j * n + k] = j === k ? Math.sqrt(Math.max(s, 1e-12)) : s / R[k * n + k];
  }
  for (let k = 0; k < n; k++) {
    let s = lue[k] - echelle[k];
    for (let p = 0; p < k; p++) s -= R[k * n + p] * y[p];
    y[k] = s / R[k * n + k];
  }
  return lue.map((_, k) => LARGEUR_LUE * y[k]);
}

/**
 * Appuie l'idée : ajoute `penche` aux notes des signes plausibles, et eux seuls. Ensemble, ils gardent la chance
 * qu'ils avaient ; elle se partage autrement entre eux. Les autres signes gardent la leur.
 */
export function appuyer(notes: Float32Array, penche: Float32Array): void {
  const plus = (l: readonly number[]) => l.reduce((m, v) => Math.max(m, notes[v]), -Infinity);
  const somme = (l: readonly number[]) => { const haut = plus(l); return haut + Math.log(l.reduce((s, v) => s + Math.exp(notes[v] - haut), 0)); };
  const tous = [...notes.keys()], seuil = plus(tous) + Math.log(PART_PLAUSIBLE), plausibles = tous.filter((v) => notes[v] >= seuil), avant = somme(plausibles);
  for (const v of plausibles) notes[v] += penche[v];
  const rendu = avant - somme(plausibles);
  for (const v of plausibles) notes[v] += rendu;
}

/** Une idée tirée autour de celle qui a été lue dans une pièce, comme pendant l'apprentissage. */
export const autourDe = (idee: Float32Array, tirage: ArrayLike<number>): Float32Array => idee.map((x, i) => x + BRUIT * tirage[i]);

/** `n` nombres tirés de la loi normale centrée : une idée neuve, ou le hasard d'un lot. */
export function tirerDesIdees(n: number, graine: number): Float32Array {
  const r = creerAleatoire(graine >>> 0), z = new Float32Array(n);
  for (let i = 0; i < n; i++) z[i] = normale(r);
  return z;
}

/** Ce que la demande et la fiche disent de chaque extrait, un nombre par mot : combien de fois il y paraît, le tout ramené à une longueur de un. */
export function signesDits(jetons: ArrayLike<number>, rangee: number, mots: number): Float32Array {
  const dits = new Float32Array((jetons.length / rangee) * mots);
  for (let b = 0, o = 0; b < jetons.length; b += rangee, o += mots) {
    let fin = b, carre = 0;
    while (fin < b + rangee && !ouvreLesNotes(jetons[fin])) fin++;
    if (fin === b + rangee) continue;
    for (let i = b; i < fin; i++) carre += 2 * dits[o + jetons[i]]++ + 1;
    for (let v = o; v < o + mots; v++) dits[v] /= Math.sqrt(Math.max(1, carre));
  }
  return dits;
}

/** Où l'idée s'ajoute dans un lot, et de quoi faire la moyenne des places où elle se lit, un nombre par place ; et les rangées qui portent un extrait. */
export function placesDesNotes({ jetons, cibles }: Lot, rangee: number): Record<"masque" | "moyenne" | "pleines", Float32Array> {
  const masque = new Float32Array(jetons.length), moyenne = new Float32Array(jetons.length), pleines = new Float32Array(jetons.length / rangee);
  for (let b = 0; b < jetons.length; b += rangee) {
    let debut = b, fin = b + rangee;
    while (debut < fin && !ouvreLesNotes(jetons[debut])) debut++;
    while (fin > debut && cibles[fin - 1] === MUETTE) fin--;
    for (let i = debut; i < fin; i++) { masque[i] = 1; moyenne[i] = 1 / (fin - debut); }
    if (fin > debut) pleines[b / rangee] = 1;
  }
  return { masque, moyenne, pleines };
}
