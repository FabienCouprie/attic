// electron/ipc-maj.cjs — Les mises à jour de l'application : leur état, leurs événements, leurs IPC.
//
// TIRÉ DE `main.cjs` LE 2026-11-07, tel quel, par le lot 5 de la revue d'architecture du
// 2026-10-31 : `main.cjs` portait les soixante et onze `ipcMain.handle` d'`electron/` en deux mille
// cent lignes, et ce module est le premier des six qui les reprennent par famille. Aucune ligne de
// calcul n'a été retouchée : le bloc est le même, indenté d'un cran dans la fonction qui l'installe.
//
// IL REÇOIT CE DONT IL A BESOIN, et ne requiert pas `electron` : c'est la forme de
// `fermeture-sauvegarde.cjs`, et `main.cjs` l'appelle à l'endroit même où ce code vivait, pour que
// les canaux s'enregistrent dans le même ordre qu'avant.
"use strict";

const { etatNeutre, etatVerification, etatApresAttente, peutEcraser } = require("./etat-maj.cjs");
const { ecrireSauvegarde, lireSauvegarde } = require("./sauvegarde-maj.cjs");
const { uneFenetreVivante } = require("./fenetres.cjs");

/**
 * Installe l'état des mises à jour, les événements d'`autoUpdater` et les six canaux `maj:`.
 *
 * LA FORME DE CHAQUE CANAL est dans `types/canaux-de-l-application.ts`, celle des deux annonces comprise.
 *
 * @typedef {import("../types/canaux-de-l-application").CanauxDeLApplication} Canaux
 * @typedef {import("../types/canaux-de-l-application").DemandesSynchrones} DemandesSynchrones
 * @typedef {{ isDestroyed(): boolean, webContents: Pick<import("../types/ipc-du-principal").Page, "send"> }} Fenetre
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<Canaux, "maj:verifier" | "maj:info" | "maj:installer-relancer" | "maj:telecharger" | "maj:sauvegarder-backup">>
 *   & import("../types/ipc-du-principal").Ecouteur<DemandesSynchrones & Pick<import("../types/canaux-de-l-application").MessagesDeLApplication, "fermeture:annulee">>} options.ipcMain
 *   le récepteur des IPC ;
 * @param {Pick<import("electron").App, "quit"> & { once(evenement: "quit", ecouteur: () => void): unknown }} options.app
 *   pour quitter avant d'installer ;
 * @param {{ getAllWindows(): Fenetre[] }} options.BrowserWindow  pour écrire à toutes les fenêtres ;
 * @param {import("electron-updater").AppUpdater | null} options.autoUpdater
 *   celui d'`electron-updater`, ou `null` en développement ;
 * @param {() => string} options.CHEMIN_SAUVEGARDE_MAJ
 *   le chemin de la sauvegarde prise avant l'installation ;
 * @param {() => Fenetre[]} options.fenetresAtelier
 *   rend les fenêtres d'atelier ouvertes, la plus ancienne d'abord (`registreDesAteliers` de `fenetres.cjs`).
 */
