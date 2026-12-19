### Added

- **UNE BOUCLE DE GRAPHE PORTE AUSSI UN FICHIER MIDI.** Demande de Fabien du 2026-12-19 : « Les trois
  types doivent bénéficier des mêmes boucles. » Premier lot d'un plan qui en compte cinq, quatre
  composants (566 → 570) :
  - **« Début de boucle MIDI »** rejoue la chaîne qui le suit autant de fois que « Tours » le demande,
    chaque tour partant du résultat du précédent ;
  - **« Fin de boucle MIDI A »** met les tours bout à bout. Chaque tour garde son tempo et ses canaux,
    et ce qu'il a réglé (instrument, volume, pédale, pitch bend) ne passe pas au suivant. « Fin de
    tour » le termine à la fin du fichier ou à la barre de mesure, « Silence » ajoute un repos ;
  - **« Fin de boucle MIDI B »** ne garde que le dernier tour ;
  - **« Fin de boucle MIDI C »** les empile, un canal par tour et la batterie au canal 10.
  - Les trois fins referment aussi « Début de boucle sur un plan ».
- **DES BOUCLES DE TYPES DIFFÉRENTS S'EMBOÎTENT**, un son autour d'un MIDI, un MIDI autour d'un son, un
  plan autour des deux. Le dépliage apparie chaque fin à un début de son type
  (`src/core/boucle-emboitement.ts`). Un début dont la fin est d'un autre type est refusé, et les deux
  nœuds le disent, là où le deuxième tour aurait reçu un son sur une entrée MIDI.
  - **Gardes** : `src/core/boucle-emboitement.test.ts`, `src/plugins/boucles-imbriquees.test.ts` sur
    les vrais composants, `src/audio/boucle-midi-assemblage.test.ts` pour les tours réunis, et
    `tests-e2e/boucles-imbriquees-dans-application.spec.ts` dans l'application.
