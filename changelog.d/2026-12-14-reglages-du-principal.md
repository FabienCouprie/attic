### Security

- **LES RÉGLAGES DU PROCESSUS PRINCIPAL NE SONT PLUS À LA PAGE.** Décision D10-A de Fabien du
  2026-12-14 (« Oui, A »). Le processus principal range ses propres réglages dans son dossier de
  données : la configuration, les racines accordées, les scripts autorisés et le chemin des
  interprètes. Ce dossier était en entier une racine d'écriture du pont, et un interprète pouvait
  être désigné par un chemin que la page nommait. Deux changements :
  - **Le dossier de données n'est plus une racine d'écriture en entier** (`electron/main.cjs`).
    Restent des racines, chacun déclaré pour lui-même, les deux sous-dossiers que la page écrit :
    le dossier de travail de repli et celui des modèles téléchargés.
  - **Un interprète Python ou Julia ne se désigne plus que dans la boîte native**, qui le retient
    elle-même (`electron/ipc-scripts.cjs`). Les canaux `python:definir-chemin` et
    `julia:definir-chemin` quittent le pont. Le bouton du nœud enchaînait déjà le choix et sa
    mémorisation : rien ne change à l'écran.
  - **Gardes** :
    - `electron/reglages-du-principal.test.ts` : aucun module ne déclare le dossier de données
      comme racine, et le pont n'a plus de canal qui reçoive un chemin d'interprète. La boîte retient
      le choix, et une boîte fermée ou un choix inerte ne change rien ;
    - `tests-e2e/reglages-du-principal-dans-application.spec.ts`, dans l'application construite et
      dans `npm run test:electron` : la page n'écrit, ne copie ni ne supprime aucun réglage du
      principal, l'interprète reste le même au lancement suivant, et une écriture dans une racine
      déclarée passe toujours, en témoin.
  - `tests-e2e/racines-liens-dans-electron.spec.ts` pose sa jonction dans le dossier des modèles du
    profil, puisque le profil n'est plus une racine en entier.
