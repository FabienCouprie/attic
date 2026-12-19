// electron/chatterbox.cjs — Appel d'audio.cpp pour cloner une voix depuis un extrait.
//
// LE MÊME EXÉCUTABLE QUE LA TRANSCRIPTION MIDI, une autre famille. `audiocpp_cli` porte cent
// vingt-cinq familles ; celle-ci est `chatterbox`, et la tâche est `clon`. Le dos de calcul se
// nomme en deux morceaux, `--backend vulkan --device 1`, et la traduction se fait dans
// `muscriptor.cjs`, dont ce module reprend `dosEtCarte` plutôt que de l'écrire deux fois.
//
// IL N'A PAS DE VOIX À LUI, et c'est la première chose que la mesure a dite : une synthèse sans
// référence est refusée par « Chatterbox prepare requires speaker reference audio ». Ce n'est pas
// un synthétiseur à voix prédéfinies mais un cloneur, d'où une référence toujours exigée.
//
// LE BON DRAPEAU EST `--voice-ref`, ET IL A FALLU LE TROUVER. `--target-voice`, `--style-ref` et
// `--audio` existent tous les trois et sont tous les trois refusés par cette famille, avec le
// même message. Un drapeau qui existe n'est pas un drapeau qui sert.
//
// LA TRANSCRIPTION DE L'EXTRAIT EST FACULTATIVE, ce qui n'allait pas de soi : l'autre cloneur du
// même moteur, `omnivoice`, la REFUSE absente, contrairement à sa documentation. Ici le rendu sort
// sans elle ; `--reference-text` reste offert parce que le moteur l'accepte.
//
// MESURÉ SUR UNE RTX 2060, paquet q8 : facteur de temps réel 1,29 à 1,90 selon la longueur, pic de
// 3 668 MiB de mémoire de carte sur les 6 144 disponibles, sortie en 24 kHz mono.
const path = require("path");
const fs = require("fs");
const os = require("os");

const { resoudreRessource } = require("./chemins-ressources.cjs");
const { cheminBinaire, dosEtCarte, lancer, relevesDuJournal } = require("./muscriptor.cjs");
// LE REFUS DE MÉMOIRE SE LIT PAR LA FONCTION D'APOLLO, premier pont à en avoir eu besoin : le journal
// qu'elle lit est celui de tout audio.cpp, et une seconde lecture écrite ici divergerait de la sienne.
const { memoireRefusee } = require("./apollo.cjs");

/** @typedef {import("./chemins-ressources.cjs").ContexteRessources} ContexteRessources */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"chatterbox:cloner">} DemandeDeClonage */
/** @typedef {import("../types/canaux-des-moteurs").ReponseDe<"chatterbox:cloner">} ReponseDuClonage */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"chatterbox:convertir">} DemandeDeConversion */
/** @typedef {import("../types/canaux-des-moteurs").ReponseDe<"chatterbox:convertir">} ReponseDeLaConversion */

const MODELE = "chatterbox-q8_0.gguf";

/**
 * Le plus long passage sans blanc que le moteur reçoit, en caractères.
 *
 * LE MOTEUR DÉCOUPE LE TEXTE LUI-MÊME, en morceaux de 128 caractères au plus, aux fins de phrase,
 * aux sauts de ligne et aux espaces ASCII, et nulle part ailleurs. Un passage qui n'en a aucun part
 * donc entier dans un seul morceau, et la carte ne le tient pas. Relevé le 2026-12-12 sur une
 * RTX 2060 (6 144 Mio), découpage du moteur désactivé : 255 caractères d'un tenant passent, 285
 * tombent en « failed to allocate backend tensors », et cela sur une carte presque vide. Avec son
 * découpage, deux textes tombaient encore : une phrase de 790 caractères dont les espaces étaient
 * insécables, partie en un seul morceau, et un refrain « La-la-la… » de 298 caractères sans espace.
 * Leurs blancs rendus ordinaires et leurs traits d'union remplacés par des espaces, ils passent en
 * 7 et 4 morceaux.
 *
 * SOIXANTE-QUATRE, LA MOITIÉ D'UN MORCEAU DU MOTEUR : entre deux passages ainsi bornés, il trouve
 * toujours une espace où couper avant 128 caractères.
 */
const PASSAGE_MAX = 64;

/**
 * Où un passage trop long se coupe d'abord : traits d'union et tirets (la catégorie Unicode `Pd`,
 * qui les tient tous), soulignés, barres obliques.
 */
const SEPARATEURS = /[\p{Pd}_/]+/u;

/**
 * Coupe un passage trop long à ses séparateurs, puis ce qui reste trop long en tranches égales.
 *
 * @param {string} passage
 */
function couperPassage(passage) {
  return passage.split(SEPARATEURS).filter(Boolean)
    .flatMap((morceau) => {
      const tranches = [];
      for (let i = 0; i < morceau.length; i += PASSAGE_MAX) tranches.push(morceau.slice(i, i + PASSAGE_MAX));
      return tranches;
    })
    .join(" ");
}

