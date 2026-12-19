// electron/text2midi.cjs — Les graphes de text2midi, et rien d'autre : l'encodeur et l'attention croisée
// une fois par composition, le décodeur une position à la fois.
//
// LA BOUCLE VIT DANS LA PAGE, ET C'EST VOULU. Le tokeniseur du texte, le décodage contraint par les
// champs, le tirage et l'écriture du MIDI sont en TypeScript, éprouvés contre le code de référence
// (`src/audio/text2midi-*.ts`). Ici ne restent que les graphes ONNX, qu'un `require` de Node ouvre et que
// la page ne peut pas ouvrir. Un pas coûte une trentaine de millisecondes ; l'aller et retour du message,
// moins d'une. La page peut donc s'arrêter entre deux pas, et dire où elle en est, sans que ce fichier ait
// à le savoir.
//
// LE DÉCODEUR TOURNE DANS LE RÉGIME DE SON ENTRAÎNEMENT (2047 positions), où les clés et les valeurs
// d'une position ne changent plus quand la suite grandit : elles sont gardées ici, et chaque pas ne
// calcule que la position nouvelle. Voir `text2midi-cache.cjs` et `scripts/export-text2midi.py`.
//
// LA MÉMOIRE DE L'ENCODEUR RESTE ICI, sous un numéro que la page reçoit, avec ce qu'en tire l'attention
// croisée et le cache du décodeur : rien de cela ne voyage. La page la rend par `liberer` ; au-delà de
// quatre, la plus ancienne est oubliée, pour qu'une page qui a fermé sans rendre ne garde rien
// indéfiniment. Un cache pèse 113 Ko par jeton (226 Mo à 2047 jetons).
//
// LES DEUX PAQUETS NE SE SERVENT PAS DE LA MÊME FAÇON (décision D4 de Fabien du 2026-12-05) :
//   — `text2midi-v2`, en float32, sur la carte ou au processeur ; « Automatique » replie ;
//   — `text2midi-v2-fp16`, en float16, SUR LA CARTE SEULEMENT. Au processeur, onnxruntime calcule son pas
//     vingt fois plus lentement que celui du float32 (747 ms contre 31, mesuré le 2026-12-06) :
//     « Automatique » n'y replie donc pas, et « Processeur » est refusé en le disant.
"use strict";

const ort = require("onnxruntime-node");
const fs = require("fs");
const path = require("path");
const { fournisseurDirectML, fournisseurOnnx } = require("./calcul-automatique.cjs");
const cache = require("./text2midi-cache.cjs");

/**
 * Les deux paquets, par leur précision : le dossier sous `oonx/`, et l'identifiant au manifeste.
 *
 * `-v2` : LE RÉGIME DE L'ENTRAÎNEMENT. Les paquets `text2midi` et `text2midi-fp16` portaient un décodeur
 * qui relisait toute la suite à chaque pas, dans le régime du `generate` publié ; un contenu neuf prend
 * un nom neuf, pour qu'un paquet déjà téléchargé ne passe pas pour l'autre.
 */
const PAQUETS = {
  fp32: { dossier: "text2midi-v2", id: "text2midi-v2" },
  fp16: { dossier: "text2midi-v2-fp16", id: "text2midi-v2-fp16" },
};

/** Les trois graphes d'un paquet. */
const GRAPHES = /** @type {const} */ (["encodeur", "croisee", "pas"]);

/**
 * Les fournisseurs essayés pour chaque choix de « Calcul », en float32 : la règle de SDXS.
 *
 * @type {import("./calcul-automatique.cjs").TableDesFournisseurs}
 */
const FOURNISSEURS = {
  auto: ["dml", "cpu"],
  carte: ["dml"],
  processeur: ["cpu"],
};

/** @typedef {import("onnxruntime-node").InferenceSession} Session */
/** @typedef {import("onnxruntime-node").Tensor} Tenseur */

/** @typedef {Record<(typeof GRAPHES)[number], Session>} Graphes */

/**
 * Un paquet ouvert : ses trois graphes, et ce qu'il porte de vocabulaire.
 *
 * @typedef {{ cle: string, fournisseur: string, encodages: number, jetons: string[], spiece: Uint8Array }} EtatDuPaquet
 * @typedef {EtatDuPaquet & Graphes} PaquetOuvert
 */

/**
 * Une mémoire de l'encodeur. `file` enchaîne les pas d'un même numéro.
 *
 * @typedef {{ sessions: PaquetOuvert, croiseeK: Tenseur, croiseeV: Tenseur,
 *   cache: import("./text2midi-cache.cjs").Cache, file: Promise<unknown> }} Memoire
 */

/**
 * Les fournisseurs pour une précision et un réglage « Calcul ». Le float16 refuse le processeur.
 *
 * @param {string} precision
 * @param {string} [calcul]
 */
