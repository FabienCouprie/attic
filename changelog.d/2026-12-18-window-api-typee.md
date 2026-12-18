### Added

- **L'INTERFACE ATTEINT LE PONT PAR UN `window.api` TYPÉ, CELUI QUE LE PRÉCHARGEMENT EXPOSE.**
  Elle passait par `(window as any).api` en 117 endroits de 61 fichiers : une fonction mal nommée, un argument
  déplacé ou un champ lu sous un autre nom ne se voyaient qu'à l'exécution. `types/pont-principal.ts` porte
  maintenant les 121 noms du pont, et `tsc -b` refuse un nom qui manque d'un côté ou de l'autre.
  - **Deux parts** : les vingt-cinq fonctions de fichiers ont leur forme entière, la même que le processus
    principal respecte ; les quatre-vingt-quinze autres n'ont encore que leur nom. Une famille de canaux qui
    recevra sa forme la donnera à l'interface sans qu'on y retouche.
  - **Quatorze erreurs de types parues, aucun défaut** : deux signatures écrites à la main disaient moins que le
    pont, et trois appels suivaient un test que `tsc` ne relie pas.
  - **Aucun code exécuté n'a changé** : les 63 fichiers de `src/` touchés donnent le même JavaScript qu'avant,
    et `preload.cjs` a le même arbre syntaxique.
