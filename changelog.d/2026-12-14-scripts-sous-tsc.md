### Changed

- **`tsc -b` VÉRIFIE `scripts/` : SES OUTILS ET LEURS CAS.** Lot 4 du remède contre « tsc -b ne
  couvre que src/ » (décision T6-A). Rien ne vérifiait les 21 `.cjs` et 10 `.mjs` de `scripts/`
  (6 500 lignes), dont les contrats que les crochets appliquent, ni leurs 21 cas `.ts` (3 700 lignes).
  Deux projets, référencés par `tsconfig.json`, les font vérifier, sur le modèle d'`electron/`.
  - **`tsconfig.scripts.json`** vérifie les `.cjs` et `.mjs` par `checkJs`, en strict, avec les deux
    mêmes relâchements qu'`electron/` : `noImplicitAny`, que porterait plus tard une extension du
    garde de l'`any` implicite, et `useUnknownInCatchVariables`.
  - **`tsconfig.scripts-cas.json`** vérifie les cas en strict entier. Il lit les `.mjs` qu'ils
    importent par `allowJs`, sans les vérifier : sans lui, chacun de ces imports était une erreur.
  - **17 erreurs, toutes de typage, réparées par JSDoc ; aucune ligne exécutée n'a changé.** Un
    tableau vide que le mode relâché lit `never[]`, des réponses de `fetch` lues sans forme, un
    statut que TypeScript dit facultatif, une vérification qu'il perd dans une fonction fléchée, le
    `process` d'Electron où s'évalue une fonction de `lancer-le-paquet.cjs`. La section que
    `verser-changelog.mjs` chercherait sans la trouver est refusée dès la lecture. Trois des 17
    sont dans `electron/telechargement-modeles.cjs`, que deux scripts requièrent : ils y sont
    réparés à l'identique du lot 2b (#712), pour que les deux PR se fusionnent sans conflit.
  - **Ce que cela coûte** : 1,4 s par projet.
  - **Ce qui reste hors de `tsc -b`** : les 4 fichiers de `public/` (387 lignes), servis tels quels
    à la page.
