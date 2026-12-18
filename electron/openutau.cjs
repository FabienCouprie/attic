// electron/openutau.cjs — Chanter une mélodie avec OpenUtau.Cli et la voix CHiAKi.
//
// DEUX APPELS, ET DEUX DE PLUS QUAND IL FAUT COMPTER LES SYLLABES. `ustx` écrit le projet à partir
// des notes et des paroles que la page a construites (`src/audio/openutau/partition.ts`) ; `render`
// phonémise puis chante, et son JSON porte les phonèmes et leurs instants. S'il y a moins de paroles
// que de notes, ou si un `+` suit un silence, un premier passage par `ustx` puis `phonemize` rend les
// phonèmes de chaque mot, et `openutau-syllabes.cjs` donne sa syllabe à chaque note.
//
// LE PROCESSEUR SEUL. Le pont passe toujours `--runner cpu` : mesuré le 2026-12-17 sur le portable
// officiel, le processeur rend une phrase française de cinq notes en 7,3 s, là où DirectML échoue
// sur un nœud Conv (`80070057`, paramètre incorrect). Le binaire publié ici n'embarque pas
// DirectML.dll, et le nœud n'offre donc aucun réglage de calcul.
//
// LA VOIX N'EST PAS DANS L'OUTIL. CHiAKi se télécharge à part depuis Hugging Face (voir
// `scripts/modeles-manifest.json`) ; le pont ne l'inclut jamais dans un paquet.
//
// LE SILENCE DE TÊTE EST RETIRÉ. OpenUtau place la première note au tic 1920, une mesure après le
// début du projet, pour laisser la place aux consonnes qui précèdent la note. Le rendu commence
// donc par 2,4 s de silence à 100 BPM ; `rognerSilence` le retire jusqu'à l'instant du premier
// phonème donné par OpenUtau, et à défaut jusqu'au premier échantillon non nul. Mesuré sur l'essai
// français : le premier phonème tombe à 2 345 ms, le premier son au seuil −60 dBFS à 2 354 ms après
// le début du WAV ; couper au tic 1920 aurait mangé les cinquante-cinq millisecondes du « b », et
// couper au premier phonème laisse 9 ms avant le premier son mesuré au seuil.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { resoudreRessource } = require("./chemins-ressources.cjs");
const { lancerTravail } = require("./travaux.cjs");
const {
  voyellesDuDictionnaire, syllabesLues, grouperParoles, syllabesNecessaires, repartirParoles,
} = require("./openutau-syllabes.cjs");

const PAQUET = { id: "chiaki" };
const RACINE_VOIX = "openutau/Chiaki";
const NOM_VOIX = "CHiAKi v1.8.1";

/**
 * Le dictionnaire où se lisent les voyelles. Un seul suffit pour toutes les langues : la table
 * `symbols` de `dsdict-en.yaml` est la même, ligne pour ligne, et nomme les phonèmes par langue.
 */
const DICTIONNAIRE_DES_VOYELLES = path.join("dsdur", "dsdict-fr-millefeuille.yaml");

/** @typedef {import("./chemins-ressources.cjs").ContexteRessources} ContexteRessources */
/** @typedef {import("./openutau-syllabes.cjs").EvenementMelodie} EvenementMelodie */
/** @typedef {import("./openutau-syllabes.cjs").Syllabe} Syllabe */
/**
 * Ce que la page demande : la partition, et les réglages du rendu, qu'elle peut taire.
 *
 * @typedef {{ partition?: { notes?: unknown, paroles?: unknown }, chargerHauteur?: boolean,
 *   pas?: unknown, pasVariance?: unknown, pasHauteur?: unknown, graine?: unknown }} DemandeDeChant
 */
/** @typedef {{ phoneme?: unknown, ms?: number, end_ms?: number, note?: number }} PhonemeOpenUtau */
/** @typedef {{ lyric?: unknown, tone?: number, tone_name?: unknown, ms?: number, end_ms?: number }} NoteOpenUtau */
/**
 * Ce que le binaire dit en JSON de son travail. Hors `ok`, rien n'y est garanti.
 *
 * @typedef {object} ResultatOpenUtau
 * @property {boolean} ok
 * @property {string} [command]
 * @property {{ message?: string }} [error]
 * @property {({ lyric?: string, message?: string } | null)[]} [errors]
 * @property {unknown} [warnings]
 * @property {{ singer_name?: string }[]} [tracks]
 * @property {{ duration_ms?: number, sample_rate?: number, channels?: number }[]} [outputs]
 * @property {{ phonemes?: PhonemeOpenUtau[], notes?: NoteOpenUtau[] }[]} [parts]
 */

