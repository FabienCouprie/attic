// electron/veilleur-principal.cjs — Un blocage du principal s'écrit au journal pendant qu'il dure, et la
// relance qui suit une mort pendant un blocage le dit (D68-A).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-14 DANS ELECTRON 43 ═══
//
// Le principal tenu occupé par une boucle, puis tué net pendant le blocage (`Stop-Process -Force`, ce que
// fait « Fermer le programme » de Windows ; lu, la boîte de Windows elle-même n'a pas été éprouvée) :
//   · un geste fait 0,3 s avant le blocage était perdu à la relance, et ce que la page avait changé
//     d'elle-même pendant le blocage aussi : l'en-cours de la page ne gagne le disque que par le
//     principal (`flushStorageData` toutes les 2 s, D7-B), et le principal ne tournait plus ;
//   · LE JOURNAL N'EN DISAIT RIEN : le témoin de D31-A (`principal-occupe.cjs`) n'écrit qu'à la fin d'un
//     blocage, et il n'y en a pas eu. La relance notait seulement « La séance précédente s'est arrêtée
//     sans se fermer ; sa dernière ligne date de … », au journal, et cette heure précédait la mort de 49 s.
// Un fil de travail du principal (`worker_threads`), lui, a écrit toutes les 500 ms sans un trou pendant
// un blocage de 10 s : il a sa propre boucle.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-14 (D68-A) ═══
//
// La minuterie du témoin de D31-A bat dans une mémoire partagée. Un fil veilleur la lit : quand le
// battement manque depuis `SEUIL_VEILLE_MS`, il écrit lui-même au journal une ligne `principal.fige`, une
// fois par blocage. La fin du blocage reste écrite par le témoin, quand le principal reprend. Une séance
// relue dont la dernière ligne `principal.fige` n'est suivie d'aucune `principal.occupe` est morte pendant
// le blocage (`seancePrecedente`) : la relance l'écrit, et le dit dans la boîte du lancement, sur la première
// fenêtre de l'application (`boite-du-lancement.cjs`). RIEN N'EST GARDÉ : ce qui n'a pas gagné le disque reste perdu ; garder
// l'en-cours hors du principal était l'option D68-B, écartée.
//
// LE SEUIL DU VEILLEUR (3 s) DÉPASSE CELUI DU TÉMOIN (2 s) D'UNE PÉRIODE ET PLUS. Le battement est la
// minuterie même du témoin : un blocage que le veilleur écrit a retardé le tour suivant du témoin d'au
// moins 3 s moins une période, 2,5 s, et le témoin l'écrit donc à sa fin si le principal la voit. Sans
// quoi une ligne `principal.fige` restée seule ferait croire, au lancement suivant, à une mort pendant un
// blocage qui avait fini.
//
// LE FIL COMPTE AUSSI LE TEMPS OÙ LE PROCESSUS TOURNE (`creerCompteur`), que le témoin retire de ses
// retards : l'ordinateur endormi les arrête tous les deux. Voir `principal-occupe.cjs`.
//
// LE FIL NOMME AUSSI CE QUI TIENT LE PRINCIPAL (D77-A), dans une seconde ligne : une Attic tuée pendant un
// blocage n'en écrira pas d'autre. Voir `releve-des-fonctions.cjs`.
//
// LE FIL ÉCRIT DANS LE FICHIER DU JOURNAL, PAS DANS SA MÉMOIRE : la fenêtre du journal ne voit sa ligne
// qu'au lancement suivant, et pendant la séance, la ligne du témoin dit le blocage à sa fin. Le fil
// principal, bloqué, n'écrit pas en même temps que lui.
"use strict";

const fs = require("fs");
const { Worker, isMainThread, parentPort, workerData } = require("worker_threads");
const T = require("./plantages-textes.cjs");
const { PERIODE_MS } = require("./principal-occupe.cjs");
const { creerReleve, causeVueDuFil } = require("./releve-des-fonctions.cjs");

/** Le battement qui manque depuis ce délai est un blocage, écrit pendant qu'il dure. */
const SEUIL_VEILLE_MS = 3000;

