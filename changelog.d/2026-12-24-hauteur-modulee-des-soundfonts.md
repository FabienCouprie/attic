### Fixed

- **UN SOUNDFONT FAIT BOUGER LA HAUTEUR DE SES NOTES, COMME DANS FLUIDSYNTH.** Relevé le 2026-12-22 en lisant le suivi du
  clavier. Une zone module sa hauteur par trois générateurs : 5, un premier LFO ; 6, un LFO de vibrato ; 7, l'enveloppe de
  modulation. Aucun n'était lu, ni les retards et les fréquences des deux LFO (21 à 24).
  - **Ce qui jouait à côté de sa note.** Le palier de l'enveloppe étant au plein par défaut, un 7 seul transpose toute la note.
    Dans FluidR3, « 808 Tom » (banque 8, 118) sonnait 1,5 demi-ton trop bas ; « Sine Wave » (8, 80), « Feedback Guitar » (8, 30)
    et « Guitar Feedback » (8, 31), 6 demi-tons trop haut. Dans Timbres of Heaven, « StarShip » (8, 125) sonnait 11 demi-tons
    trop bas.
  - **Ce qui manquait à l'attaque ou en route.** « Synth Drum » (118) perdait sa chute d'une octave en trois dixièmes de
    seconde, « Goblin » (101) les battements rapides, d'un demi-ton, de l'un de ses deux sons. Whistle, Clarinet, Synth Strings et
    d'autres retrouvent un vibrato de 1 à 19 cents.
  - **La règle, mesurée sur FluidSynth 2.6.3** par un fichier d'essai de 116 cas. Les trois parts s'additionnent en cents, chacune
    bornée à 12 000, et la hauteur se recalcule tous les 64 échantillons. Un LFO est un triangle qui part de zéro en montant, sa
    phase comptée depuis l'attaque ; il continue après la touche rendue. L'enveloppe est celle du filtre. Une valeur locale
    remplace la globale, même quand elle vaut zéro ; l'instrument et le preset s'additionnent.
  - **Ce qui change.** `sf2-hauteur.ts` porte la règle ; `analyserSF2` (`src/audio/soundfont.ts`) lit les sept générateurs ;
    `midi-soundfont.ts` les fait jouer par les blocs de la molette (`molette.ts`), les deux se multipliant. Un échantillon sans
    boucle s'arrête là où la hauteur modulée l'amène au bout.
  - **Une zone qui n'écrit ni 5, ni 6, ni 7 rend le même son au bit près** : 1 670 notes de FluidR3 et 3 072 de Timbres of Heaven
    comparées, avant et après, une sur deux avec une molette qui bouge.
  - **Mesuré contre FluidSynth**, sur cinq touches de chaque preset concerné et toutes celles des kits, les couches additionnées par
    le banc. Notes à 0,3 demi-ton ou plus de sa hauteur, jugées sur les trois premiers quarts de seconde : FluidR3, aucune sur 110,
    contre 24 ; Timbres of Heaven, 2 sur 381, contre 82. Les deux qui restent sont le « Synth Drum » de Timbres, en avance d'un bloc
    de 1,45 ms : FluidSynth compte ses enveloppes en blocs entiers.
  - **Vérifié dans l'application**, par « ABC vers MIDI » : le « Synth Drum » de FluidR3 rejoint le son de FluidSynth sur quatre do,
    et le piano, témoin, rend le même fichier avant et après.
  - **CE QUE CELA CHANGE À L'OREILLE.** 22 presets de FluidR3 sur 189 et 63 de Timbres of Heaven sur 366 jouent autrement. Un
    morceau qui s'en sert est à réécouter.
  - **Rien ne dépend du système** : le calcul est le même sous Windows et sous Linux.
  - **Les exemples livrés** : 29 sur 29 fidèles à la base du son et au journal de passe, sans rien réinscrire. Un seul joue une voix
    modulée, « Une valse à la SoundHelix », par sa clarinette (5 cents, après 1,4 s) : 0,9 % de ses points changent, 70 dB sous le son.
    Les 15 qui passent par le SoundFont ont été rejoués sur le master qui porte le panoramique de la PR #852 : 15 sur 15.
  - **Gardes** : `src/audio/soundfont-hauteur-modulee.test.ts`, 100 cas jugés sur le son rendu, bloc par bloc ; 87 rouges sur le
    code d'avant, les 13 autres témoins.
  - **Reste.** Le premier LFO porte aussi le volume (générateur 13) et la coupure du filtre (10) ; ni l'un ni l'autre n'est lu, pas
    plus que la molette de modulation (CC 1) et la pression du canal, qui ajoutent du vibrato à toute voix dans FluidSynth.
  - **Vérifié** : `npx tsc -b` vert ; `npx oxlint` sans erreur ; passe complète en 1 335 s, 1 328 fichiers et 18 428 cas, dans un arbre
    sans `node_modules` : 32 fichiers rouges. La table `DEPENDANCES-AUDIO.md` a été régénérée ; 21 fichiers repassent avec les paquets
    d'`E:\attic`, 4 délais dépassés sous charge repassent seuls ; 6 lisent des paquets ou des modèles absents de cet arbre et n'y passent pas.
