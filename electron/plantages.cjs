// electron/plantages.cjs — Ce que fait l'application quand une de ses parties meurt ou se fige.
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-12 SUR ELECTRON 43.8.3 ═══
//
// - LE RENDU MORT laissait une fenêtre entièrement blanche, sans un mot ; Ctrl+R et F5 ne faisaient
//   rien. Recharger depuis le principal rendait la page et le graphe (mesuré trois fois).
// - UNE EXCEPTION DU PRINCIPAL montrait le dialogue d'Electron, anglais et BLOQUANT : un appel au
//   pont lancé pendant ce temps a attendu 16,2 s, jusqu'au clic. Puis rien n'en restait.
// - UN REJET DE PROMESSE du principal n'écrivait qu'un avertissement sur stderr.
// - LE PROCESSUS GRAPHIQUE mort était relancé ; à la 3ᵉ mort rapprochée, rendu logiciel et WebGL
//   coupé ; à la 6ᵉ, Chromium arrêtait toute l'application, sans qu'aucun écouteur ait le temps de
//   tourner. Le service audio tué laissait un `AudioContext` suspendu.
// - LA FENÊTRE FIGÉE gardait sa dernière image, qui avait l'air normale ; `unresponsive` arrivait
//   environ 16 s après la première entrée restée sans réponse.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-12 ═══
//
// D1-A : le rendu mort propose « Recharger » ou « Fermer la fenêtre », par un dialogue qui ne bloque
// pas le principal. D2-A : un gel est journalisé, son début, sa fin et sa durée. D3-A : une exception
// du principal est journalisée et dite une fois par séance, l'application continue. D4-A : un rejet
// est journalisé. D5-A : chaque mort du processus graphique est journalisée et dite, avec le compte
// qui reste avant la fermeture forcée ; les autres processus sont journalisés. D6-A : le journal,
// voir `journal-plantages.cjs`. D9 : les erreurs non attrapées de la page arrivent par sa console.
// D11-B (même jour) : celles qu'attrape une frontière de React aussi, sous une marque.
//
// ═══ D7, POINT DE VIGILANCE POUR L'AVENIR ═══
//
// `localStorage` N'ATTEINT LE DISQUE QU'ENVIRON UNE FOIS PAR MINUTE : Chromium limite ses écritures.
// Mesuré le 2026-12-12 : un geste écrit à 11:58:08 n'est arrivé sur le disque qu'à 11:58:35, et des
// gestes écrits 1 s, 6,9 s et 28,8 s avant une mort brutale du principal ont été perdus. Toute
// fermeture propre écrit tout. La promesse du journal de session, « au plus 1,5 s de perte », ne vaut
// donc que tant que le principal vit. `flushStorageData()` est appelé dans les écouteurs de D1, D3
// et D5 (D7-A) : une protection PARTIELLE, qui ne joue que si le principal survit assez longtemps pour
// écrire, et ne couvre ni la 6ᵉ mort du GPU, ni un `taskkill`, ni une coupure de courant.
//
// D7-B, DÉCIDÉ PAR FABIEN LE MÊME JOUR (« Oui, B1 à 2 s ») : le principal appelle aussi
// `flushStorageData()` toutes les deux secondes (`ECRITURE_PERIODIQUE_MS`). Mesuré avant la décision,
// dans une instance jetable :
//   · la page n'a qu'une clé, `attic-encours`, réécrite entière 1,5 s après chaque geste ;
//   · un flush après un geste écrit tout le graphe, deux octets par caractère : ~26 Ko réels pour le
//     plus gros graphe livré (12 028 caractères), 2 à 3 ms de processeur ;
//   · un flush sans geste n'écrit rien et reste sous la résolution du processeur (500 d'affilée) ;
//   · le geste est sur le disque dès le tour suivant de la boucle du principal (deux fois sur deux).
// LA PERTE À UNE MORT BRUTALE NE DEVRAIT PLUS DÉPASSER 1,5 + 2 = 3,5 s (calculé de ces mesures).
// Éprouvé ensuite, le principal tué sans flush après un geste, puis relancé : geste gardé 8 fois sur
// 9, dont quatre morts mesurées à 3,63–3,65 s du geste ; une perte, délai non mesuré (vers 3,7 s,
// estimé), RESTÉE INEXPLIQUÉE. Témoin, période portée à 10 min : perdu 2 fois sur 2. Le prix est un
// plafond d'écriture : au plus un flush utile par période, soit 47 Mo/h pour le gros graphe sous des
// gestes ininterrompus, contre ~1,6 Mo/h au rythme de Chromium. Il croît avec le graphe.
// Quiconque déplace le graphe vers un autre stockage, raccourcit cette période ou allonge le délai du
// journal de session doit relire ces mesures d'abord.
const fs = require("fs");
const os = require("os");
const path = require("path");
const util = require("util");
const { creerJournal, capturerConsole, seancePrecedente } = require("./journal-plantages.cjs");
const T = require("./plantages-textes.cjs");
const { installerFenetreJournal } = require("./fenetre-journal.cjs");
const { installerBoiteAttic } = require("./boite-attic.cjs");
const { creerBoiteDuLancement } = require("./boite-du-lancement.cjs");
const { installerEcrituresInterrompues } = require("./ecritures-interrompues.cjs");
const { installerPrincipalOccupe } = require("./principal-occupe.cjs");
const { installerVeilleur, proposDeLaMortFigee } = require("./veilleur-principal.cjs");
const { creerReleve } = require("./releve-des-fonctions.cjs");
const { SERVICE_DE_CALCUL } = require("./moteurs-a-part.cjs");

