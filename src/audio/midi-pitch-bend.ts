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
// CE QUI N'EST PAS SUIVI. Un bend qui bouge pendant la note : l'écart d'une note est celui de son
// départ, et une hauteur fixe pendant toute la note est ce que portent les notes du dépôt.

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
