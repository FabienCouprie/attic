### Fixed

- **UN TÉLÉCHARGEMENT DE MODÈLE REND TOUJOURS LA MAIN.** Trois cas où il restait bloqué :
  - **une archive arrivée entière mais pas encore dépliée**, parce qu'Attic s'est arrêtée ou que le
    disque était plein, rendait « HTTP 416 » à chaque essai, jusqu'à ce qu'on efface le fichier à la
    main. Elle est reprise telle quelle, sans rien retélécharger ;
  - **un serveur qui se tait** laissait la barre immobile sans fin, et tout autre modèle refusé. Après
    60 s sans un octet, le téléchargement s'arrête et le dit ; ce qui est arrivé est gardé, et
    relancer reprend la suite ;
  - **l'adresse écrite dans « URL modele » de DDSP** laissait le composant attendre sans fin, sur un
    silence comme sur une coupure en cours de réponse. Il rend une erreur.
  - **Une erreur du serveur le nomme**, au lieu de recopier son adresse signée, longue de mille
    caractères.
  - **Vérifié** : `electron/telechargement-rend-la-main.test.ts`, contre un serveur local ; dans
    Electron, contre GitHub, un modèle arrivé entier est posé au premier essai.
