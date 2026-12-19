// electron/ecritures-interrompues.cjs — Une écriture de fichier qu'une mort d'Attic a coupée : son temporaire
// s'efface au lancement suivant, et le journal et la boîte d'Attic nomment le fichier (D70-A, D71-A).
//
// MESURÉ LE 2026-12-14 (sonde soixante-douze, profil jetable, Electron 43). Le principal tué net pendant
// l'écriture de 300 ou 400 Mo par le pont (`fichier:ecrire`, donc `ecrireSurement` de D18-A) :
//  · un fichier neuf n'existait pas, et son temporaire `<nom>.<pid>-<t>-<n>.attic-tmp` restait à côté (154 Mo) ;
//  · un fichier réécrit gardait son ancien contenu, et un second temporaire restait (163 Mo) ;
//  · les temporaires s'additionnaient : ni la relance ni une écriture suivante ne les effaçaient ;
//  · le journal n'en disait rien, et la relance seulement « La séance précédente s'est arrêtée sans se fermer ».
// Qui réexportait sous le même nom retrouvait l'ancien fichier, sans rien qui lui dise que ce n'était pas le neuf.
//
// CE QUI EST FAIT (décisions de Fabien du 2026-12-14).
// D70-A : chaque écriture d'`ecrireSurement` s'inscrit, avant d'ouvrir son temporaire, dans un registre du
// profil (`ecritures-en-cours/`, un petit fichier par écriture), et s'en efface une fois finie, réussie ou
// non. Au lancement suivant, ce qui reste au registre est une écriture qu'une mort a coupée : son
// temporaire est effacé, et le journal nomme le fichier.
// D71-A : la boîte d'Attic le dit aussi, une fois, sur la première fenêtre de l'application chargée.
//
// CE QUE DIT LE CONSTAT, selon ce qu'il trouve sur le disque :
//  · le temporaire est là : la mort l'a pris en route. La cible garde son contenu d'avant (« ancien »), ou
//    n'existe pas (« absent ») ;
//  · le temporaire n'est pas là et la cible a la taille attendue : l'écriture a fini, et la mort est venue
//    avant que le registre l'oublie. Rien à dire. Une cible d'avant de la même taille, avec une mort entre
//    l'inscription et l'ouverture du temporaire, se tairait à tort : une fenêtre de quelques millisecondes ;
//  · le temporaire n'est pas là et la cible manque ou n'a pas la taille attendue : la mort est venue avant
//    le temporaire, ou pendant une écriture en place (le repli de D18-A), sans qu'on sache laquelle
//    (« incertain ») ;
//  · le temporaire ne s'efface pas, un autre programme le tenant : on le dit, et l'inscription reste pour
//    le lancement suivant (« tenu »).
//
// UN SEUL PROCESSUS PAR PROFIL (D13-A, `instance-unique.cjs`) : au lancement, ce qui est au registre ne peut
// venir que d'une séance morte. Le constat passe avant le premier canal d'écriture (voir `main.cjs`).
//
// HORS DU REGISTRE : l'écriture par morceaux (`ipc-ecriture-au-fil.cjs`), qui écrit en place, sans temporaire.
"use strict";
const fs = require("fs");
const path = require("path");
const T = require("./plantages-textes.cjs");
const L = require("./lots-en-cours.cjs");

const DOSSIER_DU_REGISTRE = "ecritures-en-cours";

/** Les clés du journal, une par état du constat. */
const CLES = {
  ancien: "ecriture.interrompue.ancien",
  absent: "ecriture.interrompue.absent",
  incertain: "ecriture.interrompue.incertain",
  tenu: "ecriture.interrompue.tenu",
};

/**
 * Le constat d'une écriture coupée. `genre` n'y est jamais : c'est ce qui la distingue d'un lot.
 *
 * @typedef {{ genre?: undefined, etat: "ancien" | "absent" | "incertain" | "tenu", fichier: string,
 *   temporaire?: string, octets?: number }} ConstatDEcriture
 */
