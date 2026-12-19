### Added

- **UN GARDE TIENT LE TYPE DU PONT DANS L'INTERFACE.** `window.api` est typé, mais un seul `(window as any).api`
  suffisait à s'en passer, et `tsc` ne peut pas refuser un transtypage. `src/docs/contrat-pont-type.test.ts` le
  refuse : l'interface lit le pont par `window.api`, ou par `(globalThis as unknown as Window).api` là où `window`
  peut manquer.
  - Il refuse `as any`, les copies à la main du pont, les alias, la déstructuration, `["api"]` et
    `window.api as any`. Il lit l'arbre syntaxique, non le texte.
  - **Quinze copies d'avant restent en dette**, dans quatorze fichiers, et la dette ne fait que baisser.
  - Il ne voit pas une fonction qui reçoit le pont par un paramètre `api: any` : il y en a dix.
