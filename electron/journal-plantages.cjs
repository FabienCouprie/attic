// electron/journal-plantages.cjs — Le journal de ce qui arrive à l'application : plantages, gels,
// erreurs non attrapées, et les lignes que le processus principal écrit sur sa console.
//
// ═══ POURQUOI UN JOURNAL ═══
//
// AUCUNE PANNE NE LAISSAIT DE TRACE. Mesuré le 2026-12-12 sur Electron 43.8.3 : une exception non
// attrapée du principal montrait un dialogue anglais et bloquant, puis ne laissait rien, ni sur la
// console ni sur le disque ; un rejet de promesse n'écrivait qu'un avertissement sur stderr, que
// personne ne lit dans l'application installée ; un rendu mort laissait une fenêtre blanche, sans
// message. Le journal garde chaque événement, dans la mémoire pour la fenêtre du journal, et sur le
// disque pour la séance suivante, quand la précédente est morte d'un coup.
//
// UNE MORT BRUTALE DU PRINCIPAL N'A PAS D'ÉCOUTEUR : la sixième mort du GPU, un `taskkill`, une
// coupure de courant. Une sortie propre écrit donc sa fin, et une séance relue sans elle s'est
// arrêtée d'un coup : `seancePrecedente` le lit, et le lancement suivant le dit.
//
// ═══ LE FICHIER, `plantages.log` DANS `userData` ═══
//
// Une ligne JSON par événement, borné à 1 Mio avec une génération gardée (`plantages.log.1`) :
// décision D6-A de Fabien, le 2026-12-12. Les vidages natifs de Crashpad (D6-B) ont été mesurés et
// écartés : de 0,29 à 34,8 Mo chacun, sans le graphe, lisibles seulement avec les symboles
// d'Electron. LA CONSOLE DE LA PAGE N'EST PAS ÉCRITE : elle est bavarde, et elle ne sert qu'au mode
// « Détails » de la fenêtre. Une entrée `ephemere` vit en mémoire seulement.
//
// L'ÉCRITURE EST SYNCHRONE, et c'est voulu : une écriture différée n'atteindrait pas le disque si le
// processus meurt juste après, ce qui est précisément le cas qu'on journalise. Ce qu'elle coûte au
// principal reste petit, parce que ce qu'il écrit est rare : une soixantaine d'appels à la console
// dans `electron/`, aucun dans une boucle (lu le 2026-12-12), et la console de la page n'est pas
// écrite.
//
// ═══ DEUX RÉSERVES, POUR QUE LE DÉTAIL NE CHASSE PAS L'ERREUR ═══
//
// La console de la page peut écrire des milliers de lignes pendant un run. Dans une seule réserve,
// elles pousseraient dehors l'erreur qui les précède. Le détail a donc la sienne, et la fenêtre
// reçoit les deux fusionnées par leur numéro d'ordre.
//
// ═══ VIDER, demande de Fabien du 2026-12-21 ═══
//
// `vider` efface les deux réserves, les erreurs non vues et les deux fichiers, puis écrit sa marque,
// `journal.vide`, dans le fichier seul. LA MARQUE EST CE QUI TIENT LA DÉTECTION D'UNE CHUTE : un fichier
// laissé vide se relit comme un premier lancement (`seancePrecedente` rend `null`), et une séance vidée
// puis morte aussitôt n'aurait rien dit. Avec elle, la séance vidée se relit comme toute autre : finie
// si une fin suit, arrêtée d'un coup sinon.
//
// CE MODULE EST PUR : le système de fichiers et l'horloge sont injectés, sans Electron, pour que ses
// cas le chargent sous Node. Il ne lève jamais : un journal qui ferait tomber ce qu'il observe serait
// pire que pas de journal. Une écriture refusée est comptée, et `etat()` la dit.
const path = require("path");

// LA FORME D'UNE ENTRÉE est celle que lit la fenêtre, déclarée une fois pour les deux.
/** @typedef {import("../types/ponts-des-pages").EntreeDuJournal} EntreeDuJournal */
/** @typedef {import("../types/ponts-des-pages").NiveauDuJournal} NiveauDuJournal */

