// electron/fichiers-ouverts.cjs — Quel projet chaque fenêtre tient, pour qu'un même fichier ne s'ouvre
// pas dans deux fenêtres (D20-B, décision de Fabien du 2026-12-13).
//
// ═══ MESURÉ DANS L'APPLICATION LA NUIT DU 2026-12-13 ═══
//
// Le même fichier s'ouvrait dans deux fenêtres sans un mot, et leurs sauvegardes automatiques
// s'effaçaient l'une l'autre à chaque battement. Ouvrir un fichier qu'une autre fenêtre tient ramène
// désormais cette fenêtre-là, comme le fait un second lancement depuis D13-A. CE QUI RESTE POSSIBLE —
// un autre programme qui écrit le fichier, une fenêtre qui l'enregistre sous le nom d'une autre — est
// tenu par la relecture avant écriture, côté page (D20-A, `src/ui/fichier-change-ailleurs.ts`).
//
// CE QUE LA PAGE DIT N'OUVRE RIEN ET N'AUTORISE RIEN : le chemin noté ne sert qu'à choisir quelle
// fenêtre ramener au premier plan. Aucune racine n'en naît, et aucun fichier n'est lu.
const path = require("path");

/**
 * Le même fichier sous deux graphies est le même : chemin résolu, et sans casse sous Windows.
 *
 * @param {string} chemin
 * @param {string} [plateforme]
 */
function cleDuChemin(chemin, plateforme = process.platform) {
  const resolu = plateforme === "win32" ? path.win32.resolve(chemin) : path.posix.resolve(chemin);
  return plateforme === "win32" ? resolu.toLowerCase() : resolu;
}

/**
 * @typedef {Pick<import("electron").BrowserWindow, "isMinimized" | "restore" | "show" | "focus">} Ramenable
 * @typedef {Ramenable & { isDestroyed(): boolean, webContents: { id: number } }} Fenetre
 */

/**
 * Ramène une fenêtre au premier plan, même réduite.
 *
 * @param {Ramenable} fenetre
 */
function ramener(fenetre) {
  if (fenetre.isMinimized()) fenetre.restore();
  fenetre.show();
  fenetre.focus();
}

/**
 * Installe les deux canaux : `fenetre:fichier-courant`, par lequel chaque page dit le fichier qu'elle
 * tient (ou `null`), et `fenetre:ramener-fichier`, qui ramène la fenêtre qui tient un chemin, une
 * AUTRE que celle qui demande, et rend vrai si elle existe.
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<import("../types/canaux-de-l-application").CanauxDeLApplication, "fenetre:ramener-fichier">>
 *   & import("../types/ipc-du-principal").Ecouteur<Pick<import("../types/canaux-de-l-application").MessagesDeLApplication, "fenetre:fichier-courant">>} options.ipcMain
 * @param {{ getAllWindows(): Fenetre[] }} options.BrowserWindow
 */
function installerFichiersOuverts({ ipcMain, BrowserWindow }) {
  /**
   * L'identifiant du `webContents` de chaque fenêtre, et la clé du fichier qu'il tient.
   *
   * @type {Map<number, string>}
   */
  const tenus = new Map();

  ipcMain.on("fenetre:fichier-courant", (event, chemin) => {
    const id = event.sender.id;
    if (typeof chemin !== "string" || chemin === "") tenus.delete(id);
    else tenus.set(id, cleDuChemin(chemin));
  });

  ipcMain.handle("fenetre:ramener-fichier", (event, chemin) => {
    if (typeof chemin !== "string" || chemin === "") return false;
    const cle = cleDuChemin(chemin);
    for (const [id, tenu] of tenus) {
      if (id === event.sender.id || tenu !== cle) continue;
      // UNE FENÊTRE FERMÉE NE TIENT PLUS RIEN : elle n'est plus parmi les fenêtres ouvertes, et son
      // fichier s'ouvre ailleurs. Son entrée s'efface ici, par simple ménage.
      const fenetre = BrowserWindow.getAllWindows().find((f) => !f.isDestroyed() && f.webContents.id === id);
      if (!fenetre) { tenus.delete(id); continue; }
      ramener(fenetre);
      return true;
    }
    return false;
  });

  return { tenus };
}

module.exports = { installerFichiersOuverts, cleDuChemin };
