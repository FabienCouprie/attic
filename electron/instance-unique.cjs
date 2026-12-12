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
//   · RELEVÉ LE 2026-11-08, non remesuré ici : un processus qui démarre sur un profil efface les
//     dossiers `blob_storage` des autres sessions, et les aperçus de la première perdent leurs octets
//     (voir `src/docs/contrat-profil-jetable.test.ts`).
// Rien d'autre qu'un second lancement n'ouvre une seconde instance : Attic n'a ni association de
// fichiers ni lecture de sa ligne de commande.
//
// DÉCISION D13-A DE FABIEN DU 2026-12-12 : un verrou d'instance unique. Le second lancement se ferme
// aussitôt, et la fenêtre ouverte revient au premier plan, restaurée si elle était réduite.
//
// OÙ LE POSER. Electron prend le verrou sur le dossier `userData` tel qu'il est à l'appel : il se
// pose donc APRÈS `poserProfilDeDeveloppement`, sans quoi le développement prendrait celui de
// l'application installée. Et AVANT le journal et toute écriture dans le profil : sans quoi la
// seconde instance écrirait encore son faux constat avant de partir. `instance-unique.test.ts` lit
// cet ordre dans `main.cjs`. Deux profils distincts ont chacun leur verrou : mesuré pour deux
// `--user-data-dir`, ceux des épreuves ; pour le profil que pose `setPath` en développement, lu et
// non mesuré.

/**
 * Prend le verrou du profil.
 *
 * @param app          l'application d'Electron ;
 * @param fenetres     rend les fenêtres candidates, la principale d'abord ; les détruites sont sautées ;
 * @param creerFenetre crée une fenêtre quand il n'en reste aucune (macOS garde l'application sans) ;
 * @param dire         écrit la ligne qui dit le second lancement au journal.
 * @returns `false` quand une autre instance tient le profil : l'appelant s'arrête alors, avant toute
 *          écriture. `true` sinon, et un second lancement ramènera la fenêtre.
 */
function poserInstanceUnique({ app, fenetres, creerFenetre, dire = (texte) => console.log(texte) }) {
  if (!app.requestSingleInstanceLock()) return false;
  app.on("second-instance", () => {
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
  });
  return true;
}

module.exports = { poserInstanceUnique };
