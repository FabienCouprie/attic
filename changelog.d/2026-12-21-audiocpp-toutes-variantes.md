### Fixed

- **AUDIO.CPP CALCULE SUR TOUS LES PROCESSEURS, ET UN MOTEUR QUI BUTE SUR UNE INSTRUCTION LE DIT.**
  Défaut relevé le 2026-12-21 pendant un essai d'écoute, corrigé sur l'ordre de Fabien (« Compiler
  nous-mêmes »). Sous Windows, l'`audiocpp_cli.exe` livré était l'archive de l'amont, compilée pour le
  processeur de sa machine de construction : il employait l'AVX-512 et mourait sur l'i7-10875H
  (0xC000001D) dès qu'il calculait sur le processeur. « Processeur » échouait donc pour les onze
  composants servis par audio.cpp, et « Automatique » aussi sur une machine sans carte Vulkan. Le
  nœud affichait la fin de la liste des cartes graphiques, sans un mot du processeur.
  - **Audio.cpp se compile désormais sous Windows**, à la même version épinglée et avec toutes les
    variantes de processeur, comme sous Linux : `ggml` charge au lancement la variante que le
    processeur accepte. La recette est dans `scripts/outils-manifest.json` et `bin/audiocpp/README.md`.
    Le paquet passe de 86,4 à 94,6 Mo installés. L'asset neuf,
    `audiocpp-v0.9.2-drama3-base-small-win32-x64-vulkan-variantes.zip` (32,1 Mo), est publié sur la
    release `assets` : retéléchargé, son empreinte correspond, et le binaire déplié transcrit juste.
  - **Un moteur mort d'une instruction absente le dit**, pour tous ceux que lance `lancerTravail` :
    « audiocpp_cli.exe s'est arrêté : il demande une instruction que ce processeur n'a pas. », dans la
    langue de l'interface, à la place de la fin de sa sortie, qui part au journal d'Attic. Windows le
    signale par le code 0xC000001D, Linux par le signal `SIGILL` (code `null`) : les deux sont lus.
  - **La notice du réglage « Calcul »** ne dit plus que « Processeur » tourne partout, ce qui restait
    faux pour ACE-Step : il se passe de carte graphique, et tourne bien plus lentement.
  - **Au processeur, sur l'i7-10875H**, mesuré en alternance avec le paquet `cpu-portable` de l'amont
    sous la même charge, deux tours : qwen3-asr va 3 à 6 fois plus vite, parakeet 6 à 11 fois,
    muscriptor 17 à 19 fois ; la séparation des locuteurs, un tour sur une machine libre, 7 fois.
    Apollo restaure 2 s de son en 5,5 s, là où le portable n'avait pas fini en une minute. Sur l'Intel UHD, le texte rendu est le même. Sur la RTX 2060, le calcul aboutit,
    et le binaire compilé ne va pas moins vite que l'ancien, mesurés en alternance.
  - **Gardes** : `electron/instruction-absente.test.ts`, cinq cas, dont un qui fait mourir un vrai
    processus de la façon du système ; rouge sans la correction. Le même rendu a été joué sous Linux
    (Ubuntu de WSL, Node 22, `SIGILL`), en français et en anglais.
  - **Vérifié** : `npx tsc -b` à 0 ; `npx oxlint` sans erreur ; passe vitest complète en 605 s,
    1 292 fichiers et 18 233 cas verts. Dans l'application, code de cette branche et profil jetable :
    « Transcrire » réglé sur « Processeur » rend ses 15 mots en 7 s, « Automatique » sans carte
    visible aussi, et l'ancien binaire fait afficher la phrase au nœud, dans les deux langues. Non
    éprouvés : l'exécutable empaqueté, un processeur sans AVX2, `npm run outils:construire audiocpp`
    de bout en bout (sa configuration et sa compilation ont été lancées à la main avec les mêmes
    options, ses copies par le même chemin que le script), et le paquet Linux, inchangé.