/**
 * Le texte tel que le moteur le reçoit : ses blancs rendus ordinaires, ses passages trop longs coupés.
 *
 * LES BLANCS DEVIENNENT DES ESPACES ASCII, les sauts de ligne restant des sauts de ligne, où le
 * moteur coupe aussi. L'espace insécable de la typographie française, devant « : ; ! ? » ou dans
 * les nombres, n'est pas un point de coupe pour lui.
 *
 * UN PASSAGE DE PLUS DE `PASSAGE_MAX` CARACTÈRES SANS BLANC se coupe à ses séparateurs, remplacés
 * par une espace : « La-la-la » part « La la la ». Ce qui reste trop long se coupe tous les
 * `PASSAGE_MAX` caractères. Un passage plus court arrive tel quel, ses traits d'union compris.
 *
 * @param {unknown} texte
 */
function texteADire(texte) {
  return String(texte ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]/g, " ")
    .replace(/\S+/g, (passage) => (passage.length > PASSAGE_MAX ? couperPassage(passage) : passage))
    .trim();
}

/**
 * Les arguments du moteur pour un clonage.
 *
 * LE TEXTE PASSE PAR `texteADire` ICI, au seul endroit d'où il part vers le moteur : c'est ce que
 * le garde de `cloner-voix.test.ts` vérifie sur les arguments eux-mêmes.
 *
 * @param {Pick<DemandeDeClonage, "texte" | "langue" | "transcription" | "calcul">
 *   & { modele: string, reference: string, sortie: string }} demande
 */
function argumentsDuClonage({ modele, reference, sortie, texte, langue, transcription, calcul }) {
  const { backend, device } = dosEtCarte(calcul);
  const args = [
    "--task", "clon", "--family", "chatterbox", "--model", modele,
    "--backend", backend,
    ...(device === undefined ? [] : ["--device", device]),
    "--voice-ref", reference, "--text", texteADire(texte), "--out", sortie, "--metrics",
  ];
  if (langue) args.push("--language", langue);
  if (transcription) args.push("--reference-text", transcription);
  return args;
}

/**
 * Le GGUF, téléchargé à la demande ou livré : `resoudreRessource` sait les deux.
 *
 * LE FICHIER EST DEMANDÉ, ET NON SON DOSSIER, et c'est tout le sujet. Demander « audiocpp » rend
 * le PREMIER dossier de ce nom qui existe, et le dossier inscriptible de l'utilisateur passe
 * devant par construction : celui de Fabien ne contenait que le transcripteur MIDI, de sorte que
 * le chemin composé désignait un modèle qui n'y était pas, et le nœud répondait « Modèle absent »
 * alors que le fichier était bien livré sous `public/`. Un dossier qui existe n'est pas un
 * fichier qui existe.
 *
 * @param {ContexteRessources} [contexte]
 */
function cheminModele(contexte) {
  return resoudreRessource(path.join("audiocpp", MODELE), contexte)
    ?? path.resolve(__dirname, "..", "public", "audiocpp", MODELE);
}

/** @param {string} chemin */
function nettoyer(chemin) {
  try { if (fs.existsSync(chemin)) fs.rmSync(chemin, { recursive: true, force: true }); } catch { /* le temporaire reste, sans conséquence */ }
}

/**
 * Clone une voix : dit `options.texte` avec le timbre de `options.voix`.
 *
 * `options.voix` est un WAV complet, en octets. `options.langue` est un code que le moteur reçoit
 * tel quel ; vide, il décide seul. `options.transcription` est le texte de l'extrait, facultatif.
 *
 * @param {Partial<DemandeDeClonage>} [options]
 * @param {(ligne: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 * @returns {Promise<ReponseDuClonage>}
 */
async function cloner(options = {}, surAvancement, contexte) {
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-chatterbox-"));
  try {
    // MÊME ORDRE QUE LA CONVERSION, POUR LA MÊME RAISON : un refus d'entrée doit se prononcer que
    // les deux giga-octets de poids soient sur le disque ou non. C'est aussi le message le plus
    // utile — « brancher une voix » plutôt que « modèle absent » quand les deux manquent.
    if (!options.voix) return { ok: false, journal: "Brancher un audio de référence sur l'entrée « Voix »." };
    const texte = typeof options.texte === "string" ? options.texte.trim() : "";
    if (!texte) return { ok: false, journal: "Donner le texte à dire." };
    const modele = cheminModele(contexte);
    if (!fs.existsSync(modele)) return { ok: false, journal: `Modèle absent : ${modele}` };

    // LA RÉFÉRENCE VA DANS UN SOUS-DOSSIER, pour la même raison que l'audio source d'ACE-Step :
    // la sortie est cherchée par son nom dans le dossier de travail, et une entrée posée à côté
    // pourrait être prise pour elle.
    const entrees = path.join(travail, "entrees");
    fs.mkdirSync(entrees, { recursive: true });
    const reference = path.join(entrees, "voix.wav");
    fs.writeFileSync(reference, Buffer.from(/** @type {Uint8Array} */ (options.voix)));
    const sortie = path.join(travail, "clone.wav");

    const args = argumentsDuClonage({
      modele, reference, sortie, texte,
      langue: options.langue, transcription: options.transcription, calcul: options.calcul,
    });

    const { code, journal } = await lancer(cheminBinaire(contexte), args, surAvancement);
    // UN REFUS DE MÉMOIRE PART AVEC SES CHIFFRES, que le nœud dit dans la langue de l'interface ;
    // `memoire` vaut `null` pour tout autre échec, et le nœud garde alors la fin du journal.
    if (code !== 0 || !fs.existsSync(sortie)) return { ok: false, journal, memoire: memoireRefusee(journal) };
    return { ok: true, donnees: fs.readFileSync(sortie), releves: relevesDuJournal(journal), journal };
  } finally {
    nettoyer(travail);
  }
}

