// electron/preload-journal.cjs — Le préchargement de la fenêtre du journal, et rien d'autre.
//
// IL N'OUVRE QUE QUATRE CANAUX, ceux de `fenetre-journal.cjs`, qui vérifient chacun que l'appel vient
// de la fenêtre du journal. Le pont de l'application (`preload.cjs`) n'est pas exposé ici : la page
// du journal n'a rien à lire ni à écrire sur le disque. Comme l'autre, il ne requiert qu'« electron »,
// ce qui le laisse tourner dans le bac à sable du rendu.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("journal", {
  etat: () => ipcRenderer.invoke("journal:etat"),
  surEntree: (rappel) => {
    const ecouteur = (_e, entree) => rappel(entree);
    ipcRenderer.on("journal:entree", ecouteur);
    return () => ipcRenderer.removeListener("journal:entree", ecouteur);
  },
  ouvrirDossier: () => ipcRenderer.invoke("journal:ouvrir-dossier"),
  copier: (texte) => ipcRenderer.invoke("journal:copier", texte),
});