/** La mort du processus graphique à laquelle Chromium ferme l'application. Mesuré deux fois. */
const MORT_GPU_FATALE = 6;

/** Un journal ne se recharge pas plus d'une fois par minute : une page qui meurt au chargement bouclerait. */
const RECHARGE_JOURNAL_MS = 60_000;

/** D7-B : la période de l'écriture du stockage par le principal. Voir le point de vigilance de D7. */
const ECRITURE_PERIODIQUE_MS = 2000;

/** @typedef {ReturnType<typeof creerJournal>} Journal */

/**
 * Le texte d'une valeur levée, qui n'est pas toujours une `Error`.
 *
 * @param {unknown} valeur
 */
function texteDe(valeur) {
  if (valeur instanceof Error) return valeur.message || valeur.name;
  if (typeof valeur === "string") return valeur;
  try { return util.inspect(valeur, { depth: 2, breakLength: Infinity }); } catch { return String(valeur); }
}

/**
 * D11-B : la marque des lignes de la console qu'écrit une frontière de React, et l'échec du chargement
 * du catalogue. COPIE de `src/ui/marque-frontiere.ts`, que le principal ne peut pas importer ; un cas
 * de `plantages.test.ts` relit l'original et refuse qu'elles divergent.
 */
const MARQUE_FRONTIERE = "[attic:frontiere]";

/**
 * `console-message` : l'objet d'Electron 35 et suivants, ou les arguments positionnels d'avant.
 *
 * @typedef {{ level?: unknown, message?: unknown, lineNumber?: unknown, sourceId?: unknown }} MessageDeConsole
 *
 * @param {unknown[]} args
 */
function lireConsole(args) {
  const [premier, niveau, message, ligne, source] = /** @type {[MessageDeConsole | undefined, ...unknown[]]} */ (args);
  if (premier && typeof premier.message === "string") {
    return { niveau: String(premier.level), message: premier.message, ligne: premier.lineNumber, source: premier.sourceId };
  }
  /** @type {Record<number, string>} */
  const NOMS = { 0: "debug", 1: "info", 2: "warning", 3: "error" };
  return { niveau: NOMS[/** @type {number} */ (niveau)] ?? String(niveau), message: String(message ?? ""), ligne, source };
}

