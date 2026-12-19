// electron/muscriptor.cjs — Appel d'audio.cpp pour transcrire un audio en MIDI.
//
// UN SEUL EXÉCUTABLE, DEUX TAILLES DU MÊME MODÈLE. `audiocpp_cli` porte cent vingt-cinq familles
// de modèles ; celle qui sert ici est `muscriptor`, et chaque GGUF embarque sa propre fiche de
// famille. Mesuré en le lançant depuis un dossier qui ne contenait que l'exécutable et ses
// bibliothèques : rien d'autre n'est nécessaire, et c'est pourquoi `scripts/outils-manifest.json`
// n'embarque pas les fiches.
//
// LE MOYEN REÇOIT `--guidance-scale 2`. Mesuré le 2026-12-17 sur `vocal-da-80bpm.wav` et sur des
// accords d'essai : avec le défaut (1, sans CFG), le medium ne rendait aucune note, là où le petit
// en rendait ; à 2, la valeur de l'étude d'échelle du papier MuScriptor, il en rend 23 sur le même
// vocal. Le petit garde le défaut, sans quoi ses sorties changeraient.
//
// LE DOS DE CALCUL SE NOMME EN DEUX MORCEAUX, là où `acestep.cpp` n'en demandait qu'un :
// `--backend vulkan --device 1` et non `--device Vulkan1`. La traduction se fait ici, de sorte que
// le nœud garde les mêmes identifiants de réglage que les autres nœuds à périphérique.
//
// L'AVANCEMENT REMONTE LIGNE À LIGNE. Une minute de musique prend une dizaine de secondes sur une
// carte et près d'une minute sur un processeur ; un nœud muet pendant ce temps passe pour un gel.
const path = require("path");
const fs = require("fs");
const os = require("os");

const { resoudreRessource } = require("./chemins-ressources.cjs");
const { lancerTravail } = require("./travaux.cjs");
const { calculDuPont } = require("./calcul-automatique.cjs");

/** @typedef {import("./chemins-ressources.cjs").ContexteRessources} ContexteRessources */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"muscriptor:transcrire">} Demande */
/** @typedef {import("../types/canaux-des-moteurs").ReponseDe<"muscriptor:transcrire">} Reponse */

/** @type {Record<string, { fichier: string, guidage: number | null }>} */
const MODELES = {
  petit: { fichier: "muscriptor-small-f32.gguf", guidage: null },
  moyen: { fichier: "muscriptor-medium-f32.gguf", guidage: 2 },
};

/** @param {string} variante */
function choixModele(variante) {
  return MODELES[variante] ?? MODELES.petit;
}

/**
 * Le nom du dos et l'index de carte, depuis l'identifiant de réglage du nœud.
 *
 * « AUTOMATIQUE », LA CHAÎNE VIDE, PREND LE SENS QUE `config.json` LUI DONNE (pièce C5) : le moteur
 * choisit, ou le processeur. Voir `electron/calcul-automatique.cjs`.
 *
 * @param {string} [reglage]
 * @returns {{ backend: string, device?: string }}
 */
function dosEtCarte(reglage) {
  const calcul = calculDuPont(reglage);
  if (!calcul) return { backend: "best" };
  const m = /^([A-Za-z]+)(\d*)$/.exec(calcul);
  if (!m) return { backend: "best" };
  return { backend: m[1].toLowerCase(), device: m[2] === "" ? undefined : m[2] };
}

/** @param {ContexteRessources} [contexte] */
function cheminBinaire(contexte) {
  const nom = "audiocpp_cli" + (process.platform === "win32" ? ".exe" : "");
  const trouve = resoudreRessource(path.join("bin", "audiocpp", nom), contexte);
  return trouve && fs.existsSync(trouve) ? trouve : nom;
}

/** Le GGUF, téléchargé à la demande ou livré : `resoudreRessource` sait les deux. */
// LE FICHIER EST DEMANDÉ, ET NON SON DOSSIER. Demander « audiocpp » rend le PREMIER dossier de ce
// nom qui existe, et celui de l'utilisateur passe devant par construction : un dossier qui porte
// l'un des deux modèles de cette racine faisait désigner l'autre là où il n'est pas. Ce module n'en
// a jamais souffert, le sien y étant toujours arrivé le premier ; le cloneur de voix, si, et le
// défaut est le même ici.
/**
 * @param {ContexteRessources} [contexte]
 * @param {string} [variante]
 */
function cheminModele(contexte, variante = "petit") {
  const { fichier } = choixModele(variante);
  return resoudreRessource(path.join("audiocpp", fichier), contexte)
    ?? path.resolve(__dirname, "..", "public", "audiocpp", fichier);
}