/** @param {ContexteRessources} [contexte] */
function cheminBinaire(contexte) {
  const nom = "OpenUtau.Cli" + (process.platform === "win32" ? ".exe" : "");
  const trouve = resoudreRessource(path.join("bin", "openutau", nom), contexte);
  return trouve && fs.existsSync(trouve) ? trouve : null;
}

/** @param {ContexteRessources} [contexte] */
function cheminVoix(contexte) {
  const trouve = resoudreRessource(RACINE_VOIX, contexte);
  return trouve && fs.existsSync(path.join(trouve, "character.yaml")) ? trouve : null;
}

/**
 * @param {string} scorePath
 * @param {string} ustxPath
 */
function argumentsUstx(scorePath, ustxPath) {
  return ["ustx", scorePath, "--out", ustxPath, "--prefs", "default"];
}

/** @param {Omit<DemandeDeChant, "partition"> & { ustxPath: string, wavPath: string, voix: string }} options */
function argumentsRender(options) {
  const pas = (/** @type {unknown} */ valeur, /** @type {number} */ defaut) => Math.min(200, Math.max(1, Math.round(Number(valeur) || defaut)));
  const graine = Math.min(4294967295, Math.max(0, Math.round(Number(options.graine) || 0)));
  return [
    "render", options.ustxPath,
    "--out", options.wavPath,
    "--singer", options.voix,
    "--prefs", "default",
    "--load-pitch", options.chargerHauteur ? "untuned" : "none",
    "--steps", String(pas(options.pas, 20)),
    "--steps-variance", String(pas(options.pasVariance, 40)),
    "--steps-pitch", String(pas(options.pasHauteur, 10)),
    "--seed", String(graine),
    "--runner", "cpu",
  ];
}

/**
 * @param {string} ustxPath
 * @param {string} voix
 */
function argumentsPhonemize(ustxPath, voix) {
  return ["phonemize", ustxPath, "--singer", voix, "--prefs", "default"];
}

/**
 * Le dernier objet JSON porteur de `ok` dans un journal où stdout et stderr sont mêlés.
 *
 * SUR UN ÉCHEC, stderr FINIT PAR UN RÉSUMÉ `{ok:false,error:{code,message}}`, qui arrive APRÈS le
 * résultat complet de stdout. Ce résumé ne porte ni `command` ni `errors` : le prendre
 * écraserait les paroles fautives et leurs messages. Le résultat complet, reconnaissable à
 * `command`, l'emporte donc quand il existe ; à défaut, le dernier objet porteur de `ok` reste.
 *
 * @param {unknown} journal
 * @returns {ResultatOpenUtau | null}
 */
function lireJsonDeJournal(journal) {
  let trouve = null;
  let complet = null;
  for (const ligne of String(journal ?? "").split(/\r?\n/)) {
    const texte = ligne.trim();
    if (!texte.startsWith("{") || !texte.endsWith("}")) continue;
    try {
      const objet = JSON.parse(texte);
      if (!objet || typeof objet !== "object" || typeof objet.ok !== "boolean") continue;
      trouve = objet;
      if (typeof objet.command === "string") complet = objet;
    } catch { /* une ligne de journal qui ressemble à du JSON n'en est pas */ }
  }
  return complet ?? trouve;
}

/**
 * Retire le silence de tête d'un WAV PCM 16 bits, sans réécrire que les tailles RIFF et data.
 *
 * `debutMs` est l'instant du premier phonème donné par OpenUtau : le WAV commence alors exactement
 * sur son attaque, sans les trames de tête que le modèle ajoute avant la phrase (93 ms mesurées
 * sur l'essai français). Sans `debutMs`, un échantillon non nul suffit à commencer : le silence
 * d'OpenUtau est exactement à zéro, et s'arrêter à un seuil en décibels mangerait le début d'une
 * consonne douce.
 *
 * @param {Uint8Array} wav
 * @param {number} [debutMs]
 */
