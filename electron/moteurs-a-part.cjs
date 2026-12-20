// electron/moteurs-a-part.cjs — Les sept moteurs ONNX calculent chacun dans son processus, hors du principal.
//
// LE DÉFAUT, MESURÉ LE 2026-12-19 DANS ELECTRON : `onnxruntime-node` ouvre un modèle et fait chaque pas sans
// rendre la main au fil qui l'appelle, et ce fil était celui de la fenêtre. Les clics attendaient jusqu'à
// 17,6 s (une image SDXS au processeur), 13,6 s (Stable Audio 3 à son ouverture sur la carte), 11 s (Demucs).
// « Arrêter » attendait de même. Ici, sur les dix-neuf mêmes calculs, le plus long retard du principal est de
// 0,9 s : le passage vers la page des 508 Mo d'une séparation de quatre minutes en six pistes.
//
// UN PROCESSUS (`utilityProcess`) ET NON UN FIL (`worker_threads`) : arrêter un fil en plein calcul a fait
// tomber Attic trois fois sur trois. Un processus se termine à tout instant, rend toute sa mémoire au
// système, et sa chute ne touche pas la fenêtre.
//
// UN PAR MOTEUR ET NON UN POUR LES SEPT : « Arrêter » termine le processus, et un processus commun emporterait
// les modèles ouverts des six autres. À vide, chacun pèse 65 Mo. Les fenêtres partagent le même, pour que
// deux d'entre elles n'ouvrent pas deux fois un modèle de plusieurs gigaoctets.
//
// IL SE FERME ET REND SA MÉMOIRE, par deux décisions de Fabien du 2026-12-20 :
//   — à « Arrêter », qu'il calcule ou qu'il soit entre deux pas d'une composition (D75) ;
//   — après `REPOS_MS` sans calcul ni composition en cours (D76).
// Avant elles, un modèle ouvert le restait jusqu'à la sortie d'Attic, et une composition arrêtée gardait le sien.
//
// CE QUI PASSE D'UN PROCESSUS À L'AUTRE EST RECOPIÉ : les modèles et les états des compositions restent dans
// l'enfant, seuls voyagent les entrées et les résultats. Voir `operations-des-moteurs.cjs`, qui dit ce qu'un
// moteur sait faire, et `grands-tableaux.cjs`, pour les résultats de plusieurs centaines de mégaoctets.
"use strict";

const path = require("path");
const { etatDuCalcul } = require("./calcul-automatique.cjs");
const { rattacher } = require("./grands-tableaux.cjs");
const { formuler } = require("./plantages-textes.cjs");
const { aChaqueAnnulation, inscrireTravail, pagePartie, proprietaireCourant } = require("./travaux.cjs");

/** Les sept moteurs, par le préfixe de leurs canaux, et le nom sous lequel le journal et la page les citent. */
const MOTEURS = {
  demucs: "Demucs",
  "stable-audio-3": "Stable Audio 3",
  esthetique: "Audiobox Aesthetics",
  "sdxs-image": "SDXS",
  text2midi: "text2midi",
  skytnt: "midi-model (SkyTNT)",
  midigenai: "midigenai",
};

/** Le nom de service d'un processus de calcul, celui qu'Electron et le gestionnaire de tâches montrent. */
const SERVICE_DE_CALCUL = "attic-calcul-";

const PROGRAMME = path.join(__dirname, "calcul-enfant.cjs");

/**
 * LES MOTEURS QUI GARDENT UN ÉTAT ENTRE DEUX APPELS : la page reçoit un numéro de `ouvre`, le donne à chaque
 * pas, et le rend par `ferme`.
 *
 * @type {Record<string, { ouvre: string, ferme: CanalDeCalcul } | undefined>}
 */
const A_ETATS = {
  text2midi: { ouvre: "text2midi:encoder", ferme: "text2midi:liberer" },
  skytnt: { ouvre: "skytnt:demarrer", ferme: "skytnt:liberer" },
  midigenai: { ouvre: "midigenai:demarrer", ferme: "midigenai:liberer" },
};

