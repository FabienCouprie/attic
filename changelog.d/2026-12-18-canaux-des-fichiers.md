### Added

- **LES CANAUX QUI LISENT ET ÉCRIVENT DES FICHIERS ONT UNE FORME, VÉRIFIÉE DES DEUX CÔTÉS DU PONT.**
  `types/canaux-des-fichiers.ts` dit ce que chacun des vingt-quatre canaux prend et rend. Un garde tenait
  leurs noms ; leurs formes n'étaient tenues par rien, et un champ renommé dans une réponse ne se voyait
  qu'à l'exécution. `tsc -b` le refuse maintenant, dans le principal comme dans le préchargement.
  - **Une annotation par module** : `types/ipc-du-principal.ts` donne à `ipcMain` et à `ipcRenderer` un type
    où le nom du canal porte sa forme. Les autres familles de canaux s'y ajouteront une à une.
  - **La dette d'`electron/` baisse** : 1 133 erreurs dans 44 fichiers, contre 1 242 dans 47.
    `ipc-fichiers.cjs`, `ipc-ecriture-au-fil.cjs` et `lister-dossier.cjs` en sortent.
  - **Aucun code exécuté n'a changé** : les quatre fichiers JavaScript touchés ont le même arbre syntaxique
    qu'avant, commentaires et parenthèses mis à part.
  - **Prouvé rouge** : douze divergences, chacune vue dans le fichier où elle est faite, ou dans celui qui
    ne suit plus la déclaration.
