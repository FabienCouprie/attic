"use strict";

// electron/instance-unique.cjs — Une seule instance d'Attic par profil : un second lancement ramène
// la fenêtre ouverte, au lieu de démarrer une instance sans stockage.
//
// LE DÉFAUT, mesuré le 2026-12-12 sur deux instances d'Electron 43.8.3 et un profil jetable commun,
// comme déjà le 2026-12-06 (voir `profil-developpement.cjs`) :
//   · LA SECONDE PART VIDE. Elle ne voit pas l'en-cours de la première, et son `localStorage` ne vit
//     qu'en mémoire : un graphe qu'on y fait est perdu à sa fermeture, même propre. Rien à l'écran ne
//     le dit ; sa sortie porte « Unable to move the cache: Accès refusé » et « Failed to reset the
//     quota database ».
//   · LE JOURNAL S'Y TROMPE DANS LES DEUX SENS. Au second lancement, il écrit que « la séance
//     précédente s'est arrêtée sans se fermer » alors que la première tourne. Et quand la seconde se
//     ferme proprement après la mort brutale de la première, cette mort n'est pas dite au lancement
//     suivant : le dernier démarrage lu, celui de la seconde, est suivi d'une fin.
//   · LES APERÇUS DE LA PREMIÈRE PERDENT LEURS OCTETS, relevé le 2026-11-08 : un processus qui démarre
//     sur un profil efface les dossiers `blob_storage` des autres sessions (voir
//     `src/ui/refaire-apercus.ts` et `src/docs/contrat-profil-jetable.test.ts`).
// Rien d'autre qu'un second lancement n'ouvre une seconde instance : Attic n'a ni association de
// fichiers ni lecture de sa ligne de commande.
//
// DÉCISION D13-A DE FABIEN DU 2026-12-12 : un verrou d'instance unique. Le second lancement se ferme
// aussitôt, et la fenêtre ouverte revient au premier plan, restaurée si elle était réduite.
//
// ET LES APERÇUS DE LA PREMIÈRE GARDENT LEURS OCTETS. Mesuré le 2026-12-13 sur l'application
// construite, 2,8 Go de blobs posés sur le disque par la première : une seconde instance sort en
// 416 ms, code 0, et les 182 fichiers restent en place ; un Electron sans application, sur le même
// profil, les efface. C'est lui que `tests-e2e/lecteur-apercu-perdu-dans-application.spec.ts` lance
// désormais pour provoquer la perte. Lu dans le code, non mesuré : une Attic d'avant ce verrou ne le
// prend pas, et deux lancements de l'installée, tant qu'elle n'est pas à jour, effacent donc encore
// les aperçus de la première.
//
// OÙ LE POSER. Electron prend le verrou sur le dossier `userData` tel qu'il est à l'appel : il se
// pose donc APRÈS `poserProfilDeDeveloppement`, sans quoi le développement prendrait celui de
// l'application installée. Et AVANT le journal et toute écriture dans le profil : sans quoi la
// seconde instance écrirait encore son faux constat avant de partir. `instance-unique.test.ts` lit
// cet ordre dans `main.cjs`. Deux profils distincts ont chacun leur verrou : mesuré pour deux
// `--user-data-dir`, ceux des épreuves ; pour le profil que pose `setPath` en développement, lu et
// non mesuré.
//
// UN SECOND LANCEMENT PENDANT UN BLOCAGE DU PRINCIPAL ÉCRIT UNE SEULE CHOSE, SA MARQUE (D69-A) : voir
// plus bas.

const path = require("path");
const { surveillerLeRetard, PERIODE_MS } = require("./principal-occupe.cjs");

/** D69-A : la marque qu'un second lancement laisse dans `userData`, lue à la fin d'un blocage. */
const MARQUE_SECOND_LANCEMENT = "second-lancement.json";

/**
 * Écrit la marque d'un second lancement : son heure. Ne lève jamais.
 *
 * @param {{ app: Pick<import("electron").App, "getPath">,
 *   fs?: Pick<typeof import("fs"), "writeFileSync">, horloge?: () => number }} options
 */
function laisserLaMarque({ app, fs = require("fs"), horloge = () => Date.now() }) {
  try {
    fs.writeFileSync(path.join(app.getPath("userData"), MARQUE_SECOND_LANCEMENT), JSON.stringify({ t: new Date(horloge()).toISOString() }));
  } catch { /* pas de marque : la fenêtre ne reviendra pas d'elle-même, comme avant D69-A */ }
}

