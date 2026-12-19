// electron/sdcpp.cjs — Appel de stable-diffusion.cpp pour tirer une image d'un texte.
//
// DEUX FAMILLES, UN SEUL EXÉCUTABLE. `sd-cli` porte toutes les familles d'images que
// stable-diffusion.cpp connaît : MOSS-Image d'OpenMOSS (quatre fichiers, dont le tokeniseur que le
// moteur exige à part) et FLUX.2 [klein] 4B (trois fichiers, sans tokeniseur séparé). Chaque
// famille garde ses fichiers, ses arguments et son dossier de travail.
//
// MESURÉ LE 2026-10-28 sur une RTX 2060 par Vulkan, 20 étapes, guidage 3 : 156 s en 512 × 512,
// 720 s en 1024 × 1024. Le temps est celui du calcul : poser le transformeur sur la carte et
// l'encodeur au processeur ne gagne rien sur l'échantillonnage.
//
// LE PROMPT PASSE PAR UN FICHIER, et c'est ce qui lui permet d'être un JSON de mise en page portant
// des accents. Écrit sur la ligne de commande, il traverserait l'encodage de Windows.
//
// « AUTOMATIQUE » NE PASSE RIEN : sd.cpp place lui-même les poids, et prend la carte discrète. Les
// autres choix se passent tels quels à `--backend`, sous les noms de `sd-cli --list-devices`.
//
// L'AVANCEMENT REMONTE ÉTAPE PAR ÉTAPE. La barre de sd.cpp avance par retour chariot seul, d'où le
// séparateur donné à `lancerTravail`, et seules les étapes de l'échantillonnage sont relayées.
//
// UNE IMAGE DE DÉPART PASSE PAR `-i` ET `--strength`, demandé par Fabien le 2026-11-26. Elle est
// écrite dans le dossier de travail, retiré avec lui. Relevé ce jour-là sur la version épinglée :
// le moteur recadre l'image au centre au rapport de `-W` × `-H` puis la met à cette taille ; il fait
// ⌊étapes × force⌋ + 1 étapes, et part du bruit pur quand ce compte atteint `--steps` (0,95 sur 20
// étapes rend l'image d'un tirage sans image de départ, au pixel près) ; il lit le PNG et le JPEG à
// leur contenu, mais le WebP SEULEMENT SOUS L'EXTENSION `.webp`, d'où `extensionDepart`.
const path = require("path");
const fs = require("fs");
const os = require("os");

const { resoudreRessource } = require("./chemins-ressources.cjs");
const { lancerTravail } = require("./travaux.cjs");
const { calculDuPont } = require("./calcul-automatique.cjs");

/** @typedef {import("./chemins-ressources.cjs").ContexteRessources} ContexteRessources */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"sdcpp:moss">} DemandeDeMoss */
/** @typedef {import("../types/canaux-des-moteurs").ReponseDe<"sdcpp:moss">} ReponseDImage */
/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"sdcpp:klein">} DemandeDeKlein */

/** Les quatre fichiers de MOSS-Image, sous la racine `sdcpp`, chacun résolu pour lui-même. */
const FICHIERS = {
  diffusion: "moss-image-sft-q4_k.gguf",
  llm: "qwen3.5-9b-q4_k_m.gguf",
  vae: "flux2-vae.safetensors",
  tokenizer: "moss-image-tokenizer.json",
};

/** Les trois fichiers de FLUX.2 [klein] 4B ; le VAE est celui de FLUX.2, partagé avec MOSS-Image. */
const FICHIERS_KLEIN = {
  diffusion: "flux-2-klein-4b-q4_0.gguf",
  llm: "qwen3-4b-q4_k_m.gguf",
  vae: "flux2-vae.safetensors",
};

/** @type {Record<string, Record<string, string>>} */
const FICHIERS_PAR_FAMILLE = { moss: FICHIERS, klein: FICHIERS_KLEIN };

/** @param {ContexteRessources} [contexte] */
function cheminBinaire(contexte) {
  const nom = "sd-cli" + (process.platform === "win32" ? ".exe" : "");
  const trouve = resoudreRessource(path.join("bin", "sdcpp", nom), contexte);
  return trouve && fs.existsSync(trouve) ? trouve : nom;
}

/**
 * Le chemin de chaque fichier de la famille, téléchargés à la demande ou posés à la main.
 *
 * @param {ContexteRessources} [contexte]
 * @param {string} [famille]
 */
function cheminsModele(contexte, famille = "moss") {
  const fichiers = FICHIERS_PAR_FAMILLE[famille] ?? FICHIERS;
  /** @type {Record<string, string>} */
  const chemins = {};
  for (const [role, nom] of Object.entries(fichiers)) {
    chemins[role] = resoudreRessource(path.join("sdcpp", nom), contexte)
      ?? path.resolve(__dirname, "..", "public", "sdcpp", nom);
  }
  return chemins;
}

