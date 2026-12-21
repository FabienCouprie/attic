// electron/fenetre-journal.cjs — La fenêtre du journal, ouverte par l'icône de la barre du haut.
//
// UNE FENÊTRE À ELLE, ET NON UN PANNEAU DE LA PAGE : décision de Fabien du 2026-12-12. Elle a son
// propre processus de rendu, si bien qu'elle reste lisible quand la page d'Attic meurt — mesuré le
// 2026-12-12 : une page blanche, sans un mot — ou qu'elle se fige. C'est le moment même où l'on a
// besoin du journal, et un panneau mourrait avec la page.
//
// ELLE NE REÇOIT PAS LE PONT DE L'APPLICATION : son préchargement, `preload-journal.cjs`, n'ouvre que
// ses quatre canaux, et chacun vérifie qu'il vient d'elle. Sa page, `public/journal.html`, ne fait
// qu'afficher ce que le principal lui envoie.
//
// ELLE SE FERME AVEC LA DERNIÈRE FENÊTRE D'ATTIC. Sans cela, fermer Attic laisserait le journal seul
// ouvert, et l'application ne quitterait pas, puisqu'elle attend que toutes ses fenêtres se ferment.
//
// LES ERREURS NON VUES, celles qui font monter la pastille de l'icône, sont les entrées de niveau
// « erreur » arrivées pendant que la fenêtre n'était pas à l'écran. L'ouvrir les marque vues.
//
// « VIDER » DEMANDE D'ABORD, dans la boîte d'Attic, « Annuler » par défaut : l'effacement est définitif,
// comme celui de tous les méta-composants du catalogue, qui demande aussi. Le vidage lui-même est dans
// `journal-plantages.cjs`.
const path = require("path");
const { NIVEAUX } = require("./journal-plantages.cjs");
const T = require("./plantages-textes.cjs");
const { ADRESSE_DE_DEVELOPPEMENT, adresseDeFichier } = require("./fenetres.cjs");

const PAGE = "journal.html";

/**
 * Installe la fenêtre du journal, ses quatre canaux, et les deux que la barre d'outils emploie.
 *
 * @typedef {import("../types/canaux-de-l-application").CanauxDeLApplication} CanauxDeLApplication
 * @typedef {import("../types/ipc-du-principal").Page} Page
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on">} options.app
 * @param {typeof import("electron").BrowserWindow} options.BrowserWindow
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<CanauxDeLApplication, "journal:ouvrir" | "journal:suivre">
 *   & import("../types/ponts-des-pages").CanauxDuJournal>} options.ipcMain
 * @param {Pick<import("electron").Shell, "showItemInFolder">} options.shell
 * @param {Pick<import("electron").Clipboard, "writeText">} options.clipboard
 * @param {ReturnType<typeof import("./journal-plantages.cjs").creerJournal>} options.journal
 * @param {{ langue: string, annoncee: boolean, theme?: import("../types/ponts-des-pages").ThemeDAttic }} options.etat
 *   la langue et le thème que la page annonce, partagés avec la boîte du principal.
 * @param {Pick<ReturnType<typeof import("./boite-attic.cjs").installerBoiteAttic>, "showMessageBox">} options.boite
 *   la boîte d'Attic, où « Vider » demande.
 * @param {boolean} options.dev
 * @param {string} [options.adresseDev]
 * @param {string} [options.dist]
 */
