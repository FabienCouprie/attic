// electron/ipc-partages.cjs — Les dossiers réseau, entre la page et le principal (sécurité, D18-A).
//
// DEUX SENS, et la règle est dans `partages.cjs` :
//
//   · `partage:fichier-choisi` : le préchargement dit le chemin d'un fichier que la personne vient de
//     charger ou de déposer. IL LE TIENT DU SYSTÈME (`webUtils.getPathForFile`), et non de la page : un
//     `File` fabriqué par un script n'a pas de chemin, et rien n'expose ce canal à la page ;
//   · `partage:refuse` : le principal dit à la fenêtre qui lisait le dossier qu'il n'a pas joint. La page en
//     fait un avis (`src/ui/partages-refuses.ts`).
const path = require("node:path");
const { accorderPartage, admettrePartage, memoriserLesPartages, surRefusDePartage } = require("./partages.cjs");

/**
 * @param {object} options
 * @param {import("../types/ipc-du-principal").Ecouteur<import("../types/canaux-des-fichiers").MessagesDesFichiers>} options.ipcMain
 * @param {{ ouverts: () => import("electron").BrowserWindow[] }} options.ateliers
 *   le registre des fenêtres d'atelier (`fenetres.cjs`) ;
 * @param {() => unknown} options.proprietaireCourant
 *   l'identifiant de la page au nom de laquelle on travaille (`travaux.cjs`). Sans lui, le film lu par son
 *   adresse par exemple, toutes les fenêtres sont prévenues.
 */
function installerIpcPartages({ ipcMain, ateliers, proprietaireCourant }) {
  ipcMain.on("partage:fichier-choisi", (_evenement, chemin) => {
    if (typeof chemin === "string") accorderPartage(path.win32.dirname(chemin));
  });

  /** @type {Set<string>} */
  const dits = new Set();
  surRefusDePartage((dossier) => {
    // UNE LIGNE AU JOURNAL PAR DOSSIER : un instrument de cent échantillons en ferait cent.
    if (!dits.has(dossier)) console.error(`[attic] dossier réseau non joint, jamais choisi ici : ${dossier}`);
    dits.add(dossier);
    const fenetres = ateliers.ouverts();
    const demandeur = fenetres.filter((f) => f.webContents.id === proprietaireCourant());
    for (const f of demandeur.length ? demandeur : fenetres) f.webContents.send("partage:refuse", { dossier });
  });
}

/**
 * Admet les dossiers de l'application, puis relit ceux que la personne a choisis. À appeler avant la
 * première fenêtre.
 *
 * LES DOSSIERS DE L'APPLICATION PEUVENT ÊTRE SUR LE RÉSEAU : un profil itinérant, des « Documents »
 * redirigés par une entreprise, une installation sur un partage. Ils sont à elle, et elle les lit.
 *
 * @param {object} options
 * @param {readonly (string | undefined)[]} options.dossiersDeLApplication
 * @param {string} options.fichier  où vivent les dossiers choisis, sous `userData`.
 */
function admettreLesPartagesConnus({ dossiersDeLApplication, fichier }) {
  for (const d of dossiersDeLApplication) admettrePartage(d);
  return memoriserLesPartages(fichier);
}

module.exports = { installerIpcPartages, admettreLesPartagesConnus };