/**
 * Le temps qu'un moteur garde son modèle ouvert sans calculer.
 *
 * MESURÉ LE 2026-12-20 dans Electron, trois fois par modèle. Rouvrir coûte 1 à 3 s pour Audiobox Aesthetics et
 * les trois compositeurs, 3 à 7 s pour SDXS, Demucs et Stable Audio 3 (musique), 10 à 14 s pour Stable Audio 3
 * (bruitage). Rester ouvert tient 0,2 à 7,9 Go de mémoire, et jusqu'à 2 Go de carte graphique.
 *
 * DEUX MINUTES, parce qu'un modèle ne se rouvre alors qu'après deux minutes passées à autre chose : même dans une
 * boucle dont chaque passe attend juste plus, rouvrir allonge le travail d'un huitième au plus. La notice de trois
 * nœuds donne cette durée : `texte-image`, `bruitage-ia` et `composer-midi`.
 */
const REPOS_MS = 120_000;

/** Le temps laissé à un processus tué pour sortir ; au-delà, le suivant s'ouvre sans l'attendre. */
const SORTIE_MS = 5000;

/** @typedef {typeof import("./operations-des-moteurs.cjs").OPERATIONS} Operations */
/** @typedef {keyof Operations} CanalDeCalcul */
/**
 * Demander un calcul par son canal. La promesse est rompue par l'échec du moteur, sa mort, ou « Arrêter ».
 *
 * @typedef {<C extends CanalDeCalcul>(canal: C, options: Parameters<Operations[C]>[0]) => Promise<Awaited<ReturnType<Operations[C]>>>} Demander
 */
/**
 * Une demande, de son entrée dans la file à sa réponse.
 *
 * @typedef {object} Travail
 * @property {number} id
 * @property {CanalDeCalcul} canal
 * @property {any} options
 * @property {unknown} proprietaire  la page qui demande ; `undefined` hors de tout canal.
 * @property {(valeur: any) => void} resoudre
 * @property {(erreur: Error) => void} rompre
 * @property {() => void} retirer  l'ôte du registre des travaux.
 * @property {ArrayBufferView[]} tableaux  les grands tableaux de la réponse, reçus avant elle.
 * @property {boolean} [orphelin]  sa page est partie pendant qu'elle calculait.
 */
/** @typedef {Pick<import("electron").UtilityProcess, "on" | "postMessage" | "kill">} Enfant */
/** Un processus ouvert. `tue` : c'est Attic qui l'a terminé. @typedef {{ enfant: Enfant, pret: Promise<void>, tue: boolean }} Processus */
/**
 * @typedef {object} Contexte
 * @property {(programme: string, args: string[], options: import("electron").ForkOptions) => Enfant} lancer  `utilityProcess.fork`.
 * @property {(niveau: import("../types/ponts-des-pages").NiveauDuJournal, cle: string, valeurs: Record<string, unknown>, pile?: unknown) => void} noter
 * @property {() => boolean} enAnglais
 * @property {number} reposMs
 * @property {number} sortieMs
 */

/**
 * Un moteur : sa file, son processus, et les états que les pages y tiennent.
 *
 * @param {keyof typeof MOTEURS} cle
 * @param {Contexte} contexte
 */
