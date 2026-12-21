// audio/midi-pitch-bend.ts — L'écart de hauteur qu'un fichier MIDI porte par le pitch bend.
//
// POURQUOI CE MODULE EXISTE. Le numéro de note d'un fichier MIDI est un entier : une hauteur qui tombe
// entre deux demi-tons ne s'y écrit que par la molette de hauteur de son canal, le pitch bend. La
// lecture l'ignorait, et aucun module n'en écrivait. Décision de Fabien du 2026-12-05 : une
// transposition de 2,38 demi-tons doit arriver au son par le câble MIDI comme par les deux autres.
// La lecture prend donc l'écart du canal au départ de chaque note.
//
// LE CODAGE. Un bend va de −8192 à +8191, zéro au centre, et `midi-file` le rend signé. Il vaut
// `valeur / 8192 × étendue` demi-tons, comme le calcule FluidSynth : son modulateur de molette est
// bipolaire linéaire sur ce même rapport. L'étendue est de deux demi-tons tant que le fichier ne la
// règle pas par le RPN 0 : CC 101 = 0 et CC 100 = 0 choisissent le paramètre, puis CC 6 donne les
// demi-tons et CC 38 les cents. Choisir un NRPN (CC 99 ou 98) détourne l'entrée de données du RPN, et
// la remise à zéro des contrôleurs (CC 121) recentre la molette sans toucher à l'étendue.
//
// L'ÉTENDUE EN VIGUEUR S'APPLIQUE AU BEND EN VIGUEUR, même réglée après lui : c'est leur produit que le
// synthétiseur applique à chaque instant, et non la valeur figée au moment du bend.
//
// UN BEND QUI BOUGE PENDANT LA NOTE EST SUIVI depuis le 2026-12-20, décision de Fabien : la note porte
// l'écart de son départ (`Note.ecart`) et la courbe des changements qui suivent (`Note.molette`,
// `moletteDeNote`). Jusque-là, la hauteur de l'attaque tenait toute la note : relevé le 2026-12-20 sur
// un fichier sur vingt du Lakh (8 847 fichiers, 34,7 millions de notes), 0,676 % des notes entendaient
// la molette bouger pendant leur tenue, de 103 cents en médiane, et 0,942 % dans la demi-seconde qui
// suit leur fin.

import type { ChangementEcart } from "./note";

/**
 * Ce que la courbe d'une note garde après sa fin, en secondes : la molette agit sur la queue de
 * relâchement, et un synthétiseur la fait entendre (FluidSynth). Une seconde, décision de Fabien du
 * 2026-12-20 ; au-delà, la queue garde le dernier écart.
 */
export const RELACHEMENT_SUIVI = 1;

/** L'étendue de la molette, en demi-tons, tant que le fichier ne la règle pas : celle du General MIDI. */
export const ETENDUE_PAR_DEFAUT = 2;

/** L'écart, en demi-tons, que vaut une valeur de bend signée sous une étendue donnée. */
export function ecartDuBend(valeur: number, etendue: number): number {
  return (valeur / 8192) * etendue;
}

/** Un événement qui règle la hauteur d'un canal : un bend quand `controleur` est absent, sinon un CC. */
export interface ReglageHauteur {
  tick: number;
  canal: number;
  controleur?: number;
  valeur: number;
}

/** Les contrôleurs qui comptent pour l'écart : le choix du paramètre, l'entrée de données, la remise à zéro. */
export const CONTROLEURS_DE_HAUTEUR: ReadonlySet<number> = new Set([6, 38, 98, 99, 100, 101, 121]);

/** Un changement d'écart, à son tick. */
export interface EcartAuTick {
  tick: number;
  ecart: number;
}

/**
 * Par canal, l'écart en vigueur à partir de chaque tick où il change, dans l'ordre du temps.
 *
 * Les réglages sont triés par tick, et le tri est stable : deux réglages du même tick gardent l'ordre
 * dans lequel on les a donnés, qui est celui des pistes puis des événements. Un canal dont l'écart ne
 * quitte jamais zéro n'a pas d'entrée.
 */
