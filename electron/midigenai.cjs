// electron/midigenai.cjs — Le décodeur midigenai v5 : une session ONNX et les flux de cache.
//
// CE MODULE TOURNE DANS SON PROCESSUS DE CALCUL, hors de la fenêtre : voir `moteurs-a-part.cjs`.
//
// LA BOUCLE VIT DANS LA PAGE, COMME POUR TEXT2MIDI. Ici ne reste que le graphe ONNX, que la page ne
// peut pas ouvrir. Un pas rend les logits du jeton suivant pour toute la suite fournie le premier
// coup, puis un jeton à la fois ; le cache de clés et valeurs reste ici, dans des tampons qui
// grandissent. Il n'y a que 598 sorties par pas : le voyage par le pont est négligeable devant le
// calcul.
//
// LE MODÈLE EST LE PAQUET CPU INT8 OFFICIEL (decoder-wasm-int8.onnx, 114 561 179 octets), exporté
// par l'auteur avec onnxruntime 1.31 : son manifeste déclare 12 couches, 12 têtes et une dimension
// de 64, et sa différence maximale de logits avec le fp32 vaut 1,19e-5. Mesuré ici avec
// onnxruntime-node 1.29.0 : la session s'ouvre en 583 ms, et 128 jetons de continuation demandent
// 2,34 s au processeur.
"use strict";

const ort = require("onnxruntime-node");
const fs = require("fs");
const path = require("path");
const {
  PAQUET_MIDIGENAI: PAQUET, MODELE_MIDIGENAI: FICHIER_MODELE, TOKENISEUR_MIDIGENAI: FICHIER_TOKENISEUR,
} = require("./paquets-des-moteurs.cjs");

/** Les dimensions de v5, quand le paquet ne porte pas de manifeste. */
const MANIFESTE_PAR_DEFAUT = { n_layers: 12, n_heads: 12, head_dim: 64 };

/** @typedef {import("onnxruntime-node").InferenceSession} Session */
/** @typedef {import("onnxruntime-node").Tensor} Tenseur */
/** @typedef {Pick<typeof ort, "Tensor">} Tenseurs */
/** @typedef {typeof MANIFESTE_PAR_DEFAUT} Dimensions */
/**
 * L'état d'un flux. La session s'y réduit à `run`, sur un dictionnaire de tenseurs. `P` est le nombre de
 * positions déjà calculées ; `bufs` les tampons du cache, une clé puis une valeur par couche.
 *
 * @typedef {object} EtatFlux
 * @property {number} numero
 * @property {{ run(entrees: Record<string, Tenseur>): Promise<Record<string, Tenseur>> }} session
 * @property {Dimensions} manifest
 * @property {number} P
 * @property {number} capacite
 * @property {Float32Array[]} bufs
 */
/**
 * @typedef {object} PaquetOuvert
 * @property {string} cle
 * @property {Session} session
 * @property {Dimensions} manifest
 * @property {string} tokenizer
 * @property {string} fournisseur
 * @property {string} paquet
 * @property {string} dossier
 * @property {Map<number, EtatFlux>} flux
 * @property {number} prochainNumero
 * @property {Promise<unknown>} file
 */

/**
 * La session ouverte, son tokeniseur et son manifeste ; une seule à la fois.
 *
 * @type {PaquetOuvert | null}
 */
let ouvert = null;
/** @type {{ cle: string, promesse: Promise<PaquetOuvert> } | null} */
let ouverture = null;

/**
 * Lit le manifeste de dimensions du paquet, ou rend celui de v5 s'il manque.
 *
 * @param {string} dossier
 * @returns {Dimensions}
 */
