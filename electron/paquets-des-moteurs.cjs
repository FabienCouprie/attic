// electron/paquets-des-moteurs.cjs — Les noms des paquets et des fichiers que les canaux cherchent.
//
// SANS ONNXRUNTIME, ET C'EST TOUTE LA RAISON DE CE FICHIER. Ces noms vivaient dans les modules des
// moteurs, et `ipc-moteurs.cjs`, qui en a besoin pour dire ce qui manque avant tout calcul, chargeait
// donc `onnxruntime-node` dans le processus principal. Les moteurs calculent désormais dans des
// processus à part (`moteurs-a-part.cjs`) : le principal lit les noms ici, et les moteurs aussi.
"use strict";

/** Audiobox Aesthetics : un seul fichier, sous `oonx/`. */
const MODELE_ESTHETIQUE = "audiobox-aesthetics.onnx";

/**
 * Les deux paquets de text2midi, par leur précision : le dossier sous `oonx/`, et l'identifiant au manifeste.
 *
 * `-v2` : LE RÉGIME DE L'ENTRAÎNEMENT. Les paquets `text2midi` et `text2midi-fp16` portaient un décodeur
 * qui relisait toute la suite à chaque pas, dans le régime du `generate` publié ; un contenu neuf prend
 * un nom neuf, pour qu'un paquet déjà téléchargé ne passe pas pour l'autre.
 */
const PAQUETS_TEXT2MIDI = {
  fp32: { dossier: "text2midi-v2", id: "text2midi-v2" },
  fp16: { dossier: "text2midi-v2-fp16", id: "text2midi-v2-fp16" },
};

/** midi-model de SkyTNT : son paquet, et ses deux graphes. */
const PAQUET_SKYTNT = { dossier: "skytnt-midi", id: "skytnt-midi" };
const BASE_SKYTNT = "model_base.onnx";
const TOKEN_SKYTNT = "model_token.onnx";

/** midigenai : son paquet, son décodeur, et le tokeniseur que la page demande à l'ouverture. */
const PAQUET_MIDIGENAI = { dossier: "midigenai-v5", id: "midigenai-v5" };
const MODELE_MIDIGENAI = "decoder-wasm-int8.onnx";
const TOKENISEUR_MIDIGENAI = "tokenizer.json";

module.exports = {
  MODELE_ESTHETIQUE, PAQUETS_TEXT2MIDI, PAQUET_SKYTNT, BASE_SKYTNT, TOKEN_SKYTNT,
  PAQUET_MIDIGENAI, MODELE_MIDIGENAI, TOKENISEUR_MIDIGENAI,
};
