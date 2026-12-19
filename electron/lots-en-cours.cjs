// electron/lots-en-cours.cjs — Un lot qui rassemble un dossier en un seul fichier : il écrit sous un nom de
// travail et ne prend le nom final qu'à la fin (D73-A), et un lot coupé en route se dit (D72-A).
//
// MESURÉ LE 2026-12-14 (sonde soixante-quatorze, profil jetable, Electron 43). Trente pistes de 20 s
// rassemblées par « Fin de boucle collection, un seul fichier », qui écrit au fil des passes, en place
// (`ipc-ecriture-au-fil.cjs`), et réécrit l'en-tête à chaque passe :
//  · Attic tuée, ou sa page abattue, à 10 passes sur 30 : restait sous le nom final un WAV à l'en-tête
//    VALIDE de 10 passes (3 min 20 s au lieu de 10 min), et rien ne le disait : ni le journal (« séance
//    interrompue »), ni la boîte de plantage (« les résultats calculés sont perdus »), ni les nœuds ;
//  · en mode « Écraser », l'ancien fichier complet était perdu dès la première passe.
//
// CE QUI EST FAIT (décisions de Fabien du 2026-12-14).
// D73-A : le lot écrit à côté de la cible, sous `<nom>.attic-lot.wav`, et le principal ne le renomme sur
// la cible qu'à la fin du lot. Jusque-là, la cible garde son contenu d'avant, ou n'existe pas.
// D72-A : le lot s'inscrit au registre du profil (`ecritures-en-cours/lot-*.json`, mis à jour à chaque
// passe) et s'en efface à sa fin. Un lot resté inscrit est un lot coupé :
//  · par une mort d'Attic : le lancement suivant le dit (`ecritures-interrompues.cjs`) ;
//  · par la chute ou le rechargement de sa page : sa fenêtre, rechargée, le dit, puisqu'une page qui se
//    charge ne peut pas mener un lot commencé avant elle.
// Le journal et la boîte d'Attic nomment la cible, le fichier de travail, et les passes faites.
//
// UNE FENÊTRE FERMÉE PENDANT SON LOT, ou Attic quittée : l'inscription reste, et le lancement suivant le dit.
// LE NOM DE TRAVAIL EST CHOISI ICI, et la page le reçoit : elle ne peut pas faire renommer un fichier
// qu'elle nommerait elle-même.
"use strict";
const fs = require("fs");
const path = require("path");

const PREFIXE = "lot-";
const MARQUE = ".attic-lot";

/** @typedef {{ cible: string, travail: string, passes: number, total: number }} Lot */
/**
 * Un lot de cette séance : son heure, et l'identifiant du contenu de la fenêtre qui le mène.
 *
 * @typedef {Lot & { t: string, fenetre: number }} LotOuvert
 */
/** @typedef {Lot & { genre: "lot", etat: "ancien" | "absent" | "rien" }} ConstatDeLot */

/**
 * Le fichier de travail d'une cible : `C:\x\compilation.wav` → `C:\x\compilation.attic-lot.wav`.
 *
 * @param {string} cible
 */
function nomDeTravail(cible) {
  const ext = path.extname(cible);
  return `${cible.slice(0, cible.length - ext.length)}${MARQUE}${ext}`;
}

/**
 * Les valeurs d'un lot au journal : la cible entière, son nom, le fichier de travail, les passes.
 *
 * @param {Lot} l
 */
function valeursDuLot(l) {
  return { fichier: l.cible, nom: path.basename(l.cible), travail: path.basename(l.travail), passes: l.passes, total: l.total };
}

/** Les clés du journal d'un lot coupé, une par état de ce qu'il a laissé. */
const CLES_LOT = { ancien: "lot.interrompu.ancien", absent: "lot.interrompu.absent", rien: "lot.interrompu.rien" };

/**
 * Ce qu'un lot coupé a laissé : la cible d'avant (« ancien »), pas de cible (« absent »), rien d'écrit (« rien »).
 *
 * @param {{ cible: string, travail: string, passes?: unknown, total?: unknown }} l
 * @param {(chemin: string) => boolean} existe
 * @returns {ConstatDeLot}
 */
