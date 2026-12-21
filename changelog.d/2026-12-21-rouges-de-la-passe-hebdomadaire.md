### Fixed

- **UN PROJET OUVERT PENDANT QU'ATTIC FINIT DE SE DESSINER N'EST PLUS RÉÉCRIT SANS QU'ON Y TOUCHE (N18-A).**
  Trouvé par la passe de bout en bout hebdomadaire du 2026-12-21 (run 50749741610), où deux cas de
  `ouverture-sans-reecriture` sont tombés, chaque fois sur la première ouverture après le lancement.
  Trente secondes plus tard, la sauvegarde automatique réécrivait le fichier ouvert ; un projet d'un
  format plus récent y aurait perdu ce que cette version ne lit pas.
  - **La cause.** L'effet qui note ce que le fichier porte se déclenchait au premier effet venu. Quand le
    disque répondait entre un rendu et ses effets, il notait l'ancien canevas. Il ne note plus qu'au
    rendu commencé après l'ouverture (`ui/hooks/usePersistance.ts`).
  - **La séance reprise au lancement avait le même défaut**, par le même drapeau, et la même correction
    la tient.
  - **Gardes** : `usePersistance-ouverture-pendant-un-rendu.test.ts`, deux cas, l'ouverture et la reprise,
    avec le vrai ordonnanceur de React, vus rouges avant la correction. Chacun vérifie que la course a eu
    lieu.
  - **Non reproduit dans l'application** : 22 ouvertures juste après le lancement, dont dix ralenties, n'ont
    rien réécrit avant la correction. Que ce soit la cause sur le runner est donc déduit du code et de
    l'épreuve.
- **« INSÉRER DANS UN MIDI (MIDIGENAI) » SE DICTE EN ENTIER (N17-A).** Son nom dicté était écrit « reecrire
  des mesures », sans accents, et le modèle vocal français, qui ne connaît que « réécrire », jetait le mot.
  `lexique-dictee` le disait seule, hors de l'intégration continue requise.

- **LE JOURNAL DE PASSE NE SURVEILLE PLUS CE QUE L'HORLOGE ÉCRIT (N19-A).** Depuis les PR #814, #816 et #817,
  un rendu MIDI ou de séquence dit « Rendu audio 28 % » toutes les 150 ms : le nombre de ces lignes et leur
  pourcentage changent à chaque passe. `journal-de-passe` tombait donc sur 49 scénarios. Elle retire ce
  message, et lui seul ; la base `journaux-de-passe.json` ne change pas.
  - **Vérifié sur ce poste** : l'ancienne version tombe sur `canon-de-proportions` (« Rendu audio 3 % »),
    la nouvelle la trouve identique.
  - **Elle cachait un second écart, sur 8 scénarios sur 108**, corrigé dans l'entrée suivante (N22-A).
- **L'HARMONISEUR À TEMPÉRATURE NULLE NE DIT PLUS DE GRAINE (N22-A).** Depuis ff9c374f, la sortie « Audio »
  de tout composant à séquence lisait sa « Graine » pour le bruit de la batterie. Une graine nulle était
  alors tirée au sort, et le message finissait par « · graine … », même quand la séquence n'avait pas de
  batterie, donc rien que cette graine change. Elle ne se lit plus que si la séquence porte une frappe
  (`plugins/sortie-audio.ts`).
  - **Gardes** : trois cas dans `sortie-audio.test.ts`, avec le vrai contexte et le vrai résolveur de
    graines. Sans frappe, l'écoute ne tire rien ; avec une caisse claire, elle tire la graine qui fixe son
    bruit ; l'harmoniseur écouté n'en dit aucune. Le premier et le dernier étaient rouges avant la correction.
  - **Vérifié** : `journal-de-passe` trouve identiques `un-corpus-appris`, `un-corpus-fabrique` et
    `deux-corpus-trois-harmonisations` sur leurs trois scénarios. La base `journaux-de-passe.json` ne
    change pas.

### Changed

- **LA PASSE HEBDOMADAIRE A PLUS DE TEMPS (N21-A).** Elle a pris 177,4 min le 2026-12-21, pour une borne de
  200. Les trois bornes d'`e2e-nuit.yml` passent à 260 min pour Playwright, 270 pour l'étape et 300 pour le
  job.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` à 0 ; passe vitest complète en 11,7 min, 1 295 fichiers et
    18 239 cas verts, dont un cas de `rendu-cooperatif-synthes` tombé à sa borne de 60 s sous la charge
    d'autres sessions, puis vert rejoué seul ; `ouverture-sans-reecriture` verte dans Electron (36 exemples ouverts, aucun
    réécrit) ; `lexique-dictee` verte dans les deux langues. La passe hebdomadaire sur le runner n'a pas
    été rejouée.
