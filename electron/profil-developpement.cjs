"use strict";

// electron/profil-developpement.cjs — Le profil du développement, à part de celui de l'application
// installée.
//
// LE DÉFAUT. `npm run dev:electron` lançait Electron sans `--user-data-dir` : le développement
// prenait `%APPDATA%\attic`, le profil de l'application installée. Relevé le 2026-11-09, les deux
// tournant ensemble ; mesuré le 2026-12-06 sur deux instances d'Electron 43.8.3 et un profil jetable
// commun :
//   · LES DEUX OUVERTES, la seconde part vide et le reste. Son `localStorage` ne vit qu'en mémoire et
//     disparaît à sa fermeture ; son IndexedDB attend cinq secondes puis lève « UnknownError:
//     Internal error », son Cache Storage « UnknownError: Unexpected internal error ». C'est elle qui
//     écrit « Unable to move the cache: Accès refusé. (0x5) » et « Gpu Cache Creation failed: -2 ».
//   · L'INSTALLÉE FERMÉE D'ABORD, le vidage du développement (`clearStorageData()` sans origine, dans
//     `viderLesCachesDeDeveloppement` de `main.cjs`) efface le `localStorage`, l'IndexedDB et le Cache
//     Storage de l'origine `file://` : l'en-cours, les méta-composants et la langue de l'application
//     installée, la copie du modèle de Sherpa, le cache des modèles de Hugging Face.
// Décision de Fabien du 2026-12-06 : le développement prend un profil voisin, suffixé de `-dev`, posé
// par `app.setPath` avant toute lecture de `userData`. Electron y met alors tout son stockage, mesuré.
//
// LE DRAPEAU L'EMPORTE. `app.setPath("userData", …)` écrase en silence un `--user-data-dir` donné :
// mesuré le même jour, tout le stockage part vers le chemin de `setPath` et le dossier du drapeau reste
// vide. Une instance de diagnostic lancée en développement sur un profil jetable aurait été ramenée
// sur le profil du développement, et une épreuve sur le profil d'une autre.
//
// CE QUE LE DÉVELOPPEMENT Y PERD, une fois : les dossiers accordés (`racines-accordees.json`), l'
// interprète choisi (`python-path.txt`), son `config.json`. Rien de son stockage : le même vidage
// l'effaçait déjà à chaque démarrage. Les modèles téléchargés, eux, restent ceux du profil installé :
// voir `main.cjs`, où le défaut de `dossierModeles` se calcule contre le profil qu'Electron a choisi.

const path = require("path");

/**
 * @typedef {object} ContexteDuProfil
 * @property {boolean} [dev]  `NODE_ENV=development` ou `--dev` ;
 * @property {boolean} [drapeau]  `--user-data-dir` est sur la ligne de commande ;
 * @property {unknown} [userData]  le profil qu'Electron a choisi, lu avant tout `setPath`.
 */

/**
 * Le profil du développement, ou `null` quand Electron garde le sien.
 *
 * @param {ContexteDuProfil} [contexte]
 * @returns son voisin suffixé de `-dev` : `%APPDATA%\attic-dev` sous Windows, `~/.config/attic-dev`
 *          sous Linux.
 */
function profilDeDeveloppement({ dev, drapeau, userData } = {}) {
  if (!dev || drapeau || typeof userData !== "string" || userData === "") return null;
  return path.join(path.dirname(userData), `${path.basename(userData)}-dev`);
}

/**
 * Pose le profil du développement, s'il y a lieu. APPELÉE AVANT TOUTE LECTURE DE `userData` ET AVANT
 * QUE L'APPLICATION SOIT PRÊTE : un chemin lu avant resterait celui du profil installé, et Chromium ne
 * déplace plus son stockage une fois prêt.
 *
 * @param {{ app: import("electron").App, dev: boolean }} options
 * @returns `profil`, le dossier posé ou `null`, et `profilElectron`, celui qu'Electron avait choisi.
 */
function poserProfilDeDeveloppement({ app, dev }) {
  const profilElectron = app.getPath("userData");
  const profil = profilDeDeveloppement({ dev, drapeau: app.commandLine.hasSwitch("user-data-dir"), userData: profilElectron });
  if (profil) app.setPath("userData", profil);
  return { profil, profilElectron };
}

module.exports = { profilDeDeveloppement, poserProfilDeDeveloppement };
