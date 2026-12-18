### Added

- **`npm run types` : LES TYPES DE TOUS LES PROJETS EN 11 S AU LIEU D'UNE CINQUANTAINE, PENDANT LE
  TRAVAIL.** Décision T3-B de Fabien du 2026-12-18. `npx tsc -b` refait tout à chaque lancement.
  `scripts/types.mjs` lance `tsc -p --incremental` sur chaque projet que nomme `tsconfig.json`, deux à
  la fois, et garde un état par arbre de travail sous `node_modules/.tmp/`.
  - **`npx tsc -b` reste la référence**, avant un commit et en CI.
  - **`incremental` reste interdit dans les `tsconfig`**, et `scripts/types.test.ts` le garde. Il
    rendrait `tsc -b` faux vert : `tsc -b` ne compare que les fichiers racines d'un projet, et sortait à
    0 sur une fonction de `src/` renommée et oubliée dans quatre specs, neuf erreurs sous `--force`.
  - **Durées relevées** : 10,8 s sans changement, 13,7 s après une feuille, 29,3 s après un type
    central, 34,8 s sans état ; crête de 2,5 Gio. Lancer sept compilations de front ne gagne rien :
    le projet de `src/` fixe la durée.
  - **Éprouvé contre `tsc -b --force`** sur dix altérations du dépôt, les mêmes erreurs à chaque fois,
    et à la relance : renommages oubliés dans un autre projet, déclaration d'une dépendance changée,
    option resserrée, fichier neuf, fichier supprimé, états coupés ou vidés.
  - **Six cas**, chacun prouvé rouge par une altération.
