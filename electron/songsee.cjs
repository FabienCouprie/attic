// electron/songsee.cjs — Appel du binaire Songsee (Go CLI) pour générer des
// visualisations spectrogrammes/images à partir d'un fichier audio.
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const { inscrireTravail } = require("./travaux.cjs");
const os = require("os");

/** @typedef {import("../types/canaux-des-moteurs").DemandeA<"songsee:generer">["options"]} Options */

const VIZS = ["spectrogram", "mel", "chroma", "hpss", "selfsim", "loudness", "tempogram", "mfcc", "flux"];
const PALETTES = ["classic", "magma", "inferno", "viridis", "gray", "claw"];
const FORMATS = ["jpeg", "png"];

function cheminBinaire() {
  const nom = process.platform === "win32" ? "songsee.exe" : "songsee";
  // 1. Binaire embarqué dans les ressources (packaging Electron)
  const embarque = path.join(process.resourcesPath, "bin", "songsee", nom);
  if (fs.existsSync(embarque)) return embarque;
  // 2. Dossier du projet en dev (electron/ → .. → bin/songsee)
  const dev = path.resolve(__dirname, "..", "bin", "songsee", nom);
  if (fs.existsSync(dev)) return dev;
  // 3. Fallback : PATH
  return nom;
}

function dossierTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "attic-songsee-"));
}

/** @param {string} chemin */
function nettoyer(chemin) {
  try { if (fs.existsSync(chemin)) fs.rmSync(chemin, { recursive: true, force: true }); } catch {}
}

/** @param {Options} opts */
function argsSongsee(opts) {
  const a = [];
  const viz = opts.viz ? String(opts.viz).toLowerCase() : "all";
  const liste = viz === "all" ? VIZS.join(",") : (Array.isArray(opts.viz) ? opts.viz.join(",") : viz);
  a.push("--viz", liste);
  if (opts.palette) a.push("--style", opts.palette);
  if (opts.width) a.push("--width", String(opts.width));
  if (opts.height) a.push("--height", String(opts.height));
  if (opts.format) a.push("--format", opts.format);
  if (typeof opts.start === "number") a.push("--start", String(opts.start));
  if (typeof opts.duration === "number") a.push("--duration", String(opts.duration));
  return a;
}

/**
 * @param {string} cheminEntree
 * @param {Options} [opts]
 * @returns {Promise<{ donnees: Buffer<ArrayBuffer>, mime: string, format: string, width: number, height: number, viz: string }>}
 */
async function genererSongsee(cheminEntree, opts = {}) {
  const viz = opts.viz || "all";
  const palette = opts.palette || "classic";
  const width = opts.width || 1920;
  const height = opts.height || 1080;
  const format = opts.format || "jpeg";
  const start = opts.start;
  const duration = opts.duration;

  const binaire = cheminBinaire();
  const tmp = dossierTemp();
  const baseNom = `songsee-${Date.now()}`;
  const ext = format === "png" ? "png" : "jpg";
  const cheminSortie = path.join(tmp, `${baseNom}.${ext}`);

  const args = [cheminEntree, "-o", cheminSortie, ...argsSongsee({ viz, palette, width, height, format, start, duration })];

  return new Promise((resolve, reject) => {
    // INSCRIT AU REGISTRE DES TRAVAUX : sans cela, « Arrêter » le laisserait tourner jusqu'à son
    // délai de deux minutes, et la demande suivante attendrait sa fin. Voir `travaux.cjs`.
    let retirer = () => {};
    const child = execFile(binaire, args, { timeout: 120000 }, (err) => {
      retirer();
      if (err) {
        nettoyer(tmp);
        return reject(new Error(`Songsee a échoué : ${err.message}`));
      }
      try {
        if (!fs.existsSync(cheminSortie)) {
          nettoyer(tmp);
          return reject(new Error("Songsee n'a pas produit de fichier image."));
        }
        const donnees = fs.readFileSync(cheminSortie);
        const mime = format === "png" ? "image/png" : "image/jpeg";
        nettoyer(tmp);
        resolve({ donnees, mime, format, width, height, viz: String(viz) });
      } catch (e) {
        nettoyer(tmp);
        reject(e);
      }
    });
    retirer = inscrireTravail(child);
    child.stderr?.on("data", (d) => console.error("[songsee]", d.toString()));
  });
}

module.exports = { genererSongsee, VIZS, PALETTES, FORMATS };
