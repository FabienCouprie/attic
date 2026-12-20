### Changed

- **UN MODÈLE ONNX NE RESTE PLUS EN MÉMOIRE JUSQU'À LA FERMETURE D'ATTIC.** Décision de Fabien du 2026-12-20
  (D76 : « entre deux runs, le modèle reste en mémoire »). Demucs, Stable Audio 3, Audiobox Aesthetics, SDXS,
  text2midi, SkyTNT et midigenai se ferment après deux minutes sans calcul, et le calcul suivant rouvre le modèle.
  - **Mesuré dans Electron, les sept modèles ouverts ensemble** : deux minutes après leur dernier calcul, ils
    tenaient toujours 9,1 Go de mémoire vive et 4,4 Go de carte graphique ; ils n'en tiennent plus rien.
  - **Le prix** : le calcul suivant rouvre le modèle, ce qui prend 1 à 3 s pour Audiobox Aesthetics et les trois
    compositeurs MIDI, 3 à 7 s pour SDXS, Demucs et Stable Audio 3 (musique), 10 à 14 s pour Stable Audio 3
    (bruitage).
  - **Ce qui ne se ferme pas** : un moteur qui calcule, qu'une demande attend, ou qui tient une composition en
    cours dans l'une des fenêtres. Vingt passes d'une boucle n'ouvrent le modèle qu'une fois.
  - **Le journal le dit** par une ligne d'information, et n'en fait pas une chute.
  - Les notices de « Composer un MIDI », « Bruitage IA » et « Texte → image » le disent.

### Fixed

- **« ARRÊTER » REND AUSSI LA MÉMOIRE DES COMPOSITEURS MIDI.** Décision de Fabien du 2026-12-20 (D75 :
  « "Arrêter" ferme le moteur et rend sa mémoire, sauf pour les deux compositeurs MIDI »). text2midi, SkyTNT et
  midigenai finissaient leur pas et gardaient leur modèle ouvert.
  - **Le pas en cours est coupé et le processus se ferme.** Mesuré dans Electron : après l'arrêt, text2midi tenait
    0,7 Go de mémoire vive et 1 Go de carte graphique, SkyTNT 1 Go, midigenai 0,2 Go ; ils n'en tiennent plus rien.
    Dans l'application, onze arrêts sur onze ont fermé le processus, en un quart de seconde au plus.
  - **Entre deux pas aussi**, quand aucune demande n'est là pour être arrêtée : le moteur se ferme pour la fenêtre
    qui s'en est servie la dernière.
  - **Une composition en cours dans une autre fenêtre n'est pas coupée** : le moteur reste ouvert pour elle, et se
    ferme quand elle a fini, par « Arrêter » ou après deux minutes.
  - **Gardes** : `electron/moteurs-a-part.test.ts` tient les deux décisions pour chaque moteur concerné.
  - **Vérifié** : `npx tsc -b` et `npx oxlint` sans erreur ; passe complète de 17 682 cas verts, aucun rouge.
