// electron/politique-securite.cjs — La politique de sécurité de contenu, par destination.
//
// ═══ POURQUOI CE MODULE, ET POURQUOI DEUX POLITIQUES ═══
//
// UNE SEULE CONSTANTE S'APPLIQUAIT À TOUTES LES RÉPONSES, et elle portait `'unsafe-eval'` pour une
// seule raison : le code d'un nœud installé s'évalue par `new Function`. Or ce code ne s'évalue
// plus dans le document depuis le 2026-10-27, mais dans un CADRE ISOLÉ — et un cadre créé par
// `srcdoc` HÉRITE de la politique de son parent. Ôter `'unsafe-eval'` au document l'aurait ôté au
// cadre, et cassé tous les nœuds installés.
//
// LA PAGE DU CADRE A DONC SA PROPRE ADRESSE (`cadre-noeud.html`) ET SA PROPRE POLITIQUE. Elle seule
// garde `'unsafe-eval'` ; elle n'a ni pont, ni origine — `sandbox="allow-scripts"` la rend opaque —,
// et ce qu'elle évalue est le code qu'on a autorisé à l'installation.
//
// LE DOCUMENT PERD `'unsafe-eval'` ET GAGNE `'wasm-unsafe-eval'`. Le second est le seul dont il ait
// besoin : compiler du WebAssembly — Csound, Verovio, onnxruntime, Pure Data. Mesuré le 2026-10-27 :
// au démarrage, aucun appel à `Function` ; et le seul code du document qui en fabriquait, `ndarray`
// sous Magenta, n'est plus construit (voir `src/audio/ndarray-inerte.ts`).
//
// CE MODULE EST PUR, sans Electron, pour qu'un cas sous Node le charge et qu'une épreuve applique
// la MÊME politique que l'application — une seconde écriture divergerait.
const { SCHEMA: SCHEMA_MEDIA } = require("./plage-media.cjs");
const { SCHEMA: SCHEMA_RESSOURCE } = require("./ressource-locale.cjs");
const { estLeFichierDeLApplication } = require("./fichiers-de-l-application.cjs");
const { sourcesConnect } = require("./sorties-de-la-page.cjs");

/**
 * Les adresses qu'une page peut joindre. Les mêmes pour le document et pour le cadre.
 *
 * LES ADRESSES DISTANTES SONT CELLES DE `sorties-de-la-page.cjs` (D13-A), que le filtre de la session
 * tient aussi, pour les workers que cette politique n'atteint pas. tfhub, `storage.googleapis.com`,
 * Kaggle et googleusercontent en sont sortis le 2026-12-14 : la page ne s'en sert plus, et l'« URL
 * modèle » de DDSP passe par le principal (`telecharger:url`).
 */
const CONNECT = `connect-src 'self' ${SCHEMA_RESSOURCE}: ${sourcesConnect()} `
  + "http://127.0.0.1:11434 http://localhost:11434 blob: data:";

/**
 * La politique du document.
 *
 * AUCUN HÔTE DISTANT DANS `script-src`. jsdelivr y figurait pour le moteur ONNX de Transformers.js et
 * pour l'ouvrier de Tesseract, qui viennent du paquet depuis le 2026-12-13 (voir
 * `src/workers/moteur-onnx-transformers.js` et `src/plugins/ocr.ts`). Il reste dans `connect-src` pour
 * les langues de Tesseract, qui sont des données.
 *
 * AUCUN SCRIPT EN LIGNE NON PLUS, depuis le 2026-12-13 (décision D8-A de Fabien) : ni balise
 * `<script>` sans `src`, ni gestionnaire `on…` posé en attribut, ni adresse `javascript:`. Le
 * document porte le pont ; un HTML qui y entrerait par une vue n'y exécute rien. MESURÉ dans
 * l'application construite : le seul script en ligne de la page était le polyfill `global`
 * d'`index.html`, désormais servi par son fichier (`public/global-navigateur.js`), et les 35
 * exemples livrés, ouverts puis lancés, ne lèvent aucun refus. `unsafe-inline` reste au STYLE,
 * que les vues posent en ligne et qui n'exécute rien.
 *
 * NI `<base>`, NI OBJET, NI FORMULAIRE, depuis le 2026-12-13 (décision D9-A) : l'application n'en
 * emploie aucun, et une balise `<base>` injectée détournait ce que l'application résout par
 * `document.baseURI` (l'ouvrier de sherpa, la page du cadre). `base-uri` et `form-action` ne
 * retombent pas sur `default-src` : sans eux, rien ne les bornait.
 */
const CSP_DOCUMENT = [
  "default-src 'self' display-capture",
  "script-src 'self' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  `media-src 'self' blob: data: stream: ${SCHEMA_MEDIA}:`,
  "img-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  CONNECT,
].join("; ");

/**
 * La politique du document servi par le serveur de développement, et par lui seul.
 *
 * VITE Y POSE UN SCRIPT EN LIGNE : le préambule du rechargement à chaud de React, que
 * `@vitejs/plugin-react` ajoute à `index.html`. Sans lui, aucun composant ne se monte. Cette
 * politique ne vaut qu'en développement, pour l'adresse du serveur (`politiquePour`) ; l'application
 * construite ne la reçoit jamais.
 */
const CSP_DOCUMENT_DEVELOPPEMENT = CSP_DOCUMENT.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");