/**
 * Du plus grave au plus bavard. Le mode de la fenêtre montre son niveau et tous ceux d'avant.
 * @type {NiveauDuJournal[]}
 */
const NIVEAUX = ["erreur", "avertissement", "info", "detail"];

const FICHIER = "plantages.log";
const LIMITE_OCTETS = 1024 * 1024;
const CAPACITE = 2000;
const CAPACITE_DETAIL = 1000;

/** Les lignes de la séance précédente reprises au démarrage, pour qu'une mort brutale se lise après. */
const REPRISE = 300;

/** Les entrées qu'une sortie propre écrit. Une séance qui n'en a aucune s'est arrêtée d'un coup. */
const FINS_DE_SEANCE = ["seance.fin", "seance.fin.systeme"];

/**
 * Comment la séance précédente s'est finie, lue dans ses lignes reprises : `null` quand il n'y a rien
 * à lire (premier lancement), sinon `{ finie, derniere }`, `derniere` étant l'heure de sa dernière
 * ligne, et `figee` quand il y a lieu. La séance est ce qui suit son dernier « demarrage ». Quand celui-ci n'est plus dans
 * les lignes reprises (le fichier a tourné pendant la séance, elle en a écrit plus que la reprise, ou
 * le journal a été vidé), tout ce qui a été relu est d'elle.
 *
 * `figee` (D68-A) est l'heure ISO du début d'un blocage du principal qui durait encore quand la séance
 * a pris fin : sa ligne `principal.fige`, qu'écrit le veilleur (`veilleur-principal.cjs`), n'est suivie
 * d'aucune `principal.occupe`, que le témoin écrit à la fin d'un blocage. Absente sinon.
 *
 * @param {EntreeDuJournal[]} entrees
 * @returns {{ finie: boolean, derniere: string, figee?: string } | null}
 */
function seancePrecedente(entrees) {
  const anciennes = entrees.filter((e) => e.anterieure);
  if (anciennes.length === 0) return null;
  let debut = -1;
  anciennes.forEach((e, i) => { if (e.cle === "demarrage") debut = i; });
  const seance = anciennes.slice(debut + 1);
  const finie = seance.some((e) => FINS_DE_SEANCE.includes(/** @type {string} */ (e.cle)));
  /** @type {string | null} */
  let figee = null;
  for (const e of seance) {
    if (e.cle === "principal.fige") figee = /** @type {string | undefined} */ (e.valeurs && e.valeurs.debut) || e.t;
    else if (e.cle === "principal.occupe") figee = null;
  }
  const derniere = anciennes[anciennes.length - 1].t;
  return figee ? { finie, derniere, figee } : { finie, derniere };
}

/**
 * Les dernières lignes non vides d'un texte.
 *
 * @param {unknown} texte
 * @param {number} n
 */
function dernieresLignes(texte, n) {
  const lignes = String(texte).split("\n").filter((l) => l.trim());
  return lignes.slice(Math.max(0, lignes.length - n));
}

/**
 * Crée le journal. `dossier` est `userData` ; il peut ne pas exister encore au premier lancement,
 * et l'écriture le crée.
 *
 * @param {{ dossier: string,
 *   fs: Pick<typeof import("fs"), "readFileSync" | "statSync" | "renameSync" | "appendFileSync" | "mkdirSync"
 *     | "unlinkSync" | "writeFileSync">,
 *   maintenant?: () => Date, limiteOctets?: number, capacite?: number, capaciteDetail?: number }} options
 */
