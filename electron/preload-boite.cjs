// electron/preload-boite.cjs — Le préchargement de la boîte du principal (D42-A), et rien d'autre.
//
// IL N'OUVRE QUE TROIS CANAUX, ceux de `boite-attic.cjs`, qui vérifient chacun que l'appel vient d'une
// boîte ouverte, et répondent à sa seule question. Le pont de l'application (`preload.cjs`) n'est pas
// exposé ici. Comme les autres, il ne requiert qu'« electron », ce qui le laisse tourner dans le bac à
// sable du rendu.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("boite", {
  etat: () => ipcRenderer.invoke("boite:etat"),
  prete: (hauteur) => ipcRenderer.invoke("boite:prete", hauteur),
  repondre: (bouton) => ipcRenderer.invoke("boite:repondre", bouton),
});
