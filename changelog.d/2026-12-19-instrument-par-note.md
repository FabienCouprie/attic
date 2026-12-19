### Fixed

- **UN CANAL MIDI QUI CHANGE D'INSTRUMENT EN COURS DE MORCEAU LES JOUE TOUS.** Décision de Fabien du
  2026-12-19 (« Corriger »). La lecture d'un fichier MIDI ne gardait qu'un instrument par canal, le
  dernier lu, et le rendu au SoundFont jouait tout le canal avec lui : une « Jointure MIDI » d'un piano
  et d'un violon sortait entièrement au violon, et un fichier qui remet ses instruments à zéro à la fin,
  entièrement au piano.
  - **La règle** (`src/audio/midi-programmes.ts`) : chaque note joue le programme et la banque en vigueur
    à son attaque, toutes pistes confondues, dans l'ordre du temps. Il n'y a pas de réglage neuf, et les
    graphes déjà faits suivent la règle.
  - **Les cas limites** :
    - les notes placées avant le premier instrument d'un canal jouent ce premier instrument ;
    - un instrument écrit au même instant qu'une note s'applique à elle ;
    - une banque attend le programme qui la suit, comme le veut la norme MIDI.
  - **Ce qui change de son** : dans 672 des 4 428 fichiers lus du Lakh MIDI Dataset (15 %), des notes
    demandent un autre instrument que celui qui les jouait. Les nœuds concernés sont ceux qui rendent un
    fichier MIDI au SoundFont avec « Instrument » sur « Suivre le MIDI », ainsi que « Sélecteur
    multi-zones MIDI » et « MIDI à l'envers », qui n'ont pas ce réglage. Le canal 10 change aussi de kit
    en cours de morceau, même sous un instrument mélodique imposé.
  - **Ce qui ne change pas** : le rendu FM, un instrument imposé, et un fichier à un seul instrument par
    canal. Relevé entre l'ancien code et le nouveau, au SoundFont FluidR3 : les 52 fichiers de ce genre
    qui ont été rendus sont identiques au bit près, et les 4 428 fichiers lus donnent les mêmes notes,
    aux mêmes instants.
  - **La notice de « MIDI à l'envers »** ne dit plus que sa sortie « Audio » joue un seul instrument par
    canal.
  - **Éprouvé dans l'application**, SoundFont FluidR3 chargé, sur deux vrais fichiers joués par « Lecteur
    MIDI » et « Point d'écoute MIDI » : un quatuor joue ses saxophones, puis ses cuivres, puis ses cordes,
    et un fichier remis à zéro à la fin joue ses sept instruments. Le son a été mesuré, pas écouté.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète en 504 s, 1 200 fichiers et
    16 834 cas verts, 44 ignorés, un rouge (`scripts/arbre-des-dependances.test.ts`, faute de l'exécutable
    d'Electron dans l'arbre de travail) ; seize fautes plantées une à une, toutes vues rouges.
