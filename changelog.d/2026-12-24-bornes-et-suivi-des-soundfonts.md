### Fixed

- **UN SOUNDFONT DÉPLACE SES BOUCLES ET RÈGLE LE SUIVI DU CLAVIER, COMME DANS FLUIDSYNTH.** Relevé le 2026-12-22 en lisant la
  zone globale. Une zone d'instrument peut déplacer la boucle de son échantillon (générateurs 2, 3, 45 et 50), déplacer le
  début et la fin de l'échantillon (0, 1, 4 et 12), et dire combien de cents séparent deux touches (56). Aucun des neuf
  n'était lu : la boucle du fichier tournait à la place de celle de la zone, et chaque touche valait un demi-ton.
  - **Ce qui jouait à côté de sa note.** Les percussions et les bruitages, surtout, règlent ce suivi. Dans l'application,
    « Taiko Drum » (116) de FluidR3 sonnait 6 demi-tons trop bas au do 48, 6 trop haut au do 72 et 12 trop haut au do 84 ;
    il tombe sur la hauteur de FluidSynth aux quatre do.
  - **Ce qui tournait sur la mauvaise boucle.** « Shamisen » (106) de Timbres of Heaven sonnait de 4,2 à 11,5 dB trop fort
    selon la touche ; il tient sa note à moins de 0,3 dB de FluidSynth sur cinq touches, du do 36 au do 84.
  - **La règle, mesurée sur FluidSynth 2.6.3**, par des fichiers d'essai de 77 cas pour les bornes et de 28 pour le suivi. À
    l'instrument, une valeur locale remplace la globale, même quand elle vaut zéro. Au preset, les bornes sont ignorées et le
    suivi s'ajoute. Une boucle fausse dans le fichier est corrigée d'abord, déplacée ensuite, puis ramenée dans l'échantillon.
    Le suivi ne réduit que la distance à la touche d'origine : l'accord de la zone, la correction de l'échantillon et la
    molette jouent en entier.
  - **Ce qui change.** `analyserSF2` (`src/audio/soundfont.ts`) lit les neuf générateurs ; `sf2-boucle.ts` dit où la voix lit
    son échantillon ; `midi-soundfont.ts` y prend son départ et sa boucle. Une zone qui n'écrit aucun des neuf rend le même
    son au bit près : 945 notes de FluidR3 et 1 830 de Timbres of Heaven comparées, avant et après.
  - **Mesuré contre FluidSynth**, sur cinq touches, toutes les couches additionnées par le banc. Notes à 0,3 demi-ton ou plus de
    sa hauteur, dans les presets qui règlent le suivi : FluidR3, 14 sur 95, contre 80 ; Timbres of Heaven, 30 sur 321, contre 271.
    Notes à plus de 3 dB de l'écart médian, dans les presets de Timbres qui déplacent une boucle : aucune sur 190, contre 21. Programmes
    0 à 119, au do 60, à moins de 1 dB de cet écart : FluidR3, 116 sur 119, contre 115 ; Timbres, 114 sur 120, contre 109.
  - **CE QUE CELA CHANGE À L'OREILLE.** 20 presets de FluidR3 sur 189 et 103 de Timbres of Heaven sur 366 jouent autrement. Dans
    FluidR3, ce sont « Ice Rain » (96), une touche du kit « Orchestra », et des percussions et des bruitages, de « Woodblock »
    (115) à « Gun Shot » (127) : leur hauteur bouge beaucoup moins d'une touche à l'autre. Un morceau qui s'en sert est à
    réécouter.
  - **Aucune base d'empreintes n'est réinscrite** : les 29 exemples livrés, leur journal de passe, la base rapide et le catalogue
    n'ont pas d'écart.
  - **Rien ne dépend du système** : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : `src/audio/soundfont-bornes.test.ts`, 43 cas, et `src/audio/soundfont-suivi-clavier.test.ts`, 23 cas, jugés sur
    le son rendu ; 52 rouges sur le code d'avant, les 14 autres témoins.
  - **Reste.** Les modulations de hauteur (générateurs 5, 6 et 7) ne sont pas lues : elles expliquent tous les écarts de hauteur
    qui restent, aucun ne subsistant sur des copies des deux banques où elles valent zéro. « 808 Tom » (banque 8, 118) de
    FluidR3 sonne ainsi 1,5 demi-ton trop bas. Une paire stéréo que sa zone laisse au centre, comme « Melodic Tom » (117), sort
    3 dB plus bas que dans FluidSynth : Attic la répartit à gauche et à droite.