/**
 * Convertit une voix en une autre : les mots de la source, le timbre de la cible.
 *
 * LE MÊME MODÈLE QUE LE CLONAGE, ET C'EST TOUT L'INTÉRÊT. Sa fiche déclare trois tâches — `tts`,
 * `clone` et `vc` — et le GGUF est déjà livré pour « Cloner une voix ». La conversion de voix
 * n'a donc coûté aucun téléchargement, aucune licence de plus et aucune publication : 2 088 399 204
 * octets déjà sur la release, sous MIT.
 *
 * DEUX DRAPEAUX ET NON UN, contrairement au clonage : `--audio` porte la source, celle dont on
 * garde les mots, et `--target-voice` la cible, celle dont on prend le timbre. C'est l'inverse de
 * l'habitude du dépôt, où `--voice-ref` désigne la voix à imiter ; ici `--voice-ref` ne sert pas.
 *
 * MESURÉ LE 2026-10-23 SUR UN COUPLE DONT JE CONNAISSAIS L'ÉCART. Deux voix séparées de 0,4357
 * d'écart de timbre : le rendu tombe à **0,0343 de la cible** et reste à 0,3116 de la source, donc
 * il prend le timbre demandé presque entièrement. Et les mots sont ceux de la SOURCE, mot pour mot
 * selon la transcription, alors que la cible prononçait une autre phrase — ce qui rend la mesure
 * sans ambiguïté. Facteur de temps réel 0,566 sur une RTX 2060, durée conservée, 24 kHz mono.
 *
 * @param {Partial<DemandeDeConversion>} [options]
 * @param {(ligne: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 * @returns {Promise<ReponseDeLaConversion>}
 */
async function convertir(options = {}, surAvancement, contexte) {
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-chatterbox-vc-"));
  try {
    // LES DEUX ENTRÉES SE VÉRIFIENT AVANT LE MODÈLE, et l'ordre compte : un refus d'entrée doit se
    // prononcer que les deux giga-octets de poids soient sur le disque ou non. L'ordre inverse a
    // fait tomber l'intégration continue sur le pont voisin, où aucun modèle n'est présent.
    if (!options.source) return { ok: false, journal: "Brancher un audio sur l'entrée « Audio »." };
    if (!options.cible) return { ok: false, journal: "Brancher un audio sur l'entrée « Voix cible »." };
    const modele = cheminModele(contexte);
    if (!fs.existsSync(modele)) return { ok: false, journal: `Modèle absent : ${modele}` };

    // MÊME RAISON QUE POUR LE CLONAGE : les entrées vont dans un sous-dossier, la sortie étant
    // cherchée par son nom dans le dossier de travail.
    const entrees = path.join(travail, "entrees");
    fs.mkdirSync(entrees, { recursive: true });
    const source = path.join(entrees, "source.wav");
    const cible = path.join(entrees, "cible.wav");
    fs.writeFileSync(source, Buffer.from(/** @type {Uint8Array} */ (options.source)));
    fs.writeFileSync(cible, Buffer.from(/** @type {Uint8Array} */ (options.cible)));
    const sortie = path.join(travail, "converti.wav");

    const { backend, device } = dosEtCarte(options.calcul);
    const args = [
      "--task", "vc", "--family", "chatterbox", "--model", modele,
      "--backend", backend,
      ...(device === undefined ? [] : ["--device", device]),
      "--audio", source, "--target-voice", cible, "--out", sortie, "--metrics",
    ];
    if (options.graine !== undefined) args.push("--request-option", `seed=${options.graine}`);

    const { code, journal } = await lancer(cheminBinaire(contexte), args, surAvancement);
    if (code !== 0 || !fs.existsSync(sortie)) return { ok: false, journal };
    return { ok: true, donnees: fs.readFileSync(sortie), releves: relevesDuJournal(journal), journal };
  } finally {
    nettoyer(travail);
  }
}

module.exports = { cloner, convertir, cheminModele, texteADire, argumentsDuClonage, PASSAGE_MAX };
