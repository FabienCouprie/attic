### Security

- **UN MODÈLE NE SE PREND QUE DANS LES DOSSIERS DE MODÈLES.** Décision D16-A de Fabien du 2026-12-15
  (« Oui, A »). Trois canaux du processus principal ouvraient, avec un moteur natif, le chemin de
  modèle que donnait la page : Texte vers image, Stable Audio et Demucs. Le premier le prenait d'un
  réglage qu'un graphe reçu pose. Désormais (`electron/chemin-de-modele.cjs`) :
  - **un modèle désigné se trouve sous `oonx/`**, dans le dossier des modèles ou dans les ressources
    livrées, liens suivis. Tout le reste est refusé, et le message dit pourquoi ;
  - **le réglage « Chemin modèle » de Texte vers image garde son sélecteur de dossier**, et n'ouvre
    plus qu'un paquet rangé là. Un graphe enregistré qui nomme un dossier pris ailleurs le dira : le
    paquet est à déplacer sous `oonx/`, dans le dossier des modèles ;
  - **Stable Audio et Demucs ne prennent plus de chemin** de la page, qui ne leur en passait pas.
  - **Gardes** :
    - `electron/chemin-de-modele.test.ts` : la règle, une jonction qui mène au dehors, puis les trois
      canaux appelés comme la page le ferait ;
    - `tests-e2e/modeles-dans-leurs-dossiers.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : un graphe qui nomme un dossier pris ailleurs n'ouvre rien. Témoin : le
      même paquet, rangé dans le dossier des modèles, s'ouvre.
