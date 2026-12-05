// electron/text2midi.cjs — Les deux passes de text2midi, et rien d'autre : l'encodeur une fois, le décodeur
// à chaque pas.
//
// LA BOUCLE VIT DANS LA PAGE, ET C'EST VOULU. Le tokeniseur du texte, le décodage contraint par les
// champs, le tirage et l'écriture du MIDI sont en TypeScript, éprouvés contre le code de référence
// (`src/audio/text2midi-*.ts`). Ici ne restent que les graphes ONNX, qu'un `require` de Node ouvre et que
// la page ne peut pas ouvrir. Un pas coûte de 0,1 à 3 s selon la longueur et le périphérique ; l'aller et
// retour du message, moins d'une milliseconde. La page peut donc s'arrêter entre deux pas, et dire où elle
// en est, sans que ce fichier ait à le savoir.
//
// LA MÉMOIRE DE L'ENCODEUR RESTE ICI, sous un numéro que la page reçoit : elle ne change pas d'un pas à
// l'autre, et la renvoyer à chaque pas ferait voyager des dizaines de kilo-octets pour rien. La page la
// rend par `liberer` ; au-delà de quatre, la plus ancienne est oubliée, pour qu'une page qui a fermé sans
// rendre ne garde rien indéfiniment.
//
// LES DEUX PAQUETS NE SE SERVENT PAS DE LA MÊME FAÇON (décision D4 de Fabien du 2026-12-05) :
//   — `text2midi`, en float32, sur la carte ou au processeur ; « Automatique » replie ;
//   — `text2midi-fp16`, en float16, SUR LA CARTE SEULEMENT. Au processeur, onnxruntime le calcule dix fois
//     plus lentement que le float32 (mesuré au lot 1) : « Automatique » n'y replie donc pas, et
//     « Processeur » est refusé en le disant, plutôt que de faire attendre des heures.
"use strict";

const ort = require("onnxruntime-node");
const fs = require("fs");
const path = require("path");
const { fournisseurDirectML, fournisseurOnnx } = require("./calcul-automatique.cjs");

/** Les deux paquets, par leur précision : le dossier sous `oonx/`, et l'identifiant au manifeste. */
const PAQUETS = {
  fp32: { dossier: "text2midi", id: "text2midi" },
  fp16: { dossier: "text2midi-fp16", id: "text2midi-fp16" },
};

/** Les fournisseurs essayés pour chaque choix de « Calcul », en float32 : la règle de SDXS. */
const FOURNISSEURS = {
  auto: ["dml", "cpu"],
  carte: ["dml"],
  processeur: ["cpu"],
};

/** Les fournisseurs pour une précision et un réglage « Calcul ». Le float16 refuse le processeur. */
function fournisseursPour(precision, calcul) {
  const choix = fournisseurDirectML(calcul);
  const liste = FOURNISSEURS[choix] ?? FOURNISSEURS.auto;
  if (precision !== "fp16") return liste;
  const carte = liste.filter((f) => f !== "cpu");
  if (!carte.length) {
    throw new Error("La précision float16 ne se calcule que sur la carte graphique : au processeur, elle serait dix fois plus lente que le float32. Choisir « Float32 », ou une carte dans « Calcul ».");
  }
  return carte;
}

/** Les paquets ouverts, par clé ; et ceux qui s'ouvrent, pour que deux appels simultanés n'en ouvrent qu'un. */
const ouverts = new Map();
const ouvertures = new Map();
const memoires = new Map();
let prochainNumero = 1;
const MEMOIRES_GARDEES = 4;

/** Le vocabulaire REMI et le tokeniseur du texte, lus dans le paquet. */
function lireRessources(dossier) {
  const vocab = JSON.parse(fs.readFileSync(path.join(dossier, "vocab_remi.json"), "utf8"));
  if (!Array.isArray(vocab?.jetons)) throw new Error(`Vocabulaire illisible dans ${dossier}`);
  return { jetons: vocab.jetons, spiece: fs.readFileSync(path.join(dossier, "spiece.model")) };
}

/**
 * Les deux sessions du paquet, sur le premier fournisseur qui les ouvre toutes deux.
 *
 * GARDÉES D'UN APPEL À L'AUTRE, et le réglage entre dans la clé : en changer doit rouvrir les graphes
 * sur l'autre périphérique, sans quoi le réglage ne changerait rien.
 */