function constatDuLot(l, existe) {
  const etat = !existe(l.travail) ? "rien" : existe(l.cible) ? "ancien" : "absent";
  return { genre: "lot", etat, cible: l.cible, travail: l.travail, passes: Number(l.passes) || 0, total: Number(l.total) || 0 };
}

/** Un fichier ordinaire présent, lu par `sf`. */
const existePar = (/** @type {Pick<typeof fs, "statSync">} */ sf) => (/** @type {string} */ p) => { try { return sf.statSync(p).isFile(); } catch { return false; } };

/**
 * Les lots de cette séance. Chaque lot ouvert est tenu en mémoire avec la fenêtre qui le mène, et
 * inscrit sur le disque pour un lancement qui suivrait une mort. Un registre qui refuse d'écrire ne
 * retient pas le lot : il se fait sans lui.
 *
 * @param {{ dossier: string, fsp?: Pick<typeof fs.promises, "mkdir" | "writeFile" | "rm" | "stat" | "rename">,
 *   horloge?: () => Date, pid?: number }} options
 */
function creerLots({ dossier, fsp = fs.promises, horloge = () => new Date(), pid = process.pid }) {
  let numero = 0;
  /** @type {Map<string, LotOuvert>} */
  const ouverts = new Map();
  const fichierDe = (/** @type {string} */ id) => path.join(dossier, `${PREFIXE}${id}.json`);
  const inscrire = async (/** @type {string} */ id, /** @type {LotOuvert} */ l) => {
    try {
      await fsp.mkdir(dossier, { recursive: true });
      await fsp.writeFile(fichierDe(id), JSON.stringify({ t: l.t, cible: l.cible, travail: l.travail, passes: l.passes, total: l.total }));
    } catch { /* le lot se fait sans inscription */ }
  };
  const oublier = (/** @type {string[]} */ ids) => Promise.all(ids.map((id) => fsp.rm(fichierDe(id), { force: true }).catch(() => {})));
  return {
    /** @param {{ cible: string, total: number, fenetre: number }} demande */
    async ouvrir({ cible, total, fenetre }) {
      const id = `${pid}-${Date.now().toString(36)}-${++numero}`;
      const l = { t: horloge().toISOString(), cible, travail: nomDeTravail(cible), total, passes: 0, fenetre };
      ouverts.set(id, l);
      await inscrire(id, l);
      return { id, travail: l.travail };
    },
    /**
     * Les passes faites. Faux pour un lot inconnu, ou qu'une autre fenêtre mène.
     *
     * @param {string} id
     * @param {number} passes
     * @param {number} fenetre
     */
    async avancer(id, passes, fenetre) {
      const l = ouverts.get(id);
      if (!l || l.fenetre !== fenetre) return false;
      l.passes = passes;
      await inscrire(id, l);
      return true;
    },
    /**
     * La fin d'un lot. `achever` renomme le fichier de travail sur la cible ; sinon il reste sous son nom.
     * Rend `{ etat, lot }` : « acheve », « tenu » (le renommage refusé : le travail reste), « arrete »
     * (le travail reste), « vide » (rien n'a été écrit), ou `null` pour un lot inconnu.
     *
     * @param {string} id
     * @param {boolean} achever
     * @param {number} fenetre
     */
    async clore(id, achever, fenetre) {
      const l = ouverts.get(id);
      if (!l || l.fenetre !== fenetre) return null;
      ouverts.delete(id);
      const ecrit = await fsp.stat(l.travail).then((s) => s.isFile(), () => false);
      /** @type {import("../types/canaux-de-l-application").FinDeLot} */
      let etat = "vide";
      if (ecrit && achever) {
        try { await fsp.rename(l.travail, l.cible); etat = "acheve"; } catch { etat = "tenu"; }
      } else if (ecrit) {
        etat = "arrete";
      }
      await oublier([id]);
      return { etat, lot: l };
    },
    /**
     * Les lots que mène `fenetre`, ôtés de la mémoire : sa page ne les mène plus. Leur inscription reste.
     *
     * @param {number} fenetre
     */
    morts(fenetre) {
      /** @type {(LotOuvert & { id: string })[]} */
      const morts = [];
      for (const [id, l] of ouverts) if (l.fenetre === fenetre) { morts.push({ id, ...l }); ouverts.delete(id); }
      return morts;
    },
    oublier,
  };
}

