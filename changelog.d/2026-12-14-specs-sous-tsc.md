### Changed

- **`tsc -b` VÉRIFIE LES SPECS DE BOUT EN BOUT.** Remède validé par Fabien le 2026-12-14 (« Oui,
  les trois »), contre la critique « tsc -b ne couvre que src/ ». Les 133 fichiers TypeScript de
  `tests-e2e/` (23 289 lignes) et `playwright.config.ts` n'étaient vérifiés par rien : ni `tsc`, ni
  vitest, ni oxlint ne lisent leurs types.
  - **Ce qui change.** `tsconfig.e2e.json`, référencé par `tsconfig.json`, les fait vérifier en mode
    strict par `npx tsc -b`, donc par `npm run build` et l'intégration continue. Son `paths` résout
    vers les vrais fichiers de `src/` les `import("/src/…")` que les specs font dans
    `page.evaluate` : 37 imports dans 17 fichiers, qui sortaient en TS2307. Ce que la page importe
    est donc typé, et un export renommé dans `src/` fait tomber la compilation de la spec qui le lit.
  - **Ce que la vérification a trouvé** : 16 erreurs dans 8 specs. Quatorze, dans sept specs, ne
    tenaient qu'au typage, une valeur rendue par `page.evaluate` ou un tableau trop étroitement
    inféré ; des annotations les réparent, sans rien changer à ce que fait une spec. Les deux
    dernières, dans `lexique-dictee.spec.ts`, montrent un vrai défaut, laissé tel quel sous
    `@ts-expect-error` : la spec passe un `sessionId` en troisième argument de `CDPSession.send`,
    que Playwright 1.62 ne lit pas. `Runtime.enable` et `Log.enable` partent donc sur la session de
    la page, et non sur celle du worker de `vosk-browser`. Mesuré par une sonde, les lignes d'un
    worker dédié arrivent quand même, par `page.on("console")` et par `Log.entryAdded` ; ce que
    l'en-tête de la spec dit de `page.on("console")` est donc faux.
  - **Ce que cela coûte** : `tsc -b --force` passe de 27,6 s à 48,9 s, moyenne de deux passes
    chacun, machine au repos ; machine chargée par d'autres passes, de 94 s à 142 s de temps
    processeur, en alternance. Le programme des specs revérifie les 2 777 fichiers de `src/` que tire
    `import("/src/plugins/index.ts")`, sous les globaux d'Electron et de Node, qui ne doivent pas
    entrer dans celui de l'application.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucune remarque sur les fichiers
    touchés ; `playwright test --list` charge les 8 specs retouchées (19 cas) ; les gardes de
    `src/docs/` et les trois cas qui lisent les tsconfig, 49 fichiers verts et 1 sauté, 1 037 cas.
    Pas de passe complète de vitest : aucun fichier de `src/` n'a changé.
