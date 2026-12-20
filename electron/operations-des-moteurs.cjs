// electron/operations-des-moteurs.cjs — Ce que les sept moteurs ONNX savent faire, une opération par canal.
//
// CE FICHIER TOURNE DANS LES PROCESSUS DE CALCUL, et le principal ne doit jamais le charger : il mène à
// `onnxruntime-node`, dont chaque pas tient le fil qui l'appelle jusqu'à sa fin. Voir
// `moteurs-a-part.cjs`, qui le dit avec les mesures, et `moteurs-hors-du-principal.test.ts`, qui le tient.
//
// TOUT CE QUI ENTRE ET TOUT CE QUI SORT SE RECOPIE d'un processus à l'autre : des textes, des nombres, des
// tableaux. Une session ouverte ne voyage pas. `text2midi:ouvrir` rend donc ce que la page lit d'un paquet
// ouvert, et `text2midi:encoder` le rouvre par son nom, que le moteur retrouve dans son cache.
//
// CHAQUE MOTEUR SE CHARGE À SON PREMIER APPEL : un processus ne sert qu'un moteur, et n'a pas à payer les
// six autres. Les cas de test remplacent ainsi un moteur dans son module, et l'opération le prend.
"use strict";

const OPERATIONS = {
  "demucs:separer": (/** @type {{ modelePath: string, canaux: Float32Array[], chevauchement?: number, nbStems: number }} */
    { modelePath, canaux, chevauchement, nbStems }) => require("./demucs.cjs").separerDemucs(modelePath, canaux, undefined, chevauchement, nbStems),

  "stable-audio-3:generer": (/** @type {Parameters<typeof import("./stable-audio-3.cjs").generate>[0]} */ options) =>
    require("./stable-audio-3.cjs").generate(options),

  "esthetique:noter-tranche": (/** @type {{ cheminModele: string, signal: Float32Array, utiles: number }} */
    { cheminModele, signal, utiles }) => require("./esthetique.cjs").noterTranche(cheminModele, signal, utiles),

  "sdxs-image:generer": (/** @type {{ prompt: string, seed: number, modelDir: string, calcul?: string }} */ options) =>
    require("./sdxs-image.cjs").generate(options),

  "text2midi:ouvrir": async (/** @type {{ dossier: string, precision: string, calcul: string }} */ { dossier, precision, calcul }) => {
    const { jetons, spiece, fournisseur } = await require("./text2midi.cjs").ouvrir(dossier, precision, calcul);
    return { jetons, spiece: new Uint8Array(spiece), fournisseur };
  },
  "text2midi:encoder": async (/** @type {{ dossier: string, precision: string, calcul: string, ids: number[] }} */ { dossier, precision, calcul, ids }) => {
    const { ouvrir, encoder } = require("./text2midi.cjs");
    return { numero: await encoder(await ouvrir(dossier, precision, calcul), ids) };
  },
  "text2midi:pas": async (/** @type {{ numero: number, jetons: readonly number[] }} */ { numero, jetons }) =>
    ({ logits: await require("./text2midi.cjs").pas(numero, jetons) }),
  "text2midi:liberer": (/** @type {{ numero: number }} */ { numero }) => require("./text2midi.cjs").liberer(numero),

  "skytnt:ouvrir": async (/** @type {{ dossier: string }} */ { dossier }) => {
    const ouvert = await require("./skytnt.cjs").ouvrirModele(dossier);
    return { fournisseur: ouvert.fournisseur, paquet: ouvert.paquet, dossier: ouvert.dossier };
  },
  // LE PAQUET SE ROUVRE S'IL LE FAUT : « Arrêter » dans une autre fenêtre, ou le temps passé sans calcul, a pu
  // fermer le processus depuis l'ouverture, et ce flux-ci n'y est encore pour rien.
  "skytnt:demarrer": async (/** @type {{ dossier: string }} */ { dossier }) => {
    const { ouvrirModele, demarrer } = require("./skytnt.cjs");
    await ouvrirModele(dossier);
    return { numero: demarrer() };
  },
  "skytnt:base": async (/** @type {{ numero: number, x: number[][] }} */ { numero, x }) =>
    ({ hidden: await require("./skytnt.cjs").basePas(numero, x) }),
  "skytnt:token": async (/** @type {{ numero: number, hidden?: Float32Array, jeton?: number }} */ { numero, ...options }) =>
    ({ logits: await require("./skytnt.cjs").tokenPas(numero, options) }),
  "skytnt:liberer": (/** @type {{ numero: number }} */ { numero }) => require("./skytnt.cjs").liberer(numero),

  "midigenai:ouvrir": async (/** @type {{ dossier: string }} */ { dossier }) => {
    const { tokenizer, fournisseur, paquet, dossier: ouvert } = await require("./midigenai.cjs").ouvrirModele(dossier);
    return { tokenizer, fournisseur, paquet, dossier: ouvert };
  },
  // LE PAQUET SE ROUVRE S'IL LE FAUT, comme à `skytnt:demarrer`.
  "midigenai:demarrer": async (/** @type {{ dossier: string }} */ { dossier }) => {
    const { ouvrirModele, demarrer } = require("./midigenai.cjs");
    await ouvrirModele(dossier);
    return { numero: demarrer() };
  },
  "midigenai:pas": async (/** @type {{ numero: number, ids: number[] }} */ { numero, ids }) =>
    ({ logits: await require("./midigenai.cjs").pas(numero, ids) }),
  "midigenai:liberer": (/** @type {{ numero: number }} */ { numero }) => require("./midigenai.cjs").liberer(numero),
};

/**
 * Fait l'opération d'un canal dans le processus qui appelle : c'est ce que fait un processus de calcul, et ce
 * qu'un cas de test donne à `ipc-moteurs.cjs` à la place des processus à part.
 *
 * @type {import("./moteurs-a-part.cjs").Demander}
 */
const demanderSurPlace = async (canal, options) => /** @type {any} */ (OPERATIONS[canal])(options ?? {});

module.exports = { OPERATIONS, demanderSurPlace };