/** @typedef {import("./lots-en-cours.cjs").ConstatDeLot} ConstatDeLot */
/** @typedef {ConstatDEcriture | ConstatDeLot} Constat */
/** @typedef {(cle: string, valeurs?: Record<string, unknown>) => string} Formuler */

/** Au plus autant d'écritures nommées dans la boîte ; le journal les nomme toutes. */
const DANS_LA_BOITE = 4;

/**
 * Le registre des écritures en cours, dans `dossier`. `ouvrir` inscrit une écriture et rend de quoi
 * l'effacer. Un registre qui refuse d'écrire ne retient pas l'écriture : elle se fait sans lui.
 *
 * @param {{ dossier: string, fsp?: Pick<typeof fs.promises, "mkdir" | "writeFile" | "rm">,
 *   horloge?: () => Date, pid?: number }} options
 */
function creerRegistre({ dossier, fsp = fs.promises, horloge = () => new Date(), pid = process.pid }) {
  let numero = 0;
  return {
    /** @param {{ cible: string, temporaire: string, octets: number }} ecriture */
    async ouvrir({ cible, temporaire, octets }) {
      const inscription = path.join(dossier, `${pid}-${Date.now().toString(36)}-${++numero}.json`);
      try {
        await fsp.mkdir(dossier, { recursive: true });
        await fsp.writeFile(inscription, JSON.stringify({ t: horloge().toISOString(), cible, temporaire, octets }));
      } catch {
        return async () => {};
      }
      return async () => { await fsp.rm(inscription, { force: true }).catch(() => {}); };
    },
  };
}

/**
 * `temporaire` est-il le temporaire de `cible` : même dossier, son nom suivi d'un suffixe, `.attic-tmp` ?
 *
 * @param {string} cible
 * @param {unknown} temporaire
 */
function estSonTemporaire(cible, temporaire) {
  return typeof temporaire === "string" && path.dirname(temporaire) === path.dirname(cible)
    && path.basename(temporaire).startsWith(`${path.basename(cible)}.`) && temporaire.endsWith(".attic-tmp");
}

/**
 * La taille d'un fichier ordinaire, ou `null` s'il n'y en a pas.
 *
 * @param {Pick<typeof fs, "statSync">} sf
 * @param {string} chemin
 */
function tailleDe(sf, chemin) {
  try {
    const s = sf.statSync(chemin);
    return s.isFile() ? s.size : null;
  } catch {
    return null;
  }
}

/**
 * Au lancement : ce que les écritures restées au registre ont laissé. Efface leurs temporaires et leurs
 * inscriptions, et rend un constat par écriture coupée, dans l'ordre où elles ont commencé.
 *
 * @param {{ dossier: string, sf?: Pick<typeof fs, "readdirSync" | "readFileSync" | "unlinkSync" | "statSync"> }} options
 * @returns {ConstatDEcriture[]}
 */
function constaterEcrituresInterrompues({ dossier, sf = fs }) {
  let noms;
  try {
    // LES INSCRIPTIONS DES LOTS (`lot-*.json`) se lisent à part : voir `lots-en-cours.cjs`.
    noms = sf.readdirSync(dossier).filter((n) => n.endsWith(".json") && !n.startsWith(L.PREFIXE)).sort();
  } catch {
    return [];
  }
  /** @type {ConstatDEcriture[]} */
  const constats = [];
  for (const nom of noms) {
    const inscription = path.join(dossier, nom);
    const oublier = () => { try { sf.unlinkSync(inscription); } catch { /* relue au lancement suivant */ } };
    let e = null;
    try { e = JSON.parse(sf.readFileSync(inscription, "utf8")); } catch { /* coupée par la mort même : rien n'était ouvert */ }
    if (!e || typeof e.cible !== "string") { oublier(); continue; }
    const temporaire = estSonTemporaire(e.cible, e.temporaire) ? e.temporaire : null;
    const reste = temporaire === null ? null : tailleDe(sf, temporaire);
    const tailleCible = tailleDe(sf, e.cible);
    if (temporaire === null || reste === null) {
      oublier();
      if (tailleCible !== e.octets) constats.push({ etat: "incertain", fichier: e.cible });
      continue;
    }
    try {
      sf.unlinkSync(temporaire);
    } catch {
      constats.push({ etat: "tenu", fichier: e.cible, temporaire });
      continue;
    }
    oublier();
    constats.push({ etat: tailleCible === null ? "absent" : "ancien", fichier: e.cible, temporaire, octets: reste });
  }
  return constats;
}

