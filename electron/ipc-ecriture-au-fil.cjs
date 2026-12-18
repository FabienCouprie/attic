// electron/ipc-ecriture-au-fil.cjs — Écrire un fichier par morceaux : ajouter au bout, réécrire à une place.
//
// POURQUOI CES DEUX CANAUX. `fichier:ecrire` reçoit un fichier entier et l'écrit d'un coup. Pour un
// fichier fait de trente morceaux de trois minutes, cela oblige la fenêtre à tenir tout le résultat,
// puis à le copier vers ce processus-ci : relevé le 2026-12-12, 7,2 Gio au pic dans la page et 4,1 Gio
// ici pour 1,4 Go de WAV, et un tableau ne dépasse pas 2 Gio dans Electron 43. Avec ces deux canaux,
// la fenêtre envoie chaque morceau à son tour : 529 Mio dans la page, 195 Mio ici.
//
// LA CRÉATION RESTE À `fichier:ecrire`. Ces deux canaux ne font naître aucun fichier : ajouter à un
// fichier absent et réécrire hors d'un fichier sont refusés. Ce qu'ils permettent de plus que
// `fichier:ecrire` est donc nul : il écrase déjà tout fichier qu'ils pourraient modifier.
//
// LES MÊMES REFUS, DANS LE MÊME ORDRE : l'extension et le nom (`chemin-sur.cjs`), un exemple livré
// (`exemples-proteges.cjs`), puis les racines (`capacites-chemins.cjs`). Le refus rend `null`, comme
// `fichier:ecrire`, et l'appelant le dit.
"use strict";

const fs = require("fs");
const { ecritureAutorisee, inscrireChemin } = require("./chemin-sur.cjs");
const { verdictRacine, racinesConnues } = require("./capacites-chemins.cjs");
const { verdictExemple } = require("./exemples-proteges.cjs");

/**
 * Le verdict d'une écriture par morceau sur `chemin`, inscrit au journal des chemins sous `quoi`.
 * @param {string} quoi
 * @param {string} chemin
 */
function verdictDuMorceau(quoi, chemin) {
  const verdict = ecritureAutorisee(chemin);
  const exemple = verdict.ok ? verdictExemple(chemin) : { ok: true };
  const racine = verdict.ok && exemple.ok ? verdictRacine(chemin) : { ok: false, sousRacine: false };
  const morceauAccepte = verdict.ok && exemple.ok && racine.ok;
  inscrireChemin(quoi, chemin, morceauAccepte, racine.sousRacine);
  if (!morceauAccepte) {
    console.error(`[attic] fichier:${quoi} REFUSE: ${chemin} — ${verdict.raison || exemple.raison || racine.raison}`);
    if (racine.raison) console.error(`[attic] racines déclarées : ${racinesConnues().join(", ") || "aucune"}`);
  }
  return morceauAccepte;
}

/**
 * La taille d'un fichier ordinaire, ou `null` s'il n'y en a pas.
 * @param {string} chemin
 */
async function tailleDuFichier(chemin) {
  try {
    const s = await fs.promises.stat(chemin);
    return s.isFile() ? s.size : null;
  } catch {
    return null;
  }
}

/**
 * Installe `fichier:ajouter` et `fichier:reecrire`. `ipcMain` est déjà emballé par `main.cjs`.
 *
 * @param {{ ipcMain: import("../types/ipc-du-principal").Recepteur<import("../types/canaux-des-fichiers").CanauxDesFichiers> }} options
 */
function installerIpcEcritureAuFil({ ipcMain }) {
  // --- IPC : ajouter des octets au bout d'un fichier qui existe ---
  ipcMain.handle("fichier:ajouter", async (_event, { chemin, buffer }) => {
    if (typeof chemin !== "string" || !verdictDuMorceau("ajouter", chemin)) return null;
    if ((await tailleDuFichier(chemin)) === null) {
      console.error(`[attic] fichier:ajouter REFUSE: ${chemin} — le fichier n'existe pas`);
      return null;
    }
    try {
      // `Buffer.from` prend aussi un `ArrayBuffer` : le transtypage, ici et plus bas, choisit une surcharge.
      await fs.promises.appendFile(chemin, Buffer.from(/** @type {Uint8Array} */ (buffer)));
      return chemin;
    } catch (err) {
      console.error(`[attic] fichier:ajouter ECHEC: ${chemin} — ${err?.message || err}`);
      return null;
    }
  });

  // --- IPC : remplacer des octets d'un fichier qui existe, sans l'allonger ---
  ipcMain.handle("fichier:reecrire", async (_event, { chemin, position, buffer }) => {
    if (typeof chemin !== "string" || !verdictDuMorceau("reecrire", chemin)) return null;
    const donnees = Buffer.from(/** @type {Uint8Array} */ (buffer));
    const taille = await tailleDuFichier(chemin);
    // RÉÉCRIRE N'ALLONGE PAS : une position hors du fichier laisserait un trou de zéros que personne
    // n'a demandé, et un fichier valide en apparence.
    if (taille === null || !Number.isInteger(position) || position < 0 || position + donnees.length > taille) {
      console.error(`[attic] fichier:reecrire REFUSE: ${chemin} — ${donnees.length} octets à ${position} dans ${taille ?? "aucun fichier"}`);
      return null;
    }
    let fd;
    try {
      fd = await fs.promises.open(chemin, "r+");
      await fd.write(donnees, 0, donnees.length, position);
      return chemin;
    } catch (err) {
      console.error(`[attic] fichier:reecrire ECHEC: ${chemin} — ${err?.message || err}`);
      return null;
    } finally {
      await fd?.close();
    }
  });
}

module.exports = { installerIpcEcritureAuFil, verdictDuMorceau };