function fournisseursPour(precision, calcul) {
  const choix = fournisseurDirectML(calcul);
  const liste = FOURNISSEURS[choix] ?? FOURNISSEURS.auto;
  if (precision !== "fp16") return liste;
  const carte = liste.filter((f) => f !== "cpu");
  if (!carte.length) {
    throw new Error("La précision float16 ne se calcule que sur la carte graphique : au processeur, elle serait vingt fois plus lente que le float32. Choisir « Float32 », ou une carte dans « Calcul ».");
  }
  return carte;
}

/**
 * Les paquets ouverts, par clé ; et ceux qui s'ouvrent, pour que deux appels simultanés n'en ouvrent qu'un.
 *
 * @type {Map<string, PaquetOuvert>}
 */
const ouverts = new Map();
/** @type {Map<string, Promise<PaquetOuvert>>} */
const ouvertures = new Map();
/** @type {Map<number, Memoire>} */
const memoires = new Map();
let prochainNumero = 1;
const MEMOIRES_GARDEES = 4;

/**
 * Le vocabulaire REMI et le tokeniseur du texte, lus dans le paquet.
 *
 * @param {string} dossier
 */
function lireRessources(dossier) {
  const vocab = JSON.parse(fs.readFileSync(path.join(dossier, "vocab_remi.json"), "utf8"));
  if (!Array.isArray(vocab?.jetons)) throw new Error(`Vocabulaire illisible dans ${dossier}`);
  return { jetons: vocab.jetons, spiece: fs.readFileSync(path.join(dossier, "spiece.model")) };
}

/**
 * Les trois sessions du paquet, sur le premier fournisseur qui les ouvre toutes.
 *
 * GARDÉES D'UN APPEL À L'AUTRE, et le réglage entre dans la clé : en changer doit rouvrir les graphes
 * sur l'autre périphérique, sans quoi le réglage ne changerait rien.
 *
 * @param {string} dossier
 * @param {string} precision
 * @param {string} calcul
 * @returns {Promise<PaquetOuvert>}
 */
function ouvrir(dossier, precision, calcul) {
  const cle = `${dossier}|${precision}|${calcul}`;
  if (ouverts.has(cle)) return Promise.resolve(/** @type {PaquetOuvert} */ (ouverts.get(cle)));
  if (!ouvertures.has(cle)) ouvertures.set(cle, ouvrirDeFait(cle, dossier, precision, calcul).finally(() => ouvertures.delete(cle)));
  return /** @type {Promise<PaquetOuvert>} */ (ouvertures.get(cle));
}

/** Un paquet qu'une composition emploie encore : une mémoire de l'encodeur, ou un encodage en cours. */
const enUsage = (/** @type {PaquetOuvert} */ o) => o.encodages > 0 || [...memoires.values()].some((m) => m.sessions === o);

/**
 * Rend les graphes que rien n'emploie.
 *
 * UN PAQUET FLOAT32 PÈSE 0,9 GO, AUTANT AU MOINS SUR LA CARTE, et les graphes d'avant sont rendus avant d'en ouvrir
 * d'autres. SAUF CEUX QU'UNE COMPOSITION EMPLOIE : deux « Composer un MIDI » d'un même graphe, l'un en
 * float32 et l'autre en float16, tournent ensemble, et fermer le paquet de l'un ferait échouer son pas
 * suivant.
 */
async function fermerInutilises() {
  const inutilises = [...ouverts].filter(([, o]) => !enUsage(o));
  for (const [cle] of inutilises) ouverts.delete(cle);
  await Promise.all(inutilises.flatMap(([, o]) => GRAPHES.map((g) => o[g])).map((s) => s.release().catch(() => {})));
}

/**
 * @param {string} cle
 * @param {string} dossier
 * @param {string} precision
 * @param {string} calcul
 */
async function ouvrirDeFait(cle, dossier, precision, calcul) {
  if (!fs.existsSync(path.join(dossier, "pas.onnx"))) throw new Error(`Paquet text2midi introuvable : ${dossier}`);
  await fermerInutilises();
  let dernierRefus = null;
  for (const fournisseur of fournisseursPour(precision, calcul)) {
    /** @type {Session[]} */
    const sessions = [];
    try {
      // `"dml"` PORTE LE NUMÉRO DE LA CARTE RETENUE, ou celui de la carte que le réglage nomme : voir
      // `calcul-automatique.cjs`.
      const fourni = await fournisseurOnnx(fournisseur, calcul);
      /** @type {import("onnxruntime-node").InferenceSession.SessionOptions} */
      const options = { executionProviders: [fourni], logSeverityLevel: 3 };
      for (const graphe of GRAPHES) {
        sessions.push(await ort.InferenceSession.create(path.join(dossier, `${graphe}.onnx`), options));
      }
      /** @type {EtatDuPaquet & Partial<Graphes>} */
      const ouvert = { cle, fournisseur, encodages: 0, ...lireRessources(dossier) };
      GRAPHES.forEach((g, i) => { ouvert[g] = sessions[i]; });
      ouverts.set(cle, /** @type {PaquetOuvert} */ (ouvert));
      return /** @type {PaquetOuvert} */ (ouvert);
    } catch (erreur) {
      await Promise.all(sessions.map((s) => s.release().catch(() => {})));
      dernierRefus = erreur;
    }
  }
  throw dernierRefus ?? new Error("Aucun fournisseur de calcul n'a pu ouvrir text2midi.");
}