function rognerSilence(wav, debutMs) {
  const buf = Buffer.isBuffer(wav) ? wav : Buffer.from(wav);
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return buf;
  let pos = 12;
  let fmt = null;
  let dataStart = -1;
  let dataSize = 0;
  let dataSizeOffset = -1;
  while (pos + 8 <= buf.length) {
    const id = buf.toString("ascii", pos, pos + 4);
    const taille = buf.readUInt32LE(pos + 4);
    if (id === "fmt " && pos + 24 <= buf.length) {
      fmt = {
        format: buf.readUInt16LE(pos + 8),
        canaux: buf.readUInt16LE(pos + 10),
        sampleRate: buf.readUInt32LE(pos + 12),
        bits: buf.readUInt16LE(pos + 22),
      };
    } else if (id === "data") {
      dataStart = pos + 8;
      dataSize = Math.min(taille, buf.length - dataStart);
      dataSizeOffset = pos + 4;
      break;
    }
    pos += 8 + taille + (taille % 2);
  }
  if (dataStart < 0 || !fmt || fmt.format !== 1 || fmt.bits !== 16 || fmt.canaux < 1) return buf;
  const octetsFrame = fmt.canaux * 2;
  const trames = Math.floor(dataSize / octetsFrame);
  let premiere;
  if (Number.isFinite(debutMs) && fmt.sampleRate > 0) {
    premiere = Math.max(0, Math.min(trames, Math.round((/** @type {number} */ (debutMs) / 1000) * fmt.sampleRate)));
  }
  if (premiere === undefined || premiere === null) {
    premiere = trames;
    for (let i = 0; i < trames; i++) {
      let nonNul = false;
      for (let c = 0; c < fmt.canaux; c++) {
        if (buf.readInt16LE(dataStart + i * octetsFrame + c * 2) !== 0) { nonNul = true; break; }
      }
      if (nonNul) { premiere = i; break; }
    }
  }
  if (premiere <= 0 || premiere >= trames) return buf;
  const finData = dataStart + dataSize;
  const donnees = buf.subarray(dataStart + premiere * octetsFrame, finData);
  const sortie = Buffer.concat([buf.subarray(0, dataStart), donnees, buf.subarray(finData)]);
  sortie.writeUInt32LE(donnees.length, dataSizeOffset);
  sortie.writeUInt32LE(sortie.length - 8, 4);
  return sortie;
}

/**
 * Ce qu'OpenUtau reproche, une ligne par reproche différent : il répète le sien à chaque note.
 *
 * @param {ResultatOpenUtau | null} resultat
 * @param {unknown} journal
 */
function messageEchec(resultat, journal) {
  if (resultat && resultat.ok === false) {
    /** @type {Set<string>} */
    const morceaux = new Set();
    if (resultat.error?.message) morceaux.add(resultat.error.message);
    for (const erreur of resultat.errors ?? []) {
      if (erreur?.lyric) morceaux.add(`${erreur.lyric} : ${erreur.message}`);
      else if (erreur?.message) morceaux.add(erreur.message);
    }
    if (morceaux.size > 0) return [...morceaux].join("\n");
  }
  return String(journal ?? "");
}

/**
 * Écrit un score et en fait un projet. Rend `null` quand tout va bien, l'échec à rendre sinon.
 *
 * @param {string} binaire
 * @param {object} score
 * @param {string} scorePath
 * @param {string} ustxPath
 */
async function ecrireProjet(binaire, score, scorePath, ustxPath) {
  fs.writeFileSync(scorePath, Buffer.from(JSON.stringify(score, null, 2), "utf8"));
  const ustx = await lancerTravail(binaire, argumentsUstx(scorePath, ustxPath), undefined);
  const resultat = lireJsonDeJournal(ustx.journal);
  if (ustx.code === 0 && resultat?.ok && fs.existsSync(ustxPath)) return null;
  return { ok: false, journal: messageEchec(resultat, ustx.journal) };
}

/**
 * Les syllabes de chaque mot, lues dans les phonèmes qu'OpenUtau en rend. Chaque mot est dit une
 * fois, seul, entre deux silences.
 *
 * @param {{ binaire: string, voix: string, travail: string }} outil
 * @param {{ notes?: unknown, paroles?: unknown }} partition
 * @param {string[]} paroles
 * @returns {Promise<{ ok: true, syllabes: Map<string, Syllabe[]> } | { ok: false, journal: string }>}
 */
async function syllabesDesMots({ binaire, voix, travail }, partition, paroles) {
  const voyelles = voyellesDuDictionnaire(fs.readFileSync(path.join(voix, DICTIONNAIRE_DES_VOYELLES), "utf8"));
  if (voyelles.size === 0) {
    return { ok: false, journal: `Aucune voyelle dans ${DICTIONNAIRE_DES_VOYELLES} : reprendre la voix ${NOM_VOIX}.` };
  }
  const mots = [...new Set(grouperParoles(paroles).map((m) => m.mot))];
  const { paroles: _, ...entete } = partition;
  const ustxPath = path.join(travail, "mots.ustx");
  const echec = await ecrireProjet(binaire, {
    ...entete, notes: mots.flatMap((mot) => [[mot, 60, 480], { rest: 480 }]),
  }, path.join(travail, "mots.json"), ustxPath);
  if (echec) return { ok: false, journal: echec.journal };

  const lu = await lancerTravail(binaire, argumentsPhonemize(ustxPath, voix), undefined);
  const resultat = lireJsonDeJournal(lu.journal);
  if (lu.code !== 0 || !resultat?.ok) return { ok: false, journal: messageEchec(resultat, lu.journal) };
  return { ok: true, syllabes: syllabesLues(mots, resultat.parts?.[0]?.phonemes ?? [], voyelles) };
}

