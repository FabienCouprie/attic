### Fixed

- **LA ZONE GLOBALE D'UN SOUNDFONT EST LUE EN ENTIER, ET UNE ZONE LOCALE LA REMPLACE, COMME DANS FLUIDSYNTH.** Relevé le
  2026-12-22 en alignant l'atténuation des zones sur FluidSynth. La première zone d'un instrument, quand elle ne nomme
  aucun échantillon, donne ses réglages à toutes les autres ; le lecteur n'en gardait que les enveloppes, le filtre et la
  classe exclusive. Son atténuation, sa boucle, sa touche d'origine, son panoramique et son accord étaient jetés. Dans un
  preset, à l'inverse, l'atténuation, le panoramique et l'accord de la zone globale s'ajoutaient à ceux de la zone locale.
  - **La règle, mesurée sur FluidSynth 2.6.3** par un fichier d'essai de quarante-trois cas : à l'instrument comme au
    preset, une valeur locale remplace la globale, même quand elle vaut zéro ; la touche d'origine −1 rend celle de
    l'échantillon ; seule la première zone d'un preset peut être globale ; l'instrument et le preset s'additionnent
    ensuite. Attic s'en écartait sur vingt des trente-sept premiers cas ; il ne s'en écarte plus que sur deux des
    quarante-trois, par la courbe du panoramique, qui n'est pas touchée ici.
  - **Ce qui change.** `analyserSF2` (`src/audio/soundfont.ts`) lit l'atténuation, le panoramique et l'accord par la
    famille commune de `sf2-generateurs.ts`, celle de l'enveloppe et du filtre, où la valeur locale remplace déjà la
    globale. La boucle et la touche d'origine, que seul un instrument écrit, suivent la même règle.
  - **Ce qui jouait à côté de sa note.** Dans FluidR3, « DrawbarOrgan » (16) sonnait deux octaves trop haut, « Synth
    Strings 2 » (51) deux octaves trop bas, « Piccolo » (72) une octave trop haut. Les trois tombent sur la hauteur de
    FluidSynth.
  - **Ce qui se taisait.** Dans Timbres of Heaven, « Don's Clavinet » (7), « Muted Elec. Guitar » (28), « Bass & Lead »
    (87), « Whistle » (78) et d'autres s'arrêtaient après l'attaque, leur boucle étant écrite dans la zone globale. Ils
    tiennent leur note.
  - **Mesuré contre FluidSynth**, la même note, toutes les couches additionnées par le banc, l'atténuation déjà à 40 % et le
    gain général pas encore baissé de 4,5 dB : à moins de 1 dB de l'écart médian, alors de 4,5 dB, 115 sons de FluidR3
    sur 119, contre 99 ; 109 de Timbres of Heaven sur 120, contre 78. « Fifth
    Sawtooth Wave » (86) passe de 14,3 à 4,3 dB, « Reed Organ » (20) de 7,3 à 4,5, « Don's Clavinet » de −116,7 à 4,3,
    « Muted Elec. Guitar » de −12,4 à 4,4.
  - **CE QUE CELA CHANGE À L'OREILLE.** 62 presets de FluidR3 sur 189 et 176 de Timbres of Heaven sur 366 jouent autrement,
    à la vélocité 100. Les kits de FluidR3 perdent 4 dB sur deux à sept touches chacun. Un morceau déjà mixé est à
    réécouter.
  - **Les exemples livrés** : trois sur vingt-neuf changent, aucun de longueur. Les accords de cordes de « Des passages
    choisis dans un MIDI » et de « Deux parties dans un seul MIDI » baissent de 1,2 dB ; « Une valse à la SoundHelix »,
    de 0,06 dB.
  - **Les bases réinscrites, une seule fois pour cette correction et pour celle de l'atténuation** : treize exemples, trente
    aperçus, dans `empreintes-exemples.json`, et quatre exemples dans `journaux-de-passe.json`, où seuls des niveaux
    changent. La base rapide et le catalogue n'ont pas d'écart.
  - **Ce qui ne change pas.** Une seule zone de preset joue, par décision de Fabien du 2026-11-24. Les fusions de fichiers
    `.sf2` ne changent pas d'un octet. Rien ne dépend du système : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : `src/audio/soundfont-zone-globale.test.ts`, vingt-huit cas jugés sur le son rendu, quatorze rouges sur le
    code d'avant, les quatorze autres témoins.
  - **Reste.** Les générateurs qui déplacent les bornes de la boucle (2, 3, 45 et 50) ne sont pas lus : 48 presets de
    Timbres of Heaven et un de FluidR3 en portent. « Shamisen » (106) de Timbres, qui se taisait, tient désormais sa note
    sur une boucle fausse, 8 dB trop fort. Le suivi du clavier (56) ne l'est pas non plus : 74 presets de Timbres, 20 de
    FluidR3.
