### Fixed

- **LES COMPOSANTS QUI JOUENT UNE SÉQUENCE NE FIGENT PLUS L'APPLICATION PENDANT LEUR RENDU.** Demande de Fabien du
  2026-12-20 (« Les trois lots »), à la suite du « Lecteur MIDI ». Le rendu au SoundFont ou en FM tenait le fil de la
  page d'un bout à l'autre : aucune image, aucun clic, « Arrêter » sans effet. Il rend maintenant la main toutes les
  quarante millisecondes, le nœud dit son avancement (« Rendu audio 17 % ») et « Arrêter » arrête aussi le calcul.
  - **Qui en profite** : « Vitesse MIDI », « Point d'écoute séquence », « Générateur musical », « Générateur
    d'accords », « Preset SoundFont », la trentaine d'autres composants qui jouent une séquence, et le port « Audio »
    que trente-cinq composants à séquence reçoivent.
  - **La salle du « Point d'écoute MIDI »** se calcule hors du fil de la page, par l'ouvrier qui sert déjà la réverbe
    à réseau de retards.
  - **Mesuré dans Electron**, plus long gel de la fenêtre avant et après, sur 44 cas. « Vitesse MIDI » au SoundFont
    FluidR3 : 24,4 s puis 0,28 s pour 5 531 notes, 5,0 s puis 0,09 s pour 2 172, 1,1 s puis 0,08 s pour 167 ; en FM,
    9,4 s puis 0,27 s pour 5 531 notes. « Point d'écoute séquence » : 24,8 s puis 0,26 s. « Écho de notes » : 18,8 s
    puis 0,10 s. « Générateur musical », deux minutes : 7,9 s puis 0,09 s. Salle ouverte : 1,0 s puis 0,12 s pour
    2 min 17, 2,0 s puis 0,34 s pour 3 min 56. « Arrêter », demandé après douze secondes, répond en 0,18 s.
  - **Le son est identique au bit près** sur ces 44 cas.
  - **Ce que cela coûte** : sur les cas de plus de cinq secondes, le lancement entier dure jusqu'à 16 % de plus, soit
    38,8 s au lieu de 35,2 s pour « Vitesse MIDI » sur 5 531 notes.
  - **Ce qui reste** : par le port « Audio », un gel de 0,9 s subsiste sur la pièce de 3 min 56, une fois le rendu
    fini. Il y était avant, à la même place ; sa cause n'est pas cherchée.
  - **L'oubli ne se compile plus** : `rendreSequence` et les fonctions qui l'appellent exigent leurs options de rendu
    coopératif, sans valeur par défaut.
  - **Garde** : `src/plugins/sequences-rendent-la-main.test.ts`, qui arrête 45 composants ou modes au premier
    avancement, `src/audio/midi-sequence-souffle.test.ts` et `src/audio/reverbe-de-bus.test.ts`, qui comparent le
    rendu coupé à celui d'un seul tenant. Dix-sept morceaux de la correction, défaits un à un, font chacun tomber un
    essai au moins.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète en 593 s, 1 273 fichiers et 17 743 cas
    verts. Un seul rouge, `electron/chemin-de-modele.test.ts`, qui copie un modèle Whisper de `public/oonx/`, absent
    de l'arbre de travail parce que git l'ignore.
