"use strict";

// electron/requetes-de-la-session.cjs — L'unique filtre `onBeforeRequest` de la session de l'application.
//
// UNE SESSION NE GARDE QU'UN ÉCOUTEUR `onBeforeRequest` : en poser un second remplace le premier.
// Les refus de la session vivent donc tous ici, dans cet ordre :
//   1. un fichier du disque hors du dossier de l'application, TOUJOURS ARMÉ (décision D9-A de
//      Fabien, 2026-12-13 ; voir `fichiers-de-l-application.cjs`) ;
//   2. une requête qui quitte la machine, en mode hors ligne strict seulement (pièce C7 ; voir
//      `hors-ligne.cjs`).
// La vue PDF a sa propre session, et son propre filtre (`ipc-pdf.cjs`).
const { fichierHorsDeLApplication } = require("./fichiers-de-l-application.cjs");
const { coupeeHorsLigne } = require("./hors-ligne.cjs");

/**
 * Pose le filtre sur cette session. Un fichier refusé est nommé une fois dans le journal : c'est
 * par lui qu'on verrait l'application chercher un fichier hors de son dossier.
 *
 * @param {Pick<import("electron").Session, "webRequest">} session
 * @param {{ dossierDist: string, journal?: (ligne: string) => void, plateforme?: NodeJS.Platform }} options
 */
function armerRequetesDeLaSession(session, { dossierDist, journal = console.log, plateforme = process.platform }) {
  const nommes = new Set();
  session.webRequest.onBeforeRequest((details, rappel) => {
    if (fichierHorsDeLApplication(details.url, { dossierDist, plateforme })) {
      const adresse = String(details.url).slice(0, 200);
      if (!nommes.has(adresse)) {
        nommes.add(adresse);
        journal(`[attic] fichier hors de l'application refusé (${details.resourceType ?? "requête"}) : ${adresse}`);
      }
      return rappel({ cancel: true });
    }
    if (coupeeHorsLigne(details.url, journal)) return rappel({ cancel: true });
    rappel({});
  });
}

module.exports = { armerRequetesDeLaSession };