/**
 * Pose les écouteurs. Tout ce qui vient d'Electron est injecté, pour que les cas les éprouvent avec
 * des doublures. Rien ici ne lève : une levée dans `uncaughtException` ferait sortir Node.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on" | "whenReady" | "isReady">} options.app
 * @param {Pick<typeof import("electron").BrowserWindow, "fromWebContents">} options.BrowserWindow
 * @param {Pick<ReturnType<typeof installerBoiteAttic>, "showMessageBox">} options.dialog  la boîte d'Attic.
 * @param {{ defaultSession?: Pick<import("electron").Session, "flushStorageData"> }} options.session
 *   `defaultSession` manque tant que l'application n'est pas prête.
 * @param {Pick<Journal, "noter">} options.journal
 * @param {{ langue: string }} options.etat
 * @param {Pick<NodeJS.Process, "on">} options.proc
 * @param {() => unknown} options.ouvrirJournal
 * @param {(contenu: unknown) => boolean} options.estLeJournal
 * @param {(contenu: unknown) => boolean} [options.estUneBoite]
 * @param {() => number} [options.horloge]
 * @param {(f: () => void, ms: number) => NodeJS.Timeout} [options.repeter]
 * @param {(minuterie: NodeJS.Timeout) => void} [options.arreter]
 */
