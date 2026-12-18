// electron/skytnt.cjs — Les deux graphes ONNX du modèle midi-model de SkyTNT, et leurs caches.
//
// LE MODÈLE EST `skytnt/midi-model-tv2o-medium`, 0,2 milliard de paramètres, Apache-2.0. Deux
// graphes : `model_base.onnx` (12 couches, 16 têtes, dimension 64) lit une suite d'événements MIDI,
// un par huit jetons, et rend le vecteur caché du dernier événement ; `model_token.onnx` (3 couches,
// 4 têtes, dimension 256) écrit les jetons d'un événement, un par un, à partir de ce vecteur.
//
// LA BOUCLE VIT DANS LA PAGE, comme pour text2midi et midigenai : ici ne restent que les sessions
// et leurs caches, que la page ne peut pas ouvrir. Un pas de base reçoit les événements nouveaux et
// rend 1024 flottants ; un pas de jeton reçoit le vecteur caché (début d'événement) ou le jeton
// précédent, et rend 3406 logits. Le cache de base grandit d'un événement par pas ; le cache de
// jetons est refait à chaque événement.
"use strict";

const ort = require("onnxruntime-node");
const fs = require("fs");
const path = require("path");

const PAQUET = { dossier: "skytnt-midi", id: "skytnt-midi" };
const FICHIER_BASE = "model_base.onnx";
const FICHIER_TOKEN = "model_token.onnx";
const MAX_SEQ = 8;
const HIDDEN = 1024;
const VOCAB = 3406;
const BASE = { couches: 12, tetes: 16, dim: 64 };
const TOKEN = { couches: 3, tetes: 4, dim: 256 };

/** @typedef {import("onnxruntime-node").InferenceSession} Session */
/** @typedef {import("onnxruntime-node").Tensor} Tenseur */
/** @typedef {Record<string, Tenseur>} Cache */
/** @typedef {Pick<typeof ort, "Tensor">} Tenseurs */
/**
 * L'état d'un flux. Les sessions s'y réduisent à `run`, sur un dictionnaire de tenseurs.
 *
 * @typedef {object} EtatFlux
 * @property {number} numero
 * @property {{ run(entrees: Cache): Promise<Cache> }} sessionBase
 * @property {{ run(entrees: Cache): Promise<Cache> }} sessionToken
 * @property {Cache | null} baseCache
 * @property {Cache | null} tokenCache
 * @property {Promise<unknown>} file
 */
/**
 * @typedef {object} PaquetOuvert
 * @property {string} cle
 * @property {Session} base
 * @property {Session} token
 * @property {string} fournisseur
 * @property {string} paquet
 * @property {string} dossier
 * @property {Map<number, EtatFlux>} flux
 * @property {number} prochainNumero
 * @property {Promise<unknown>} file
 */

/**
 * Une session ouverte et ses flux de cache.
 *
 * @type {PaquetOuvert | null}
 */
let ouvert = null;
/** @type {{ cle: string, promesse: Promise<PaquetOuvert> } | null} */
let ouverture = null;

const nomsPast = (/** @type {number} */ couches) => Array.from({ length: couches }, (_, i) => [`past_key_values.${i}.key`, `past_key_values.${i}.value`]).flat();
const nomsPresent = (/** @type {number} */ couches) => Array.from({ length: couches }, (_, i) => [`present.${i}.key`, `present.${i}.value`]).flat();
const PAST_BASE = nomsPast(BASE.couches);
const PRESENT_BASE = nomsPresent(BASE.couches);
const PAST_TOKEN = nomsPast(TOKEN.couches);
const PRESENT_TOKEN = nomsPresent(TOKEN.couches);

/**
 * Ouvre les deux sessions au processeur. DirectML fonctionne mais s'est montré sept fois plus lent
 * ici (34,5 s contre 3,9 s pour 48 événements, mesuré le 2026-12-17) : les caches qui grandissent à
 * chaque pas repassent entre hôte et carte à chaque jeton. Le nœud n'offre donc pas de réglage de
 * calcul.
 *
 * @param {string} cle
 * @returns {Promise<PaquetOuvert>}
 */
async function ouvrirDeFait(cle) {
  if (!fs.existsSync(path.join(cle, FICHIER_BASE)) || !fs.existsSync(path.join(cle, FICHIER_TOKEN))) {
    throw new Error(`Paquet midi-model introuvable : ${cle}`);
  }
  /** @type {import("onnxruntime-node").InferenceSession.SessionOptions} */
  const options = { executionProviders: ["cpu"], logSeverityLevel: 3 };
  const base = await ort.InferenceSession.create(path.join(cle, FICHIER_BASE), options);
  let token;
  try {
    token = await ort.InferenceSession.create(path.join(cle, FICHIER_TOKEN), options);
  } catch (erreur) {
    await base.release().catch(() => {});
    throw erreur;
  }
  return {
    cle, base, token, fournisseur: "cpu", paquet: PAQUET.id, dossier: cle,
    flux: new Map(), prochainNumero: 1, file: Promise.resolve(),
  };
}

