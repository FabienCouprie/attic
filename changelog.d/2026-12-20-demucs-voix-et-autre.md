### Fixed

- **LES SORTIES « VOIX » ET « AUTRE » DU SÉPARATEUR IA NE SONT PLUS INVERSÉES AVEC DEMUCS.** Demande de
  Fabien du 2026-12-20 (« Vérifie si dans le séparateur demucs les sorties "voix" et "autres" ne sont pas
  inversées selon les modèles », puis « Oui, corrige-le »). Avec « Demucs (HT) » et « Demucs 6s », la voix
  sortait par « Autre » et le reste par « Voix ». Les deux modèles rendent leurs pistes dans l'ordre de
  Demucs (batterie, basse, autre, voix, puis guitare et piano), et la v2.4.2 les nommait batterie, basse,
  voix, autre. « MDX-Net », qui calcule ses deux pistes par un autre chemin, était juste et ne change pas.
  - **Mesuré** sur les deux modèles embarqués : une voix chantée seule sortait par « Autre » à −17 dB,
    « Voix » restant sous −65 dB ; un funk instrumental sortait par « Voix » à −40 dB avec Demucs (HT).
    Après correction, la voix sort par « Voix ».
  - **Ce qui change** : un graphe dont un câble part de « Voix » ou d'« Autre » avec l'un des deux modèles
    Demucs reçoit maintenant l'autre son, celui que la sortie annonce. Les ports, leur ordre et les messages
    du nœud ne changent pas.
  - **Garde** : `electron/demucs-ordre-des-pistes.test.ts`, une fausse session qui met une valeur connue
    dans chaque rang de la sortie. Correction défaite, ses deux cas rougissent.