function installerEcouteurs({ app, BrowserWindow, dialog, session, journal, etat, proc, ouvrirJournal,
  estLeJournal, estUneBoite = /** @type {(contenu: unknown) => boolean} */ (() => false), horloge = () => Date.now(), repeter = (f, ms) => setInterval(f, ms), arreter = (j) => clearInterval(j) }) {
  /**
   * @param {import("../types/ponts-des-pages").NiveauDuJournal} niveau
   * @param {string} source
   * @param {string} cle
   * @param {Record<string, unknown>} [valeurs]
   * @param {{ pile?: unknown }} [extra]
   */
  const dire = (niveau, source, cle, valeurs = {}, extra = {}) => {
    const formulees = valeurs.raison === undefined ? valeurs : { ...valeurs, raison: T.nommerRaison(etat.langue, valeurs.raison) };
    return journal.noter({ niveau, source, cle, valeurs, message: T.formuler(etat.langue, cle, formulees), ...extra });
  };
  /** @type {(cle: string, valeurs?: Record<string, unknown>) => string} */
  const formuler = (cle, valeurs) => T.formuler(etat.langue, cle, valeurs);

  // D7-A : voir le point de vigilance en tête de ce fichier.
  const ecrireStockage = () => {
    try {
      const s = session && session.defaultSession;
      if (!s) return;
      s.flushStorageData();
      dire("detail", "principal", "stockage.ecrit");
    } catch (e) {
      try { dire("avertissement", "principal", "stockage.echec", { message: texteDe(e) }); } catch { /* jamais de levée */ }
    }
  };

  // ─── D7-B : le stockage écrit toutes les deux secondes ───
  // EN SILENCE : une ligne au journal toutes les deux secondes le remplirait. Seul le premier échec
  // se dit. `session.defaultSession` n'existe qu'une fois l'application prête, et l'écriture s'arrête
  // à la sortie, qui écrit tout d'elle-même.
  let echecPeriodiqueDit = false;
  const ecrireEnSilence = () => {
    try {
      const s = session && session.defaultSession;
      if (s) s.flushStorageData();
    } catch (e) {
      if (echecPeriodiqueDit) return;
      echecPeriodiqueDit = true;
      try { dire("avertissement", "principal", "stockage.echec", { message: texteDe(e) }); } catch { /* jamais de levée */ }
    }
  };
  /** @type {NodeJS.Timeout | null} */
  let periodique = null;
  app.whenReady().then(() => {
    periodique = repeter(ecrireEnSilence, ECRITURE_PERIODIQUE_MS);
    if (periodique && typeof periodique.unref === "function") periodique.unref();
  }).catch(() => {});
  app.on("will-quit", () => { if (periodique) arreter(periodique); periodique = null; });

  // ─── D1 : le rendu mort ───
  const enDialogue = new WeakSet();
  let journalRechargeA = -Infinity;
  const proposerRechargement = (/** @type {import("electron").BrowserWindow} */ fenetre, /** @type {string} */ raison) => {
    if (enDialogue.has(fenetre)) return;
    enDialogue.add(fenetre);
    dialog.showMessageBox(fenetre, {
      type: "error",
      title: "Attic",
      message: formuler("dialogue.rendu.message", { raison: T.nommerRaison(etat.langue, raison) }),
      detail: formuler("dialogue.rendu.detail"),
      buttons: [formuler("dialogue.rendu.recharger"), formuler("dialogue.rendu.fermer")],
      // Échap recharge : fermer par mégarde coûterait plus que recharger.
      defaultId: 0, cancelId: 0, noLink: true,
    }).then(({ response }) => {
      enDialogue.delete(fenetre);
      if (fenetre.isDestroyed()) return;
      if (response === 1) { fenetre.close(); return; }
      fenetre.webContents.reload();
      dire("info", "page", "rendu.recharge");
    }).catch(() => enDialogue.delete(fenetre));
  };

  app.on("render-process-gone", (_e, contenu, details) => {
    try {
      const raison = (details && details.reason) || "inconnue";
      if (raison === "clean-exit") return;
      dire("erreur", "page", "rendu.arrete", { raison, code: details && details.exitCode !== undefined ? details.exitCode : "?" });
      ecrireStockage();
      if (estLeJournal(contenu)) {
        if (horloge() - journalRechargeA >= RECHARGE_JOURNAL_MS) { journalRechargeA = horloge(); contenu.reload(); }
        return;
      }
      // UNE BOÎTE QUI MEURT REND SON MESSAGE À LA BOÎTE DU SYSTÈME d'elle-même (`boite-attic.cjs`) :
      // elle ne mérite pas qu'on propose de la recharger.
      if (estUneBoite(contenu)) return;
      const fenetre = BrowserWindow.fromWebContents(contenu);
      // Une fenêtre cachée (l'impression d'un PDF) ne mérite pas de dialogue : le journal suffit.
      if (!fenetre || fenetre.isDestroyed() || !fenetre.isVisible()) return;
      proposerRechargement(fenetre, raison);
    } catch { /* jamais de levée */ }
  });

  // ─── D5 : les processus enfants ───
  let mortsGpu = 0;
  /** @type {AbortController | null} */
  let dialogueGpu = null;
  const prevenirGpu = (/** @type {number} */ n) => {
    // UN SEUL DIALOGUE À LA FOIS, ET LE DERNIER COMPTE : celui de la mort précédente est fermé.
    if (dialogueGpu) dialogueGpu.abort();
    const controle = new AbortController();
    dialogueGpu = controle;
    dialog.showMessageBox({
      type: "warning",
      title: "Attic",
      message: formuler("dialogue.gpu.message", { n }),
      detail: formuler("dialogue.gpu.detail", { reste: Math.max(0, MORT_GPU_FATALE - n) }),
      buttons: [formuler("dialogue.ouvrirJournal"), formuler("dialogue.ok")],
      defaultId: 1, cancelId: 1, noLink: true, signal: controle.signal,
    }).then(({ response }) => {
      if (dialogueGpu === controle) dialogueGpu = null;
      if (response === 0 && !controle.signal.aborted) ouvrirJournal();
    }).catch(() => { if (dialogueGpu === controle) dialogueGpu = null; });
  };

  app.on("child-process-gone", (_e, details) => {
    try {
      const d = details || {};
      if (d.reason === "clean-exit") return;
      const code = d.exitCode !== undefined ? d.exitCode : "?";
      if (d.type === "GPU") {
        mortsGpu++;
        dire("avertissement", "processus", "processus.gpu", { raison: d.reason, code, n: mortsGpu });
        ecrireStockage();
        prevenirGpu(mortsGpu);
        return;
      }
      const nom = d.name || d.serviceName;
      // UN PROCESSUS DE CALCUL SE DIT LUI-MÊME, avec le canal qu'il servait, et se tait quand « Arrêter » l'a
      // terminé : voir `moteurs-a-part.cjs`.
      if (String(nom).startsWith(SERVICE_DE_CALCUL)) return;
      dire("avertissement", "processus", "processus.autre", { raison: d.reason, code, type: d.type, service: nom ? ` (${nom})` : "" });
    } catch { /* jamais de levée */ }
  });

  // ─── D3 et D4 : le principal ───
  let principalDit = false;
  const direExceptionUneFois = () => {
    if (principalDit) return;
    principalDit = true;
    dialog.showMessageBox({
      type: "error",
      title: "Attic",
      message: formuler("dialogue.principal.message"),
      detail: formuler("dialogue.principal.detail"),
      buttons: [formuler("dialogue.ouvrirJournal"), formuler("dialogue.ok")],
      defaultId: 1, cancelId: 1, noLink: true,
    }).then(({ response }) => { if (response === 0) ouvrirJournal(); }).catch(() => {});
  };

  // ÉCRIRE UN ÉCOUTEUR ÔTE CELUI D'ELECTRON, qui ne s'affiche que s'il est seul : son dialogue
  // bloquant disparaît, et l'application continue comme elle le faisait après le clic sur OK.
  proc.on("uncaughtException", (erreur) => {
    try {
      dire("erreur", "principal", "principal.exception", { message: texteDe(erreur) }, { pile: erreur && erreur.stack });
      ecrireStockage();
      if (app.isReady()) direExceptionUneFois();
      else app.whenReady().then(direExceptionUneFois).catch(() => {});
    } catch { /* jamais de levée */ }
  });
  proc.on("unhandledRejection", (raison) => {
    try {
      dire("avertissement", "principal", "principal.rejet", { message: texteDe(raison) }, { pile: raison && /** @type {{ stack?: unknown }} */ (raison).stack });
    } catch { /* jamais de levée */ }
  });

  // ─── D2 et D9 : chaque fenêtre ───
  app.on("web-contents-created", (_e, contenu) => {
    if (typeof contenu.getType === "function" && contenu.getType() !== "window") return;
    let figeeDepuis = 0;
    // `unresponsive` revient toutes les 16 s environ tant que la page reste figée : seul le premier compte.
    contenu.on("unresponsive", () => {
      if (figeeDepuis) return;
      figeeDepuis = horloge();
      dire("avertissement", "page", "gel.debut");
    });
    // LA DURÉE EST UN MINIMUM : elle part de l'événement, qui arrive 16 s environ après la première
    // entrée restée sans réponse.
    contenu.on("responsive", () => {
      if (!figeeDepuis) return;
      const duree = Math.round((horloge() - figeeDepuis) / 1000);
      figeeDepuis = 0;
      dire("detail", "page", "gel.fin", { duree });
    });
    contenu.on("console-message", (...args) => {
      try {
        if (estLeJournal(contenu)) return;
        const c = lireConsole(args);
        const lieu = c.source ? ` (${path.basename(String(c.source))}:${c.ligne})` : "";
        // UNE ERREUR NON ATTRAPÉE DE LA PAGE ARRIVE PAR SA CONSOLE, préfixée « Uncaught » : c'est ainsi
        // que D9 est tenu sans toucher ni à `src/` ni au préchargement.
        const nonAttrapee = /^Uncaught\b/.exec(c.message);
        if (c.niveau === "error" && nonAttrapee) {
          const rejet = c.message.startsWith("Uncaught (in promise)");
          const texte = c.message.replace(/^Uncaught (\(in promise\) )?/, "");
          dire(rejet ? "avertissement" : "erreur", "page", rejet ? "page.rejet" : "page.exception", { message: `${texte}${lieu}` });
          return;
        }
        // UNE ERREUR ATTRAPÉE PAR UNE FRONTIÈRE (D11-B) porte la marque : sa première ligne dit où et
        // quoi, la suite est la pile de l'erreur puis celle des composants. La ligne que React écrit
        // de son côté pour la même erreur, sans marque, reste un détail.
        if (c.niveau === "error" && c.message.startsWith(`${MARQUE_FRONTIERE} `)) {
          const [tete, ...suite] = c.message.slice(MARQUE_FRONTIERE.length + 1).split("\n");
          dire("erreur", "page", "page.frontiere", { message: `${tete.trim()}${lieu}` }, suite.length ? { pile: suite.join("\n") } : {});
          return;
        }
        journal.noter({ niveau: "detail", source: "console-page", message: `${c.message}${lieu}`, ephemere: true });
      } catch { /* jamais de levée */ }
    });
  });

  // ─── La fin de séance ───
  // UNE SORTIE PROPRE S'ÉCRIT, pour que la séance qui n'en a pas se reconnaisse au lancement suivant
  // (`seancePrecedente`). `app.quit()` est la seule sortie de `main.cjs`, par `app:quitter` et par la
  // fermeture de la dernière fenêtre (lu le 2026-12-12), et il passe par `will-quit`. Qu'une fin de
  // session Windows y passe aussi n'a pas été mesuré : `session-end` écrit la fin, et le stockage,
  // avant elle.
  let finEcrite = false;
  const marquerFin = (/** @type {string} */ cle) => {
    if (finEcrite) return;
    finEcrite = true;
    try { dire("info", "principal", cle); } catch { /* jamais de levée */ }
  };
  app.on("will-quit", () => marquerFin("seance.fin"));
  app.on("browser-window-created", (_e, fenetre) => {
    if (!fenetre || typeof fenetre.on !== "function") return;
    fenetre.on("session-end", () => { ecrireStockage(); marquerFin("seance.fin.systeme"); });
  });

  return { mortsGpu: () => mortsGpu };
}

