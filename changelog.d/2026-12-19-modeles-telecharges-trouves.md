### Fixed

- **« SCORE ESTHÉTIQUE », « COMPARAISON ESTHÉTIQUE » ET « TEXTE → IMAGE » TROUVENT LE MODÈLE TÉLÉCHARGÉ.** Dans
  l'application installée, le panneau des modèles disait leur modèle complet, et les trois nœuds le disaient
  absent en renvoyant au panneau. Ils ne cherchaient que dans les dossiers livrés avec l'application, où il n'y a
  plus de modèle, jamais dans celui de l'utilisateur, où le panneau pose ce qu'il télécharge. Ils cherchent
  maintenant comme les autres moteurs, d'abord dans ce dossier-là.
  - **Vérifié dans l'application**, sans modèle livré et avec les vrais modèles dans le dossier de l'utilisateur :
    les trois nœuds échouaient, ils rendent leurs notes, leur comparaison et leur image.
  - `electron/modeles-telecharges.test.ts` compare ce que le panneau voit à ce que chaque moteur reçoit.