export function ecartsParCanal(reglages: readonly ReglageHauteur[]): Map<number, EcartAuTick[]> {
  const etats = new Map<number, { bend: number; demiTons: number; cents: number; rpnMsb: number; rpnLsb: number }>();
  const ecarts = new Map<number, EcartAuTick[]>();
  for (const r of [...reglages].sort((a, b) => a.tick - b.tick)) {
    let e = etats.get(r.canal);
    if (!e) {
      e = { bend: 0, demiTons: ETENDUE_PAR_DEFAUT, cents: 0, rpnMsb: 127, rpnLsb: 127 };
      etats.set(r.canal, e);
    }
    const rpnZero = e.rpnMsb === 0 && e.rpnLsb === 0;
    if (r.controleur === undefined) e.bend = r.valeur;
    else if (r.controleur === 101) e.rpnMsb = r.valeur;
    else if (r.controleur === 100) e.rpnLsb = r.valeur;
    else if (r.controleur === 99 || r.controleur === 98) { e.rpnMsb = 127; e.rpnLsb = 127; }
    else if (r.controleur === 6) { if (rpnZero) e.demiTons = r.valeur; }
    else if (r.controleur === 38) { if (rpnZero) e.cents = r.valeur; }
    else if (r.controleur === 121) { e.bend = 0; e.rpnMsb = 127; e.rpnLsb = 127; }
    const ecart = ecartDuBend(e.bend, e.demiTons + e.cents / 100);
    const liste = ecarts.get(r.canal) ?? [];
    if ((liste.at(-1)?.ecart ?? 0) !== ecart) liste.push({ tick: r.tick, ecart });
    if (liste.length > 0) ecarts.set(r.canal, liste);
  }
  return ecarts;
}

/**
 * L'écart en vigueur à un tick : le dernier changement à ce tick ou avant.
 *
 * UN BEND DU MÊME TICK QUE LA NOTE S'APPLIQUE À ELLE, qu'il vienne avant ou après elle dans le
 * fichier : la molette agit sur les notes qui sonnent, et une note ne se fait pas entendre avant que
 * son tick soit passé. C'est ce que fait un lecteur, et c'est là qu'un écrivain pose le bend d'une note.
 */
export function ecartAuTick(liste: readonly EcartAuTick[] | undefined, tick: number): number {
  if (!liste || liste.length === 0 || liste[0].tick > tick) return 0;
  let bas = 0, haut = liste.length - 1;
  while (bas < haut) {
    const milieu = (bas + haut + 1) >> 1;
    if (liste[milieu].tick <= tick) bas = milieu; else haut = milieu - 1;
  }
  return liste[bas].ecart;
}

/**
 * La molette d'une note : les changements de l'écart de son canal après son attaque, jusqu'à
 * `RELACHEMENT_SUIVI` après sa fin, en secondes depuis l'attaque. Rien quand l'écart n'y bouge pas.
 *
 * DEUX CHANGEMENTS DU MÊME TICK N'EN FONT QU'UN, le dernier : c'est lui qui tient quand le tick est
 * passé. Un changement qui rend l'écart déjà en vigueur ne s'écrit pas.
 */
export function moletteDeNote(
  liste: readonly EcartAuTick[] | undefined, tickDebut: number, tickFin: number, enSecondes: (tick: number) => number,
): ChangementEcart[] | undefined {
  if (!liste || liste.length === 0 || liste[liste.length - 1].tick <= tickDebut) return undefined;
  // Le premier changement après l'attaque, par dichotomie.
  let bas = 0, haut = liste.length;
  while (bas < haut) {
    const milieu = (bas + haut) >> 1;
    if (liste[milieu].tick <= tickDebut) bas = milieu + 1; else haut = milieu;
  }
  const debut = enSecondes(tickDebut), borne = enSecondes(tickFin) + RELACHEMENT_SUIVI;
  const points: { tick: number; instant: number; ecart: number }[] = [];
  for (let k = bas; k < liste.length; k++) {
    const c = liste[k], instant = enSecondes(c.tick);
    if (instant > borne) break;
    if (points.at(-1)?.tick === c.tick) points[points.length - 1].ecart = c.ecart;
    else points.push({ tick: c.tick, instant: instant - debut, ecart: c.ecart });
  }
  const molette: ChangementEcart[] = [];
  let courant = ecartAuTick(liste, tickDebut);
  for (const p of points) {
    if (p.ecart === courant) continue;
    molette.push({ instant: p.instant, ecart: p.ecart });
    courant = p.ecart;
  }
  return molette.length > 0 ? molette : undefined;
}
