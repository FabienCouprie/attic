"use strict";

// electron/requetes-de-la-session.cjs — L'unique filtre `onBeforeRequest` de la session de l'application.
//
// UNE SESSION NE GARDE QU'UN ÉCOUTEUR `onBeforeRequest` : en poser un second remplace le premier.
// Les refus de la session vivent donc tous ici, dans cet ordre :
//   1. un fichier du disque hors du dossier de l'application, TOUJOURS ARMÉ (décision D9-A de
//      Fabien, 2026-12-13 ; voir `fichiers-de-l-application.cjs`) ;
//   2. une requête qui quitte la machine vers une adresse hors de la liste, ou par une autre méthode
//      que GET, HEAD ou OPTIONS, TOUJOURS ARMÉ (décision D13-A de Fabien, 2026-12-14 ; voir
//      `sorties-de-la-page.cjs`). C'est la seule borne des workers servis par fichier, que la
//      politique n'atteint pas ;
//   3. une requête qui quitte la machine, en mode hors ligne strict seulement (pièce C7 ; voir
//      `hors-ligne.cjs`).
// La vue PDF a sa propre session, et son propre filtre (`ipc-pdf.cjs`).
const { fichierHorsDeLApplication } = require("./fichiers-de-l-application.cjs");
const { coupeeHorsLigne } = require("./hors-ligne.cjs");
const { refusDeSortie } = require("./sorties-de-la-page.cjs");

/**
 * Le mot du journal pour une sortie refusée : l'origine seule, jamais l'adresse entière.
 *
 * @param {NonNullable<ReturnType<typeof refusDeSortie>>} r
 */
const motDuRefus = (r) => (r.raison === "methode"
  ? `[attic] sortie refusée vers ${r.origine} : méthode ${r.methode} (seuls GET, HEAD et OPTIONS sortent)`
  : `[attic] sortie refusée vers ${r.origine} : adresse hors de la liste des sorties`);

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
    const refus = refusDeSortie(details.url, details.method);
    if (refus) {
      const mot = motDuRefus(refus);
      if (!nommes.has(mot)) {
        nommes.add(mot);
        journal(mot);
      }
      return rappel({ cancel: true });
    }
    if (coupeeHorsLigne(details.url, journal)) return rappel({ cancel: true });
    rappel({});
  });
}

module.exports = { armerRequetesDeLaSession };