/**
 * Prend le verrou du profil.
 *
 * @param {object} options
 * @param {import("electron").App} options.app  l'application d'Electron ;
 * @param {() => (import("electron").BrowserWindow | null | undefined)[]} options.fenetres  rend les
 *   fenêtres candidates, la principale d'abord ; les détruites sont sautées ;
 * @param {() => unknown} options.creerFenetre  crée une fenêtre quand il n'en reste aucune (macOS
 *   garde l'application sans) ; pendant la sortie, c'est `app.relaunch()` qui répond (D55-A) ;
 * @param {(texte: string) => void} [options.dire]  écrit la ligne qui dit le second lancement au journal ;
 * @param {typeof laisserLaMarque} [options.marquer]  laisse la marque d'un second lancement (D69-A) ;
 * @param {typeof surveillerLeRetard} [options.surveiller]  la minuterie qui voit la fin d'un blocage du
 *   principal (D69-A) ;
 * @param {Pick<typeof import("fs"), "readFileSync" | "unlinkSync">} [options.fs]  injecté pour les cas ;
 * @param {() => number} [options.horloge]  de même.
 * @returns `false` quand une autre instance tient le profil : l'appelant s'arrête alors, avant toute
 *          écriture, la marque de D69-A exceptée. `true` sinon, et un second lancement ramènera la fenêtre.
 */
function poserInstanceUnique({ app, fenetres, creerFenetre, dire = (texte) => console.log(texte), marquer = laisserLaMarque,
  surveiller = surveillerLeRetard, fs = require("fs"), horloge = () => Date.now() }) {
  if (!app.requestSingleInstanceLock()) {
    marquer({ app });
    return false;
  }
  // UNE RELANCE PENDANT LA SORTIE (D55-A, décision de Fabien du 2026-12-14). Le second lancement a
  // déjà passé la main et s'est arrêté ; une fenêtre créée ici serait fermée par la sortie qui reprend.
  // MESURÉ dans Electron avant : `will-quit` retenu, comme `arreterALaSortie` le retient le temps de
  // tuer les travaux, une relance faisait paraître une fenêtre qui se refermait seule, puis plus aucune
  // Attic ne tournait. L'instance qui sort demande donc à Electron de la relancer une fois sortie.
  // `before-quit` ouvre la sortie : une fermeture de fenêtre retenue pour sauvegarder la retarde, sans
  // jamais l'annuler (`fermeture-sauvegarde.cjs` détruit la fenêtre au plus tard au bout du délai).
  let enSortie = false;
  let relanceDemandee = false;
  app.on("before-quit", () => { enSortie = true; });
  const repondre = () => {
    if (enSortie) {
      // UNE SEULE RELANCE : Electron lancerait une instance par appel.
      if (relanceDemandee) return;
      relanceDemandee = true;
      app.relaunch();
      dire("[attic] second lancement pendant la sortie : Attic sera relancée une fois sortie");
      return;
    }
    const f = fenetres().find((candidate) => candidate && !candidate.isDestroyed());
    if (!f) {
      dire("[attic] second lancement : aucune fenêtre ouverte, une fenêtre neuve est créée");
      creerFenetre();
      return;
    }
    if (f.isMinimized()) f.restore();
    f.show();
    f.focus();
    dire("[attic] second lancement : la fenêtre ouverte revient au premier plan");
  };
  app.on("second-instance", repondre);

  // UN SECOND LANCEMENT PENDANT UN BLOCAGE DU PRINCIPAL (D69-A, décision de Fabien du 2026-12-14).
  // MESURÉ dans Electron avant : le principal bloqué depuis 7 s, un second lancement sortait en 0,2 s,
  // code 0, sans rien montrer, et la fenêtre réduite RESTAIT RÉDUITE après le blocage : `second-instance`
  // n'arrivait jamais (Windows ne remet pas le message à une fenêtre qui ne répond plus). Le second
  // lancement laisse donc sa marque, et la fin d'un blocage, que voit la même minuterie que le témoin de
  // D31-A, lui répond quand la marque date du blocage. Une marque plus ancienne, laissée par un second
  // lancement servi par `second-instance`, est effacée sans rien faire.
  const marque = () => path.join(app.getPath("userData"), MARQUE_SECOND_LANCEMENT);
  const apresBlocage = (/** @type {{ ms: number }} */ { ms }) => {
    // L'HEURE SE PREND AVANT LE DISQUE : lire et effacer la marque peut prendre une seconde, et cette
    // seconde-là la ferait passer pour plus ancienne que le blocage.
    const debut = horloge() - ms - PERIODE_MS;
    let lue;
    try { lue = JSON.parse(fs.readFileSync(marque(), "utf8")); } catch { return; }
    try { fs.unlinkSync(marque()); } catch { /* relue au prochain blocage, et trop vieille alors */ }
    if (!(Date.parse(lue && lue.t) >= debut)) return;
    dire("[attic] second lancement pendant un blocage du principal : servi à la fin du blocage");
    repondre();
  };
  const arreter = surveiller({ signaler: apresBlocage });
  app.on("will-quit", () => arreter());
  return true;
}

module.exports = { MARQUE_SECOND_LANCEMENT, laisserLaMarque, poserInstanceUnique };