/**
 * Ouvre le paquet ; même dossier se réemploie.
 *
 * @param {string} dossier
 * @returns {Promise<PaquetOuvert>}
 */
async function ouvrirModele(dossier) {
  const cle = path.resolve(dossier);
  if (ouvert && ouvert.cle === cle) return ouvert;
  if (ouverture && ouverture.cle === cle) return ouverture.promesse;
  const promesse = (async () => {
    const nouveau = await ouvrirDeFait(cle);
    const precedent = ouvert;
    ouvert = nouveau;
    if (precedent) {
      precedent.flux.clear();
      await Promise.all([precedent.base.release().catch(() => {}), precedent.token.release().catch(() => {})]);
    }
    return ouvert;
  })();
  ouverture = { cle, promesse };
  try {
    return await promesse;
  } finally {
    if (ouverture && ouverture.promesse === promesse) ouverture = null;
  }
}

/**
 * L'état d'un flux : ses deux caches, et de quoi sérialiser ses pas.
 *
 * @param {number} numero
 * @param {EtatFlux["sessionBase"]} sessionBase
 * @param {EtatFlux["sessionToken"]} sessionToken
 * @returns {EtatFlux}
 */
function creerEtatFlux(numero, sessionBase, sessionToken) {
  return { numero, sessionBase, sessionToken, baseCache: null, tokenCache: null, file: Promise.resolve() };
}

const entiers64 = (/** @type {number[]} */ liste) => BigInt64Array.from(liste, (x) => BigInt(Math.trunc(Number(x))));

/**
 * Une entrée de cache présente, ou un tenseur vide de la bonne forme.
 *
 * @param {Cache | null} cache
 * @param {string} nom
 * @param {number} tetes
 * @param {number} dim
 * @param {Tenseurs} [ortImpl]
 */
function cacheOuVide(cache, nom, tetes, dim, ortImpl = ort) {
  if (cache && cache[nom]) return cache[nom];
  return new ortImpl.Tensor("float32", new Float32Array(0), [1, tetes, 0, dim]);
}

/**
 * Avance le graphe de base sur `x` (événements nouveaux, chacun jusqu'à huit jetons) et rend le
 * vecteur caché du dernier événement, 1024 flottants. Le cache de base est remplacé par les
 * `present` que le graphe vient de rendre.
 *
 * @param {EtatFlux} etat
 * @param {ArrayLike<unknown>[]} x
 * @param {Tenseurs} [ortImpl]
 */
async function avancerBase(etat, x, ortImpl = ort) {
  if (!Array.isArray(x) || x.length === 0) throw new Error("midi-model : une suite d'événements vide n'a pas de pas de base.");
  const largeur = Math.max(...x.map((row) => row.length));
  if (largeur > MAX_SEQ) throw new Error(`midi-model : un événement porte au plus ${MAX_SEQ} jetons.`);
  const plats = [];
  for (const row of x) {
    for (let j = 0; j < MAX_SEQ; j++) plats.push(Number(row[j] ?? 0));
  }
  /** @type {Cache} */
  const entrees = { x: new ortImpl.Tensor("int64", entiers64(plats), [1, x.length, MAX_SEQ]) };
  for (const nom of PAST_BASE) entrees[nom] = cacheOuVide(etat.baseCache, nom, BASE.tetes, BASE.dim, ortImpl);
  const sortie = await etat.sessionBase.run(entrees);
  if (!sortie.hidden || !sortie.hidden.data) throw new Error("midi-model : sortie hidden absente du graphe de base.");
  /** @type {Cache} */
  const cache = {};
  for (let i = 0; i < PAST_BASE.length; i++) {
    if (!sortie[PRESENT_BASE[i]]) throw new Error(`midi-model : sortie ${PRESENT_BASE[i]} absente du graphe de base.`);
    cache[PAST_BASE[i]] = sortie[PRESENT_BASE[i]];
  }
  etat.baseCache = cache;
  const donnees = /** @type {Float32Array} */ (sortie.hidden.data);
  if (donnees.length % HIDDEN !== 0) throw new Error(`midi-model : vecteur caché de taille inattendue (${donnees.length}).`);
  return Float32Array.from(donnees.subarray(donnees.length - HIDDEN));
}

/**
 * Un pas du graphe de jetons. Avec `hidden` (1024 flottants), il commence un événement et le cache
 * de jetons est refait ; avec `jeton`, il poursuit l'événement courant. Rend 3406 logits.
 *
 * @param {EtatFlux} etat
 * @param {{ hidden?: ArrayLike<number>, jeton?: unknown } | undefined} options
 * @param {Tenseurs} [ortImpl]
 */
