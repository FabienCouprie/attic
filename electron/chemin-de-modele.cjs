// electron/chemin-de-modele.cjs — Où le principal prend un modèle qu'on lui désigne (D16-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-15 DANS L'APPLICATION CONSTRUITE ═══
//
// Trois canaux du principal prenaient de la page un chemin de modèle et l'ouvraient avec
// onnxruntime-node, qui analyse en natif : `sdxs-image:generer`, `stable-audio-3:generer` et
// `demucs:separer`. Le premier le prenait du réglage « Chemin modèle » de « Texte vers image », qu'un
// graphe reçu pose. Un dossier de faux fichiers ONNX, nommé ainsi, a fait échouer le moteur sur
// « Protobuf parsing failed » : le parseur natif avait lu nos octets. `resoudreRessource` rend un
// chemin absolu tel quel, et joint un chemin relatif sans refuser `..`.
//
// ═══ LA RÈGLE (D16-A, décision de Fabien du 2026-12-15) ═══
//
// UN MODÈLE NE SE PREND QUE DANS LES DOSSIERS DE MODÈLES : `oonx/`, sous le dossier des modèles de la
// personne et sous les ressources livrées. On l'y désigne de deux façons :
//   · par un NOM relatif, sans `..`, cherché sous chacun de ces dossiers ;
//   · par un CHEMIN ABSOLU, celui que rend le sélecteur de dossier du réglage, admis s'il est DANS
//     l'un d'eux.
// Dans les deux cas les liens sont suivis avant d'ouvrir : un lien ou une jonction posés dedans ne
// mènent pas au dehors. Tout le reste est refusé, et le refus dit pourquoi. Stable Audio et Demucs ne
// prennent plus de chemin de la page : l'interface ne leur en passait pas.
"use strict";

const fs = require("fs");
const path = require("path");
const { resoudreRessource } = require("./chemins-ressources.cjs");

/** @typedef {import("./chemins-ressources.cjs").ContexteRessources} ContexteRessources */
/** @typedef {{ fr: string, en: string }} Refus */

/** Le sous-dossier des modèles ONNX, sous chacune des racines. */
const SOUS_DOSSIER = "oonx";

const REFUS = Object.freeze({
  vide: { fr: "un modèle se désigne par un texte non vide", en: "a model is named by a non-empty text" },
  nul: { fr: "un caractère nul", en: "a null character" },
  lecteur: { fr: "un chemin relatif à un lecteur", en: "a drive-relative path" },
  remontee: { fr: "il remonte par « .. »", en: "it climbs up with « .. »" },
  dehors: { fr: "hors du dossier des modèles", en: "outside the models folder" },
  aucuneRacine: { fr: "aucun dossier des modèles où le chercher", en: "no models folder to look in" },
});

/** @param {string} nom */
const estAbsolu = (nom) => path.win32.isAbsolute(nom) || path.posix.isAbsolute(nom);

/**
 * Pourquoi la FORME d'un nom de modèle est refusée ; `null` si elle est admise.
 *
 * @param {unknown} nom
 * @returns {Refus | null}
 */
function refusDeForme(nom) {
  if (typeof nom !== "string" || nom.trim() === "") return REFUS.vide;
  if (nom.includes("\0")) return REFUS.nul;
  // `C:dossier` EST RELATIF AU DOSSIER COURANT DU LECTEUR : ni absolu, ni sous une racine.
  if (/^[a-zA-Z]:(?![\\/])/.test(nom)) return REFUS.lecteur;
  if (nom.split(/[\\/]+/).some((s) => s === "..")) return REFUS.remontee;
  return null;
}

/**
 * Les dossiers de modèles : `oonx/` sous le dossier de la personne, puis sous les ressources.
 *
 * @param {ContexteRessources} contexte
 * @returns {string[]}
 */
function racinesDesModeles({ empaquete, racineRessources, racineProjet, dossierUtilisateur }) {
  const racines = [];
  if (dossierUtilisateur) racines.push(path.join(dossierUtilisateur, SOUS_DOSSIER));
  const base = empaquete ? racineRessources : racineProjet;
  if (base) {
    racines.push(path.join(base, SOUS_DOSSIER));
    if (!empaquete) racines.push(path.join(base, "public", SOUS_DOSSIER));
  }
  return racines;
}

/**
 * Vrai si `chemin` est strictement sous `racine`, tels qu'ils sont écrits.
 *
 * @param {string} chemin
 * @param {string} racine
 */
function sous(chemin, racine) {
  const relatif = path.relative(path.resolve(racine), path.resolve(chemin));
  return relatif !== "" && relatif !== ".." && !relatif.startsWith(`..${path.sep}`) && !path.isAbsolute(relatif);
}

/**
 * Vrai si `chemin` est dans l'une des racines, tel qu'il est écrit PUIS une fois ses liens suivis.
 *
 * L'ÉCRITURE SE JUGE D'ABORD, et un chemin refusé n'est jamais touché sur le disque : suivre les
 * liens d'un chemin réseau (`\\serveur\partage`) ouvrirait déjà une connexion vers ce serveur. Un
 * chemin qui n'existe pas n'a pas de lien à suivre : le moteur dira qu'il manque.
 *
 * @param {string} chemin
 * @param {string[]} racines
 * @param {(chemin: string) => string} realpath
 */
function dansUneRacine(chemin, racines, realpath) {
  return racines.some((racine) => {
    if (!sous(chemin, racine)) return false;
    try {
      return sous(realpath(chemin), realpath(racine));
    } catch (err) {
      return /** @type {NodeJS.ErrnoException} */ (err)?.code === "ENOENT";
    }
  });
}

/**
 * Résout le dossier d'un modèle désigné par un nom ou par un chemin absolu.
 *
 * Rend `{ ok: true, chemin }`, ou `{ ok: false, erreur }` avec un message qui nomme le refus.
 *
 * @param {unknown} nom
 * @param {ContexteRessources} contexte
 * @param {{ anglais?: boolean, existe?: (chemin: string) => boolean, realpath?: (chemin: string) => string }} [options]
 * @returns {{ ok: true, chemin: string } | { ok: false, erreur: string }}
 */
function resoudreCheminDeModele(nom, contexte, { anglais = false, existe = fs.existsSync, realpath = fs.realpathSync.native } = {}) {
  const racines = racinesDesModeles(contexte);
  let refus = racines.length === 0 ? REFUS.aucuneRacine : refusDeForme(nom);
  if (!refus && typeof nom === "string") {
    const chemin = estAbsolu(nom)
      ? path.resolve(nom)
      : resoudreRessource(path.join(SOUS_DOSSIER, nom), { ...contexte, existe });
    if (chemin && dansUneRacine(chemin, racines, realpath)) return { ok: true, chemin };
    refus = REFUS.dehors;
  }
  const raison = refus ?? REFUS.vide;
  return {
    ok: false,
    erreur: anglais
      ? `A model is taken only from the models folder, under ${SOUS_DOSSIER}/: « ${String(nom)} » is refused (${raison.en}).`
      : `Un modèle ne se prend que dans le dossier des modèles, sous ${SOUS_DOSSIER}/ : « ${String(nom)} » est refusé (${raison.fr}).`,
  };
}

module.exports = { SOUS_DOSSIER, refusDeForme, racinesDesModeles, resoudreCheminDeModele };