function installerIpcMaj({ app, ipcMain, BrowserWindow, autoUpdater, CHEMIN_SAUVEGARDE_MAJ, fenetresAtelier }) {
  // ─── Auto-updater : configuration + IPC ───
  let infoMaj = etatNeutre();

  if (autoUpdater) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // UNE VÉRIFICATION N'EFFACE PAS UN TÉLÉCHARGEMENT EN COURS, et ces deux gardes sont ce qui le
    // tient. Relevé par Fabien : la barre retombait au début à chaque clic sur l'icône. Rien ne
    // recommençait — `autoDownload` est à faux, une vérification ne télécharge pas — mais l'état
    // était écrasé, ici d'abord par le statut, puis par une progression remise à zéro. Un affichage
    // qui ment sur l'avancement d'un téléchargement de plusieurs minutes est un défaut à part
    // entière : il fait croire à une perte qui n'a pas eu lieu.
    autoUpdater.on("checking-for-update", () => {
      if (!peutEcraser(infoMaj)) return;
      infoMaj.statut = "verification";
      envoyerInfoMaj();
    });
    autoUpdater.on("update-available", (info) => {
      if (!peutEcraser(infoMaj)) return;
      // LES NOTES SONT UN TEXTE : leur liste ne vient qu'avec `fullChangelog`, qu'Attic ne demande pas.
      infoMaj = { disponible: true, version: info.version, notes: /** @type {string} */ (info.releaseNotes || ""), progression: 0, statut: "disponible" };
      envoyerInfoMaj();
    });
    autoUpdater.on("update-not-available", () => {
      infoMaj.statut = "a-jour";
      envoyerInfoMaj();
    });
    autoUpdater.on("download-progress", (progress) => {
      infoMaj.progression = Math.round(progress.percent);
      infoMaj.statut = "telechargement";
      envoyerInfoMaj();
    });
    autoUpdater.on("update-downloaded", (info) => {
      infoMaj.statut = "pret";
      infoMaj.version = info.version;
      // Sauvegarder les métas et l'en-cours avant l'installation
      try {
        // Le renderer ne peut pas écrire directement dans userData,
        // mais on peut sauvegarder le localStorage via le main process
        // en demandant au renderer de nous l'envoyer. À UNE SEULE FENÊTRE : toutes lisent le même
        // stockage, et deux réponses écriraient le même fichier en même temps.
        // ET À UNE FENÊTRE D'ATELIER. `getAllWindows()` rend la plus récente d'abord, mesuré le
        // 2026-12-14 sous Electron 43.8.3 : le journal ou une boîte de panne ouverts après l'atelier
        // passaient devant lui, et ils n'écoutent pas ce canal. Rien n'était alors sauvegardé. Voir
        // `ipc-maj.test.ts`.
        uneFenetreVivante(fenetresAtelier())?.webContents.send("maj:backup-demande");
      } catch {}
      envoyerInfoMaj();
    });
    autoUpdater.on("error", (err) => {
      const msg = String(err?.message || err);
      console.error("[attic] Auto-updater error:", err);
      infoMaj.statut = "erreur";
      infoMaj.notes = msg;
      envoyerInfoMaj();
    });
  }

  // À TOUTES LES FENÊTRES : chaque atelier a son bouton de mise à jour. Le journal et les boîtes de
  // panne le reçoivent aussi, sans dommage : leurs préchargements n'écoutent pas ce canal. L'envoi
  // reste écrit en toutes lettres, `webContents.send("maj:info", …)` : c'est la forme que
  // `pont-canaux.test.ts` lit.
  function envoyerInfoMaj() {
    for (const f of BrowserWindow.getAllWindows()) {
      if (!f.isDestroyed()) f.webContents.send("maj:info", infoMaj);
    }
  }

  ipcMain.handle("maj:verifier", async () => {
    if (!autoUpdater) return { disponible: false, statut: "indisponible" };
    try {
      infoMaj = etatVerification();
      envoyerInfoMaj();
      const result = await autoUpdater.checkForUpdates();
      // CE SONT LES ÉVÉNEMENTS QUI TRANCHENT, et non ce retour. `checkForUpdates` rend un
      // `UpdateCheckResult` dès que la vérification ABOUTIT, et son `updateInfo` décrit la dernière
      // version publiée — même quand c'est celle qui tourne. Conclure de sa seule présence faisait
      // reparaître le bouton orange après la mise à jour, proposant la version déjà installée ; le
      // clic suivant appelait un téléchargement qui n'avait rien à prendre, et c'est son échec que
      // l'utilisateur voyait. Voir `electron/etat-maj.cjs`.
      infoMaj = etatApresAttente(infoMaj, result);
      envoyerInfoMaj();
      return infoMaj;
    } catch (e) {
      infoMaj.statut = "erreur";
      infoMaj.notes = String(e?.message || e);
      envoyerInfoMaj();
      return { disponible: false, statut: "erreur", notes: String(e?.message || e) };
    }
  });

  ipcMain.handle("maj:info", async () => infoMaj);

  // ON QUITTE D'ABORD, ON INSTALLE ENSUITE. `quitAndInstall` lance l'installeur PUIS demande à quitter, et
  // l'installeur d'electron-builder arrête de force une Attic encore ouverte. MESURÉ DANS ELECTRON LE
  // 2026-12-20, avec le contrôle de cet installeur : une prise au micro qu'aucun fichier ne gardait, la
  // question « L'enregistrer d'abord ? » à l'écran, et Attic tuée 9 s après le clic, sans réponse ; la prise
  // était perdue, et la sortie n'était pas notée au journal. L'installeur part donc au dernier pas de la
  // sortie, là où `electron-updater` lance déjà l'installation silencieuse (`autoInstallOnAppQuit`) : les
  // fenêtres ont répondu et écrit, les travaux sont arrêtés. Inscrit ici, avant que le téléchargement
  // n'inscrive le sien, cet écouteur passe le premier, et le sien voit l'installation déjà lancée.
  //
  // RESTER ANNULE L'INSTALLATION (D50-A) : la mise à jour se posera, sans relance, à la prochaine sortie.
  let installerEnSortant = false;
  if (autoUpdater) app.once("quit", () => { if (installerEnSortant) autoUpdater.quitAndInstall(); });
  ipcMain.on("fermeture:annulee", () => { installerEnSortant = false; });
  ipcMain.handle("maj:installer-relancer", async () => {
    if (!autoUpdater) return;
    installerEnSortant = true;
    app.quit();
  });

  ipcMain.handle("maj:telecharger", async () => {
    if (autoUpdater) {
      try {
        await autoUpdater.downloadUpdate();
      } catch (e) {
        console.error("[attic] Téléchargement erreur:", e);
      }
    }
  });

  // UNE SAUVEGARDE PRISE PAR CETTE SÉANCE ATTEND L'INSTALLATION. Chaque page qui se charge demande à
  // restaurer, et la lecture efface le fichier. MESURÉ DANS ELECTRON LE 2026-12-19 : la mise à jour
  // téléchargée, la page rechargée revenait au graphe du téléchargement, et l'installation ne trouvait
  // plus de sauvegarde.
  let priseIci = false;

  // Sauvegarde des données avant mise à jour
  ipcMain.handle("maj:sauvegarder-backup", async (_event, data) => {
    // Écriture ATOMIQUE (cf. sauvegarde-maj.cjs) : cette sauvegarde est prise
    // juste avant qu'electron-updater installe et relance, donc au moment où le
    // process est le plus susceptible d'être tué en cours d'écriture.
    const dataPath = CHEMIN_SAUVEGARDE_MAJ();
    const ok = ecrireSauvegarde(dataPath, data);
    if (ok) priseIci = true;
    if (ok) console.log("[attic] Backup sauvegardé:", dataPath);
    else console.error("[attic] Backup échoué:", dataPath);
    return ok;
  });

  // Restauration des données après mise à jour (synchrone)
  ipcMain.on("maj:restaurer-backup-sync", (event) => {
    // blocage accepté : rien n'est lu du disque, la réponse est immédiate.
    if (priseIci) { event.returnValue = null; return; }
    // La sauvegarde n'est supprimée QU'APRÈS analyse réussie. L'ancienne version
    // supprimait avant : sur un contenu corrompu, `JSON.parse` levait et le
    // fichier n'existait plus — l'échec de la restauration détruisait ce que la
    // sauvegarde protégeait, exactement dans le cas où elle aurait servi.
    const { donnees, erreur } = lireSauvegarde(CHEMIN_SAUVEGARDE_MAJ());
    if (erreur) console.error("[attic] Backup non restauré —", erreur);
    else if (donnees) console.log("[attic] Backup restauré (sync)");
    // blocage accepté : l'etat est demande AVANT que la page ne s'ouvre, il n'y a encore rien a geler, et la reponse doit arriver avant le premier rendu.
    event.returnValue = donnees;
  });
}

module.exports = { installerIpcMaj };