async function avancerToken(etat, options, ortImpl = ort) {
  const { hidden, jeton } = options ?? {};
  /** @type {Cache} */
  const entrees = {};
  if (hidden !== undefined) {
    if (!hidden || hidden.length !== HIDDEN) throw new Error(`midi-model : le vecteur caché doit porter ${HIDDEN} flottants.`);
    entrees.hidden = new ortImpl.Tensor("float32", Float32Array.from(hidden), [1, 1, HIDDEN]);
    entrees.x = new ortImpl.Tensor("int64", new BigInt64Array(0), [1, 0]);
    for (const nom of PAST_TOKEN) entrees[nom] = cacheOuVide(null, nom, TOKEN.tetes, TOKEN.dim, ortImpl);
  } else {
    if (!etat.tokenCache) throw new Error("midi-model : un jeton ne peut suivre que le vecteur caché ou le jeton précédent.");
    if (!Number.isInteger(Number(jeton)) || Number(jeton) < 0) throw new Error("midi-model : jeton invalide.");
    entrees.hidden = new ortImpl.Tensor("float32", new Float32Array(0), [1, 0, HIDDEN]);
    entrees.x = new ortImpl.Tensor("int64", entiers64([Number(jeton)]), [1, 1]);
    for (const nom of PAST_TOKEN) entrees[nom] = etat.tokenCache[nom] ?? cacheOuVide(null, nom, TOKEN.tetes, TOKEN.dim, ortImpl);
  }
  const sortie = await etat.sessionToken.run(entrees);
  if (!sortie.y || !sortie.y.data) throw new Error("midi-model : sortie y absente du graphe de jetons.");
  /** @type {Cache} */
  const cache = {};
  for (let i = 0; i < PAST_TOKEN.length; i++) {
    if (!sortie[PRESENT_TOKEN[i]]) throw new Error(`midi-model : sortie ${PRESENT_TOKEN[i]} absente du graphe de jetons.`);
    cache[PAST_TOKEN[i]] = sortie[PRESENT_TOKEN[i]];
  }
  etat.tokenCache = cache;
  const donnees = /** @type {Float32Array} */ (sortie.y.data);
  if (donnees.length < VOCAB) throw new Error(`midi-model : logits de taille inattendue (${donnees.length}).`);
  return Float32Array.from(donnees.subarray(donnees.length - VOCAB));
}

function demarrer() {
  if (!ouvert) throw new Error("Le modèle midi-model n'est pas ouvert : rouvrir le paquet.");
  const numero = ouvert.prochainNumero++;
  const etat = creerEtatFlux(numero, ouvert.base, ouvert.token);
  ouvert.flux.set(numero, etat);
  return numero;
}

/**
 * @param {number} numero
 * @param {ArrayLike<unknown>[]} x
 */
function basePas(numero, x) {
  if (!ouvert) return Promise.reject(new Error("Le modèle midi-model n'est pas ouvert : rouvrir le paquet."));
  const etat = ouvert.flux.get(numero);
  if (!etat) return Promise.reject(new Error("Le flux midi-model n'est plus là : relancer la génération."));
  const suite = ouvert.file.then(() => {
    if (!ouvert || !ouvert.flux.has(numero)) throw new Error("Le flux midi-model n'est plus là : relancer la génération.");
    return avancerBase(etat, x);
  });
  ouvert.file = suite.catch(() => {});
  etat.file = ouvert.file;
  return suite;
}

/**
 * @param {number} numero
 * @param {{ hidden?: ArrayLike<number>, jeton?: unknown } | undefined} options
 */
function tokenPas(numero, options) {
  if (!ouvert) return Promise.reject(new Error("Le modèle midi-model n'est pas ouvert : rouvrir le paquet."));
  const etat = ouvert.flux.get(numero);
  if (!etat) return Promise.reject(new Error("Le flux midi-model n'est plus là : relancer la génération."));
  const suite = ouvert.file.then(() => {
    if (!ouvert || !ouvert.flux.has(numero)) throw new Error("Le flux midi-model n'est plus là : relancer la génération.");
    return avancerToken(etat, options);
  });
  ouvert.file = suite.catch(() => {});
  etat.file = ouvert.file;
  return suite;
}

/** @param {number} numero */
function liberer(numero) {
  if (!ouvert) return;
  ouvert.flux.delete(numero);
}

function sessionOuverte() {
  return ouvert;
}

async function fermer() {
  if (!ouvert) return;
  const precedent = ouvert;
  ouvert = null;
  precedent.flux.clear();
  await Promise.all([precedent.base.release().catch(() => {}), precedent.token.release().catch(() => {})]);
}

module.exports = {
  PAQUET, FICHIER_BASE, FICHIER_TOKEN, BASE, TOKEN, MAX_SEQ, HIDDEN, VOCAB,
  ouvrirModele, demarrer, basePas, tokenPas, liberer, sessionOuverte, fermer,
  creerEtatFlux, avancerBase, avancerToken, nomsPast, nomsPresent,
};
