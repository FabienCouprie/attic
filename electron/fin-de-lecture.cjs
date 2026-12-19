// electron/fin-de-lecture.cjs — Jusqu'où un modèle a lu un texte trop long pour lui.
//
// UN ENCODEUR DE TEXTE LIT UN NOMBRE FIXE DE JETONS, et la suite est perdue sans que rien ne le dise.
// « Texte → image » et « Bruitage IA » citent les derniers mots lus dans leur message, pour qu'on voie ce
// qui manque au résultat. Le calcul est le même pour les deux : seule la limite change.
"use strict";

/** Combien de mots, et combien de caractères au plus, citent l'endroit où la lecture s'arrête. */
const MOTS_CITES = 4;
const CARACTERES_CITES = 40;

/**
 * Les derniers mots que le modèle a lus, quand la suite du texte ne tient pas dans sa limite ; `null`
 * quand il l'a lu en entier.
 *
 * LE JUGE EST LE TEXTE PERDU, et non le nombre de jetons : un jeton de fin, ou une espace en bout de
 * texte, peuvent tomber sans qu'aucun mot ne manque. Les mots sont ceux du tokeniseur, qui peut les
 * avoir mis en minuscules.
 *
 * @param {Pick<import("@huggingface/tokenizers").Tokenizer, "decode">} tokenizer
 * @param {number[]} ids  la suite entière, jetons de début et de fin compris s'il y en a.
 * @param {number} limite  combien de ces jetons l'encodeur lit.
 * @returns {string | null}
 */
function finDeLecture(tokenizer, ids, limite) {
  if (ids.length <= limite) return null;
  const texte = (/** @type {number[]} */ jetons) => tokenizer.decode(jetons, { skip_special_tokens: true }).trim();
  if (!texte(ids.slice(limite))) return null;
  // UN CARACTÈRE COUPÉ EN DEUX PAR LA LIMITE se décode en « � » : il n'a pas été lu.
  const mots = texte(ids.slice(0, limite)).replace(/\uFFFD+$/, "").trim().split(/\s+/);
  return [...mots.slice(-MOTS_CITES).join(" ")].slice(-CARACTERES_CITES).join("");
}

module.exports = { finDeLecture };
