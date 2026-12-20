### Fixed

- **LE STOCKAGE OÙ ATTIC GARDE LA SÉANCE A DÉSORMAIS SA COPIE, ET ELLE REVIENT S'IL SE PERD.** Le projet en
  cours, les méta-composants, les nœuds installés et les réglages n'étaient que dans la base que Chromium tient
  pour la page.
  - **Mesuré dans Electron avant**, sur un profil jetable. Le fichier de la base refusé à l'écriture pendant
    45 s, Chromium la recréait vide et n'y écrivait plus : la page montrait tout jusqu'au bout, et la relance
    n'avait plus une clé. L'un de ses deux fichiers de repère à zéro, comme après une coupure de courant : tout
    perdu au lancement. Dans les deux cas, rien ne le disait.
  - **Après**, dans les mêmes cas : la relance rend le projet, les méta-composants et les réglages, avec le
    dernier geste. Une boîte le dit et donne l'heure de la copie ; le journal aussi.
  - **La copie** est le fichier `attic-stockage.json` du profil. Elle prend ce qui a changé toutes les cinq
    secondes, et en partant ; Attic tuée d'un coup, il peut y manquer ces cinq secondes. Rien ne s'écrit sans
    geste. Relever et sérialiser 2,9 millions de caractères prend 6 ms à la page.
  - **Elle ne sert qu'à un stockage perdu.** Un projet fermé sans l'enregistrer ne revient pas par elle.
  - **Une copie abîmée** est gardée sous `attic-stockage-illisible.json`, et le journal le dit.
  - **Gardes** : `electron/copie-du-stockage.test.ts`, `src/ui/copie-du-stockage.test.ts`,
    `tests-e2e/copie-du-stockage-dans-application.spec.ts`.