/**
 * Les arguments de `audiocpp_cli` pour une transcription, purs pour être éprouvés sans lancer le moteur.
 *
 * @param {{ modele: string, backend: string, device?: string, entree: string, midi: string, evenements: string,
 *   instruments?: string, maxJetons?: number, guidage?: number | null }} demande
 */
function argumentsMuscriptor({ modele, backend, device, entree, midi, evenements, instruments, maxJetons, guidage }) {
  const args = [
    "--task", "midi", "--family", "muscriptor", "--model", modele,
    "--backend", backend,
    ...(device === undefined ? [] : ["--device", device]),
    "--audio", entree, "--out", midi, "--text-out", evenements, "--metrics",
  ];
  if (instruments) args.push("--request-option", `instruments=${instruments}`);
  if (maxJetons) args.push("--max-tokens", String(maxJetons));
  if (guidage !== null && guidage !== undefined) args.push("--guidance-scale", String(guidage));
  return args;
}

/** @param {string} chemin */
function nettoyer(chemin) {
  try { if (fs.existsSync(chemin)) fs.rmSync(chemin, { recursive: true, force: true }); } catch { /* le temporaire reste, sans conséquence */ }
}

/**
 * Lance l'exécutable et rend sa sortie, en versant l'avancement au fur et à mesure.
 *
 * @param {string} binaire
 * @param {string[]} args
 * @param {(ligne: string) => void} [surLigne]
 */
function lancer(binaire, args, surLigne) {
  // LE LANCEUR VIT DANS `travaux.cjs`, QUI INSCRIT L'ENFANT AU REGISTRE. Ce corps était recopié
  // ici et dans l'autre module, mot pour mot ; deux copies auraient divergé sur l'inscription, et
  // un travail non inscrit est un travail qu'« Arrêter » ne peut pas tuer.
  return lancerTravail(binaire, args, surLigne);
}

/**
 * Le facteur de temps réel que le moteur a mesuré lui-même, lu dans son journal.
 *
 * @param {string} journal
 * @returns {import("../types/canaux-des-moteurs").RelevesDuMoteur}
 */
function relevesDuJournal(journal) {
  const nombre = (/** @type {string} */ cle) => {
    const m = new RegExp(`metrics\\.${cle}=([0-9.]+)`).exec(journal);
    return m ? Number(m[1]) : null;
  };
  return { murMs: nombre("wall_ms"), rtf: nombre("rtf"), residentMo: nombre("memory\\.peak_rss_mb") };
}

/**
 * Transcrit un WAV en MIDI.
 *
 * `options.audio` est un WAV complet, en octets. `options.instruments` est la liste de groupes
 * d'instruments que le moteur accepte, séparés par des virgules ; vide, il les cherche tous.
 *
 * @param {Partial<Demande>} [options]
 * @param {(ligne: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 * @returns {Promise<Reponse>}
 */
async function transcrire(options = {}, surAvancement, contexte) {
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-muscriptor-"));
  try {
    const variante = options.modele === "moyen" ? "moyen" : "petit";
    const { guidage } = choixModele(variante);
    const modele = cheminModele(contexte, variante);
    if (!fs.existsSync(modele)) return { ok: false, journal: `Modèle absent : ${modele}` };

    const entree = path.join(travail, "entree.wav");
    fs.writeFileSync(entree, Buffer.from(/** @type {Uint8Array} */ (options.audio)));
    const midi = path.join(travail, "sortie.mid");
    const evenements = path.join(travail, "sortie.json");

    const { backend, device } = dosEtCarte(options.calcul);
    const args = argumentsMuscriptor({
      modele, backend, device, entree, midi, evenements,
      instruments: options.instruments, maxJetons: options.maxJetons, guidage,
    });

    const { code, journal } = await lancer(cheminBinaire(contexte), args, surAvancement);
    if (code !== 0 || !fs.existsSync(midi)) return { ok: false, journal };
    return {
      ok: true,
      midi: fs.readFileSync(midi),
      evenements: fs.existsSync(evenements) ? fs.readFileSync(evenements, "utf8") : "",
      releves: relevesDuJournal(journal),
      journal,
    };
  } finally {
    nettoyer(travail);
  }
}

// `lancer` SORT D'ICI POUR `chatterbox.cjs`, qui emploie le même exécutable sur une autre famille.
// Deux copies de la lecture ligne à ligne du journal auraient fini par diverger.
module.exports = {
  transcrire, cheminBinaire, cheminModele, argumentsMuscriptor, choixModele, MODELES,
  dosEtCarte, lancer, relevesDuJournal,
};