/**
 * La politique de la page du cadre isolé : la seule qui permette `eval`.
 *
 * ELLE NE CHARGE RIEN DE L'APPLICATION — `default-src 'none'` — : son script est en ligne, et le
 * code du nœud lui arrive par message. Elle garde l'audio et les adresses que le document peut
 * joindre, et rien d'autre.
 *
 * ELLE EST ISOLÉE PAR ELLE-MÊME (`sandbox allow-scripts`, 2026-12-13, décision D9-A) : l'attribut
 * que pose l'application l'isole aussi, mais une balise injectée qui chargerait la page sans lui
 * obtenait un cadre de même origine que le document. Et elle n'est donnée
 * qu'à la page du cadre de l'application, à son adresse exacte : voir `politiquePour`.
 */
const CSP_CADRE = [
  "sandbox allow-scripts",
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
  "worker-src blob:",
  "media-src blob: data:",
  "img-src blob: data:",
  CONNECT,
].join("; ");

/**
 * La politique du worker de Vosk : la seconde, et la dernière, qui permette `eval`.
 *
 * RELEVÉ LE 2026-10-27 en passant tout le catalogue sous la politique stricte : le code Emscripten
 * de Vosk construit des fonctions (embind, `createNamedFunction` et `craftInvokerFunction`), et son
 * worker naissait d'un blob, qui hérite la politique du document. Il est désormais servi par son
 * propre fichier (`src/audio/vosk-travailleur.ts`). Un worker n'a ni DOM ni pont : ce qu'il évalue
 * ne sort pas de lui.
 *
 * CETTE POLITIQUE NE S'APPLIQUE QU'EN DÉVELOPPEMENT, et c'est mesuré, non supposé. Dans
 * l'application livrée, un worker chargé depuis `file://` ne reçoit AUCUNE politique : avec
 * `connect-src 'none'` posé ici, le worker de Vosk a tout de même joint le réseau et reçu un 404.
 * C'est vrai de tous les workers livrés, et c'était vrai avant ce module. Ce qui fait marcher Vosk
 * dans l'application livrée, c'est d'être sorti du blob — qui, lui, hérite la politique du document.
 */
const CSP_TRAVAILLEUR_VOSK = [
  "default-src 'none'",
  "script-src 'unsafe-eval' 'wasm-unsafe-eval' blob:",
  CONNECT,
].join("; ");

/** Le nom de la page du cadre, servi à côté de `index.html`. */
const PAGE_CADRE = "cadre-noeud.html";

/** Le nom du worker de Vosk, servi à côté de `index.html`. Le même que `FICHIER_TRAVAILLEUR_VOSK`. */
const FICHIER_VOSK = "vosk-worker.js";

/**
 * L'origine d'une adresse, ou `null` si elle n'en a pas de lisible.
 *
 * @param {unknown} adresse
 */
function origineDe(adresse) {
  try { return new URL(String(adresse)).origin; } catch { return null; }
}

/** Cette adresse est-elle EXACTEMENT ce fichier de l'application : dans son dossier, ou à la racine
 * du serveur de développement ?
 *
 * @param {unknown} url
 * @param {string} nom
 * @param {{ developpement: string | null, dossierDist: string | null, plateforme: NodeJS.Platform }} contexte
 */
function estFichierDeLApplication(url, nom, { developpement, dossierDist, plateforme }) {
  if (estLeFichierDeLApplication(url, nom, { dossierDist, plateforme })) return true;
  if (!developpement) return false;
  const origine = origineDe(url);
  try {
    return origine !== null && origine !== "null" && origine === origineDe(developpement) && new URL(String(url)).pathname === `/${nom}`;
  } catch { return false; }
}

/**
 * La politique que mérite la réponse à cette adresse.
 *
 * LA PAGE DU CADRE ET L'OUVRIER DE VOSK N'ONT LA LEUR QU'À LEUR ADRESSE EXACTE (2026-12-13, décision
 * D9-A). Elles étaient données à toute adresse dont le chemin finissait par leur nom : un fichier
 * nommé `cadre-noeud.html`, pris n'importe où sur le disque, recevait `eval` et le script en ligne.
 *
 * @param {unknown} url
 * @param {object} [contexte]
 * @param {string | null} [contexte.developpement] l'adresse du serveur de développement QUAND
 *   L'APPLICATION TOURNE EN DÉVELOPPEMENT, et rien sinon. Seul le document servi par cette origine
 *   reçoit `CSP_DOCUMENT_DEVELOPPEMENT` ; l'application construite n'en passe jamais.
 * @param {string | null} [contexte.dossierDist] le dossier des pages de l'application construite.
 * @param {NodeJS.Platform} [contexte.plateforme]
 */
function politiquePour(url, { developpement = null, dossierDist = null, plateforme = process.platform } = {}) {
  if (estFichierDeLApplication(url, PAGE_CADRE, { developpement, dossierDist, plateforme })) return CSP_CADRE;
  if (estFichierDeLApplication(url, FICHIER_VOSK, { developpement, dossierDist, plateforme })) return CSP_TRAVAILLEUR_VOSK;
  const origine = origineDe(url);
  if (developpement && origine && origine !== "null" && origine === origineDe(developpement)) return CSP_DOCUMENT_DEVELOPPEMENT;
  return CSP_DOCUMENT;
}

module.exports = {
  CSP_DOCUMENT, CSP_DOCUMENT_DEVELOPPEMENT, CSP_CADRE, CSP_TRAVAILLEUR_VOSK, PAGE_CADRE, FICHIER_VOSK, politiquePour,
};