/** La marque du fil, pour qu'un autre fil qui requerrait ce module n'y lance rien. */
const MARQUE = "attic:veilleur-principal";

/**
 * Le tour du veilleur : `tour(battement, maintenant)` rend `{ depuis }`, l'heure où le dernier battement
 * a été vu, quand il manque depuis `seuilMs`, une seule fois par blocage ; `null` sinon. Un battement à
 * zéro n'arme rien : le principal n'a pas encore battu. Un tour du veilleur lui-même en retard du seuil
 * (le système suspendu) repart de zéro, sans accuser le principal.
 */
function creerVeille({ seuilMs = SEUIL_VEILLE_MS } = {}) {
  let vu = 0;
  let depuis = 0;
  /** @type {number | null} */
  let precedent = null;
  let ecrit = false;
  return function tour(/** @type {number} */ battement, /** @type {number} */ maintenant) {
    const suspendu = precedent !== null && maintenant - precedent >= seuilMs;
    precedent = maintenant;
    if (battement === 0) return null;
    if (battement !== vu || suspendu) {
      vu = battement;
      depuis = maintenant;
      ecrit = false;
      return null;
    }
    if (ecrit || maintenant - depuis < seuilMs) return null;
    ecrit = true;
    return { depuis };
  };
}

/**
 * Le compte du temps éveillé : `compter(maintenant)` rend ce qu'il faut y ajouter. Un tour en retard de
 * `seuilMs` n'ajoute rien : le fil lui-même n'a pas tourné. Le premier ajoute 1, pour que zéro ne veuille
 * dire que « ne compte pas encore ».
 */
function creerCompteur({ seuilMs = SEUIL_VEILLE_MS } = {}) {
  /** @type {number | null} */
  let precedent = null;
  return function compter(/** @type {number} */ maintenant) {
    const ecart = precedent === null ? 1 : maintenant - precedent;
    precedent = maintenant;
    return ecart > 0 && ecart < seuilMs ? ecart : 0;
  };
}

/**
 * Les deux lignes du journal d'un blocage en cours, au format de `journal-plantages.cjs` : depuis quand il
 * dure, puis sa cause.
 *
 * @param {object} blocage
 * @param {number} blocage.depuis  en millisecondes, comme `maintenant` ;
 * @param {number} blocage.maintenant
 * @param {string} blocage.langue
 * @param {ReturnType<typeof causeVueDuFil>} blocage.cause
 */
function lignesDeBlocage({ depuis, maintenant, langue, cause }) {
  const debut = new Date(depuis).toISOString();
  const ligne = (/** @type {string} */ cle, /** @type {Record<string, string>} */ valeurs) => `${JSON.stringify({
    t: new Date(maintenant).toISOString(), niveau: "avertissement", source: "principal",
    message: T.formuler(langue, cle, valeurs), cle, valeurs,
  })}\n`;
  return ligne("principal.fige", { depuis: T.heureLisible(debut, new Date(maintenant)), debut }) + ligne(cause.cle, cause.valeurs);
}

/**
 * Lance le veilleur, à l'application prête, et rend `battre` et `eveil`, à donner au témoin de D31-A :
 * `eveil()` est le temps compté par le fil, zéro quand il n'y en a pas. Le fil ne retient pas le
 * processus, et s'arrête à la sortie. Un fil qui ne part pas, ou qui tombe, le dit une fois sur la
 * console, recopiée au journal : un blocage ne s'écrit plus alors qu'à sa fin.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "whenReady" | "on">} options.app
 * @param {string} options.chemin  le journal où le fil écrit un blocage ;
 * @param {{ langue: string }} options.etat  l'état des plantages, dont la langue est relue à chaque
 *   battement ;
 * @param {Pick<ReturnType<typeof creerReleve>, "noms" | "vue">} [options.releve]  les fonctions suivies ;
 * @param {(fichier: string, options: import("worker_threads").WorkerOptions) =>
 *   import("worker_threads").Worker} [options.creerFil]  injecté pour les cas, comme ce qui suit ;
 * @param {number} [options.seuilMs]
 * @param {number} [options.periodeMs]
 * @param {(texte: string) => void} [options.dire]
 */
