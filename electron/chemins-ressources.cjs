// electron/chemins-ressources.cjs — Résolution d'un chemin de ressource, en
// développement comme dans l'application empaquetée.
//
// POURQUOI CENTRALISER
//
// Ce bloc était recopié CINQ fois dans main.cjs (dossier:lire, fichier:lire-audio,
// fichier:lire-binaire, et les deux gestionnaires Stable Audio 3) :
//
//     if (!path.isAbsolute(chemin)) {
//       const base = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, "..");
//       chemin = path.join(base, chemin);
//     }
//
// Quatre copies s'arrêtaient là. La cinquième — `fichier:lire-binaire` —
// ajoutait un repli vers `public/` en développement. D'où une asymétrie
// silencieuse : un même chemin relatif se résolvait par un gestionnaire et pas
// par un autre, en développement seulement.
//
// C'est exactement la classe de défaut qui a coûté la v3.1.4, où le worker
// Sherpa fonctionnait en développement — Vite servant la racine — et pointait
// vers la racine du disque une fois l'application chargée en `file://`. Ce qui
// diffère entre les deux environnements mérite d'être écrit à un seul endroit,
// et testé.
//
// LE REPLI `public/` EST VOLONTAIREMENT LIMITÉ AU DÉVELOPPEMENT : à la
// construction, le contenu de `public/` est copié à la racine des ressources,
// donc `resources/oonx/...` et non `resources/public/oonx/...`. Chercher
// `public/` dans l'application empaquetée ne trouverait jamais rien et
// masquerait la vraie raison d'un échec.
const fs = require("fs");
const path = require("path");

/**
 * @typedef {object} ContexteRessources
 * @property {boolean} [empaquete] `app.isPackaged`
 * @property {string} [racineRessources] `process.resourcesPath`
 * @property {string} [racineProjet] racine du dépôt, en développement
 * @property {string | null} [dossierUtilisateur] dossier inscriptible où les ressources téléchargées sont posées
 * @property {(chemin: string) => boolean} [existe] injecté pour les tests
 */

/**
 * Résout un chemin de ressource.
 *
 * Un chemin absolu est rendu tel quel — c'est un chemin choisi par
 * l'utilisateur, pas une ressource de l'application.
 *
 * @param {unknown} chemin chemin absolu ou relatif à la racine des ressources
 * @param {ContexteRessources} [contexte]
 */
function resoudreRessource(chemin, {
  empaquete, racineRessources, racineProjet, dossierUtilisateur, existe = fs.existsSync,
} = {}) {
  if (typeof chemin !== "string" || chemin === "") return null;
  if (path.isAbsolute(chemin)) return chemin;

  // LE DOSSIER DE L'UTILISATEUR PASSE EN PREMIER, et c'est délibéré.
  //
  // Les ressources livrées vivent sous `resources/`, c'est-à-dire dans « Program Files » : une
  // application installée ne peut pas y écrire sans droits d'administrateur. Les modèles
  // téléchargés à la demande vont donc dans le dossier de données de l'utilisateur, et c'est là
  // qu'il faut chercher AVANT — sans quoi l'application ne trouverait jamais ce qu'elle vient de
  // télécharger, ce qui est le cas de TOUS les modèles depuis que l'installeur n'en porte plus.
  //
  // L'ordre reste utile pour le reste : la SoundFont, le kit de batterie et les autres ressources
  // livrées sont absentes du dossier de l'utilisateur, et sont trouvées sous `resources/`.
  if (dossierUtilisateur) {
    const chezUtilisateur = path.join(dossierUtilisateur, chemin);
    if (existe(chezUtilisateur)) return chezUtilisateur;
  }

  const base = empaquete ? racineRessources : racineProjet;
  if (!base) return null;

  const direct = path.join(base, chemin);
  if (empaquete) return direct;

  // En développement seulement : `public/` n'est pas encore aplati à la racine.
  if (existe(direct)) return direct;
  const dansPublic = path.join(base, "public", chemin);
  return existe(dansPublic) ? dansPublic : direct;
}

/**
 * Les sondes de l'inventaire des modèles, branchées sur ce résolveur.
 *
 * ELLES VIVENT ICI, ET NON DANS main.cjs, pour qu'un test puisse confronter ce que le panneau des
 * modèles voit à ce qu'un pont trouve : `acestep-dossier.test.ts` les emploie telles que le panneau
 * les emploie.
 *
 * @param {ContexteRessources} contexte
 */
function sondesRessources(contexte) {
  const ou = (/** @type {string} */ relatif) => resoudreRessource(relatif, contexte);
  // Les deux transtypages ne changent rien à l'exécution : `Boolean(p)` écarte déjà `null`, et
  // `statSync(null)` lève dans le `try`, qui rend -1.
  return {
    existe: (/** @type {string} */ relatif) => { const p = ou(relatif); return Boolean(p) && fs.existsSync(/** @type {string} */ (p)); },
    taille: (/** @type {string} */ relatif) => { try { return fs.statSync(/** @type {string} */ (ou(relatif))).size; } catch { return -1; } },
  };
}

module.exports = { resoudreRessource, sondesRessources };
