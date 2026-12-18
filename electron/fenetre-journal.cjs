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
const path = require("path");
const { NIVEAUX } = require("./journal-plantages.cjs");
const T = require("./plantages-textes.cjs");
const { ADRESSE_DE_DEVELOPPEMENT, adresseDeFichier } = require("./fenetres.cjs");

const PAGE = "journal.html";

function installerFenetreJournal({ app, BrowserWindow, ipcMain, shell, clipboard, journal, etat, dev,
  adresseDev = ADRESSE_DE_DEVELOPPEMENT, dist = path.join(__dirname, "..", "dist", PAGE) }) {
  let fenetre = null;
  const vivante = () => Boolean(fenetre) && !fenetre.isDestroyed();
  const estLeJournal = (contenu) => vivante() && fenetre.webContents === contenu;
  const aLEcran = () => vivante() && fenetre.isVisible() && !fenetre.isMinimized();

  const pousserNonVues = () => {
    for (const w of BrowserWindow.getAllWindows()) {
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

  journal.abonner((e) => {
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
  const depuisLeJournal = (e) => Boolean(e) && estLeJournal(e.sender);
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
