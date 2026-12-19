// electron/calcul-enfant.cjs — Le programme d'un processus de calcul, que le principal lance par moteur.
//
// IL SE DIT PRÊT, reçoit le choix de la carte, puis fait une opération par message et répond sous le
// même numéro. Il ne décide de rien : la file, l'arrêt et la relance sont dans `moteurs-a-part.cjs`, et ce
// qu'il sait faire dans `operations-des-moteurs.cjs`.
//
// LE CHOIX DE LA CARTE LUI EST DONNÉ, parce qu'il ne peut pas le faire : la liste des cartes vient
// d'`app.getGPUInfo`, que seul le principal connaît. Voir `calcul-automatique.cjs`.
//
// IL NE SURVIT PAS À ATTIC, même tombée en plein calcul : Electron le termine dès que son étape rend la main,
// trois secondes après pour un Demucs (mesuré le 2026-12-19). Il n'a donc pas à surveiller son parent.
"use strict";

const { demanderSurPlace } = require("./operations-des-moteurs.cjs");
const { detacher } = require("./grands-tableaux.cjs");
const { reprendreEtatDuCalcul } = require("./calcul-automatique.cjs");

const port = process.parentPort;

port.on("message", async ({ data }) => {
  if (data.etat) { reprendreEtatDuCalcul(data.etat); return; }
  const { id, canal, options } = data;
  try {
    const valeur = detacher(await demanderSurPlace(canal, options), (tableau) => port.postMessage({ id, tableau }));
    port.postMessage({ id, valeur });
  } catch (e) {
    port.postMessage({ id, erreur: String(e?.message ?? e), pile: e?.stack });
  }
});
port.postMessage({ pret: true });