function creerJournal({ dossier, fs, maintenant = () => new Date(), limiteOctets = LIMITE_OCTETS,
  capacite = CAPACITE, capaciteDetail = CAPACITE_DETAIL }) {
  const chemin = path.join(dossier, FICHIER);
  const ancien = `${chemin}.1`;
  /** @type {EntreeDuJournal[]} */
  const principales = [];
  /** @type {EntreeDuJournal[]} */
  const details = [];
  /** @type {Set<(entree: EntreeDuJournal) => void>} */
  const abonnes = new Set();
  let numero = 0;
  let nonVues = 0;
  let echecsEcriture = 0;

  const garder = (/** @type {EntreeDuJournal} */ e) => {
    const reserve = e.niveau === "detail" ? details : principales;
    const plafond = e.niveau === "detail" ? capaciteDetail : capacite;
    reserve.push(e);
    if (reserve.length > plafond) reserve.splice(0, reserve.length - plafond);
  };

  // LA SÉANCE PRÉCÉDENTE, relue une fois. Elle arrive marquée `anterieure`, et la fenêtre l'éteint.
  try {
    for (const ligne of dernieresLignes(fs.readFileSync(chemin, "utf8"), REPRISE)) {
      try {
        const e = JSON.parse(ligne);
        if (e && typeof e === "object" && NIVEAUX.includes(e.niveau)) garder({ ...e, n: ++numero, anterieure: true });
      } catch { /* une ligne coupée par une mort brutale : on passe à la suivante */ }
    }
  } catch { /* pas de journal encore : premier lancement */ }

  const ecrire = (/** @type {EntreeDuJournal} */ e) => {
    const { n: _n, anterieure: _a, ...gardee } = e;
    const ligne = `${JSON.stringify(gardee)}\n`;
    const tenter = () => {
      let taille = 0;
      try { taille = fs.statSync(chemin).size; } catch { /* absent */ }
      if (taille > 0 && taille + Buffer.byteLength(ligne) > limiteOctets) fs.renameSync(chemin, ancien);
      fs.appendFileSync(chemin, ligne);
    };
    try {
      tenter();
    } catch (erreur) {
      try {
        if (erreur && erreur.code === "ENOENT") { fs.mkdirSync(dossier, { recursive: true }); tenter(); return; }
      } catch { /* compté ci-dessous */ }
      echecsEcriture++;
    }
  };

  /**
   * L'entrée d'un événement, numérotée et datée, que rien ne garde encore. `cle` et `valeurs` permettent
   * à la fenêtre de le redire dans sa langue ; `message` est la forme écrite au moment, celle du fichier.
   *
   * @typedef {{ niveau: string, source: string, message?: unknown, cle?: string, valeurs?: object,
   *   pile?: unknown }} Evenement
   *
   * @param {Evenement} evenement
   */
  function composer({ niveau, source, message, cle, valeurs, pile }) {
    /** @type {EntreeDuJournal} */
    const e = {
      n: ++numero,
      t: maintenant().toISOString(),
      // UN NIVEAU INCONNU devient une info.
      niveau: NIVEAUX.includes(/** @type {NiveauDuJournal} */ (niveau)) ? /** @type {NiveauDuJournal} */ (niveau) : "info",
      source: String(source ?? ""),
      message: String(message ?? ""),
    };
    if (cle) e.cle = String(cle);
    if (valeurs && typeof valeurs === "object") e.valeurs = /** @type {Record<string, unknown>} */ (valeurs);
    if (pile) e.pile = String(pile);
    return e;
  }

  /**
   * Note un événement : la mémoire, le disque sauf pour un éphémère, puis les abonnés.
   *
   * @param {Evenement & { ephemere?: boolean }} evenement
   */
  function noter({ ephemere = false, ...evenement }) {
    const e = composer(evenement);
    garder(e);
    if (!ephemere) ecrire(e);
    if (e.niveau === "erreur") nonVues++;
    for (const rappel of abonnes) {
      try { rappel(e); } catch { /* un abonné défaillant ne fait pas taire les autres */ }
    }
    return e;
  }

  /**
   * Ce que le disque refuse d'effacer, ou `null`. Un fichier absent n'a rien à effacer.
   *
   * @param {string} fichier
   * @param {() => void} effacer
   */
  function refusDe(fichier, effacer) {
    try { effacer(); return null; } catch (erreur) {
      const code = String((erreur && (erreur.code || erreur.message)) || erreur);
      return code === "ENOENT" ? null : { fichier: path.basename(fichier), code };
    }
  }

  /**
   * Efface tout le journal, et écrit sa marque, `message`, dans le fichier. Rend `jusqua`, le numéro
   * jusqu'auquel tout est effacé : une fenêtre ouverte peut avoir reçu une entrée plus récente avant de
   * l'apprendre. Ou rend `refus`, le fichier que le disque refuse et le code du système.
   *
   * LE DISQUE D'ABORD, et la mémoire ne se vide que s'il accepte : une liste vide dont les lignes
   * reviendraient au lancement suivant mentirait. LE FICHIER COURANT SE TRONQUE au lieu d'être supprimé :
   * cela passe partout où le journal peut encore écrire. Mesuré le 2026-12-21 sous Windows : un programme
   * qui tient le fichier en partageant la lecture et l'écriture bloque la suppression (EBUSY), et ni la
   * troncature ni l'ajout ; sans partager l'écriture, il bloque les trois.
   *
   * @param {string} message
   * @returns {{ jusqua: number, refus?: undefined } | { jusqua?: undefined, refus: { fichier: string, code: string } }}
   */
  function vider(message) {
    const refus = refusDe(ancien, () => fs.unlinkSync(ancien)) ?? refusDe(chemin, () => fs.writeFileSync(chemin, ""));
    if (refus) return { refus };
    principales.length = 0;
    details.length = 0;
    nonVues = 0;
    const marque = composer({ niveau: "info", source: "principal", cle: "journal.vide", message });
    ecrire(marque);
    return { jusqua: marque.n };
  }

  return {
    chemin,
    noter,
    vider,
    /** Toutes les entrées gardées, dans l'ordre où elles sont arrivées. */
    entrees: () => [...principales, ...details].sort((a, b) => a.n - b.n),
    /** Appelé à chaque entrée. Rend de quoi se désabonner. */
    abonner: (/** @type {(entree: EntreeDuJournal) => void} */ rappel) => { abonnes.add(rappel); return () => abonnes.delete(rappel); },
    /** Les erreurs de cette séance que personne n'a encore vues dans la fenêtre. */
    nonVues: () => nonVues,
    marquerVues: () => { nonVues = 0; },
    etat: () => ({ chemin, echecsEcriture }),
  };
}

