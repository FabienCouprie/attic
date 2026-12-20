// electron/copie-du-stockage.cjs — La copie du stockage de la page, dans un fichier à part (D79-A).
//
// MESURÉ DANS ELECTRON LE 2026-12-20 (profil jetable, Electron 43). Le projet en cours, les méta-composants,
// les nœuds installés et les réglages ne sont que dans la base que Chromium tient pour `localStorage` :
//  · son fichier refusé à l'écriture pendant 45 s, Chromium a recréé la base VIDE au bout de 29 s, sans
//    plus jamais y écrire. La page, même rechargée, montrait tout ; la relance n'avait plus une seule clé ;
//  · l'un de ses deux petits fichiers de repère à zéro, comme après une coupure de courant : tout perdu au
//    lancement. Dans les deux cas, rien au journal ni à l'écran.
//
// CE QUI EST FAIT (décision de Fabien du même jour). La page confie tout son stockage, quand il a changé ;
// il s'écrit ici, à côté de la base. Au lancement, si la base revient vide, la page redemande la copie :
// voir `src/ui/copie-du-stockage.ts`, qui décide quand.
//
// LA COPIE NE SE LAISSE PAS COUPER : un fichier voisin, poussé sur le disque, puis renommé par-dessus elle.
// Jusqu'au renommage, la copie d'avant est entière. Le fichier voisin porte toujours le même nom : celui
// qu'une mort laisserait est réécrit par la copie suivante, et ne s'entasse pas.
//
// UNE COPIE ABÎMÉE EST MISE DE CÔTÉ : la suivante l'écraserait. Celle qu'un autre programme tient au moment de
// la lire ne l'est pas : la demande lève, et la page ne la recouvre pas de la séance.
"use strict";
const fs = require("fs");
const path = require("path");
const T = require("./plantages-textes.cjs");

/** @typedef {import("../types/canaux-de-l-application").CopieDuStockage} CopieDuStockage */

const FICHIER = "attic-stockage.json";
const FICHIER_ILLISIBLE = "attic-stockage-illisible.json";

/**
 * Une copie relue : une date, et des textes par clé. LÈVE sur toute autre forme.
 *
 * @param {string} texte
 * @returns {CopieDuStockage}
 */
function analyser(texte) {
  const copie = JSON.parse(texte);
  const entrees = copie?.entrees;
  if (typeof copie?.date !== "string" || typeof entrees !== "object" || entrees === null
    || !Object.values(entrees).every((v) => typeof v === "string")) throw new Error("forme inattendue");
  return { date: copie.date, entrees };
}

/**
 * @param {{ dossier: string, journal: { noter: (entree: any) => unknown }, etat: { langue: string },
 *   fsp?: Pick<typeof fs.promises, "open" | "readFile" | "rename"> }} options
 */
function creerCopieDuStockage({ dossier, journal, etat, fsp = fs.promises }) {
  const chemin = path.join(dossier, FICHIER);
  /** Une écriture à la fois : deux fenêtres confient le même stockage. @type {Promise<unknown>} */
  let file = Promise.resolve();
  let enEchec = false;

  const dire = (/** @type {string} */ niveau, /** @type {string} */ cle, /** @type {Record<string, string>} */ valeurs) =>
    journal.noter({ niveau, source: "principal", cle, valeurs, message: T.formuler(etat.langue, cle, valeurs) });

  /** @param {string} texte */
  async function ecrire(texte) {
    try {
      const h = await fsp.open(`${chemin}.tmp`, "w");
      try { await h.writeFile(texte, "utf-8"); await h.sync(); } finally { await h.close(); }
      await fsp.rename(`${chemin}.tmp`, chemin);
      enEchec = false;
      return true;
    } catch (e) {
      // UNE LIGNE PAR PANNE : la page réessaie toutes les quelques secondes.
      if (!enEchec) dire("avertissement", "stockage.copie.echec", { message: String(e?.message || e) });
      enEchec = true;
      return false;
    }
  }

  /** @param {unknown} texte @returns {Promise<boolean>} Vrai une fois la copie en place. */
  function copier(texte) {
    if (typeof texte !== "string") return Promise.resolve(false);
    const tour = file.catch(() => {}).then(() => ecrire(texte));
    file = tour;
    return tour;
  }

  /** La copie, pour un stockage revenu vide ; `null` sans copie, comme au premier lancement. LÈVE si le disque la refuse. @returns {Promise<CopieDuStockage | null>} */
  async function reprendre() {
    const texte = await fsp.readFile(chemin, "utf-8").catch((e) => { if (e?.code === "ENOENT") return null; throw e; });
    if (texte === null) return null;
    let copie;
    try {
      copie = analyser(texte);
    } catch (e) {
      await fsp.rename(chemin, path.join(dossier, FICHIER_ILLISIBLE)).catch(() => {});
      dire("erreur", "stockage.copie.illisible", { message: String(e?.message || e), fichier: FICHIER_ILLISIBLE });
      return null;
    }
    dire("erreur", "stockage.copie.rendue", { date: T.heureLisible(copie.date, new Date()) });
    return copie;
  }

  return { copier, reprendre };
}

/**
 * @param {{ ipcMain: import("electron").IpcMain, app: import("electron").App,
 *   plantages: { journal: { noter: (entree: any) => unknown }, etat: { langue: string } } }} options
 */
function installerCopieDuStockage({ ipcMain, app, plantages }) {
  const copie = creerCopieDuStockage({ dossier: app.getPath("userData"), journal: plantages.journal, etat: plantages.etat });
  ipcMain.handle("stockage:copier", (_e, texte) => copie.copier(texte));
  ipcMain.handle("stockage:reprendre", () => copie.reprendre());
}

module.exports = { FICHIER, FICHIER_ILLISIBLE, creerCopieDuStockage, installerCopieDuStockage };