/**
 * Dit au lancement que la séance précédente s'est arrêtée sans se fermer. UN AVERTISSEMENT, ET NON
 * UNE ERREUR : un `taskkill` voulu ou une coupure de courant y mènent aussi, et la pastille ne compte
 * que les erreurs de l'application.
 *
 * @param {{ journal: Pick<Journal, "noter">, etat: { langue: string },
 *   precedente: ReturnType<typeof seancePrecedente>, maintenant?: Date }} options
 */
function constaterInterruption({ journal, etat, precedente, maintenant = new Date() }) {
  if (!precedente || precedente.finie) return null;
  // MORTE PENDANT UN BLOCAGE DU PRINCIPAL (D68-A) : l'heure de sa dernière ligne n'est pas celle qui
  // compte, c'est le début du blocage. Voir `veilleur-principal.cjs`.
  if (precedente.figee) {
    const depuis = { depuis: T.heureLisible(precedente.figee, maintenant) };
    return journal.noter({
      niveau: "avertissement", source: "principal", cle: "seance.interrompue.figee", valeurs: depuis,
      message: T.formuler(etat.langue, "seance.interrompue.figee", depuis),
    });
  }
  const valeurs = { derniere: T.heureLisible(precedente.derniere, maintenant) };
  return journal.noter({
    niveau: "avertissement", source: "principal", cle: "seance.interrompue", valeurs,
    message: T.formuler(etat.langue, "seance.interrompue", valeurs),
  });
}

