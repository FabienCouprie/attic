### Added

- **UNE BOUCLE DE GRAPHE PORTE AUSSI UNE SÉQUENCE.** Demande de Fabien du 2026-12-19 : « Les trois
  types doivent bénéficier des mêmes boucles. » Deuxième lot, cinq composants (570 → 575) :
  - **« Début de boucle de séquences »** rejoue la chaîne qui le suit autant de fois que « Tours » le
    demande, chaque tour partant du résultat du précédent. Les hauteurs ne sont pas arrondies d'un
    tour à l'autre : un quart de ton s'accumule juste ;
  - **« Fin de boucle de séquences A »** met les tours bout à bout. Les voix continuent d'un tour au
    suivant, ou chaque tour reçoit les siennes sous « Une voix par tour ». L'écriture rythmique suit
    quand les tours se touchent et gardent le même tempo ; sinon elle s'efface ;
  - **« Fin de boucle de séquences B »** ne garde que le dernier tour ;
  - **« Fin de boucle de séquences C »** les empile, chaque tour sous ses propres voix ;
  - **« Boucle de séquence »** répète une séquence à l'identique, de 1 à 32 fois.
  - Les trois fins referment aussi « Début de boucle sur un plan ». Une boucle de séquences s'emboîte
    avec une boucle de son, de MIDI ou de plan, et se place dans une boucle par voix.

### Changed

- **LE PLACEMENT BOUT À BOUT DE « JOINTURE DE SÉQUENCES » EST PARTAGÉ** avec les boucles, dans
  `src/audio/boucle-sequence-assemblage.ts`. Ce qu'elle rend ne change pas.
- **UN DÉBUT DE BOUCLE NE REÇOIT PAS LA SORTIE « AUDIO »** ajoutée aux composants à séquence : le
  dépliage le retire du graphe, et le nœud branché sur cette sortie aurait reçu une séquence sur une
  entrée de son (`src/plugins/sortie-audio.ts`).
  - **Gardes** : `src/audio/boucle-sequence-assemblage.test.ts`, `src/plugins/boucle-graphe-sequence.test.ts`,
    `src/plugins/boucles-imbriquees.test.ts` pour les types mêlés, et
    `tests-e2e/boucles-imbriquees-dans-application.spec.ts` dans l'application.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 16 946 cas verts et
    deux rouges, corrigés depuis et rejoués ; vingt-quatre essais de boucles verts dans l'application.
- **LA DETTE DES EMPREINTES PASSE DE 24 À 28.** Les trois fins et « Boucle de séquence » rendent un son
  que le banc ne prend pas encore, comme les vingt-quatre autres séquences : il ne branche pas leur
  sortie « Audio ». Mesurées reproductibles une fois branchée.