/**
 * Les valeurs d'un constat au journal : le chemin entier, le nom du temporaire, ses octets.
 *
 * @param {ConstatDEcriture} c
 */
function valeursDe(c) {
  /** @type {Record<string, string | number>} */
  const v = { fichier: c.fichier };
  if (c.temporaire) v.temporaire = path.basename(c.temporaire);
  if (typeof c.octets === "number") v.octets = c.octets;
  return v;
}

/** La clé et les valeurs d'un constat au journal : une écriture, ou un lot (`lots-en-cours.cjs`). */
const cleDe = (/** @type {Constat} */ c) => (c.genre === "lot" ? L.CLES_LOT[c.etat] : CLES[c.etat]);
const valeursDuConstat = (/** @type {Constat} */ c) => (c.genre === "lot" ? L.valeursDuLot(c) : valeursDe(c));

/**
 * Le message de la boîte : une écriture ou un lot nommé, sinon leur nombre.
 *
 * @param {Constat[]} constats
 * @param {Formuler} formuler
 */
function messageDeLaBoite(constats, formuler) {
  const lots = constats.every((c) => c.genre === "lot");
  if (constats.length === 1) {
    const c = /** @type {{ cible: string, fichier: string }} */ (/** @type {unknown} */ (constats[0]));
    return formuler(lots ? "dialogue.lot.message" : "dialogue.ecriture.message", { nom: path.basename(lots ? c.cible : c.fichier) });
  }
  return formuler(lots ? "dialogue.lots.message" : "dialogue.ecritures.message", { nombre: constats.length });
}

/**
 * Ce que la boîte d'Attic dit des constats, dans la langue de `formuler`.
 *
 * @param {Constat[]} constats
 * @param {Formuler} formuler
 * @returns {import("electron").MessageBoxOptions}
 */
function optionsDeLaBoite(constats, formuler) {
  const nommes = constats.slice(0, DANS_LA_BOITE).map((c) => formuler(cleDe(c), valeursDuConstat(c)));
  if (constats.length > DANS_LA_BOITE) nommes.push(formuler("dialogue.ecritures.suite", { nombre: constats.length - DANS_LA_BOITE }));
  return {
    type: "warning", title: "Attic",
    message: messageDeLaBoite(constats, formuler),
    detail: nommes.join("\n\n"),
    buttons: [formuler("dialogue.ouvrirJournal"), formuler("dialogue.ok")],
    defaultId: 1, cancelId: 1, noLink: true,
  };
}

/**
 * `dire(fenetre)` une fois, sur la première fenêtre de l'application chargée. Les fenêtres que
 * `estAEcarter` reconnaît à leur contenu (le journal, une boîte) ne comptent pas.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on" | "removeListener">} options.app
 * @param {(fenetre: import("electron").BrowserWindow) => void} options.dire
 * @param {(contenu: import("electron").WebContents) => boolean} [options.estAEcarter]
 */