function creerMoteur(cle, { lancer, noter, enAnglais, reposMs, sortieMs }) {
  const moteur = MOTEURS[cle];
  const aEtats = A_ETATS[cle];
  /** @type {Travail[]} */
  const file = [];
  let enVol = /** @type {Travail | null} */ (null);
  let processus = /** @type {Processus | null} */ (null);
  let prochain = 1;
  /**
   * Le numéro que tient la page, celui de l'enfant, et la page qui le tient. DEUX NUMÉROS, parce qu'un
   * processus relancé recompte depuis un : le numéro d'avant désignerait l'état d'une autre page.
   *
   * `interne` EST NUL APRÈS « ARRÊTER » : l'état est parti avec le processus. Le numéro reste jusqu'à ce que la
   * page le rende, car elle peut demander encore un pas avant d'apprendre l'arrêt.
   *
   * @type {Map<number, { interne: number | null, proprietaire: unknown }>}
   */
  const etats = new Map();
  let prochainEtat = 1;
  /** La page qui s'est servie du moteur la dernière. @type {unknown} */
  let derniere;
  let repos = /** @type {NodeJS.Timeout | undefined} */ (undefined);

  const dire = (/** @type {string} */ fr, /** @type {string} */ en) => new Error(enAnglais() ? en : fr);
  const arretDemande = () => dire("Calcul arrêté.", "Computation stopped.");

  /** Les compositions que le processus tient, entre deux pas comprises. */
  const compositions = () => [...etats.values()].filter((e) => e.interne !== null);
  const composeAilleurs = (/** @type {unknown} */ proprietaire) => compositions().some((e) => e.proprietaire !== proprietaire);

  /** @returns {Processus} */
  function ouvrir() {
    // TRAVAIL NON INSCRIT, LE PROCESSUS : il sert toutes les fenêtres, et se garde d'un calcul à l'autre avec
    // son modèle ouvert. C'est chaque CALCUL qui s'inscrit, au nom de sa page, par `demander`.
    const enfant = lancer(PROGRAMME, [], { serviceName: SERVICE_DE_CALCUL + cle });
    /** @type {() => void} */
    let estPret = () => {};
    const p = { enfant, pret: /** @type {Promise<void>} */ (new Promise((r) => { estPret = r; })), tue: false };
    enfant.on("message", (message) => {
      if (processus !== p) return;
      if (message.pret) { void etatDuCalcul().then((etat) => { enfant.postMessage({ etat }); estPret(); }); return; }
      recevoir(message);
    });
    enfant.on("exit", (code) => sortir(p, code));
    return p;
  }

  function suivant() {
    clearTimeout(repos);
    // UN PROCESSUS TERMINÉ MET UN INSTANT À SORTIR : `sortir` reprendra la file, et la demande en ouvrira un neuf.
    if (enVol || processus?.tue) return;
    const travail = file.shift();
    if (!travail) { attendreLeRepos(); return; }
    if (repondreSansCalcul(travail)) { suivant(); return; }
    enVol = travail;
    faire(travail).catch((e) => {
      if (enVol !== travail) return;
      enVol = null;
      echouer(travail, e);
      suivant();
    });
  }

  /**
   * UN ÉTAT PARTI AVEC SON PROCESSUS NE SE DEMANDE PLUS À PERSONNE, et surtout pas à un processus neuf qui
   * s'ouvrirait pour le dire : il se rend sans calcul, et un pas qui le nomme se refuse. Cela se juge quand le
   * tour de la demande vient, le processus ayant pu se fermer pendant qu'elle attendait.
   *
   * @param {Travail} travail
   * @returns {boolean} la demande a eu sa réponse.
   */
  function repondreSansCalcul(travail) {
    const numero = travail.options?.numero;
    if (numero === undefined) return false;
    const etat = etats.get(numero);
    if (etat && etat.interne !== null) return false;
    if (aEtats?.ferme === travail.canal) {
      etats.delete(numero);
      travail.retirer();
      travail.resoudre(undefined);
    } else if (etat) {
      travail.retirer();
      travail.rompre(arretDemande());
    } else {
      echouer(travail, dire("Ce que le moteur gardait de cette composition n'est plus là : relancer la composition.",
        "What the engine kept for this composition is gone: run the composition again."));
    }
    return true;
  }

  /**
   * Plus rien à calculer, et aucune composition à tenir : le processus se ferme au bout de `reposMs`. `suivant`
   * lève cette attente, et toute demande passe par lui.
   */
  function attendreLeRepos() {
    const p = processus;
    if (!p || compositions().length > 0) return;
    repos = setTimeout(() => terminer(p, "calcul.repos", { duree: Math.round(reposMs / 1000) }), reposMs);
    repos.unref();
  }

  /** @param {Travail} travail */
  async function faire(travail) {
    const p = (processus ??= ouvrir());
    await p.pret;
    // ARRÊTÉ, OU LE PROCESSUS MORT, PENDANT L'ATTENTE : `arreter` ou `sortir` en a déjà disposé.
    if (enVol !== travail || processus !== p || p.tue) return;
    // Le numéro de la page devient celui de l'enfant.
    const etat = etats.get(travail.options?.numero);
    p.enfant.postMessage({ id: travail.id, canal: travail.canal, options: etat ? { ...travail.options, numero: etat.interne } : travail.options });
  }

  /** @param {{ id?: number, valeur?: any, tableau?: ArrayBufferView, erreur?: string, pile?: string }} message */
  function recevoir({ id, valeur, tableau, erreur, pile }) {
    const travail = enVol;
    if (!travail || travail.id !== id) return;
    if (tableau) { travail.tableaux.push(tableau); return; }
    enVol = null;
    if (erreur !== undefined) {
      echouer(travail, Object.assign(new Error(erreur), { stack: pile }));
    } else {
      if (aEtats?.ouvre === travail.canal) {
        const numero = prochainEtat++;
        etats.set(numero, { interne: valeur.numero, proprietaire: travail.proprietaire });
        valeur = { ...valeur, numero };
        if (travail.orphelin) demander(aEtats.ferme, { numero }, undefined).catch(() => {});
      }
      if (aEtats?.ferme === travail.canal) etats.delete(travail.options.numero);
      travail.retirer();
      travail.resoudre(rattacher(valeur, travail.tableaux));
    }
    suivant();
  }

  /**
   * Ferme le processus exprès : sa mémoire revient au système, et sa sortie n'est pas une chute à écrire au
   * journal. La demande suivante en ouvre un autre, celui-ci sorti.
   *
   * @param {Processus} p
   * @param {"calcul.arret" | "calcul.arret.repos" | "calcul.repos"} cle  ce que le journal en dit.
   * @param {Record<string, unknown>} [valeurs]
   */
  function terminer(p, cle, valeurs) {
    p.tue = true;
    clearTimeout(repos);
    for (const etat of etats.values()) etat.interne = null;
    noter("info", cle, { moteur, ...valeurs });
    p.enfant.kill();
    setTimeout(() => sortir(p, null), sortieMs).unref();
  }

  /**
   * Le processus est sorti, terminé par Attic ou tombé : ce qu'il gardait est perdu, et la demande suivante
   * en ouvre un autre.
   *
   * @param {Processus} p
   * @param {number | null} code
   */
  function sortir(p, code) {
    if (processus !== p) return;
    processus = null;
    if (!p.tue) {
      etats.clear();
      const travail = enVol;
      enVol = null;
      noter("erreur", travail ? "calcul.mort" : "calcul.mort.repos", { moteur, canal: travail?.canal, code });
      if (travail) {
        travail.retirer();
        travail.rompre(dire(`Le moteur ${moteur} s'est arrêté pendant son calcul (code ${code}). Le prochain calcul le relance.`,
          `The ${moteur} engine stopped during its computation (code ${code}). The next computation starts it again.`));
      }
    }
    suivant();
  }

  /**
   * @param {Travail} travail
   * @param {Error} erreur
   */
  function echouer(travail, erreur) {
    travail.retirer();
    noter("erreur", "calcul.echec", { moteur, canal: travail.canal, message: erreur.message }, erreur.stack);
    travail.rompre(erreur);
  }

  /**
   * « Arrêter », pour une demande. Elle sort de la file si elle attend ; si elle calcule, LE PROCESSUS EST
   * TERMINÉ, seule façon d'interrompre un pas natif, et la suivante en ouvre un autre.
   *
   * SAUF SI UNE AUTRE PAGE Y TIENT UNE COMPOSITION, qu'elle perdrait. Le pas finit alors, et sa réponse n'a
   * plus personne pour l'attendre. Le processus se fermera quand l'autre composition aura fini à son tour, par
   * « Arrêter » ou par le repos.
   *
   * @param {Travail} travail
   */
  function arreter(travail) {
    const rang = file.indexOf(travail);
    if (rang >= 0) file.splice(rang, 1);
    else {
      const p = processus;
      if (enVol !== travail || !p || p.tue || composeAilleurs(travail.proprietaire)) return;
      enVol = null;
      terminer(p, "calcul.arret", { canal: travail.canal });
    }
    travail.retirer();
    travail.rompre(arretDemande());
  }

  /**
   * « Arrêter », quand le moteur n'a rien à calculer à cet instant. ENTRE DEUX PAS D'UNE COMPOSITION, ou deux
   * tranches d'Audiobox Aesthetics, aucune demande n'est là pour être arrêtée, et le modèle resterait ouvert.
   *
   * IL SE FERME POUR LA PAGE QUI S'EN EST SERVIE LA DERNIÈRE, et pour elle seule : une autre fenêtre garde le
   * modèle qu'elle vient d'ouvrir, et la composition qu'elle y tient.
   *
   * @param {unknown} proprietaire  la page qui arrête, ou `undefined` pour toutes.
   */
  function arreterAuRepos(proprietaire) {
    const p = processus;
    if (!p || p.tue || enVol) return;
    if (proprietaire !== undefined && (derniere !== proprietaire || composeAilleurs(proprietaire))) return;
    terminer(p, "calcul.arret.repos");
  }

  /** @type {(canal: CanalDeCalcul, options: any, proprietaire: unknown) => Promise<any>} */
  const demander = (canal, options, proprietaire) => new Promise((resoudre, rompre) => {
    /** @type {Travail} */
    const travail = { id: prochain++, canal, options, proprietaire, resoudre, rompre, retirer: () => {}, tableaux: [] };
    travail.retirer = inscrireTravail({ kill: () => arreter(travail) });
    if (proprietaire !== undefined) derniere = proprietaire;
    file.push(travail);
    suivant();
  });

  /** La page est partie ou rechargée : ses demandes s'arrêtent, ses états se rendent. @param {unknown} proprietaire */
  function oublier(proprietaire) {
    for (const travail of enVol ? [...file, enVol] : [...file]) if (travail.proprietaire === proprietaire) arreter(travail);
    if (!aEtats) return;
    // CELLE QUI CALCULE ENCORE, pour ne pas fermer le moteur sous une autre page, peut ouvrir un état : personne
    // ne le rendrait, et il garderait le modèle en mémoire.
    if (enVol && enVol.proprietaire === proprietaire) enVol.orphelin = true;
    for (const [numero, etat] of [...etats]) {
      if (etat.proprietaire === proprietaire) demander(aEtats.ferme, { numero }, undefined).catch(() => {});
    }
  }

  /** Attic se ferme : le processus est terminé, et sa sortie n'est pas une chute à écrire au journal. */
  function fermer() {
    clearTimeout(repos);
    if (!processus || processus.tue) return;
    processus.tue = true;
    processus.enfant.kill();
  }

  return { demander, oublier, arreterAuRepos, fermer };
}

