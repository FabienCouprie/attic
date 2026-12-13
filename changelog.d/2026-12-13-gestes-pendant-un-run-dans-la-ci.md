### Changed

- **L'ÉPREUVE DES GESTES PENDANT UN RUN TOURNE DANS L'INTÉGRATION CONTINUE.** Demande de Fabien du 2026-12-13 (« A ajouter »). `tests-e2e/gestes-pendant-un-run-dans-electron.spec.ts`, qui tient « Arrêter », un réglage hors de la passe et Ctrl+Z pendant un calcul, ne tournait que si on la lançait.
  - **Ce qui change.** `npm run test:electron`, que l'étape « Electron end-to-end » de `.github/workflows/ci.yml` lance après `npm run build`, la lance avec `pont-electron-vivant.spec.ts`. `IMPACT.md` le dit : trois épreuves Playwright en CI, par deux commandes. Les deux cas qui laissent le run aller au bout passent de 12 à 8 s de son, pour coûter moins à chaque passe.
  - **Vérifié** : `npm run test:electron -- --list` liste les quatre cas de la spec avec ceux du pont. La spec, sur le `dist/` de l'arbre : 4 cas verts en 1,3 min, contre 1,6 min à 12 s de son ; les deux cas qui vont au bout en 31,8 et 30,9 s, lancement compris.