/**
 * Les fichiers qui manquent, par leur nom : vide quand tout est là.
 *
 * @param {ContexteRessources} [contexte]
 * @param {string} [famille]
 */
function fichiersManquants(contexte, famille = "moss") {
  const fichiers = FICHIERS_PAR_FAMILLE[famille] ?? FICHIERS;
  const chemins = cheminsModele(contexte, famille);
  return Object.entries(chemins).filter(([, c]) => !fs.existsSync(c)).map(([role]) => fichiers[role]);
}

/**
 * Les arguments de `sd-cli`. Purs, pour être éprouvés sans lancer le moteur. `depart` est le chemin
 * de l'image de départ, ou `null` ; `force` est alors la part redessinée, entre 0 et 1.
 *
 * @param {Partial<Omit<DemandeDeMoss, "negatif" | "depart">>
 *   & { modele: Record<string, string>, prompt: string, negatif?: string | null, depart?: string | null, sortie: string }} demande
 */
function argumentsMoss({ modele, prompt, negatif, depart, force, sortie, graine, etapes, guidage, largeur, hauteur, calcul }) {
  return [
    "--diffusion-model", modele.diffusion, "--llm", modele.llm,
    "--vae", modele.vae, "--tokenizer", modele.tokenizer,
    "--prompt-file", prompt,
    ...(negatif ? ["--negative-prompt-file", negatif] : []),
    ...(depart ? ["-i", depart, "--strength", String(Math.min(1, Math.max(0, Number(force) || 0)))] : []),
    "--steps", String(etapes), "--cfg-scale", String(guidage), "-s", String(graine),
    "-W", String(largeur), "-H", String(hauteur),
    ...(calcul ? ["--backend", calcul] : []),
    "-o", sortie,
  ];
}

/**
 * Les arguments de `sd-cli` pour FLUX.2 [klein] 4B. Le modèle est distillé pour quatre étapes et
 * un guidage de 1,0 ; sans image de référence il part du bruit seul, avec `-r` il édite l'image.
 * Le tokeniseur de Qwen3 n'est pas passé à part : Klein n'en a pas besoin.
 *
 * @param {Partial<Omit<DemandeDeKlein, "reference">>
 *   & { modele: Record<string, string>, prompt: string, reference?: string | null, sortie: string }} demande
 */
function argumentsKlein({ modele, prompt, reference, sortie, graine, etapes, guidage, largeur, hauteur, calcul }) {
  return [
    "--diffusion-model", modele.diffusion, "--llm", modele.llm,
    "--vae", modele.vae,
    "--prompt-file", prompt,
    ...(reference ? ["-r", reference] : []),
    "--steps", String(etapes), "--cfg-scale", String(guidage),
    "--sampling-method", "euler",
    "-s", String(graine),
    "-W", String(largeur), "-H", String(hauteur),
    ...(calcul ? ["--backend", calcul] : []),
    "-o", sortie,
  ];
}

/**
 * L'extension sous laquelle écrire l'image de départ : le moteur ne reconnaît le WebP qu'à elle.
 *
 * @param {Uint8Array} octets
 */
function extensionDepart(octets) {
  const ascii = (/** @type {number} */ debut, /** @type {number} */ fin) => String.fromCharCode(...octets.subarray(debut, fin));
  return octets.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP" ? "webp" : "png";
}

/**
 * Écrit l'image de départ dans le dossier de travail, et rend son chemin ; `null` sans image.
 *
 * @param {string} travail
 * @param {Uint8Array} [depart]
 */
async function ecrireDepart(travail, depart) {
  if (!depart || depart.length === 0) return null;
  const octets = Buffer.from(depart);
  const chemin = path.join(travail, `depart.${extensionDepart(octets)}`);
  await fs.promises.writeFile(chemin, octets);
  return chemin;
}

/**
 * L'extension réelle d'une image de référence : PNG, JPEG ou WebP, lue sur ses octets.
 *
 * @param {Uint8Array} octets
 */
