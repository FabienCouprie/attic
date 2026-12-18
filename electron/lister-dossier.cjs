// electron/lister-dossier.cjs — Les fichiers d'un dossier, filtrés par extension, et au besoin ceux de ses sous-dossiers.
//
// TIRÉ DE `dossier:lire` (`ipc-fichiers.cjs`) LE 2026-12-08, pour « Fusion d'un dossier de
// SoundFont » : ce canal ne lisait que le dossier même, et n'en rendait que l'audio et le MIDI, de
// sorte qu'un dossier de `.sf2` rangés en sous-dossiers lui était invisible. Il prend désormais deux
// options, les extensions et la descente dans les sous-dossiers. SANS OPTIONS, IL REND CE QU'IL
// RENDAIT : les fichiers audio et MIDI du dossier même, triés par nom, chacun `{ nom, chemin }`.
//
// UN LIEN N'EST PAS SUIVI. `readdir` avec `withFileTypes` dit d'un lien symbolique ou d'une jonction
// qu'il est un lien, et non un dossier : la descente ne le traverse pas, si bien qu'un lien qui
// remonte vers un parent ne la fait pas tourner sans fin. Un lien vers un fichier est rendu comme un
// fichier, ce que faisait déjà la lecture d'un seul niveau.
//
// UN SOUS-DOSSIER ILLISIBLE EST PASSÉ, et la lecture continue ; le dossier de départ illisible lève,
// et le canal rend alors `null`, comme avant.
"use strict";

const fs = require("fs");
const path = require("path");

/** Les extensions que `dossier:lire` rend sans options : l'audio et le MIDI. */
const EXTENSIONS_AUDIO = [".mp3", ".wav", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".mid", ".midi"];

/**
 * Les fichiers d'un dossier dont l'extension est demandée, la casse ignorée.
 *
 * @param {string} chemin   le dossier, déjà résolu ;
 * @param {import("../types/canaux-des-fichiers").OptionsDeListe} [options]
 *                 `extensions` (avec leur point ; l'audio et le MIDI par défaut) et `recursif`
 *                 (les sous-dossiers aussi, à toute profondeur) ;
 * @returns {Promise<import("../types/canaux-des-fichiers").FichierListe[]>} `{ nom, chemin }` par fichier, trié par nom ; en descente, `{ nom, chemin, relatif }`,
 *          `relatif` étant le chemin sous le dossier de départ, séparé par `/`, et le tri se faisant
 *          sur lui.
 */
async function listerDossier(chemin, options = {}) {
  const demandees = Array.isArray(options?.extensions) && options.extensions.length > 0 ? options.extensions : EXTENSIONS_AUDIO;
  const extensions = demandees.map((e) => String(e).toLowerCase());
  const recursif = options?.recursif === true;
  /** @type {import("../types/canaux-des-fichiers").FichierListe[]} */
  const resultats = [];
  /**
   * @param {string} dossier
   * @param {string} relatif
   */
  async function parcourir(dossier, relatif) {
    let entrees;
    try {
      entrees = await fs.promises.readdir(dossier, { withFileTypes: true });
    } catch (err) {
      if (relatif === "") throw err;
      return;
    }
    for (const e of entrees) {
      const plein = path.join(dossier, e.name);
      const sous = relatif ? `${relatif}/${e.name}` : e.name;
      if (recursif && e.isDirectory()) await parcourir(plein, sous);
      else if (extensions.includes(path.extname(e.name).toLowerCase())) {
        resultats.push(recursif ? { nom: e.name, chemin: plein, relatif: sous } : { nom: e.name, chemin: plein });
      }
    }
  }
  await parcourir(chemin, "");
  const cle = (/** @type {import("../types/canaux-des-fichiers").FichierListe} */ r) => r.relatif ?? r.nom;
  resultats.sort((a, b) => cle(a).localeCompare(cle(b)));
  return resultats;
}

module.exports = { listerDossier, EXTENSIONS_AUDIO };
