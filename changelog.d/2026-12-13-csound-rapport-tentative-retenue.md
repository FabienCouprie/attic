### Fixed

- **CSOUND NE RAPPORTE PLUS QUE LA TENTATIVE RETENUE : UN RENDU REPRIS NE MONTRE PLUS CHAQUE LIGNE EN DOUBLE.** Relevé le 2026-12-08 en finissant le chantier des formules Csound, corrigé sur l'accord de Fabien du 2026-12-13 (« Oui, corrige-le »). Quand une tentative de rendu se perdait puis était reprise, `rendreCsd` gardait ses messages, et la reprise imprimait tout une seconde fois.
  - **Ce qui se voyait.**
    - Le rapport du nœud « Csound » et la sortie « Messages » de « Particules » montraient chaque ligne deux fois, de part et d'autre de la trace « (tentative 1 perdue : …) ».
    - Le rapport s'arrête à quarante lignes : la tentative perdue pouvait en chasser celle qui avait été retenue.
    - C'est aussi ce qui faisait lire chaque note deux fois à l'épreuve des p-fields, une passe sur trois. Elle ne lisait depuis que la fin des messages.
  - **Ce qui change.**
    - Au début de chaque reprise, les messages ne gardent que les traces des tentatives perdues.
    - Un rendu repris rapporte donc ces traces, puis les messages de la tentative retenue. Un rendu qui échoue après cinq pertes rapporte les cinq traces et les messages de la dernière tentative.
    - L'épreuve des p-fields lit de nouveau tous les messages, sans rien couper.
  - **Pourquoi couper à cet endroit.** Les messages de Csound arrivent en retard sur les appels : ceux de la compilation n'arrivent qu'après qu'elle a rendu la main. Mesuré dans le moteur le 2026-12-13, sur cent cinquante rendus, aucun message n'est arrivé après le `reset()` de sa tentative, ni dans les cent millisecondes suivantes.
  - **Tenu par** `audio/csound-reprise.test.ts`, quatre cas. Le moteur y est remplacé par un faux qui perd les tentatives qu'on lui désigne, puisque le vrai moteur n'en perd plus assez pour qu'une épreuve puisse l'attendre. Sur le code d'avant, trois cas sur quatre sont rouges, les trois qui perdent une tentative ; celui des deux pertes rapportait huit messages au lieu de quatre.
  - **Vérifié** :
    - `npx tsc -b` est vert, et `npx oxlint`, lancé depuis la racine, ne relève rien sur les trois fichiers touchés.
    - La passe complète dure 561,3 s, sur 1 096 fichiers et 15 833 cas : 15 789 verts, 44 sautés, aucun rouge.
    - `csound-relit.spec.ts` a tourné trois fois de suite dans le navigateur, et les 27 cas sont verts. Son épreuve des p-fields lit désormais tous les messages.
  - **Non vérifié à l'écran.** Une perte ne se provoque pas dans l'application, et ce chemin n'est tenu que par le faux moteur. Le chemin ordinaire, sans perte, est éprouvé dans le vrai moteur par `csound-relit.spec.ts`.
