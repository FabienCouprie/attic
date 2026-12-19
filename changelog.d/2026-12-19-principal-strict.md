### Changed

- **LE PROCESSUS PRINCIPAL N'A PLUS AUCUN `any` IMPLICITE, ET `tsc -b` LE TIENT.** Les quatorze dernières
  erreurs, dans `capacites-chemins.cjs` et `main.cjs`, sont typées. `tsconfig.electron.json` ne relâche plus
  `noImplicitAny` : un paramètre sans type dans `electron/` arrête la compilation, sans attendre un test.
  - **De 1 299 erreurs à zéro** depuis le 2026-12-14. Le garde qui tenait cette dette ne garde plus que
    `scripts/`.
  - **Sur dix-sept fautes plantées une à une**, `tsc` en voyait une ; il les voit toutes.
  - **Aucun code exécuté n'a changé** : les deux modules ont le même arbre syntaxique qu'avant.