function installerFenetreJournal({ app, BrowserWindow, ipcMain, shell, clipboard, journal, etat, boite, dev,
  adresseDev = ADRESSE_DE_DEVELOPPEMENT, dist = path.join(__dirname, "..", "dist", PAGE) }) {
  // `vivante()` en est la garde, que TypeScript ne suit pas d'une fonction à l'autre : d'où `any`.
  /** @type {any} */
  let fenetre = null;
  const vivante = () => Boolean(fenetre) && !fenetre.isDestroyed();
  const estLeJournal = (/** @type {unknown} */ contenu) => vivante() && fenetre.webContents === contenu;
  const aLEcran = () => vivante() && fenetre.isVisible() && !fenetre.isMinimized();

  const pousserNonVues = () => {
    for (const w of /** @type {{ isDestroyed(): boolean, webContents: Page }[]} */ (BrowserWindow.getAllWindows())) {
      // UN RENDU MORT NE REÇOIT RIEN : Electron le dit sur la console (« Render frame was disposed »),
      // et la console revient au journal en avertissement. Vu le 2026-12-12 dans l'application.
      if (w === fenetre || w.isDestroyed() || w.webContents.isCrashed()) continue;
      try { w.webContents.send("journal:non-vues", journal.nonVues()); } catch { /* fenêtre en train de fermer */ }
    }
  };
  const marquerVues = () => { journal.marquerVues(); pousserNonVues(); };

  function ouvrir() {
    if (vivante()) {
      if (fenetre.isMinimized()) fenetre.restore();
      fenetre.show();
      fenetre.focus();
    } else {
      fenetre = new BrowserWindow({
        width: 920, height: 560, minWidth: 520, minHeight: 280,
        title: T.formuler(etat.langue, "page.titre"),
        // LE FOND DU THÈME DE LA PAGE (D45-A) : `--bg-app` de `public/fenetres-attic.css`.
        backgroundColor: etat.theme === "violet" ? "#17162f" : "#0a1a40",
        webPreferences: {
          preload: path.join(__dirname, "preload-journal.cjs"),
          contextIsolation: true, nodeIntegration: false, sandbox: true,
        },
      });
      fenetre.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      fenetre.on("closed", () => { fenetre = null; });
      if (dev) fenetre.loadURL(`${adresseDev}/${PAGE}`);
      else fenetre.loadURL(adresseDeFichier(dist));
    }
    marquerVues();
  }

  journal.abonner((/** @type {import("../types/ponts-des-pages").EntreeDuJournal} */ e) => {
    if (vivante()) {
      try { fenetre.webContents.send("journal:entree", e); } catch { /* fenêtre en train de fermer */ }
    }
    if (e.niveau !== "erreur") return;
    if (aLEcran()) marquerVues();
    else pousserNonVues();
  });

  // La barre d'outils, dans chaque fenêtre d'Attic.
  ipcMain.handle("journal:ouvrir", () => { ouvrir(); return true; });
  ipcMain.handle("journal:suivre", (_e, langue, theme) => {
    if (langue === "fr" || langue === "en") { etat.langue = langue; etat.annoncee = true; }
    // LE THÈME DE LA PAGE, pour la boîte du principal et le journal ouvert (D42-A, D45-A).
    if ((theme === "violet" || theme === "black") && theme !== etat.theme) {
      etat.theme = theme;
      if (vivante()) {
        try { fenetre.webContents.send("journal:theme", theme); } catch { /* fenêtre en train de fermer */ }
      }
    }
    return { nonVues: journal.nonVues() };
  });

  // La page du journal, et elle seule.
  const depuisLeJournal = (/** @type {{ sender: unknown }} */ e) => Boolean(e) && estLeJournal(e.sender);
  ipcMain.handle("journal:etat", (e) => (depuisLeJournal(e)
    ? /** @satisfies {import("../types/ponts-des-pages").EtatDuJournal} */ (
      { langue: etat.langue, theme: etat.theme ?? "black", textes: T.textesDeLaPage(etat.langue), niveaux: NIVEAUX, entrees: journal.entrees() })
    : null));
  ipcMain.handle("journal:ouvrir-dossier", (e) => {
    if (depuisLeJournal(e)) shell.showItemInFolder(journal.chemin);
  });
  ipcMain.handle("journal:copier", (e, texte) => {
    if (depuisLeJournal(e)) clipboard.writeText(String(texte ?? ""));
  });

  // UNE QUESTION À LA FOIS : la boîte met un instant à paraître, et un double clic en poserait deux.
  let questionPosee = false;
  ipcMain.handle("journal:vider", async (e) => {
    if (!depuisLeJournal(e) || questionPosee) return null;
    questionPosee = true;
    const dire = (/** @type {string} */ cle, /** @type {Record<string, unknown>} */ valeurs = {}) => T.formuler(etat.langue, cle, valeurs);
    try {
      const { response } = await boite.showMessageBox(fenetre, {
        type: "warning", message: dire("dialogue.vider.message"), detail: dire("dialogue.vider.detail"),
        buttons: [dire("dialogue.vider.vider"), dire("dialogue.vider.annuler")], defaultId: 1, cancelId: 1,
      });
      if (response !== 0) return null;
      const { jusqua, refus } = journal.vider(dire("journal.vide"));
      if (refus) {
        const message = dire("journal.vider.refus", refus);
        journal.noter({ niveau: "avertissement", source: "principal", cle: "journal.vider.refus", valeurs: refus, message });
        // LA BOÎTE AUSSI : le mode « Erreurs » de la fenêtre ne montre pas cette ligne.
        await boite.showMessageBox(fenetre, { type: "warning", message, buttons: [dire("dialogue.ok")], defaultId: 0, cancelId: 0 });
        return null;
      }
      pousserNonVues();
      return jusqua;
    } finally {
      questionPosee = false;
    }
  });

  app.on("browser-window-created", (_e, w) => {
    w.on("closed", () => {
      if (!vivante() || w === fenetre) return;
      const autres = BrowserWindow.getAllWindows().filter((x) => x !== fenetre && x !== w && !x.isDestroyed());
      if (autres.length === 0) fenetre.close();
    });
  });

  return { ouvrir, estLeJournal };
}

module.exports = { PAGE, installerFenetreJournal };
