### Fixed

- **FERMER UNE FENÊTRE NE COUPE PLUS LE MODÈLE QU'ELLE TÉLÉCHARGE.** Relevé dans le journal de Fabien le
  2026-12-18, puis rejoué dans Electron avec deux fenêtres ouvertes. L'avancement envoyé à la fenêtre fermée
  levait « Object has been destroyed » : le téléchargement s'arrêtait en route, et l'autre fenêtre recevait une
  boîte d'erreur dont elle n'était pour rien. Il va maintenant à son terme, et le modèle sert à la fenêtre qui reste.
  - **Les six envois** sans garde étaient dans `electron/ipc-modeles.cjs` et `electron/ipc-moteurs.cjs` : le
    panneau des modèles, Stable Audio 3, text2midi, SkyTNT, MOSS-Image et FLUX.2 [klein].
  - **Garde** : `electron/fenetre-fermee-pendant-telechargement.test.ts` ferme la fenêtre en cours de route sur
    chacun de ces canaux, et refuse dans `electron/` un envoi à la page qui a demandé sans regarder si elle vit.
