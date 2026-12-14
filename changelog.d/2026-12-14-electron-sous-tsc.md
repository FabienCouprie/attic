### Changed

- **`tsc -b` VÉRIFIE LE PROCESSUS PRINCIPAL, SOIXANTE FICHIERS SUR SOIXANTE-DIX, ET SES CAS.** Lot 2
  du remède validé par Fabien le 2026-12-14 (« Oui, les trois »), contre la critique « tsc -b ne
  couvre que src/ ». Les 70 fichiers `electron/*.cjs` (11 689 lignes) et leurs 68 cas
  `electron/*.ts` (9 811 lignes) n'étaient vérifiés par rien.
  - **Deux projets, branchés dans `tsconfig.json`.** `tsconfig.electron.json` vérifie les `.cjs`
    par `checkJs`, en strict sauf `noImplicitAny` et `useUnknownInCatchVariables` : c'est le premier
    temps, le second rendra `noImplicitAny` fichier par fichier. `tsconfig.electron-cas.json`
    vérifie les cas `.ts` en strict entier. Un seul projet aurait relâché `noImplicitAny` sur les
    cas aussi, et un `const notees = []` y devenait `never[]` : deux fausses erreurs dans
    `esthetique.test.ts`.
  - **Dix fichiers restent exclus**, la liste ne pouvant que rétrécir : `main.cjs`,
    `configuration.cjs`, `ipc-fichiers.cjs`, `ipc-modeles.cjs`, `ipc-moteurs.cjs`,
    `ipc-scripts.cjs`, `plantages.cjs`, `sdcpp.cjs`, `telechargement-modeles.cjs` et
    `text2midi.cjs`. Ils portent 71 des 108 erreurs, et aucun des soixante autres ne les requiert :
    rien ne les tire dans le programme. Un `.cjs` neuf est vérifié d'office.
  - **Ce que la vérification a trouvé dans le reste** : 35 erreurs, 26 dans 9 `.cjs` et 9 dans 3
    cas, sans aucun défaut d'exécution. Des typedefs JSDoc les réparent : objets d'options lus sans
    type, rappels par défaut `() => {}` qui figeaient une signature sans argument, `@returns`
    écrits en prose que TypeScript lisait comme un type, gardes que TypeScript ne voit pas
    (`Boolean(u)`, `parentPort` dans un fil) dites par des transtypages commentés. Aucune ligne
    exécutée n'a changé.
  - **Le relâchement des `catch` est mesuré** : `catch (e) { e?.message }` lit un `unknown` en
    strict, et le code a été écrit pour un `any`. Le garder strict coûtait 72 erreurs de plus, de
    180 à 108, sur ce seul idiome.
  - **Ce que cela coûte** : 2,3 s pour les `.cjs` (327 fichiers, bibliothèques comprises), 2,6 s
    pour les cas (300 fichiers), machine chargée.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucune remarque sur `electron/` ;
    vitest sur `electron/` et sur les gardes qui lisent ses sources, 95 fichiers, 942 cas verts.