function lireManifeste(dossier) {
  const chemin = path.join(dossier, "manifest.json");
  if (!fs.existsSync(chemin)) return { ...MANIFESTE_PAR_DEFAUT };
  const brut = JSON.parse(fs.readFileSync(chemin, "utf8"));
  const m = {
    n_layers: Number(brut.n_layers),
    n_heads: Number(brut.n_heads),
    head_dim: Number(brut.head_dim),
  };
  for (const [cle, valeur] of Object.entries(m)) {
    if (!Number.isInteger(valeur) || valeur < 1) throw new Error(`Manifeste midigenai illisible : ${cle}=${brut[cle]}`);
  }
  return m;
}

/**
 * Ouvre la session du paquet et rend son tokeniseur. Un seul paquet existe ; le rouvrir le remplace.
 *
 * @param {string} dossier
 * @returns {Promise<PaquetOuvert>}
 */
async function ouvrirModele(dossier) {
  const cle = path.resolve(dossier);
  if (ouvert && ouvert.cle === cle) return ouvert;
  if (ouverture && ouverture.cle === cle) return ouverture.promesse;
  const promesse = (async () => {
    const cheminModele = path.join(cle, FICHIER_MODELE);
    const cheminTokeniseur = path.join(cle, FICHIER_TOKENISEUR);
    if (!fs.existsSync(cheminModele)) throw new Error(`Paquet midigenai introuvable : ${cheminModele}`);
    if (!fs.existsSync(cheminTokeniseur)) throw new Error(`Tokeniseur midigenai introuvable : ${cheminTokeniseur}`);
    const manifest = lireManifeste(cle);
    const session = await ort.InferenceSession.create(cheminModele, {
      executionProviders: ["cpu"],
      logSeverityLevel: 3,
    });
    const precedent = ouvert;
    ouvert = {
      cle,
      session,
      manifest,
      tokenizer: fs.readFileSync(cheminTokeniseur, "utf8"),
      fournisseur: "cpu",
      paquet: PAQUET.id,
      dossier: cle,
      flux: new Map(),
      prochainNumero: 1,
      file: Promise.resolve(),
    };
    if (precedent) await precedent.session.release().catch(() => {});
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
 * L'état d'un flux de décodage : sa longueur déjà calculée, ses tampons de cache par couche et par
 * clé/valeur, et sa capacité. Les tampons sont en (positions, têtes, dimensions), disposition du
 * modèle CPU.
 *
 * @param {number} numero
 * @param {EtatFlux["session"]} session
 * @param {Dimensions} manifest
 * @returns {EtatFlux}
 */
function creerEtatFlux(numero, session, manifest) {
  return { numero, session, manifest, P: 0, capacite: 0, bufs: [] };
}

/**
 * Grandit les tampons pour que `longueur` positions de plus tiennent, sans perdre celles déjà écrites.
 *
 * @param {EtatFlux} etat
 * @param {number} longueur
 */
function assurerCapacite(etat, longueur) {
  const { n_layers: couches, n_heads: tetes, head_dim: dim } = etat.manifest;
  const rang = tetes * dim;
  const besoin = etat.P + longueur;
  if (etat.capacite >= besoin) return;
  const capacite = Math.max(besoin, 64, Math.ceil(etat.capacite * 1.5));
  etat.bufs = Array.from({ length: couches * 2 }, (_, i) => {
    const tampon = new Float32Array(capacite * rang);
    if (etat.bufs[i]) tampon.set(etat.bufs[i].subarray(0, etat.P * rang));
    return tampon;
  });
  etat.capacite = capacite;
}

/** Entiers 64 bits, comme le `ids` du graphe. */
const entiers64 = (/** @type {number[]} */ liste) => BigInt64Array.from(liste, (x) => BigInt(Math.trunc(Number(x))));

/**
 * Avance un flux de `ids` positions et rend les logits du jeton suivant. Le premier appel reçoit la
 * suite du prompt entière ; les suivants un seul jeton. Les nouveaux clés/valeurs s'ajoutent au
 * tampon du flux, sans le recopier ailleurs.
 *
 * @param {EtatFlux} etat
 * @param {ArrayLike<unknown>} ids
 * @param {Tenseurs} [ortImpl]
 */
async function avancer(etat, ids, ortImpl = ort) {
  const liste = Array.from(ids, (x) => Number(x));
  if (!liste.length) throw new Error("midigenai : une suite vide n'a pas de jeton suivant.");
  if (!liste.every((x) => Number.isInteger(x) && x >= 0)) throw new Error("midigenai : identifiants de jeton invalides.");
  assurerCapacite(etat, liste.length);
  const { n_layers: couches, n_heads: tetes, head_dim: dim } = etat.manifest;
  const rang = tetes * dim;
  /** @type {Record<string, Tenseur>} */
  const entrees = { ids: new ortImpl.Tensor("int64", entiers64(liste), [1, liste.length]) };
  let rangCache = 0;
  for (let i = 0; i < couches; i++) {
    for (const c of ["k", "v"]) {
      const tampon = etat.bufs[rangCache++];
      entrees[`past_${c}${i}`] = new ortImpl.Tensor(
        "float32", tampon.subarray(0, etat.P * rang), [1, etat.P, tetes, dim],
      );
    }
  }
  const sortie = await etat.session.run(entrees);
  let index = 0;
  for (let i = 0; i < couches; i++) {
    for (const c of ["k", "v"]) {
      const nom = `new_${c}${i}`;
      const tenseur = sortie[nom];
      if (!tenseur || !tenseur.data) throw new Error(`midigenai : sortie ${nom} absente du graphe.`);
      etat.bufs[index++].set(/** @type {Float32Array} */ (tenseur.data), etat.P * rang);
    }
  }
  etat.P += liste.length;
  return Float32Array.from(/** @type {Float32Array} */ (sortie.logits.data));
}

/** Ouvre un flux de décodage numéroté ; chaque flux garde son propre cache. */
function demarrer() {
  if (!ouvert) throw new Error("Le modèle midigenai n'est pas ouvert : rouvrir le paquet.");
  const numero = ouvert.prochainNumero++;
  ouvert.flux.set(numero, creerEtatFlux(numero, ouvert.session, ouvert.manifest));
  return numero;
}

/**
 * Les logits du jeton suivant pour un flux. Tous les pas passent l'un après l'autre, d'un flux à l'autre aussi.
 *
 * @param {number} numero
 * @param {ArrayLike<unknown>} ids
 */
function pas(numero, ids) {
  if (!ouvert) return Promise.reject(new Error("Le modèle midigenai n'est pas ouvert : rouvrir le paquet."));
  const etat = ouvert.flux.get(numero);
  if (!etat) return Promise.reject(new Error("Le flux midigenai n'est plus là : relancer la génération."));
  const suite = ouvert.file.then(() => {
    if (!ouvert || !ouvert.flux.has(numero)) throw new Error("Le flux midigenai n'est plus là : relancer la génération.");
    return avancer(etat, ids);
  });
  ouvert.file = suite.catch(() => {});
  return suite;
}

/**
 * Libère un flux : son cache devient ramassable et ses prochains pas sont refusés.
 *
 * @param {number} numero
 */
function liberer(numero) {
  if (!ouvert) return;
  ouvert.flux.delete(numero);
}

/** Rend la session ouverte, ou `null`. Sert aux tests et au diagnostic. */
function sessionOuverte() {
  return ouvert;
}

/** Ferme la session ouverte et oublie ses flux. Sert surtout aux tests du pont. */
async function fermer() {
  if (!ouvert) return;
  const precedent = ouvert;
  ouvert = null;
  precedent.flux.clear();
  await precedent.session.release().catch(() => {});
}

module.exports = {
  PAQUET, FICHIER_MODELE, FICHIER_TOKENISEUR, MANIFESTE_PAR_DEFAUT,
  ouvrirModele, demarrer, pas, liberer, sessionOuverte, fermer,
  creerEtatFlux, assurerCapacite, avancer,
};