function installerVeilleur({ app, chemin, etat, releve = creerReleve(), creerFil = (f, o) => new Worker(f, o), seuilMs = SEUIL_VEILLE_MS,
  periodeMs = PERIODE_MS, dire = (texte) => console.warn(texte) }) {
  const vue = new Int32Array(new SharedArrayBuffer(4));
  const compte = new BigInt64Array(new SharedArrayBuffer(8));
  /** @type {import("worker_threads").Worker | null} */
  let fil = null;
  let langue = etat.langue;
  // Les noms que le fil connaît : une fonction suivie après son départ les rallonge.
  let connus = 0;
  // `e` : ce qu'un fil rend par « error », ou ce qu'un `catch` attrape, quoi que ce soit.
  const tombe = (/** @type {any} */ e) => {
    fil = null;
    try { dire(`[attic] le veilleur du principal s'est arrêté : ${e && e.message ? e.message : e}`); } catch { /* jamais de levée */ }
  };
  const lancer = () => {
    try {
      connus = releve.noms.length;
      fil = creerFil(__filename, { workerData: { marque: MARQUE, battement: vue.buffer, compte: compte.buffer, fonctions: releve.vue.buffer, noms: [...releve.noms], chemin, langue, seuilMs, periodeMs } });
      if (typeof fil.unref === "function") fil.unref();
      fil.on("error", tombe);
    } catch (e) { tombe(e); }
  };
  app.whenReady().then(lancer).catch(() => {});
  app.on("will-quit", () => { try { if (fil) fil.terminate(); } catch { /* jamais de levée */ } fil = null; });
  const battre = () => {
    Atomics.add(vue, 0, 1);
    if (fil && (etat.langue !== langue || releve.noms.length !== connus)) {
      langue = etat.langue;
      connus = releve.noms.length;
      try { fil.postMessage({ langue, noms: [...releve.noms] }); } catch { /* le fil parti : `tombe` l'a dit */ }
    }
  };
  return { battre, battement: () => Atomics.load(vue, 0), eveil: () => (fil ? Number(Atomics.load(compte, 0)) : 0) };
}

/**
 * Ce que la boîte du lancement (`boite-du-lancement.cjs`) dit d'une séance morte pendant un blocage.
 *
 * @param {unknown} depuis  l'heure du blocage, telle que le journal la porte.
 * @returns {import("./boite-du-lancement.cjs").Composer}
 */
function proposDeLaMortFigee(depuis) {
  return (formuler) => ({ message: formuler("dialogue.figee.message", { depuis }), detail: formuler("dialogue.figee.detail") });
}

// ─── Le fil veilleur ───
if (!isMainThread && workerData && workerData.marque === MARQUE) {
  const { battement, compte, fonctions, chemin, seuilMs, periodeMs } = workerData;
  let { langue, noms } = workerData;
  const vue = new Int32Array(battement);
  const eveil = new BigInt64Array(compte);
  const suivies = new Int32Array(fonctions);
  const tour = creerVeille({ seuilMs });
  const compter = creerCompteur({ seuilMs });
  // Hors du fil principal, `parentPort` n'est jamais `null` : le transtypage le dit à TypeScript.
  /** @type {import("worker_threads").MessagePort} */ (parentPort).on("message", (m) => { ({ langue, noms } = m); });
  setInterval(() => {
    const maintenant = Date.now();
    Atomics.add(eveil, 0, BigInt(compter(maintenant)));
    const fige = tour(Atomics.load(vue, 0), maintenant);
    if (!fige) return;
    try { fs.appendFileSync(chemin, lignesDeBlocage({ depuis: fige.depuis, maintenant, langue, cause: causeVueDuFil(suivies, noms) })); } catch { /* le journal refusé : rien à dire, le principal est bloqué */ }
  }, periodeMs);
}

module.exports = { SEUIL_VEILLE_MS, MARQUE, creerVeille, creerCompteur, lignesDeBlocage, installerVeilleur, proposDeLaMortFigee };
