### Fixed

- **UN MIDI JOUÉ AU SOUNDFONT OU EN FM SUIT SES PÉDALES DE MAINTIEN ET TONALE, COMME DANS FLUIDSYNTH.** Relevé le 2026-12-24 en
  mesurant le suivi des temps sur le corpus ASAP. Le rendu ignorait la pédale de maintien (CC 64) et la pédale tonale (CC 66) :
  chaque note s'éteignait au relâchement de sa touche, et un piano sonnait sec là où le pianiste le laissait résonner. Dans ASAP
  (235 interprétations de concours, leurs 60 premières secondes), 227 pièces jouent de la pédale, elle est enfoncée 46 % du
  temps, et 46,7 % des notes sont relâchées pédale enfoncée.
  - **La règle, lue dans le source de FluidSynth 2.6.4.** Une touche relâchée pendant que la pédale de maintien est enfoncée
    sonne jusqu'à ce qu'elle se relève. La pédale tonale ne tient que les notes dont la touche était enfoncée quand elle s'est
    abaissée ; relevée, elle passe ses notes à la pédale de maintien si celle-ci est enfoncée. Une pédale est enfoncée à 64 et
    au-dessus. Une touche refrappée ne coupe pas la note que la pédale tient : les deux sonnent, comme le fait FluidSynth par
    défaut. La remise à zéro des contrôleurs (CC 121) relève les deux pédales, et une pédale que le fichier ne relève pas se
    relève à sa fin.
  - **Ce qui change.** `analyserMidi` (`src/audio/midi.ts`) rend aussi les changements des CC 64 et 66, et l'instant de la fin
    du fichier ; ses notes restent celles des touches, de sorte que les partitions, les transcriptions, les durées affichées
    et les fichiers écrits ne bougent pas. `midi-pedales.ts`, neuf, dit jusqu'où les pédales tiennent le son de chaque note ;
    `rendreMidiDepuisBytes` (`midi-montage.ts`) l'applique avant de rendre, au SoundFont comme en FM. « Lecteur MIDI »,
    « Sortie MIDI » et « Point d'écoute MIDI » le disent dans leur notice, et tout composant qui rend un MIDI par ce chemin
    l'entend.
  - **CE QUE CELA CHANGE À L'OREILLE**, sur les 30 premières secondes de trois interprétations d'ASAP, au piano de FluidR3 :
    dans l'Impromptu op. 90 n° 3 de Schubert, 211 notes sur 232 sont tenues, la durée moyenne du son d'une note passe de
    0,39 s à 1,28 s, et 12,7 % des trames de 50 ms gagnent 6 dB ou plus. Dans la Ballade n° 1 de Chopin, 51 notes sur 64,
    de 0,61 s à 0,90 s, et les trames à plus de 40 dB sous la plus forte passent de 23,3 % à 19,5 %. Dans la Fugue BWV 846 de
    Bach, 36 notes sur 133, de 0,57 s à 0,65 s, et 1,5 % des trames. Le relâchement propre du piano de FluidR3, 0,4 s,
    faisait déjà sonner chaque note un peu après sa touche : l'écart tient à la résonance qui continue.
  - **Ce que cela coûte** : des voix plus longues à calculer. Le rendu de l'Impromptu passe de 2,4 s à 6,1 s.
  - **Aucune base d'empreintes n'est réinscrite.** Un fichier sans pédale rend les notes lues elles-mêmes, donc le même son au
    bit près. Les MIDI d'essai du banc n'ont aucune pédale, et leur rendu, en FM comme au SoundFont, est identique à celui
    d'avant au bit près. Aucun des 38 exemples livrés n'embarque de fichier MIDI, et leurs générateurs n'écrivent pas de
    pédale : seuls en écrivent les modèles de SkyTNT et de MIDI GenAI, qu'aucun exemple n'emploie, et les composants qui
    transforment un MIDI recopient celle qu'ils reçoivent.
  - **Ce qui ne la suit pas encore** : « FM six opérateurs », « Synthé soustractif » et « Batterie synthétisée », qui rendent
    leur MIDI par leur propre chemin, et « Capture MIDI », qui n'enregistre que les notes d'un clavier.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur, avec les 31 avertissements d'avant ; le test neuf,
    `midi-pedales.test.ts`, tombe sur le code d'avant, 4 cas sur 16, et passe ses 16 cas après. Passe complète dans l'arbre
    de travail, sans `node_modules` propre, en 546 s : 1 328 fichiers et 18 344 cas, 18 268 passés et 55 sautés. Deux
    fichiers tombaient par ce changement, `COMPONENTS.md` et `DEPENDANCES-AUDIO.md` à régénérer pour les trois notices et
    le module neuf, classé pur ; régénérés, leurs gardes passent. Dix-neuf autres, qui n'atteignent pas leurs paquets
    depuis l'arbre, passent rejoués avec ceux du dépôt principal, 281 cas ; huit restent, qui lisent un `node_modules` ou
    des modèles absents de l'arbre et ne touchent pas au MIDI. Reporté ensuite sur master après la PR #852, qui change le partage gauche-droite des mêmes rendus et touche
    les mêmes notices : `npx tsc -b` vert, et la passe ciblée du MIDI, du SoundFont, de la FM, des trois synthés et des
    gardes de la documentation, 90 fichiers et 1 018 cas, verte. Non vérifié dans l'application, ni à l'oreille : les rendus
    ont été faits et mesurés par le chemin de Node, au SoundFont de FluidR3.
  - **Rien ne dépend du système** : le calcul est le même sous Windows et sous Linux.