/**
 * Au lancement : les lots restés inscrits, que la mort de la séance d'avant a coupés. Efface leurs
 * inscriptions, et rend un constat par lot, dans l'ordre où ils ont commencé.
 *
 * @param {{ dossier: string, sf?: Pick<typeof fs, "readdirSync" | "readFileSync" | "unlinkSync" | "statSync"> }} options
 */
function constaterLotsInterrompus({ dossier, sf = fs }) {
  let noms;
  try {
    noms = sf.readdirSync(dossier).filter((n) => n.startsWith(PREFIXE) && n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const constats = [];
  for (const nom of noms) {
    const inscription = path.join(dossier, nom);
    let l = null;
    try { l = JSON.parse(sf.readFileSync(inscription, "utf8")); } catch { /* coupée par la mort même */ }
    try { sf.unlinkSync(inscription); } catch { /* relue au lancement suivant */ }
    if (!l || typeof l.cible !== "string" || l.travail !== nomDeTravail(l.cible)) continue;
    constats.push(constatDuLot(l, existePar(sf)));
  }
  return constats;
}

/**
 * Les trois canaux du lot. `verdict(quoi, chemin)` est celui des écritures au fil : l'extension, un
 * exemple livré, les racines. `noter(cle, valeurs, niveau)` écrit au journal ; `direSurFenetre(contenu,
 * constats)` montre la boîte des lots coupés sur la fenêtre de `contenu`.
 *
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Recepteur<Pick<import("../types/canaux-de-l-application").CanauxDeLApplication, "lot:ouvrir" | "lot:avancer" | "lot:clore">>} options.ipcMain
 * @param {ReturnType<typeof creerLots>} options.lots
 * @param {(quoi: string, chemin: string) => unknown} options.verdict
 * @param {(cle: string, valeurs: Record<string, unknown>, niveau: string) => void} options.noter
 * @param {(contenu: import("electron").WebContents, constats: ConstatDeLot[]) => void} options.direSurFenetre
 * @param {Pick<typeof fs, "statSync">} [options.sf]
 */
function installerIpcLots({ ipcMain, lots, verdict, noter, direSurFenetre, sf = fs }) {
  const suivies = new WeakSet();
  // UNE PAGE QUI SE CHARGE NE MÈNE AUCUN LOT : ceux que sa fenêtre menait sont morts avec la page d'avant,
  // qu'elle soit tombée ou rechargée. Ils se disent ici, sur la fenêtre qui vient de se charger.
  const suivre = (/** @type {import("electron").WebContents} */ contenu) => {
    if (suivies.has(contenu)) return;
    suivies.add(contenu);
    contenu.on("did-finish-load", () => {
      const morts = lots.morts(contenu.id);
      if (morts.length === 0) return;
      const constats = morts.map((l) => constatDuLot(l, existePar(sf)));
      for (const c of constats) noter(CLES_LOT[c.etat], valeursDuLot(c), "avertissement");
      Promise.resolve().then(() => direSurFenetre(contenu, constats)).catch(() => {});
      lots.oublier(morts.map((l) => l.id));
    });
  };

  ipcMain.handle("lot:ouvrir", async (event, demande) => {
    const { cible, total } = demande ?? {};
    if (typeof cible !== "string" || !path.extname(cible) || !Number.isInteger(total) || total < 1) return null;
    if (!verdict("lot", cible) || !verdict("lot", nomDeTravail(cible))) return null;
    suivre(event.sender);
    return lots.ouvrir({ cible, total, fenetre: event.sender.id });
  });
  ipcMain.handle("lot:avancer", async (event, demande) => {
    const { id, passes } = demande ?? {};
    return Number.isInteger(passes) && passes >= 0 ? lots.avancer(id, passes, event.sender.id) : false;
  });
  ipcMain.handle("lot:clore", async (event, demande) => {
    const { id, achever } = demande ?? {};
    const r = await lots.clore(id, achever === true, event.sender.id);
    if (!r) return null;
    if (r.etat === "tenu") noter("lot.nom.tenu", valeursDuLot(r.lot), "avertissement");
    if (r.etat === "arrete") noter("lot.arrete", valeursDuLot(r.lot), "info");
    return { etat: r.etat };
  });
}

module.exports = { PREFIXE, MARQUE, CLES_LOT, nomDeTravail, valeursDuLot, creerLots, constaterLotsInterrompus, installerIpcLots };
