// electron/grands-tableaux.cjs — Un gros résultat passe d'un processus à l'autre tableau par tableau.
//
// RECOPIER UN MESSAGE TIENT LE FIL QUI LE REÇOIT, et ici ce fil est celui de la fenêtre. Les six pistes que
// Demucs rend pour quatre minutes de son pèsent 508 Mo : reçues d'un bloc, elles la bloquaient une seconde
// (mesuré le 2026-12-19), et dix minutes de son, plus de deux. Un message par tableau rend la main entre deux.
"use strict";

/** Au-dessous, un tableau reste dans son message : le recopier ne se voit pas. */
const GRAND = 4 * 2 ** 20;

/**
 * La valeur sans ses grands tableaux, que `envoyer` reçoit un par un et dont il reste le rang.
 *
 * @param {any} valeur  des objets simples, des listes et des tableaux typés.
 * @param {(tableau: ArrayBufferView) => void} envoyer
 * @returns {any}
 */
function detacher(valeur, envoyer) {
  let rang = 0;
  /** @type {(v: any) => any} */
  const voir = (v) => {
    if (!v || typeof v !== "object") return v;
    if (ArrayBuffer.isView(v)) {
      if (v.byteLength < GRAND) return v;
      envoyer(v);
      return { grandTableau: rang++ };
    }
    if (Array.isArray(v)) return v.map(voir);
    return Object.fromEntries(Object.entries(v).map(([cle, x]) => [cle, voir(x)]));
  };
  return voir(valeur);
}

/**
 * La valeur d'origine, ses grands tableaux remis à leur place.
 *
 * @param {any} valeur  ce que `detacher` a rendu.
 * @param {readonly ArrayBufferView[]} tableaux  ce qu'il a envoyé, dans l'ordre.
 * @returns {any}
 */
function rattacher(valeur, tableaux) {
  if (!valeur || typeof valeur !== "object" || ArrayBuffer.isView(valeur)) return valeur;
  if (Array.isArray(valeur)) return valeur.map((v) => rattacher(v, tableaux));
  if (valeur.grandTableau !== undefined) return tableaux[valeur.grandTableau];
  return Object.fromEntries(Object.entries(valeur).map(([cle, v]) => [cle, rattacher(v, tableaux)]));
}

module.exports = { detacher, rattacher, GRAND };
