// audio/synthe-enveloppes.ts — Les enveloppes et le LFO du synthétiseur soustractif.
//
// DÉCISION 4 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option B ») : deux enveloppes ADSR en secondes,
// l'une pour le volume, l'autre pour la coupure du filtre, et un LFO vers la hauteur ou la coupure.
//
// CE QUE DIT CHAQUE TEMPS, pour qu'il se mesure. L'attaque monte en droite de zéro au sommet en son
// temps. Le déclin et le relâchement descendent en exponentielle, et leur temps est celui qu'ils mettent
// à parcourir 99,9 % de leur chemin, soit 60 dB : c'est la définition du temps de réverbération, et elle
// donne un temps fini à une courbe qui n'arrive jamais. Le relâchement part du niveau où la note se
// lâche, attaque ou déclin interrompus compris.

/** Le logarithme de mille : une exponentielle de constante τ parcourt 99,9 % de son chemin en τ fois lui. */
const LN_MILLE = Math.log(1000);

export interface ReglagesEnveloppe {
  /** En secondes. */
  attaque: number;
  /** En secondes, jusqu'à 60 dB du maintien. */
  declin: number;
  /** De 0 à 1. */
  maintien: number;
  /** En secondes, jusqu'à 60 dB sous le niveau du lâcher. */
  relachement: number;
}

/** La valeur d'une enveloppe, de 0 à 1, à un instant compté depuis le début de la note. */
export function valeurEnveloppe(r: ReglagesEnveloppe, t: number, duree: number): number {
  const avant = (u: number): number => {
    if (u < r.attaque) return u / r.attaque;
    const d = u - r.attaque;
    if (r.declin <= 0) return r.maintien;
    return r.maintien + (1 - r.maintien) * Math.exp((-d * LN_MILLE) / r.declin);
  };
  if (t < 0) return 0;
  if (t < duree) return avant(t);
  const niveau = avant(duree);
  if (r.relachement <= 0) return 0;
  return niveau * Math.exp((-(t - duree) * LN_MILLE) / r.relachement);
}

/** La durée qu'une note sonne après son lâcher : le relâchement, à 60 dB. */
export const traine = (r: ReglagesEnveloppe): number => Math.max(0, r.relachement);

export type OndeLfo = "sine" | "triangle" | "square" | "sawtooth";

/**
 * Le LFO, de −1 à 1, à un instant compté depuis le début du morceau : il tourne librement, et deux
 * notes qui se chevauchent le partagent.
 */
export function valeurLfo(onde: OndeLfo, vitesse: number, t: number): number {
  const ph = vitesse * t - Math.floor(vitesse * t);
  if (onde === "sine") return Math.sin(2 * Math.PI * ph);
  if (onde === "triangle") return ph < 0.25 ? 4 * ph : ph < 0.75 ? 2 - 4 * ph : 4 * ph - 4;
  if (onde === "square") return ph < 0.5 ? 1 : -1;
  return 1 - 2 * ph;
}