/**
 * Le seul appel de `main.cjs` : le journal, la console du principal, la fenêtre du journal et les
 * écouteurs. À poser APRÈS le profil de développement, puisque le journal vit dans `userData`, et
 * AVANT la première fenêtre : une fenêtre née plus tôt échapperait à `browser-window-created`, et le
 * journal ne se fermerait pas avec elle.
 *
 * `releve` suit les fonctions que le principal exécute, et nomme ce qui le bloque (D77-A).
 *
 * @param {{ electron: typeof import("electron"), dev: boolean, releve?: ReturnType<typeof creerReleve>, proc?: NodeJS.Process, systemeFichiers?: typeof fs }} options
 */
function installerPlantages({ electron, dev, releve = creerReleve(), proc = process, systemeFichiers = fs }) {
  const { app, BrowserWindow, dialog, ipcMain, shell, clipboard, session } = electron;
  const journal = creerJournal({ dossier: app.getPath("userData"), fs: systemeFichiers });
  // LA SÉANCE PRÉCÉDENTE, telle que le journal vient de relire ses lignes.
  const precedente = seancePrecedente(journal.entrees());
  // LA LANGUE DU SYSTÈME EN ATTENDANT CELLE DE L'INTERFACE : `app.getLocale()` ne répond qu'une fois
  // l'application prête, et la barre d'outils annonce la sienne en montant.
  // LE THÈME AUSSI, annoncé avec la langue (D42-A, D45-A) : « black », le plan technique, est celui
  // d'un profil neuf.
  /** @type {{ langue: string, annoncee: boolean, theme: import("../types/ponts-des-pages").ThemeDAttic }} */
  const etat = { langue: T.langueDe(Intl.DateTimeFormat().resolvedOptions().locale), annoncee: false, theme: "black" };
  app.whenReady().then(() => { if (!etat.annoncee) etat.langue = T.langueDe(app.getLocale()); }).catch(() => {});

  capturerConsole(console, journal, util.format);
  const lancement = { version: app.getVersion(), electron: proc.versions.electron, plateforme: `${proc.platform} ${os.release()}` };
  journal.noter({ niveau: "info", source: "principal", cle: "demarrage", valeurs: lancement, message: T.formuler(etat.langue, "demarrage", lancement) });
  const interruption = constaterInterruption({ journal, etat, precedente });

  // D42-A : LES TROIS DIALOGUES D'ICI PARAISSENT DANS LA BOÎTE D'ATTIC, aux couleurs du thème, et la boîte
  // du système revient si elle ne paraît pas. Même contrat que `dialog` : voir `boite-attic.cjs`.
  const boite = installerBoiteAttic({ BrowserWindow, ipcMain, dialog, etat, dev });
  const fenetre = installerFenetreJournal({ app, BrowserWindow, ipcMain, shell, clipboard, journal, etat, boite, dev });
  // UNE SEULE BOÎTE DIT AU LANCEMENT CE QUE LA SÉANCE PRÉCÉDENTE A LAISSÉ, la cause d'abord : sa mort
  // pendant un blocage (D68-A), puis les écritures et les lots coupés. Voir `boite-du-lancement.cjs`.
  const boiteDuLancement = creerBoiteDuLancement({ app, boite, formuler: (cle, valeurs) => T.formuler(etat.langue, cle, valeurs),
    ouvrirJournal: fenetre.ouvrir, estAEcarter: (contenu) => fenetre.estLeJournal(contenu) || boite.estUneBoite(contenu) });
  if (interruption && interruption.cle === "seance.interrompue.figee") {
    boiteDuLancement.ajouter(proposDeLaMortFigee(/** @type {Record<string, unknown>} */ (interruption.valeurs).depuis));
  }
  // D70-A, D71-A : une écriture qu'une mort a coupée efface son temporaire ici, avant le premier canal
  // d'écriture, et se dit au journal et dans la boîte. Voir `ecritures-interrompues.cjs`. D72-A : un lot
  // en un fichier coupé aussi, et ses canaux s'installent depuis `main.cjs` (`lots-en-cours.cjs`).
  const ecritures = installerEcrituresInterrompues({ app, journal, langue: () => etat.langue, lancement: boiteDuLancement, sf: systemeFichiers });
  installerEcouteurs({ app, BrowserWindow, dialog: boite, session, journal, etat, proc, ouvrirJournal: fenetre.ouvrir,
    estLeJournal: fenetre.estLeJournal, estUneBoite: boite.estUneBoite,
    repeter: (f, ms) => setInterval(releve.suivre("flushStorageData", f), ms) });
  // D68-A : un blocage s'écrit pendant qu'il dure, par un fil veilleur qui lit le battement du témoin de
  // D31-A ; une séance morte pendant un blocage se dit au lancement. Voir `veilleur-principal.cjs`.
  const veilleur = installerVeilleur({ app, chemin: journal.chemin, etat, releve });
  // D31-A : un principal occupé plus de 2 s s'écrit au journal, une mise en veille aussi, à titre
  // d'information. Voir `principal-occupe.cjs`.
  installerPrincipalOccupe({ app, ipcMain, noter: (niveau, cle, valeurs) => journal.noter({
    niveau, source: "principal", cle, valeurs, message: T.formuler(etat.langue, cle, valeurs) }), battre: veilleur.battre, eveil: veilleur.eveil, relever: releve.relever });
  // LA BOÎTE ET L'ÉTAT servent aussi aux liens externes (D12-A) : voir `liens-externes.cjs`.
  return { journal, etat, fenetre, boite, registreEcritures: ecritures.registre, installerIpcLots: ecritures.installerIpcLots };
}

module.exports = {
  MORT_GPU_FATALE, ECRITURE_PERIODIQUE_MS, installerPlantages, installerEcouteurs, constaterInterruption, lireConsole, texteDe,
};