function direAuPremierChargement({ app, dire, estAEcarter = (_contenu) => false }) {
  let dit = false;
  const ecouter = (/** @type {unknown} */ _e, /** @type {import("electron").BrowserWindow} */ fenetre) => {
    if (!fenetre || !fenetre.webContents) return;
    fenetre.webContents.once("did-finish-load", () => {
      if (dit || fenetre.isDestroyed() || estAEcarter(fenetre.webContents)) return;
      dit = true;
      app.removeListener("browser-window-created", ecouter);
      dire(fenetre);
    });
  };
  app.on("browser-window-created", ecouter);
}

/**
 * Le constat du lancement, écrit au journal et dit par la boîte, puis le registre des écritures de cette
 * séance. À appeler une fois, avant le premier canal d'écriture.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "getPath" | "on" | "removeListener">} options.app
 * @param {{ noter(evenement: { niveau: string, source: string, cle: string, valeurs: object, message: string }): unknown }} options.journal
 * @param {() => string} options.langue
 * @param {{ showMessageBox(fenetre: import("electron").BrowserWindow, options: ReturnType<typeof optionsDeLaBoite>):
 *   Promise<{ response: number }> | { response: number } }} options.boite
 * @param {() => unknown} options.ouvrirJournal
 * @param {(contenu: import("electron").WebContents) => boolean} [options.estAEcarter]
 * @param {typeof fs} [options.sf]
 */
function installerEcrituresInterrompues({ app, journal, langue, boite, ouvrirJournal, estAEcarter, sf = fs }) {
  const dossier = path.join(app.getPath("userData"), DOSSIER_DU_REGISTRE);
  // LES LOTS D'ABORD : un lot coupé est le plus long travail perdu, et la boîte en nomme quatre au plus.
  const constats = [...L.constaterLotsInterrompus({ dossier, sf }), ...constaterEcrituresInterrompues({ dossier, sf })];
  const noter = (/** @type {string} */ cle, /** @type {Record<string, unknown>} */ valeurs, /** @type {string} */ niveau) =>
    journal.noter({ niveau, source: "principal", cle, valeurs, message: T.formuler(langue(), cle, valeurs) });
  for (const c of constats) noter(cleDe(c), valeursDuConstat(c), "avertissement");
  const dire = (/** @type {import("electron").BrowserWindow} */ fenetre, /** @type {Constat[]} */ lesquels) => {
    Promise.resolve(boite.showMessageBox(fenetre, optionsDeLaBoite(lesquels, (cle, valeurs) => T.formuler(langue(), cle, valeurs))))
      .then(({ response }) => { if (response === 0) ouvrirJournal(); }).catch(() => {});
  };
  if (constats.length > 0) direAuPremierChargement({ app, estAEcarter, dire: (fenetre) => dire(fenetre, constats) });
  const lots = L.creerLots({ dossier, fsp: sf.promises });
  return {
    constats,
    registre: creerRegistre({ dossier, fsp: sf.promises }),
    /**
     * Les canaux du lot, avec le verdict des écritures au fil, que `main.cjs` apporte.
     *
     * @param {object} options
     * @param {Pick<import("electron").IpcMain, "handle">} options.ipcMain
     * @param {(quoi: string, chemin: string) => unknown} options.verdictDuMorceau
     * @param {Pick<typeof import("electron").BrowserWindow, "fromWebContents">} options.BrowserWindow
     */
    installerIpcLots: ({ ipcMain, verdictDuMorceau, BrowserWindow }) => L.installerIpcLots({
      ipcMain, lots, verdict: verdictDuMorceau, noter, sf,
      direSurFenetre: (contenu, lesquels) => {
        const fenetre = BrowserWindow.fromWebContents(contenu);
        if (fenetre && !fenetre.isDestroyed()) dire(fenetre, lesquels);
      },
    }),
  };
}

module.exports = {
  DOSSIER_DU_REGISTRE, CLES, DANS_LA_BOITE,
  creerRegistre, estSonTemporaire, constaterEcrituresInterrompues, optionsDeLaBoite, direAuPremierChargement,
  installerEcrituresInterrompues,
};