/**
 * Recopie la console du processus principal dans le journal, sans rien lui ôter : chaque ligne
 * sort encore sur la console. `log` et `info` sont des infos, `warn` et `error` des avertissements
 * (une erreur ATTRAPÉE et dite n'est pas un plantage), `debug` du détail.
 *
 * @typedef {"log" | "info" | "warn" | "error" | "debug"} MethodeDeConsole
 *
 * @param {Partial<Pick<Console, MethodeDeConsole>>} cons
 * @param {Pick<ReturnType<typeof creerJournal>, "noter">} journal
 * @param {(...args: unknown[]) => string} formater
 */
function capturerConsole(cons, journal, formater) {
  /** @type {Record<MethodeDeConsole, NiveauDuJournal>} */
  const niveaux = { log: "info", info: "info", warn: "avertissement", error: "avertissement", debug: "detail" };
  for (const [methode, niveau] of /** @type {[MethodeDeConsole, NiveauDuJournal][]} */ (Object.entries(niveaux))) {
    if (typeof cons[methode] !== "function") continue;
    const origine = cons[methode].bind(cons);
    cons[methode] = (/** @type {unknown[]} */ ...args) => {
      origine(...args);
      try { journal.noter({ niveau, source: "console", message: formater(...args) }); } catch { /* jamais de levée */ }
    };
  }
}

module.exports = {
  NIVEAUX, FICHIER, LIMITE_OCTETS, REPRISE, FINS_DE_SEANCE, creerJournal, capturerConsole, dernieresLignes, seancePrecedente,
};
