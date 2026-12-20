// audio/enveloppe-de-note.ts — L'enveloppe d'une note de la synthèse locale, quelle que soit sa durée.
//
// POURQUOI CE MODULE EXISTE. « Billard sonore » faisait entendre un clic à chaque choc de deux billes
// (Fabien, 2026-12-20). Ses notes durent 120 ms et le timbre sinus met 150 ms à s'éteindre : le
// relâchement aurait dû commencer avant la note. La formule gardait le plein niveau jusqu'à la fin de
// la décroissance, puis rejoignait d'un coup la pente qu'elle aurait dû suivre, et le son tombait de
// 0,252 à 0,082 en un échantillon, à 70 ms. Toute note plus courte que attaque + décroissance +
// relâchement le faisait : sous 220 ms au sinus, 270 à la douce, 125 à la brillante et au réglage
// d'origine, 91 à la percutante, 105 dans les réservoirs.
//
// LA FORMULE VIVAIT EN QUATRE EXEMPLAIRES, les séquences, les fichiers MIDI et les deux réservoirs. Il
// n'y en a plus qu'un : corrigée dans un seul, la même mélodie aurait claqué par « Point d'écoute MIDI »
// et non par « Point d'écoute séquence ».

/** Attaque, décroissance et relâchement en secondes, et le niveau tenu, de 0 à 1. */
export interface Adsr {
  a: number;
  d: number;
  sVal: number;
  r: number;
}

/**
 * Le niveau d'une note de `duree` secondes, à chaque instant compté depuis son début.
 *
 * UNE NOTE QUI CONTIENT SON ENVELOPPE NE CHANGE PAS : attaque, décroissance, tenue, relâchement, au bit
 * près de ce qui était calculé avant.
 *
 * UNE NOTE PLUS COURTE S'ÉTEINT DEPUIS LE NIVEAU OÙ ELLE EST. Le relâchement part à `duree - r` quand cet
 * instant existe, et sinon dès la fin de l'attaque ; il rejoint zéro à la fin de la note. Une note plus
 * courte que deux attaques monte à la même pente sur sa première moitié et redescend sur la seconde :
 * elle est moins forte, et elle ne claque pas.
 */
export function enveloppeDeNote(duree: number, { a, d, sVal, r }: Adsr): (t: number) => number {
  const tenue = (t: number) => {
    if (t < a) return t / a;
    if (t < a + d) return 1 - (1 - sVal) * ((t - a) / d);
    return sVal;
  };
  if (duree >= a + d + r) {
    return (t) => (t < duree - r || t < a + d ? tenue(t) : sVal * Math.max(0, 1 - (t - (duree - r)) / r));
  }
  const depart = Math.max(duree - r, Math.min(a, duree / 2));
  const niveau = tenue(depart);
  return (t) => (t < depart ? tenue(t) : niveau * Math.max(0, (duree - t) / (duree - depart)));
}
