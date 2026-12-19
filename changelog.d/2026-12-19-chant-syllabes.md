### Fixed

- **« CHANTER UNE MÉLODIE » S'ARRÊTAIT SUR UNE SÉQUENCE QUI A PLUS DE NOTES QUE DE MOTS ET DES
  SILENCES.** Relevé par Fabien le 2026-12-19 sur `Unrecognized phoneme "+"`, sans qu'aucun `+` ne
  soit dans ses paroles. Le composant donnait un mot entier à chaque note et posait `+` sur toutes
  celles qui restaient ; OpenUtau ne rattache `+` au mot d'avant que si la note touche la précédente,
  et un silence d'un seul tic suffit à l'en empêcher. Une séquence tirée d'un fichier MIDI a presque
  toujours de ces silences.
  - **Ce qui change.** Quand il y a moins de paroles que de notes, chaque syllabe reçoit sa note,
    dans l'ordre des mots. Les syllabes se comptent dans les phonèmes qu'OpenUtau rend de chaque mot
    (`electron/openutau-syllabes.cjs`). Un mot qu'un silence coupe reprend à la syllabe suivante, ou
    sur la même voyelle ; les notes qui restent après la dernière syllabe tiennent la dernière
    voyelle, et le message en donne le nombre.
  - **Ce qui sonne autrement.** Un chant où les paroles étaient moins nombreuses que les notes
    répartit désormais ses syllabes, là où il chantait un mot par note puis tenait la fin. Un chant
    où chaque note a sa parole ne bouge pas : même empreinte du fichier WAV avant et après.
  - **Ce que dit le message.** Un reproche qu'OpenUtau répète à chaque note se lit une seule fois, un
    journal trop long est coupé au début d'une ligne, et des paroles qui commencent par `+` sont
    refusées en le disant.
  - **Le prix.** De 1,2 à 3,9 s de plus par rendu, sur trois mesures d'une phrase de onze notes, et
    rien quand chaque note a sa parole.
  - **Éprouvé dans l'application** : ABC → MIDI → séquence → chant, « Au clair de la lune mon ami
    Pierrot » sur onze notes, puis un seul mot sur onze notes, et les deux refus.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète en
    523 s, 1 192 fichiers et 16 722 cas verts, 49 ignorés ; dix-huit fautes plantées une à une dans
    le module, le pont, la partition et le composant, toutes vues rouges.
