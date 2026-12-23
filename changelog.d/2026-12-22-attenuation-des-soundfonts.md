### Changed

- **LE SOUNDFONT JOUE 4,5 dB PLUS BAS, ET LES SYNTHÉS DU COMPOSITEUR S'Y ACCORDENT.** Décision de Fabien du 2026-12-23
  (« Baisser le SoundFont »), suite de la correction de l'atténuation (voir « Fixed ») : jouée à quarante pour cent, elle
  laissait les synthés du compositeur, accordés sur l'ancien niveau, de 3 à 8 dB sous le SoundFont, et leur volume, borné
  à 100, ne pouvait pas tous les y ramener.
  - **Ce qui change.** Le rendu multipliait toute voix par 0,8 ; il la multiplie par `GAIN_GENERAL_SF2`
    (`src/audio/midi-soundfont.ts`), 4,5 dB au-dessous. Ce n'est pas une norme, un synthétiseur choisit son gain ; c'est
    aussi, à 0,0 dB près sur l'écart médian de 119 instruments de FluidR3, celui de FluidSynth réglé à 0,4.
  - **Les synthés sont dosés de nouveau** (`communs.json`) : `dosageSynthe` passe de 0,5, −5, −2,5, −5,5, −9 et −1,5 dB à 2,
    −6,5, −2, −4, −11 et 2 pour la mélodie, le contrechant, les accords, l'arpège, la nappe et la basse ; le « Volume » du
    808 de 96 à 62, celui du 909 de 100 à 67. Chaque voix revient à moins d'un décibel de la même voix au SoundFont.
  - **La saturation recule.** Huit notes ensemble à la vélocité 100 dépassaient la pleine échelle sur 3 instruments de
    FluidR3 sur 119 et 80 de Timbres of Heaven sur 120 ; c'est 0 et 16.
  - **Un preset qu'Attic a écrit y perd aussi 4,5 dB quand Attic le joue**, comme tout SoundFont. Le fichier ne change pas,
    ni le niveau qu'un autre lecteur lui donne. Un graphe déjà enregistré garde les volumes de ses synthés.
  - **Gardes** : `src/audio/soundfont-gain-general.test.ts`, deux cas, rouges de 4,50 dB sur le code d'avant ;
    `compositeur-synthes-niveau.test.ts` et `batterie-prereglages.test.ts`, qui ne tournent que là où FluidR3 est présent,
    sont verts.

### Fixed

- **L'ATTÉNUATION ÉCRITE DANS UN SOUNDFONT SE JOUE À QUARANTE POUR CENT, COMME DANS FLUIDSYNTH.** Relevé le 2026-12-22. Le
  rendu appliquait en entier le générateur 48 des zones d'instrument et de preset. Le matériel E-mu, sur lequel les
  banques se règlent, n'en applique que quarante pour cent, et FluidSynth le suit (`EMU_ATTENUATION_FACTOR`). Deux
  instruments d'une même banque se trouvaient déséquilibrés de quinze décibels.
  - **La règle, mesurée sur FluidSynth 2.6.3** par un fichier d'essai de vingt-deux cas : l'instrument et le preset
    s'additionnent avec leur signe et sans bornage, 2 000 centibels écrits en jouant 800 ; la part s'y applique ; la
    vélocité, CC 7 et CC 11 s'ajoutent ensuite, en entier ; la somme est bornée de 0 à 1 440 en dernier.
  - **Ce qui change.** `zonesDeLInstrument` (`src/audio/soundfont.ts`) multiplie la somme par `PART_D_ATTENUATION`. La
    structure lue du fichier garde les valeurs écrites, et les fusions de fichiers `.sf2` n'en changent pas d'un octet.
  - **Mesuré contre FluidSynth**, la même note sur 119 instruments de FluidR3 : l'écart de niveau suivait l'atténuation
    écrite, pente −0,60 dB par dB, corrélation −0,90 ; la pente est de −0,02, corrélation −0,08. Les vingt-cinq frappes du
    kit Standard s'écartaient de 12,8 dB entre elles ; elles tiennent en 0,2.
  - **CE QUE LES DEUX CHANGEMENTS FONT À L'OREILLE.** Un instrument monte de six dixièmes de l'atténuation qu'il écrit,
    puis descend de 4,5 dB : le piano de FluidR3, qui écrit 14 dB, sort 3,9 dB plus fort ; un son sans atténuation, 4,5 dB
    plus bas ; un son à atténuation négative baisse davantage. Un morceau déjà mixé est à réécouter.
  - **Rien ne dépend du système** : le calcul est le même sous Windows et sous Linux.
  - **Les exemples livrés** : quinze des vingt-neuf de la base changent, aucun de longueur. Treize par trente de leurs
    quatre-vingt-seize aperçus, de −4,5 à +3,9 dB ; `composer-un-tango` et `un-tango-a-deux-sons-compose` par le morceau que
    leur compositeur pose dans une bulle, que la base du son n'écoute pas et que le journal de passe a montré. Leur mélange
    se normalise à −18 LUFS : seul l'équilibre des parties y bouge. Hors base, `audio-vers-midi`, `mon-premier-modele` et
    `une-voix-devient-de-la-musique` passent aussi par le SoundFont, non mesurés.
  - **Gardes** : `src/audio/soundfont-attenuation-fluidsynth.test.ts`, quinze cas tenus aux centibels relevés sur
    FluidSynth, onze rouges sur le code d'avant, les quatre autres témoins ; `soundfont-attenuation.test.ts` et
    `sf2-velocite-rendu.test.ts` portent les valeurs neuves.
  - **Vérifié, les deux changements ensemble** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète de 1 316
    fichiers et 18 136 cas, FluidR3 présent, où sont tombés cinq fichiers qui lisent un `node_modules` que l'arbre de
    travail n'avait pas, et deux attentes périmées, mises à jour puis rejouées vertes ; base du catalogue verte. La base
    rapide change d'une entrée, `preset-soundfont`, de −4,50 dB.
  - **Reste** : l'atténuation, la boucle, le panoramique et l'accord qu'un SoundFont écrit dans la zone globale d'un
    instrument ne sont toujours pas lus.
