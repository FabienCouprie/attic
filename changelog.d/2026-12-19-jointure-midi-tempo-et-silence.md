### Fixed

- **« JOINTURE MIDI » ET « BOUCLE MIDI » GARDENT LE TEMPO ET LE SILENCE DE FIN DE CHAQUE MORCEAU.** Décision de
  Fabien du 2026-12-19 : « Corriger pour tous », instrument et volume compris. La suite se jouait au tempo où le
  premier morceau finissait, et partait à sa dernière note.
  - **Le tempo.** Un fichier à 60 placé après un fichier à 120 rendait des noires de 0,5 s au lieu de 1 s, et
    l'inverse dans l'autre sens. Un fichier qui passe de 120 à 60, bouclé deux fois, repartait à 60.
  - **Le silence de fin.** Après un fichier à 120 qui finit par deux temps de silence, la suite partait à 1 s au
    lieu de 2 s.
  - **Le chevauchement et le fondu** se comptaient au premier tempo du fichier : sur un fichier de 1,5 s qui passe de
    120 à 60, une seconde de chevauchement faisait partir le second à 0 s au lieu de 0,5 s. Ils se comptent
    maintenant en secondes depuis la fin du premier, silence compris, et les deux morceaux gardent leurs instants
    pendant qu'ils sonnent ensemble, même à des tempos différents.
  - **L'instrument, le volume, le pitch bend et les autres contrôleurs** reviennent à leur départ entre deux
    morceaux, sur les canaux où le second joue. Un second fichier sans instrument prenait celui du premier ; un
    fichier bouclé qui finissait à un volume de 5 y restait pendant tout le second tour. Un canal où le second ne
    joue pas garde les réglages du premier.
  - **Une même hauteur rejouée pendant un chevauchement** tient toute sa durée : la fin de la première note
    coupait la seconde, qui durait 0,5 s au lieu de 1 s.
  - **Un fichier illisible est nommé par son entrée**, dans la langue de l'interface. Un fichier qui compte son
    temps en images SMPTE est refusé de même ; il se joignait avec des instants faux.
  - **Ce qui change dans les graphes enregistrés** : ceux qui joignent des tempos différents, qui bouclent un
    fichier changeant de tempo, d'instrument ou de volume, ou dont un fichier finit par un silence.
    `exemples/gammes-au-clavier.json`, le seul exemple qui emploie ces composants, garde ses 39 notes, leurs
    instants et leurs instruments.
  - **Le calcul** est dans `src/audio/midi-jointure.ts`, sur l'assemblage des boucles de graphe MIDI, qui ne savait
    pas faire chevaucher deux morceaux. `evenementsAbsolus`, sans appelant, quitte `src/audio/midi-ecriture.ts`.
  - **Gardes** : `src/audio/midi-jointure.test.ts`, et deux cas de `src/plugins/effets-midi.test.ts`. Seize
    corrections ont été défaites une à une, et chacune a fait rougir au moins un cas. Un cas de
    `src/audio/midi.test.ts` exigeait deux notes de même hauteur qui se recouvrent ; il tient maintenant leur durée.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 17 372 cas verts,
    aucun rouge. Dans l'application, une gamme de 4 s à 120 puis une de 8 s à 60 rendent 12,00 s bout à bout,
    11,00 s avec une seconde de chevauchement, et le tout bouclé deux fois avec 500 ms de fondu 23,50 s.
