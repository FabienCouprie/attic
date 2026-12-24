### Fixed

- **UNE ZONE COURTE RÉINSÉRÉE NE CLAQUE PLUS.** Relevé par la revue du 2026-12-24, dont Fabien a demandé la correction
  (« Corriger les 12 constats »). Sur une zone plus courte que deux fondus, « Réinsérer une zone » interrompait la montée
  pour passer d'un coup à la descente. Une consonne de 120 ms sous un fondu de 100 ms montait jusqu'à 1, puis tombait à
  0,2 d'un échantillon au suivant ; une zone de 80 ms s'arrêtait à 0,8.
  - **Ce qui change.** Le fondu ne dépasse plus la moitié de la zone (`reinsererZone`, `src/audio/effets-montage.ts`), la
    règle d'« Extraire une zone » et d'« Extraire zones (sélecteur) ». Une zone assez longue garde le fondu demandé, à
    l'échantillon près.
  - **Rien ne dépend du système** : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : six cas de plus dans `src/audio/effets-montage.test.ts`, dont cinq rouges sur le code d'avant. Le plus
    grand saut entre deux échantillons y valait 0,80 sur 120 et 80 ms sous 100 ms de fondu, 0,30 sur 30 ms, et 0,34 sur
    25 ms au réglage par défaut ; il vaut désormais une marche du fondu.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 331 fichiers, 18 660 cas passés
    et 76 sautés ; quinze cas tombent, et tombent aussi sur `master` dans le même conteneur. Dans l'application, les
    empreintes de « Réinsérer une zone » et d'« Extraire une zone » n'ont pas bougé.
