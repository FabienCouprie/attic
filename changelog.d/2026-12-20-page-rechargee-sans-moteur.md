### Fixed

- **UNE PAGE RECHARGÉE PENDANT QU'UN MOTEUR PREND SON MODÈLE NE LANCE PLUS LE CALCUL ENSUITE.** Le cas vaut
  pour une page qui tombe et qu'on recharge. Il touchait « Texte → image » par FLUX.2 [klein] et par
  MOSS-Image, « Chanter une mélodie », Stable Audio 3 et text2midi.
  - **Mesuré dans Electron avant**, avec de faux modèles de klein : le téléchargement fini, le moteur partait
    pour la page d'avant, dont personne ne lirait la réponse. Le même nœud relancé en faisait tourner un second
    à côté, sur la même carte graphique.
  - **Après** : rien ne part pour l'ancienne page, et la nouvelle lance le sien, seul.
  - Le téléchargement commencé va toujours au bout : son modèle sert au lancement suivant.
  - **Gardes** : `electron/moteur-sans-sa-page.test.ts`, `electron/moteurs-a-part.test.ts`.
