### Fixed

- **UN TÉLÉCHARGEMENT DE MODÈLE COUPÉ SE REPREND SEUL (D78-A).** Une coupure d'une seconde arrêtait le
  graphe qui attendait un modèle de plusieurs gigaoctets, et il fallait relancer à la main.
  - Attic reprend là où elle en était, au bout de 2, 5, 15 puis 30 secondes, et ne le dit que si tous
    ces essais échouent. Un essai qui avance rend tous les autres : un long téléchargement peut être
    coupé dix fois et aboutir. Le journal garde une ligne par coupure.
  - **« Arrêter » coupe aussi l'attente** entre deux essais.
  - **Ce qui n'est pas une coupure se dit tout de suite** : disque plein, fichier absent du serveur,
    empreinte fausse, certificat refusé, et l'absence de réseau dès le départ.
  - **Non concerné** : l'adresse écrite dans « URL modele » de DDSP, qui descend en mémoire et ne laisse
    rien à reprendre.
  - **Vérifié** dans Electron, contre GitHub, la connexion coupée deux fois : le modèle est posé, et la
    page n'a vu aucune erreur. Arrêt pendant l'attente : 35 ms.
