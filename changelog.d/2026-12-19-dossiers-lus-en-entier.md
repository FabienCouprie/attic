### Fixed

- **CINQ AUTRES LECTURES DE DOSSIER MANQUAIENT DES FICHIERS.** Même cause que pour les boucles de
  collection : sans extension demandée, le pont ne rend que l'audio courant et le MIDI. Chaque lecture
  nomme maintenant les siennes :
  - **« Lire un corpus »** sur un dossier ne voyait aucune partition MusicXML ni aucun relevé
    `.notes.tsv`, seulement les fichiers MIDI ;
  - **« Conversion WAV→MP3 »** ne voyait pas les `.wave` ;
  - **« Carte sonore »** et **« Classification de pistes »** ne voyaient ni les `.wave` ni les `.webm` ;
  - **la recherche d'un `.sf2` dans le dossier de travail**, qui ne joue que si aucun SoundFont n'a été
    choisi et que celui d'Attic manque, ne trouvait jamais rien.
  - **Gardes** : `src/plugins/dossiers-lus-en-entier.test.ts`, sur un vrai dossier et le vrai listage du
    processus principal ; `src/plugins/soundfontGlobal.test.ts`.
  - **Vérifié** : les cinq essais rouges avant, verts après ; les cinq lectures menées dans Electron sur de
    vrais dossiers : deux pièces lues d'un relevé et d'une partition, quatre fichiers convertis sur quatre,
    quatre points sur la carte, quatre pistes classées, une banque de cinq programmes chargée.
