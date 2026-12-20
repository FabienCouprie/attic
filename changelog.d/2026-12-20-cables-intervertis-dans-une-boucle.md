### Fixed

- **DEUX CÂBLES INTERVERTIS DANS UNE BOUCLE LA FONT REFAIRE.** Un composant qui met ses entrées bout à bout,
  « Réunir des voix » par exemple, les lit dans l'ordre des câbles. Placé dans une boucle de graphe et
  recâblé dans l'autre ordre, il rendait encore l'ancien résultat : la boucle se croyait inchangée et se
  sautait.
  - **Mesuré dans l'application**, sur deux tours et deux voix : après l'interversion, le lancement ne
    refaisait aucun composant et rendait les notes 62, 73, 73, 84 ; il refait la boucle et rend 84, 73, 73,
    62, comme ce câblage lancé de zéro.
  - **Une boucle inchangée se saute toujours**, et des câbles posés dans un autre ordre sur des entrées
    différentes ne la font pas refaire.
  - **Un projet `.attic` déjà enregistré** rend ses boucles sans les recalculer, sauf dans deux cas : un
    composant de la boucle reçoit plusieurs câbles sur une même entrée, ou la boucle en contient une autre.
    Elle reste alors en attente à l'ouverture, et le premier lancement la recalcule, une fois.
  - **Gardes** : `src/plugins/cables-intervertis-dans-une-boucle.test.ts`, `src/core/saut-de-boucle.test.ts`
    et `tests-e2e/recablage-dans-application.spec.ts`. Correction défaite, ils rougissent.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 625 s, 1 236 fichiers et
    17 353 cas, dont un fichier relancé seul, deux pièces d'un modèle hors de git manquant à l'arbre.
