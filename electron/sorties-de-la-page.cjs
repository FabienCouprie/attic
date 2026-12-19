"use strict";

// electron/sorties-de-la-page.cjs — Ce que la page, ses cadres et ses workers joignent hors de la
// machine, et comment (D13-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `connect-src` admettait des hôtes dont la page ne se sert plus (tfhub, `storage.googleapis.com` en
// entier, Kaggle, googleusercontent), et toute méthode : un POST vers l'API d'écriture de Hugging Face
// ou de Kaggle, un PUT dans un seau, partaient, depuis la page comme depuis le cadre des nœuds
// installés. Et un worker servi par fichier ne reçoit AUCUNE politique : celui de Vosk a joint un hôte
// que `connect-src` ne nomme pas.
//
// ═══ LA RÈGLE (D13-A, décision de Fabien du 2026-12-14) ═══
//
// UNE SEULE LISTE, `SORTIES`, tenue à trois endroits :
//   · dans `connect-src` (`politique-securite.cjs`), pour la page et le cadre des nœuds ;
//   · dans le filtre de la session (`requetes-de-la-session.cjs`), TOUJOURS ARMÉ, qui voit aussi les
//     workers. Une requête qui quitte la machine vers une adresse hors de la liste y est coupée ;
//   · dans les contournements du mandataire mort de la session (`webrtc-ferme.cjs`, D14-A), qui
//     ferme ce qui n'est pas une requête HTTP : WebRTC.
// ET SEULS GET, HEAD ET OPTIONS sortent : toute autre méthode est coupée, même vers un hôte de la
// liste. Ce qui reste sur la machine (`hors-ligne.cjs` dit quoi) n'est pas regardé ici : Ollama en
// local garde son POST.
//
// CE QUI EST DANS LA LISTE, mesuré dans `src/` : les modèles de Transformers.js que le miroir local
// n'a pas (Hugging Face, et ses domaines de fichiers), et les langues de Tesseract, un seul chemin de
// jsdelivr. Le principal n'est pas concerné : ses téléchargements passent par le `https` de Node, et
// la recherche de mise à jour par sa propre session.

const { adresseLocale } = require("./hors-ligne.cjs");

/** @typedef {{ hote?: string, domaine?: string, chemin?: string }} Sortie */

/**
 * Les sorties admises. `hote` : ce nom exact ; `domaine` : ses sous-domaines, à toute profondeur ;
 * `chemin` : un début de chemin, en plus de l'hôte. HTTPS seul.
 * @type {ReadonlyArray<Readonly<Sortie>>}
 */
const SORTIES = Object.freeze([
  Object.freeze({ hote: "huggingface.co" }),
  Object.freeze({ domaine: "huggingface.co" }),
  Object.freeze({ domaine: "hf.co" }),
  Object.freeze({ hote: "cdn.jsdelivr.net", chemin: "/npm/@tesseract.js-data/" }),
]);

/** Les méthodes qui sortent : aucune ne porte de corps. */
const METHODES_SORTANTES = Object.freeze(["GET", "HEAD", "OPTIONS"]);

/** Les sources de `connect-src` qui disent la même liste. */
function sourcesConnect() {
  return SORTIES.map((s) => `https://${s.domaine ? `*.${s.domaine}` : s.hote}${s.chemin ?? ""}`).join(" ");
}

/**
 * Les règles de contournement du mandataire de la session, qui disent la même liste (D14-A) : voir
 * `electron/webrtc-ferme.cjs`. Le chemin n'y figure pas, un mandataire ne voyant que l'hôte : le filtre
 * de la session borne déjà le chemin.
 */
function contournementsDuMandataire() {
  return [...new Set(SORTIES.map((s) => (s.domaine ? `*.${s.domaine}` : /** @type {string} */ (s.hote))))].join(",");
}

/** @param {unknown} adresse */
function lireUrl(adresse) {
  try { return adresse instanceof URL ? adresse : new URL(String(adresse)); } catch { return null; }
}

/**
 * L'adresse est-elle dans la liste ?
 *
 * @param {unknown} adresse
 */
function sortieAdmise(adresse) {
  const u = lireUrl(adresse);
  if (!u || u.protocol !== "https:" || u.username || u.password) return false;
  const hote = u.hostname.toLowerCase();
  return SORTIES.some((s) => (s.domaine ? hote.endsWith(`.${s.domaine}`) : hote === s.hote)
    && (!s.chemin || u.pathname.startsWith(s.chemin)));
}

/**
 * Pour une requête de la session : `null` si elle peut partir, sinon `{ raison, origine }`, où
 * `raison` vaut `methode` ou `adresse`. Une adresse locale n'est jamais refusée ici.
 *
 * @param {unknown} adresse
 * @param {string} [methode]
 */
function refusDeSortie(adresse, methode = "GET") {
  if (adresseLocale(adresse)) return null;
  const u = lireUrl(adresse);
  const origine = u ? `${u.protocol}//${u.host}` : String(adresse).slice(0, 80);
  const m = String(methode || "GET").toUpperCase();
  if (!METHODES_SORTANTES.includes(m)) return { raison: "methode", methode: m, origine };
  if (!sortieAdmise(adresse)) return { raison: "adresse", origine };
  return null;
}

module.exports = { SORTIES, METHODES_SORTANTES, sourcesConnect, contournementsDuMandataire, sortieAdmise, refusDeSortie };
