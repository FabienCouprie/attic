"use strict";

// electron/dossier-courant.cjs — Un programme nommé seul ne se prend pas dans le dossier courant.
//
// LE DÉFAUT, mesuré le 2026-12-19 dans l'application construite (Electron 43.9.2). Sous Windows, un
// programme lancé par son seul nom se cherche d'abord dans le dossier courant, puis dans le PATH. Attic
// en lance quatre ainsi : `python` et `julia` au démarrage, par `cmd.exe` (`ipc-scripts.cjs`) ;
// `taskkill` à chaque « Arrêter » (`travaux.cjs`) ; `songsee.exe` quand le binaire livré manque
// (`songsee.cjs`). Lancé depuis un dossier qui porte des programmes de ces noms, il les lançait à la
// place des vrais, et pour `julia` sans un geste.
//
// DÉCISION D17-A DE FABIEN DU 2026-12-19 : `NoDefaultCurrentDirectoryInExePath`, que Windows documente
// pour cela, est posée dans l'environnement du processus principal. `cmd.exe` et libuv (donc
// `child_process`) la respectent tous deux, mesuré. Préférée à des chemins complets posés site par
// site, qui ne couvriraient pas un lancement ajouté plus tard.
//
// OÙ LA POSER : AVANT TOUT AUTRE MODULE DU PRINCIPAL. La détection des interprètes tourne au
// chargement ; posée après elle, la variable arriverait trop tard. `dossier-courant.test.ts` lit cet
// ordre dans `main.cjs`.
//
// CE QUE LES SCRIPTS DE L'UTILISATEUR EN VOIENT. Ils en héritent : un script Python ou Julia qui lance
// par son seul nom un programme de SON dossier courant ne le trouve plus ; par `.\nom.exe` ou par son
// chemin, si. Mesuré avec `subprocess`, avec et sans `shell=True`.
//
// PIÈGE DE MESURE : le terminal de Claude Code pose déjà cette variable. Toute épreuve de ce défaut la
// retire de l'environnement qu'elle donne à l'application, sans quoi elle passe pour rien.
//
// Hors de Windows, rien : le dossier courant n'y est cherché que si le PATH le dit.

const VARIABLE = "NoDefaultCurrentDirectoryInExePath";

/**
 * Retire le dossier courant de la recherche des programmes, pour ce processus et ceux qu'il lance.
 *
 * @param {NodeJS.ProcessEnv} [env]
 * @param {NodeJS.Platform} [plateforme]
 * @returns {boolean} vrai si la variable a été posée
 */
function sortirLeDossierCourantDeLaRecherche(env = process.env, plateforme = process.platform) {
  if (plateforme !== "win32") return false;
  env[VARIABLE] = "1";
  return true;
}

module.exports = { VARIABLE, sortirLeDossierCourantDeLaRecherche };