const entiers64 = (/** @type {readonly number[]} */ liste) => BigInt64Array.from(liste, (x) => BigInt(x));

/**
 * Le texte encodé, gardé sous un numéro, avec les clés et valeurs que l'attention croisée en tire et un
 * cache vide pour le décodeur. `ids` sont ceux du tokeniseur T5, `</s>` compris.
 *
 * @param {PaquetOuvert} sessions
 * @param {number[]} ids
 * @returns {Promise<number>}
 */
async function encoder(sessions, ids) {
  const n = ids.length;
  // L'ENCODAGE TIENT LE PAQUET OUVERT dès son début : la mémoire n'existe qu'à sa fin.
  sessions.encodages++;
  /** @type {Readonly<Record<string, Tenseur>>} */
  let croisee;
  try {
    const { memoire } = await sessions.encodeur.run({
      input_ids: new ort.Tensor("int64", entiers64(ids), [1, n]),
      attention_mask: new ort.Tensor("int64", entiers64(new Array(n).fill(1)), [1, n]),
    });
    croisee = await sessions.croisee.run({ memoire });
  } finally {
    sessions.encodages--;
  }
  const numero = prochainNumero++;
  memoires.set(numero, { sessions, croiseeK: croisee.croiseeK, croiseeV: croisee.croiseeV, cache: cache.creerCache(), file: Promise.resolve() });
  while (memoires.size > MEMOIRES_GARDEES) memoires.delete(/** @type {number} */ (memoires.keys().next().value));
  return numero;
}

const tenseurFenetre = (/** @type {Float32Array} */ donnees, /** @type {number} */ W) => new ort.Tensor("float32", donnees, [cache.COUCHES, W, cache.D]);

/**
 * Calcule les positions que le cache n'a pas, et rend les logits de la dernière.
 *
 * @param {Memoire} garde
 * @param {readonly number[]} jetons
 */
async function avancer(garde, jetons) {
  const c = garde.cache;
  const depart = cache.preparer(c, jetons);
  /** @type {Float32Array | null} */
  let logits = null;
  for (let t = depart; t < jetons.length; t++) {
    const debut = cache.debutDe(t);
    const sortie = await garde.sessions.pas.run({
      jeton: new ort.Tensor("int64", entiers64([jetons[t]]), [1]),
      position: new ort.Tensor("int64", entiers64([t]), [1]),
      debut: new ort.Tensor("int64", entiers64([debut]), [1]),
      cacheK: tenseurFenetre(cache.fenetre(c, "K", debut, t), t - debut),
      cacheV: tenseurFenetre(cache.fenetre(c, "V", debut, t), t - debut),
      croiseeK: garde.croiseeK,
      croiseeV: garde.croiseeV,
    });
    cache.ranger(c, "K", /** @type {Float32Array} */ (sortie.k.data), t);
    cache.ranger(c, "V", /** @type {Float32Array} */ (sortie.v.data), t);
    cache.noter(c, t, jetons[t]);
    logits = /** @type {Float32Array} */ (sortie.logits.data);
  }
  // `preparer` laisse toujours la dernière position à calculer : la boucle passe au moins une fois.
  return Float32Array.from(/** @type {Float32Array} */ (logits));
}

/**
 * Les logits du jeton suivant, pour la suite de jetons donnée (BOS en tête).
 *
 * LA PAGE ENVOIE LA SUITE ENTIÈRE, comme au décodeur d'avant : seules les positions que le cache n'a pas
 * sont calculées. Les appels d'un même numéro passent l'un après l'autre, puisqu'ils partagent un cache.
 *
 * @param {number} numero
 * @param {readonly number[]} jetons
 * @returns {Promise<Float32Array>}
 */
function pas(numero, jetons) {
  const garde = memoires.get(numero);
  if (!garde) return Promise.reject(new Error("La mémoire de l'encodeur n'est plus là : relancer la composition."));
  const suite = garde.file.then(() => avancer(garde, jetons));
  garde.file = suite.catch(() => {});
  return suite;
}

/** @param {number} numero */
function liberer(numero) {
  memoires.delete(numero);
}

module.exports = { PAQUETS, GRAPHES, FOURNISSEURS, fournisseursPour, ouvrir, encoder, pas, liberer };