/**
 * Les sept moteurs, prêts à être demandés ; aucun processus ne s'ouvre avant son premier calcul.
 *
 * @param {object} options
 * @param {Pick<import("electron").App, "on">} options.app
 * @param {Contexte["lancer"]} options.lancer
 * @param {Pick<import("./plantages.cjs").Journal, "noter">} options.journal
 * @param {{ langue: string }} options.etat  la langue de l'interface, telle que le journal la suit.
 * @param {number} [options.reposMs]
 * @param {number} [options.sortieMs]
 * @returns {{ demander: Demander }}
 */
function installerMoteursAPart({ app, lancer, journal, etat, reposMs = REPOS_MS, sortieMs = SORTIE_MS }) {
  /** @type {Contexte["noter"]} */
  const noter = (niveau, cle, valeurs, pile) => {
    journal.noter({ niveau, source: "processus", cle, valeurs, message: formuler(etat.langue, cle, valeurs), ...(pile ? { pile } : {}) });
  };
  const contexte = { lancer, noter, enAnglais: () => etat.langue === "en", reposMs, sortieMs };
  const moteurs = new Map(/** @type {(keyof typeof MOTEURS)[]} */ (Object.keys(MOTEURS)).map((cle) => [String(cle), creerMoteur(cle, contexte)]));
  // UNE PAGE FERMÉE, MORTE OU RECHARGÉE NE REND PAS SES NUMÉROS : le principal les rend pour elle, sans quoi
  // ils empêcheraient une autre page d'arrêter le moteur.
  app.on("web-contents-created", (_evenement, contenu) => {
    const { id } = contenu;
    const oublier = () => { for (const m of moteurs.values()) m.oublier(id); };
    contenu.on("destroyed", oublier);
    contenu.on("render-process-gone", oublier);
    contenu.on("did-navigate", oublier);
  });
  aChaqueAnnulation((proprietaire) => { for (const m of moteurs.values()) m.arreterAuRepos(proprietaire); });
  // Les calculs en cours, eux, sont arrêtés par `arreterALaSortie`, comme tout travail inscrit.
  app.on("will-quit", () => { for (const m of moteurs.values()) m.fermer(); });
  return {
    demander: async (canal, options) => {
      const proprietaire = proprietaireCourant();
      // UN CANAL PEUT DEMANDER SON CALCUL APRÈS LE DÉPART DE SA PAGE : il prend d'abord le modèle qui manque, et
      // ce téléchargement finit sans elle.
      if (pagePartie()) throw new Error(etat.langue === "en" ? "Computation stopped." : "Calcul arrêté.");
      // UN CANAL INCONNU NE COMPILE PAS : son préfixe est toujours celui d'un des sept.
      return /** @type {ReturnType<typeof creerMoteur>} */ (moteurs.get(canal.split(":")[0])).demander(canal, options, proprietaire);
    },
  };
}

module.exports = { installerMoteursAPart, MOTEURS, REPOS_MS, SERVICE_DE_CALCUL };
