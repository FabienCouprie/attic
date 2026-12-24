### Fixed

- **RÉGLER UN NŒUD PENDANT UN LOT NE SAUTE PLUS LE FICHIER EN COURS.** Relevé par la revue du 2026-12-24, dont Fabien a
  demandé la correction (« Corriger les 12 constats »). Changer un réglage remet des nœuds à zéro, ce qui arrête la passe
  et non le lot (pièce P6). Le lot passait alors au fichier suivant : il manquait un résultat, sans une ligne au journal.
  - **Ce qui change.** Le fichier coupé se rejoue sous le nouveau réglage, une fois 0,35 s passées sans autre changement,
    pour qu'un curseur qu'on traîne ne le relance qu'à la fin du geste. « Arrêter » reste affiché pendant cette attente, et
    arrête le lot. Les fichiers déjà faits ne sont pas refaits.
  - **Une fin qui écrit un fichier par passe** remplace celui qu'elle venait d'écrire pour ce rang, même sans « Écraser ».
    Les autres refus restent : un fichier d'avant le lot, un nom déjà pris par une autre fin.
  - **Une fin qui écrit un seul fichier** ne joint jamais deux fois la même passe. Si le son était déjà joint quand le
    réglage a changé, il reste. Une passe qu'elle avait refusée y entre une fois le réglage corrigé.
  - **Une boucle par voix, par canal, par créneau ou par cercle** reprend à sa première passe quand un lot la mène. Lancée
    seule, elle s'arrête comme une passe simple : elle continuait, et rendait un ensemble auquel la passe coupée manquait.

- **OUVRIR UN AUTRE PROJET ARRÊTE LE LOT, ET OUVRIR UN OUTIL NE LE DÉTOURNE PLUS.** Même revue. Chaque passe d'un lot relit le
  graphe. Les fichiers restants exécutaient donc en entier le projet qu'on venait d'ouvrir, écritures comprises, alors que
  la question posée avant d'ouvrir disait l'exécution abandonnée ; et, après un double-clic sur un outil, l'intérieur de
  cet outil.
  - **Ce qui change.** Un graphe abandonné, par une ouverture, un canevas vidé ou un Ctrl+Z qui rend un autre projet, arrête
    le lot et vide la file. Un lot ou une boucle garde le graphe d'où il est parti, que l'on ouvre un outil ou que l'on en
    sorte. Un lot dont on supprime le début s'arrête.
  - **Ce qui ne change pas** : la passe en cours finit son fichier. L'arrêter reste la décision 5 du plan de l'architecture
    par messages.

- **UN ENREGISTREMENT QUI FINIT APRÈS L'OUVERTURE D'UN AUTRE PROJET NE TOUCHE PLUS À CELUI-CI.** Même revue. Sur un disque lent,
  un Ctrl+S fini trop tard reposait l'ancien fichier comme fichier courant, et l'enregistrement suivant y écrivait le
  projet ouvert. La sauvegarde automatique, elle, laissait son empreinte sur le projet ouvert, qui se disait changé
  ailleurs et ne s'enregistrait plus ; la relance rendait l'ancien.
  - **Ce qui change.** Une écriture demande, après chaque attente, si la fenêtre tient encore le graphe d'où elle est
    partie (`src/ui/fichier-tenu.ts`). Sinon, ce que le disque porte se garde avec le fichier quitté, et Ctrl+Z qui le rend
    le retrouve à jour.

- **OUVRIR UN PROJET DEPUIS L'INTÉRIEUR D'UN OUTIL NE PEUT PLUS ÉCRASER LE PROJET QUITTÉ.** Trouvé en corrigeant l'entrée
  précédente. L'ouverture remettait la navigation à l'atelier avant de relire les fichiers du projet. Une sauvegarde
  automatique passée dans cet intervalle prenait le canevas, qui montrait encore l'intérieur de l'outil, et l'écrivait dans
  l'ancien projet à la place de son atelier.
  - **Ce qui change.** Pendant qu'un projet en remplace un autre, rien ne s'écrit du graphe à l'écran. La sauvegarde reprend
    une fois le projet posé, ou l'ouverture échouée.
  - **Rien ne dépend du système** pour ces quatre corrections : le code est le même sous Windows et sous Linux.
  - **Gardes** : `src/plugins/lot-coupe-en-route.test.ts`, 14 cas menés par le vrai moteur ; `lot-et-niveaux.test.ts`, 4 cas,
    et `usePersistance-ecriture-tardive.test.ts`, 12 cas, dans `src/ui/hooks/` ; un cas de plus dans
    `src/ui/recepteur-moteur.test.ts` ; `tests-e2e/lot-en-route.spec.ts`, 3 cas dans l'application, et `tests-e2e/ouvrir-pendant-une-ecriture.spec.ts`, 2 cas dans l'application construite, rouges sur le code
    d'avant. Trente fautes plantées une à une, chacune vue rouge.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 336 fichiers, 18 708 cas passés
    et 70 sautés. Dix-sept cas tombent, et aucun ne vient d'ici : quinze tombaient déjà au commit de départ, dans ce
    conteneur, un seizième y tombe dès qu'un serveur Vite tourne sur le même dossier, et le dernier passe seul.
    Le journal des écritures du moteur est inchangé sur 84 scénarios ; les trois autres demandent les chorals de Bach, absents
    de ce conteneur. Dans l'application : lots, boucles et collections, événements périmés, journal de séance, sauvegarde,
    fermeture et deux fenêtres.