/** @param {string} chemin */
function nettoyer(chemin) {
  try { if (fs.existsSync(chemin)) fs.rmSync(chemin, { recursive: true, force: true }); } catch { /* le temporaire reste */ }
}

/**
 * @param {DemandeDeChant} [options]
 * @param {(ligne: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 */
async function rendre(options = {}, surAvancement, contexte) {
  const binaire = cheminBinaire(contexte);
  if (!binaire) return { ok: false, journal: "Outil OpenUtau.Cli absent : lancer « npm run outils » ou reconstruire l'outil." };
  const voix = cheminVoix(contexte);
  if (!voix) return { ok: false, journal: `Voix ${NOM_VOIX} absente : la prendre depuis le panneau des modèles.` };
  const partition = options.partition;
  if (!partition || typeof partition !== "object" || !Array.isArray(partition.notes) || partition.notes.length === 0) {
    return { ok: false, journal: "Partition OpenUtau absente ou vide." };
  }
  const evenements = /** @type {EvenementMelodie[]} */ (partition.notes);
  const paroles = Array.isArray(partition.paroles) ? partition.paroles.map(String) : [];
  const compteDeNotes = evenements.filter((e) => Array.isArray(e)).length;
  if (paroles.length === 0 || paroles.length > compteDeNotes) {
    return { ok: false, journal: `Partition OpenUtau illisible : ${paroles.length} paroles pour ${compteDeNotes} notes.` };
  }

  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-openutau-"));
  try {
    const ustxPath = path.join(travail, "chant.ustx");
    const wavPath = path.join(travail, "chant.wav");

    /** @type {Map<string, Syllabe[]>} */
    let syllabes = new Map();
    if (syllabesNecessaires(evenements, paroles)) {
      const lues = await syllabesDesMots({ binaire, voix, travail }, partition, paroles);
      if (!lues.ok) return lues;
      syllabes = lues.syllabes;
    }
    const { notes: chantees, sansParole } = repartirParoles(evenements, paroles, syllabes);
    const { paroles: _, ...entete } = partition;
    const echec = await ecrireProjet(
      binaire, { ...entete, notes: chantees }, path.join(travail, "score.json"), ustxPath,
    );
    if (echec) return echec;

    const args = argumentsRender({
      ustxPath, wavPath, voix,
      chargerHauteur: options.chargerHauteur !== false,
      pas: options.pas, pasVariance: options.pasVariance, pasHauteur: options.pasHauteur,
      graine: options.graine,
    });
    const rendu = await lancerTravail(binaire, args, surAvancement);
    const resultat = lireJsonDeJournal(rendu.journal);
    if (rendu.code !== 0 || !resultat?.ok || !fs.existsSync(wavPath)) {
      return { ok: false, journal: messageEchec(resultat, rendu.journal) };
    }

    const parties = Array.isArray(resultat.parts) ? resultat.parts : [];
    const phonemes = parties.flatMap((partie) => (partie.phonemes ?? [])
      .filter((p) => p && typeof p.phoneme === "string")
      .map((p) => ({
        phoneme: p.phoneme,
        ms: Number(p.ms ?? 0),
        endMs: Number(p.end_ms ?? p.ms ?? 0),
        note: Number(p.note ?? 0),
      })));
    const notes = parties.flatMap((partie) => (partie.notes ?? [])
      .map((n) => ({
        lyric: String(n.lyric ?? ""),
        tone: Number(n.tone ?? 0),
        toneName: String(n.tone_name ?? ""),
        ms: Number(n.ms ?? 0),
        endMs: Number(n.end_ms ?? 0),
      })));
    const sortie = Array.isArray(resultat.outputs) && resultat.outputs[0] ? resultat.outputs[0] : {};
    const premierMs = Number(parties[0]?.phonemes?.[0]?.ms);
    return {
      ok: true,
      donnees: rognerSilence(fs.readFileSync(wavPath), Number.isFinite(premierMs) ? premierMs : undefined),
      nom: "chant.wav",
      journal: Array.isArray(resultat.warnings) ? resultat.warnings.join(" ; ") : "",
      rapport: {
        singerName: resultat.tracks?.[0]?.singer_name ?? NOM_VOIX,
        dureeSourceSec: Number(sortie.duration_ms ?? 0) / 1000,
        sampleRate: Number(sortie.sample_rate ?? 44100),
        canaux: Number(sortie.channels ?? 1),
        sansParole,
        notes,
        phonemes,
      },
    };
  } finally {
    nettoyer(travail);
  }
}

module.exports = {
  PAQUET, RACINE_VOIX, NOM_VOIX, cheminBinaire, cheminVoix, argumentsUstx, argumentsRender,
  argumentsPhonemize, lireJsonDeJournal, messageEchec, rognerSilence, rendre,
};
