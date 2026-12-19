### Changed

- **LES QUATRE MODULES DES MOTEURS ONNX SONT TYPÉS EN ENTIER.** Stable Audio 3, SDXS, et les deux modules de
  text2midi disent la forme de ce qu'ils gardent ouvert, de leurs tenseurs et de leur cache : un graphe mal
  nommé, ou un tableau de flottants donné pour des jetons, ne compile plus.
  - **Sur dix-huit fautes plantées une à une**, `tsc` n'en voyait aucune ; il les voit toutes.
  - **La dette d'`electron/` baisse** : 14 erreurs dans 2 fichiers, contre 115 dans 6. Restent
    `capacites-chemins.cjs` et deux lignes de `main.cjs`.
  - **Aucun code exécuté n'a changé** : les cinq fichiers d'`electron/` touchés ont le même arbre syntaxique
    qu'avant.