function extensionReference(octets) {
  const ascii = (/** @type {number} */ debut, /** @type {number} */ fin) => String.fromCharCode(...octets.subarray(debut, fin));
  if (octets.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (octets.length >= 2 && octets[0] === 0xff && octets[1] === 0xd8) return "jpg";
  return "png";
}

/**
 * Écrit l'image de référence de Klein dans le dossier de travail ; `null` sans image.
 *
 * @param {string} travail
 * @param {Uint8Array} [reference]
 */
async function ecrireReference(travail, reference) {
  if (!reference || reference.length === 0) return null;
  const octets = Buffer.from(reference);
  const chemin = path.join(travail, `reference.${extensionReference(octets)}`);
  await fs.promises.writeFile(chemin, octets);
  return chemin;
}

/**
 * L'étape d'échantillonnage qu'une ligne de la barre annonce, ou `null` pour toute autre ligne.
 *
 * @param {string} ligne
 */
function etapeDeLigne(ligne) {
  const m = /\|\s*(\d+)\/(\d+)\s*-\s*[\d.]+\s*(?:s\/it|it\/s)/.exec(ligne);
  return m ? { faite: Number(m[1]), total: Number(m[2]) } : null;
}

/** @param {string} chemin */
function nettoyer(chemin) {
  try { if (fs.existsSync(chemin)) fs.rmSync(chemin, { recursive: true, force: true }); } catch { /* le temporaire reste, sans conséquence */ }
}

/**
 * Tire une image d'un texte, en PNG, depuis le bruit ou depuis l'image de départ dont `options.depart`
 * porte les octets, redessinée à la part `options.force`.
 *
 * `surAvancement` reçoit « 12/20 » à chaque étape. Rend `{ ok, png, journal }`.
 *
 * @param {Partial<DemandeDeMoss>} [options]  les réglages du nœud, tels que le pont les reçoit du rendu.
 * @param {(etape: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 * @returns {Promise<ReponseDImage>}
 */
async function genererMoss(options = {}, surAvancement, contexte) {
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-moss-"));
  try {
    const manquants = fichiersManquants(contexte);
    if (manquants.length > 0) return { ok: false, modeleAbsent: true, journal: `Modèle absent : ${manquants.join(", ")}` };
    const prompt = path.join(travail, "prompt.txt");
    fs.writeFileSync(prompt, String(options.prompt ?? ""), "utf8");
    let negatif = null;
    if (options.negatif) {
      negatif = path.join(travail, "negatif.txt");
      fs.writeFileSync(negatif, String(options.negatif), "utf8");
    }
    const depart = await ecrireDepart(travail, options.depart);
    const sortie = path.join(travail, "image.png");
    // « AUTOMATIQUE » PREND LE SENS DE `config.json` (pièce C5) : voir `calcul-automatique.cjs`.
    const calcul = calculDuPont(options.calcul);
    const args = argumentsMoss({ ...options, calcul, modele: cheminsModele(contexte), prompt, negatif, depart, sortie });
    const relayer = (/** @type {string} */ ligne) => {
      const e = etapeDeLigne(ligne);
      if (e && surAvancement) surAvancement(`${e.faite}/${e.total}`);
    };
    const { code, journal } = await lancerTravail(cheminBinaire(contexte), args, relayer, { separateur: /\r\n|\r|\n/ });
    if (code !== 0 || !fs.existsSync(sortie)) return { ok: false, journal };
    return { ok: true, png: fs.readFileSync(sortie), journal };
  } finally {
    nettoyer(travail);
  }
}

/**
 * Tire une image d'un texte, ou l'édite depuis une image de référence, en PNG, par FLUX.2 [klein] 4B.
 *
 * `options.reference` porte les octets de l'image à éditer, ou rien pour un tirage depuis le bruit.
 * `surAvancement` reçoit « 2/4 » à chaque étape. Rend `{ ok, png, journal }`.
 *
 * @param {Partial<DemandeDeKlein>} [options]  les réglages du nœud, tels que le pont les reçoit du rendu.
 * @param {(etape: string) => void} [surAvancement]
 * @param {ContexteRessources} [contexte]
 * @returns {Promise<ReponseDImage>}
 */
async function genererKlein(options = {}, surAvancement, contexte) {
  const travail = fs.mkdtempSync(path.join(os.tmpdir(), "attic-klein-"));
  try {
    const manquants = fichiersManquants(contexte, "klein");
    if (manquants.length > 0) return { ok: false, modeleAbsent: true, journal: `Modèle absent : ${manquants.join(", ")}` };
    const prompt = path.join(travail, "prompt.txt");
    fs.writeFileSync(prompt, String(options.prompt ?? ""), "utf8");
    const reference = await ecrireReference(travail, options.reference);
    const sortie = path.join(travail, "image.png");
    const calcul = calculDuPont(options.calcul);
    const args = argumentsKlein({ ...options, calcul, modele: cheminsModele(contexte, "klein"), prompt, reference, sortie });
    const relayer = (/** @type {string} */ ligne) => {
      const e = etapeDeLigne(ligne);
      if (e && surAvancement) surAvancement(`${e.faite}/${e.total}`);
    };
    const { code, journal } = await lancerTravail(cheminBinaire(contexte), args, relayer, { separateur: /\r\n|\r|\n/ });
    if (code !== 0 || !fs.existsSync(sortie)) return { ok: false, journal };
    return { ok: true, png: fs.readFileSync(sortie), journal };
  } finally {
    nettoyer(travail);
  }
}

module.exports = {
  genererMoss, argumentsMoss, extensionDepart, ecrireDepart,
  genererKlein, argumentsKlein, extensionReference, ecrireReference,
  etapeDeLigne, cheminBinaire, cheminsModele, fichiersManquants, FICHIERS, FICHIERS_KLEIN,
};
