### Changed

- **`tsc -b` VÉRIFIE SOIXANTE-NEUF DES SOIXANTE-DIX FICHIERS DU PROCESSUS PRINCIPAL.** Lot 2b du remède
  contre « tsc -b ne couvre que src/ ». Le lot 2a en laissait dix hors de `tsconfig.electron.json` ;
  neuf y entrent, soit 3 136 lignes : `configuration.cjs`, `ipc-fichiers.cjs`, `ipc-modeles.cjs`,
  `ipc-moteurs.cjs`, `ipc-scripts.cjs`, `plantages.cjs`, `sdcpp.cjs`, `telechargement-modeles.cjs`
  et `text2midi.cjs`. Seul `main.cjs` reste exclu, pour le lot 2c.
  - **47 erreurs : 45 ne tenaient qu'au typage, les deux autres montrent un défaut.** 17 dans
    `configuration.cjs`, que deux
    typedefs réparent : le contexte de la machine, et une clé du schéma. Ailleurs, des rappels par
    défaut `() => {}` qui figeaient une signature sans argument, un `statusCode` qu'une réponse
    obtenue par `get` porte toujours, et des options lues sans type. Aucune ligne exécutée n'a changé.
  - **Un défaut latent est laissé en l'état, en attente de décision.** Dans `ipc-moteurs.cjs`, le
    message « Modèle de séparation introuvable » lit `fichier6s` et `fichier4s` hors du bloc qui les
    déclare. Une sonde le mesure : avec le contexte que pose `main.cjs`, le message est juste ; sans
    racine de ressources, il devient « fichier6s is not defined ». `main.cjs` en donne toujours une :
    le cas ne se produit pas aujourd'hui. La ligne porte un `@ts-expect-error` commenté.
  - **Ce que cela coûte** : 1,9 s pour le projet des `.cjs`, 336 fichiers, bibliothèques comprises.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, aucune remarque sur `electron/` ;
    vitest sur `electron/` et sur les gardes qui lisent ses sources, 95 fichiers, 942 cas verts.
