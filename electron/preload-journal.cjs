// electron/preload-journal.cjs — Le préchargement de la fenêtre du journal, et rien d'autre.
//
// IL N'OUVRE QUE QUATRE CANAUX, ceux de `fenetre-journal.cjs`, qui vérifient chacun que l'appel vient
// de la fenêtre du journal, et n'écoute que deux envois du principal : une entrée, et le thème (D45-A). Le pont de l'application (`preload.cjs`) n'est pas exposé ici : la page
// du journal n'a rien à lire ni à écrire sur le disque. Comme l'autre, il ne requiert qu'« electron »,
// ce qui le laisse tourner dans le bac à sable du rendu.
const { contextBridge, ipcRenderer } = require("electron");

/** @typedef {import("../types/ponts-des-pages").EntreeDuJournal} EntreeDuJournal */
/** @typedef {import("../types/ponts-des-pages").ThemeDAttic} ThemeDAttic */

contextBridge.exposeInMainWorld("journal", /** @satisfies {import("../types/ponts-des-pages").PontDuJournal} */ ({
  etat: () => ipcRenderer.invoke("journal:etat"),
  surEntree: (rappel) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {EntreeDuJournal} */ entree) => rappel(entree);
    ipcRenderer.on("journal:entree", ecouteur);
    return () => ipcRenderer.removeListener("journal:entree", ecouteur);
  },
  // LE THÈME DE LA PAGE D'ATTIC, quand il change journal ouvert (D45-A). Il ne porte qu'un nom de thème.
  surTheme: (rappel) => {
    const ecouteur = (/** @type {unknown} */ _e, /** @type {ThemeDAttic} */ theme) => rappel(theme);
    ipcRenderer.on("journal:theme", ecouteur);
    return () => ipcRenderer.removeListener("journal:theme", ecouteur);
  },
  ouvrirDossier: () => ipcRenderer.invoke("journal:ouvrir-dossier"),
  copier: (texte) => ipcRenderer.invoke("journal:copier", texte),
  vider: () => ipcRenderer.invoke("journal:vider"),
}));
