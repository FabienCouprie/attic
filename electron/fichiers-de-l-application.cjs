"use strict";

// electron/fichiers-de-l-application.cjs — Un fichier du disque est-il un fichier de l'application ?
//
// ═══ POURQUOI CE MODULE (décision D9-A de Fabien, 2026-12-13) ═══
//
// Les pages de l'application viennent de `file:`, et pour une page `file:` la source `'self'` d'une
// politique de sécurité admet TOUT fichier du disque. MESURÉ dans l'application construite, sous la
// politique sans script en ligne : des balises seules injectées dans le document, sans aucun script,
// y faisaient entrer et tourner des fichiers pris hors de l'application, de même origine que lui.
//
// LE PROCESSUS PRINCIPAL REFUSE DONC TOUTE REQUÊTE `file:` HORS DU DOSSIER DE L'APPLICATION, quel
// qu'en soit le type : page, cadre, ouvrier, script, image. Les médias de l'utilisateur ne passent
// pas par `file:` mais par les schémas de l'application ; la vue PDF a sa propre session.
//
// CE QUE LE FILTRE NE VOIT PAS, MESURÉ : le script principal d'un ouvrier chargé depuis `file:`. Il
// ne passe pas par `onBeforeRequest`, de même qu'il ne reçoit aucune politique (voir
// `politique-securite.cjs`). Un ouvrier pris hors de l'application ne naît donc que d'un script qui
// tourne déjà dans le document, ce que la politique n'admet plus (D8-A), ou d'une adresse que
// l'application résout par `document.baseURI`, que `base-uri 'none'` garde (D9-A). Les cadres, les
// pages, leurs scripts et les objets, eux, passent par ce filtre (mesuré).
//
// LE CHEMIN EST RÉSOLU AVANT D'ÊTRE COMPARÉ. Une comparaison de préfixe sur l'adresse brute se
// laisserait passer par une barre oblique inverse échappée (`dist/%5C..%5C..%5Cautre`), que le
// système, lui, résout en remontant. Le chemin est décodé, puis résolu comme le système le ferait,
// et alors seulement comparé, sans casse sous Windows.
//
// CE MODULE EST PUR, sans Electron : les cas sous Node décident comme l'application.
const path = require("path");

/** Le module de chemins de la plateforme : Windows et ses lecteurs, ou POSIX. */
const cheminsDe = (/** @type {string} */ plateforme) => (plateforme === "win32" ? path.win32 : path.posix);

/**
 * Le chemin local, résolu, d'une adresse `file:`. `undefined` si l'adresse n'est pas `file:`,
 * `null` si elle l'est mais ne se lit pas : un octet nul, un échappement invalide.
 *
 * @param {unknown} url  une adresse, sous toute forme : ce qui ne se lit pas n'est pas `file:`.
 * @param {string} [plateforme]
 */
function cheminLocal(url, plateforme = process.platform) {
  let u;
  try { u = url instanceof URL ? url : new URL(String(url)); } catch { return undefined; }
  if (u.protocol !== "file:") return undefined;
  let chemin;
  try { chemin = decodeURIComponent(u.pathname); } catch { return null; }
  if (chemin.includes("\0")) return null;
  const chemins = cheminsDe(plateforme);
  if (plateforme === "win32") {
    // `/C:/dossier` → `C:/dossier` ; un hôte fait un chemin réseau `//hôte/partage`.
    if (u.host) chemin = `//${u.host}${chemin}`;
    else if (/^\/[A-Za-z]:/.test(chemin)) chemin = chemin.slice(1);
  } else if (u.host && u.host !== "localhost") {
    chemin = `//${u.host}${chemin}`;
  }
  return chemins.resolve(chemin);
}

/** Deux chemins résolus comparables : sans casse sous Windows. */
const comparable = (/** @type {string} */ chemin, /** @type {string} */ plateforme) => (plateforme === "win32" ? chemin.toLowerCase() : chemin);

/**
 * Cette adresse est-elle une requête `file:` HORS du dossier de l'application ? Une adresse qui
 * n'est pas `file:` n'est pas l'affaire de ce filtre (`false`) ; une adresse `file:` illisible est
 * hors de l'application (`true`).
 *
 * @typedef {{ dossierDist?: string | null, plateforme?: string }} Application  sans dossier, rien n'en est.
 *
 * @param {unknown} url
 * @param {Application} application
 */
function fichierHorsDeLApplication(url, { dossierDist, plateforme = process.platform }) {
  const chemin = cheminLocal(url, plateforme);
  if (chemin === undefined) return false;
  if (chemin === null || !dossierDist) return true;
  const chemins = cheminsDe(plateforme);
  const dossier = comparable(chemins.resolve(dossierDist), plateforme);
  const voulu = comparable(chemin, plateforme);
  return !(voulu === dossier || voulu.startsWith(dossier.endsWith(chemins.sep) ? dossier : dossier + chemins.sep));
}

/**
 * Cette adresse `file:` désigne-t-elle EXACTEMENT ce fichier de l'application ?
 *
 * @param {unknown} url
 * @param {string} relatif
 * @param {Application} application
 */
function estLeFichierDeLApplication(url, relatif, { dossierDist, plateforme = process.platform }) {
  if (!dossierDist) return false;
  const chemin = cheminLocal(url, plateforme);
  if (!chemin) return false;
  const chemins = cheminsDe(plateforme);
  return comparable(chemin, plateforme) === comparable(chemins.resolve(dossierDist, relatif), plateforme);
}

module.exports = { cheminLocal, fichierHorsDeLApplication, estLeFichierDeLApplication };
