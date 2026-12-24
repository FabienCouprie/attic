### Fixed

- **FERMER ATTIC PENDANT QUE LA SÉANCE SE RELIT N'ÉCRASE PLUS LE PROJET.** Relevé par la seconde revue du 2026-12-24,
  demandée par Fabien (« refait une passe revue qualité »). Au lancement, le fichier courant est déjà celui de la séance, et
  le canevas reste vide tant que ses sons ne sont pas relus, un par un : plusieurs secondes quand ils sont lourds. Fermer à
  ce moment, faire Ctrl+S, ou attendre le battement de la sauvegarde automatique écrivait ce canevas vide dans le projet, qui
  était perdu. Vu dans l'application construite, sur le fichier relu après la fermeture.
  - **Ce qui change.** Une séance qui se relit compte comme un projet qui s'ouvre : rien ne s'écrit du canevas avant qu'elle
    n'y soit (`src/ui/hooks/useEnCours.ts`, `src/ui/fichier-tenu.ts`). L'en-cours reste intact, et le lancement suivant la
    reprend.

- **UN PROJET OUVERT PENDANT CETTE RELECTURE RESTE OUVERT.** Même revue. La séance, enfin relue, se posait par-dessus, et la
  sauvegarde automatique l'écrivait dans le fichier du projet ouvert.
  - **Ce qui change.** Le dernier projet demandé l'emporte, et s'enregistre sans attendre que la séance ait fini. Si celle-ci
    porte ce que son fichier n'a pas, l'ouverture le dit et demande d'abord ; fermer cette seule fenêtre aussi
    (`src/ui/ouvrir-par-dessus.ts`).

- **LE DERNIER PROJET OUVERT L'EMPORTE, ET NON LE DERNIER LU.** Même revue. Deux projets ouverts coup sur coup laissaient à
  l'écran le plus long à lire.

- **CTRL+Z NE REND PLUS UN GRAPHE SOUS LE FICHIER D'UN AUTRE.** Même revue. Un geste fait pendant qu'un projet s'ouvrait
  gardait un pas sans son fichier : Ctrl+Z, ensuite, rendait l'ancien graphe sous le projet ouvert, où la sauvegarde
  automatique l'écrivait.
  - **Ce qui change.** Aucun pas ne se prend ni ne se défait tant qu'un graphe en remplace un autre
    (`src/ui/hooks/useHistorique.ts`). L'ouverture garde le sien, qui porte le fichier (D58-A).

- **UNE FENÊTRE NE REPREND PLUS UN FICHIER SANS SON GRAPHE.** Même revue. Une page tombée dans la seconde et demie qui suit une
  ouverture pouvait revenir sur un canevas vide rattaché au projet, avec la même suite (`src/ui/fenetre.ts`).
  - **Rien ne dépend du système** pour ces cinq corrections : elles tiennent à l'ordre des réponses, le même partout.
  - **Gardes** : `src/ui/hooks/reprise-en-route.test.ts`, 20 cas, un cas de plus dans `src/ui/fenetre.test.ts`, et deux dans
    l'application construite, `tests-e2e/seance-qui-se-relit.spec.ts`, tous rouges sur le code d'avant là où il avait tort.
    Dix-neuf fautes plantées une à une, chacune vue rouge.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète sous Linux, 1 338 fichiers, 18 740 cas passés et
    76 sautés ; quinze cas tombent, et tombent aussi sur `master` dans le même conteneur. Dans l'application construite, sous
    Linux : fermée pendant la relecture, le projet reste entier et se rouvre ; il était vidé sur le code d'avant.
