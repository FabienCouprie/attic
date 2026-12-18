// electron/ecriture-sure.cjs — Écrire un fichier sans laisser à sa place un fichier à moitié écrit.
//
// POURQUOI (D18-A, décision de Fabien du 2026-12-12, sur la mesure du même jour). `fichier:ecrire`
// et `fichier:sauvegarder` écrivaient en place : le fichier était vidé, puis réécrit. Le principal
// abattu pendant l'écriture d'un projet de 20 Mo a laissé 2,5 Mio de JSON coupé, à la place d'un
// projet qui se relisait : ni l'ancien, ni le neuf. Ctrl+S, la sauvegarde automatique et celle de la
// fermeture passent toutes par `fichier:ecrire`.
//
// CE QUI EST FAIT. Le contenu s'écrit d'abord dans un temporaire, à côté de la cible (même volume :
// le renommage ne copie rien). Il est poussé sur le disque (`sync`), puis renommé par-dessus la cible.
// Jusqu'au renommage, la cible garde l'ancien contenu ; après, elle porte le neuf, entier.
//
// LE REPLI, MESURÉ LE MÊME JOUR. Sous Windows, renommer par-dessus un fichier qu'un autre programme
// tient ouvert échoue (EPERM), même quand il partage lecture, écriture et suppression ; l'écriture en
// place, elle, passe tant qu'il partage l'écriture. Un éditeur, un antivirus ou une synchronisation
// qui tient le projet ne doit pas faire échouer la sauvegarde : on écrit alors en place, comme avant.
// UNE ÉCRITURE DU TEMPORAIRE QUI ÉCHOUE NE SE REPLIE PAS : un disque plein viderait aussi la cible, et
// l'ancien fichier, intact, vaut mieux qu'un échec qui l'emporte.
"use strict";
const fs = require("fs");

/** Ce qu'un renommage ou une création refusés rendent quand un autre programme tient la place. */
const PLACE_TENUE = new Set(["EPERM", "EBUSY", "EACCES"]);

let numero = 0;
/** Le temporaire d'une écriture : à côté de la cible, et propre à ce processus et à cet appel. */
const temporaireDe = (/** @type {string} */ chemin) => `${chemin}.${process.pid}-${Date.now().toString(36)}-${++numero}.attic-tmp`;

/**
 * Le registre des écritures en cours : `ouvrir` inscrit, et rend de quoi effacer l'inscription.
 *
 * @typedef {{ ouvrir(ecriture: { cible: string, temporaire: string, octets: number }):
 *   Promise<() => Promise<void>> }} Registre
 */

/**
 * Le registre qui n'inscrit rien, celui des appels qui n'en donnent pas.
 *
 * @type {Registre}
 */
const SANS_REGISTRE = { ouvrir: async (_ecriture) => async () => {} };

/**
 * Écrit `donnees` (texte UTF-8 ou octets) à `chemin`. Rend `"atomique"` ou `"en-place"` ; lève si
 * rien n'a pu s'écrire, la cible gardant alors son ancien contenu, sauf échec de l'écriture en place.
 * `fsp` est `fs.promises`, remplaçable par les cas.
 *
 * L'ÉCRITURE S'INSCRIT AU REGISTRE avant d'ouvrir son temporaire, et s'en efface une fois finie, réussie
 * ou non (D70-A) : une mort entre les deux la laisse inscrite, et le lancement suivant efface son
 * temporaire et la dit. Voir `ecritures-interrompues.cjs`.
 *
 * @param {string} chemin
 * @param {string | Uint8Array} donnees
 * @param {typeof fs.promises} [fsp]
 * @param {Registre} [registre]
 */
async function ecrireSurement(chemin, donnees, fsp = fs.promises, registre = SANS_REGISTRE) {
  const octets = typeof donnees === "string" ? Buffer.from(donnees, "utf-8") : Buffer.from(donnees);
  const tmp = temporaireDe(chemin);
  const oublier = await registre.ouvrir({ cible: chemin, temporaire: tmp, octets: octets.length });
  try {
    return await ecrireParUnTemporaire(chemin, octets, tmp, fsp);
  } finally {
    await oublier();
  }
}

/**
 * Le corps d'`ecrireSurement` : `octets` par `tmp`, renommé sur `chemin`, ou en place.
 *
 * @param {string} chemin
 * @param {Uint8Array} octets
 * @param {string} tmp
 * @param {typeof fs.promises} fsp
 */
async function ecrireParUnTemporaire(chemin, octets, tmp, fsp) {
  const enPlace = async () => { await fsp.writeFile(chemin, octets); return "en-place"; };
  // UN LIEN SYMBOLIQUE S'ÉCRIT AU TRAVERS, comme avant : le renommer le remplacerait par un fichier.
  if (await fsp.lstat(chemin).then((s) => s.isSymbolicLink(), () => false)) return enPlace();
  let h = null;
  try {
    h = await fsp.open(tmp, "w");
  } catch (err) {
    // Le dossier refuse un fichier neuf, quand la cible, elle, peut encore s'écrire.
    if (PLACE_TENUE.has(err?.code)) return enPlace();
    throw err;
  }
  try {
    await h.writeFile(octets);
    await h.sync();
    await h.close();
    h = null;
    await fsp.rename(tmp, chemin);
    return "atomique";
  } catch (err) {
    if (h) await h.close().catch(() => {});
    await fsp.rm(tmp, { force: true }).catch(() => {});
    // Seul le renommage se replie : `h` est fermé, donc le temporaire était entier.
    if (h === null && PLACE_TENUE.has(err?.code)) return enPlace();
    throw err;
  }
}

module.exports = { ecrireSurement, temporaireDe, PLACE_TENUE, SANS_REGISTRE };
