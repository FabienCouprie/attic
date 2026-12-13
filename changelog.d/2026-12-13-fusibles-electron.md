### Security

- **L'EXÉCUTABLE PUBLIÉ COUPE TROIS FUSIBLES D'ELECTRON : LE MODE NODE, `NODE_OPTIONS` ET
  L'INSPECTEUR.** Décision D3-B de Fabien du 2026-12-13 (« Oui, B »). L'exécutable gardait les
  fusibles par défaut d'Electron.
  - **Ce qui change.**
    - `build.electronFuses` de `package.json` coupe `runAsNode`,
      `enableNodeOptionsEnvironmentVariable` et `enableNodeCliInspectArguments`. electron-builder les
      retourne à l'empaquetage, sous Windows comme sous Linux.
    - Le contrôle de lancement de la publication (`scripts/lancer-le-paquet.cjs`) vérifie d'abord que
      l'exécutable construit les a coupés. Il se lance ensuite sur une copie posée à côté de lui, où
      seul l'inspecteur est rouvert, puis l'efface. L'installeur est déjà construit à ce moment.
    - `scripts/fusibles-electron.cjs` (neuf) lit et rouvre ces fusibles, sans dépendance, comme le
      contrôle qu'il sert.
  - **Pas changé.** Les autres fusibles gardent leur état, dont celui des pages servies depuis
    `file:`.
  - **Tenu par** `scripts/fusibles-electron.test.ts` (neuf, 9 cas) et un cas neuf de
    `scripts/lancer-le-paquet.test.ts`.
    - Les trois fusibles de `package.json` sont ceux que le contrôle exige, et electron-builder
      connaît chacun de leurs noms : une clé mal écrite serait ignorée sans un mot.
    - La lecture est égale à celle de `@electron/fuses` sur le binaire d'Electron du dépôt.
    - La copie rouvre l'inspecteur sur elle seule.
  - **Quatre défauts plantés** ont chacun fait tomber au moins un cas : un fusible laissé ouvert,
    une clé mal écrite, une mauvaise place sur le fil, une copie qui écrit dans l'original.
  - **Éprouvé** sur un exe déplié construit comme la publication.
    - Les trois fusibles y sont coupés, et les autres sont inchangés.
    - Le contrôle de lancement passe par sa copie, puis l'efface.
    - Ni le mode Node, ni `NODE_OPTIONS`, ni `--inspect=0` n'y ouvrent plus rien.
    - Une copie aux trois fusibles rouverts est refusée par le contrôle, qui les nomme.
    - La forme de l'intégration (`electron.exe --app .`) passe toujours.
  - **Vérifié**
    - `npx tsc -b` est vert, et `npx oxlint` est sans erreur.
    - La passe complète, en 626 s : 15 905 cas verts, 1 rouge. Ce rouge était
      `imports-declares`, parce que le test requérait `@electron/fuses` par le hissage de npm. Le
      test le résout désormais par la chaîne d'electron-builder, et ses quatre fichiers (49 cas)
      passent.