function ouvrir(dossier, precision, calcul) {
  const cle = `${dossier}|${precision}|${calcul}`;
  if (ouverts.has(cle)) return Promise.resolve(ouverts.get(cle));
  if (!ouvertures.has(cle)) ouvertures.set(cle, ouvrirDeFait(cle, dossier, precision, calcul).finally(() => ouvertures.delete(cle)));
  return ouvertures.get(cle);
}

/** Un paquet qu'une composition emploie encore : une mémoire de l'encodeur, ou un encodage en cours. */
const enUsage = (o) => o.encodages > 0 || [...memoires.values()].some((m) => m.sessions === o);

/**
 * Rend les graphes que rien n'emploie.
 *
 * UN PAQUET FLOAT32 TIENT 1,5 GO DE CARTE, et les graphes d'avant sont rendus avant d'en ouvrir
 * d'autres. SAUF CEUX QU'UNE COMPOSITION EMPLOIE : deux « Composer un MIDI » d'un même graphe, l'un en
 * float32 et l'autre en float16, tournent ensemble, et fermer le paquet de l'un ferait échouer son pas
 * suivant.
 */
async function fermerInutilises() {
  const inutilises = [...ouverts].filter(([, o]) => !enUsage(o));
  for (const [cle] of inutilises) ouverts.delete(cle);
  await Promise.all(inutilises.flatMap(([, o]) => [o.encodeur, o.decodeur]).map((s) => s.release().catch(() => {})));
}

async function ouvrirDeFait(cle, dossier, precision, calcul) {
  if (!fs.existsSync(path.join(dossier, "decodeur.onnx"))) throw new Error(`Paquet text2midi introuvable : ${dossier}`);
  await fermerInutilises();
  let dernierRefus = null;
  for (const fournisseur of fournisseursPour(precision, calcul)) {
    const sessions = [];
    try {
      // `"dml"` PORTE LE NUMÉRO DE LA CARTE RETENUE, ou celui de la carte que le réglage nomme : voir
      // `calcul-automatique.cjs`.
      const fourni = await fournisseurOnnx(fournisseur, calcul);
      const options = { executionProviders: [fourni], logSeverityLevel: 3 };
      for (const fichier of ["encodeur.onnx", "decodeur.onnx"]) {
        sessions.push(await ort.InferenceSession.create(path.join(dossier, fichier), options));
      }
      const ouvert = { cle, encodeur: sessions[0], decodeur: sessions[1], fournisseur, encodages: 0, ...lireRessources(dossier) };
      ouverts.set(cle, ouvert);
      return ouvert;
    } catch (erreur) {
      await Promise.all(sessions.map((s) => s.release().catch(() => {})));
      dernierRefus = erreur;
    }
  }
  throw dernierRefus ?? new Error("Aucun fournisseur de calcul n'a pu ouvrir text2midi.");
}

const entiers64 = (liste) => BigInt64Array.from(liste, (x) => BigInt(x));

/** Le texte encodé, gardé sous un numéro. `ids` sont ceux du tokeniseur T5, `</s>` compris. */
async function encoder(sessions, ids) {
  const n = ids.length;
  // L'ENCODAGE TIENT LE PAQUET OUVERT dès son début : la mémoire n'existe qu'à sa fin.
  sessions.encodages++;
  let sortie;
  try {
    sortie = await sessions.encodeur.run({
      input_ids: new ort.Tensor("int64", entiers64(ids), [1, n]),
      attention_mask: new ort.Tensor("int64", entiers64(new Array(n).fill(1)), [1, n]),
    });
  } finally {
    sessions.encodages--;
  }
  const numero = prochainNumero++;
  memoires.set(numero, { sessions, memoire: sortie.memoire });
  while (memoires.size > MEMOIRES_GARDEES) memoires.delete(memoires.keys().next().value);
  return numero;
}

/** Les logits du dernier pas, pour la suite de jetons donnée (BOS en tête). */
async function pas(numero, jetons) {
  const garde = memoires.get(numero);
  if (!garde) throw new Error("La mémoire de l'encodeur n'est plus là : relancer la composition.");
  const sortie = await garde.sessions.decodeur.run({
    jetons: new ort.Tensor("int64", entiers64(jetons), [1, jetons.length]),
    memoire: garde.memoire,
  });
  return Float32Array.from(sortie.logits.data);
}

function liberer(numero) {
  memoires.delete(numero);
}

module.exports = { PAQUETS, FOURNISSEURS, fournisseursPour, ouvrir, encoder, pas, liberer };
