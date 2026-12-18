// electron/preload-boite.cjs — Le préchargement de la boîte du principal (D42-A), et rien d'autre.
//
// IL N'OUVRE QUE TROIS CANAUX, ceux de `boite-attic.cjs`, qui vérifient chacun que l'appel vient d'une
// boîte ouverte, et répondent à sa seule question. Le pont de l'application (`preload.cjs`) n'est pas
// exposé ici. Comme les autres, il ne requiert qu'« electron », ce qui le laisse tourner dans le bac à
// sable du rendu.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("boite", /** @satisfies {import("../types/ponts-des-pages").PontDeLaBoite} */ ({
  etat: () => ipcRenderer.invoke("boite:etat"),
  // Ce que la page passe va tel quel au principal, qui le vérifie : `boite-attic.cjs`.
  prete: (/** @type {unknown} */ hauteur) => ipcRenderer.invoke("boite:prete", hauteur),
  repondre: (/** @type {unknown} */ bouton) => ipcRenderer.invoke("boite:repondre", bouton),
}));
