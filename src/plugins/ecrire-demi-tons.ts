// plugins/ecrire-demi-tons.ts — Une transposition écrite dans un message, sans perdre son centième.

/**
 * Une transposition en demi-tons, avec une décimale, ou deux quand le centième compte.
 *
 * LES MESSAGES ÉCRIVAIENT UNE DÉCIMALE, et c'était juste tant que les réglages allaient au demi-ton.
 * Passés au centième le 2026-12-05, 2,38 se serait lu « 2.4 » : le message aurait annoncé une autre
 * hauteur que celle qui sonne. Une valeur au dixième garde son écriture d'avant, « 2.0 » ou « −5.0 »,
 * pour qu'un message déjà relevé ne change pas.
 */
export function ecrireDemiTons(demiTons: number): string {
  const auDixieme = Math.abs(demiTons * 10 - Math.round(demiTons * 10)) < 1e-9;
  return demiTons.toFixed(auDixieme ? 1 : 2);
}

/**
 * Les notes qu'un fichier MIDI fait sonner à une autre hauteur que la leur, dites dans un message ; rien
 * quand il n'y en a pas. Un canal n'a qu'un pitch bend : deux notes qui sonnent ensemble à deux écarts
 * différents ne tiennent pas chacune le sien (`planDeMolette`, décision 7 de Fabien du 2026-12-05).
 */
export function ecrireDeplacees(deplacees: number, en: boolean): string {
  if (deplacees === 0) return "";
  const pluriel = deplacees > 1;
  return en
    ? `${deplacees} ${pluriel ? "notes" : "note"} off pitch in the MIDI, one pitch bend per channel`
    : `${deplacees} ${pluriel ? "notes déplacées" : "note déplacée"} dans le MIDI, un pitch bend par canal`;
}
