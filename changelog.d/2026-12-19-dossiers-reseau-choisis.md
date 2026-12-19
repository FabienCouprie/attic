### Security

- **UN DOSSIER RÉSEAU NE S'OUVRE QUE S'IL A ÉTÉ CHOISI SUR CETTE MACHINE.** Décision de Fabien du
  2026-12-19 (sécurité, D18-A : « Oui, A »). Un projet nomme ses fichiers par leur chemin, et Attic
  relisait un dossier réseau (`\\serveur\partage`) comme un dossier du disque. Elle ne s'y connecte
  plus que si la personne l'a choisi :
  - **dans une boîte**, en ouvrant ou en enregistrant un fichier, ou en désignant un dossier ;
  - **en chargeant un de ses fichiers** dans un nœud, ou en l'y déposant ;
  - **dans `config.json`**, par `racines` ou `dossierModeles`.
  - **Le choix est gardé** d'un lancement à l'autre, pour les 64 derniers dossiers, et vaut pour les
    sous-dossiers. Il ne donne que la lecture : l'écriture garde ses propres règles.
  - **Ce qui change pour un projet existant** : s'il lit un dossier réseau chargé avant cette
    version, Attic le nomme dans un avis et demande de le choisir, une seule fois. Un lecteur monté
    (`Z:`) n'est pas concerné, et la règle ne vaut que sous Windows.
  - **Où** : la règle est dans `electron/partages.cjs`, qui juge le chemin sur son texte, avant tout
    accès au disque. `electron/ipc-partages.cjs` la relie aux fenêtres, et
    `src/ui/partages-refuses.ts` affiche l'avis.
  - **Gardes** :
    - `electron/partages.test.ts` passe un chemin réseau local à chaque canal de fichiers et compte
      les connexions, avec un témoin ;
    - `tests-e2e/dossiers-reseau-dans-application.spec.ts`, dans l'application construite et dans
      `npm run test:electron` : ouvrir un projet, le lancer et reprendre la séance.

### Fixed

- **ATTIC S'OUVRE QUAND UN DOSSIER RÉSEAU DÉJÀ CHOISI NE RÉPOND PLUS.** Trouvé en préparant la
  règle ci-dessus. Un dossier réseau désigné dans une boîte, puis éteint ou débranché, empêchait
  l'ouverture de toute fenêtre au lancement suivant : la relecture des dossiers accordés le joignait
  et s'arrêtait sur l'erreur. Elle ne le joint plus, et l'accord est gardé pour quand il reviendra.
