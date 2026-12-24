### Fixed

- **LE PANORAMIQUE D'UN SOUNDFONT EST CELUI DE FLUIDSYNTH, ET LE SYNTHÉ SOUSTRACTIF, LA BATTERIE SYNTHÉTISÉE ET LA FM
  SUIVENT SA COURBE.** Deux défauts, corrigés ensemble.
  - **La courbe.** Une voix écartée du centre débordait trop de l'autre côté. Attic partageait les deux côtés en racine,
    `√((1 ∓ p) / 2)` ; FluidSynth lit une table en quart de sinus. Les deux gardent la puissance, mais au contrôleur
    10 = 96, à mi-course vers la droite, la gauche sortait à −6,0 dB au lieu de −8,4 dB, et à 120, à −12,0 dB au lieu de
    −20,1 dB. Mesurée sur FluidSynth 2.6.3, à 269 positions, de zone, de canal et des deux ensemble, soit 538 gains, elle
    vaut `sin((p + 500) · π / 2 / 1001)`, `p` étant la somme en dixièmes de pour cent, tronquée vers zéro. Attic la
    retrouve à 4·10⁻⁸ près ; il s'en écartait jusqu'à 0,16.
  - **Le type de l'échantillon.** Un échantillon typé « gauche » ou « droite » sortait tout de ce côté, quoi que dise le
    panoramique de sa zone. FluidSynth ignore ce type : il ne lit que la zone, dans les vingt-quatre cas mesurés. Attic
    fait de même. Une paire stéréo dont les zones portent −500 et 500 ne change pas, et celles qu'Attic écrit les portent.
  - **Ce qui change.** `partADroite` et `partAGauche` (`src/audio/sf2-controleurs.ts`) servent au panoramique des zones
    comme à celui des canaux, fixe ou en mouvement. Un son au centre perd 0,007 dB ; un son tout à gauche ou tout à droite
    ne change pas.
  - **Mesuré sur deux banques**, le do central à la vélocité 100, toutes les couches additionnées par le banc : à moins de
    0,1 dB du rapport gauche-droite de FluidSynth, 125 programmes de FluidR3 sur 127, contre 114, et 125 de Timbres of
    Heaven sur 128, contre 107. L'essai des zones globales, à quarante-trois cas, n'a plus aucun écart.
  - **CE QUE CELA CHANGE À L'OREILLE.** Un canal écarté du centre est plus nettement de son côté : la stéréo d'un morceau
    qui place ses voix s'élargit. Joués tels quels, 12 programmes de FluidR3 et 17 de Timbres of Heaven bougent de plus de
    0,1 dB, et 17 de ces 29 se rapprochent de FluidSynth. Le type en déplace 12, tous vers la place de FluidSynth :
    « Goblin » (101) de FluidR3 sortait à 22 dB vers la gauche, « Bassoon » (70) de Timbres of Heaven de la gauche seule ;
    les deux sont au centre. Une paire que ses zones laissent au centre retrouve aussi les 3 dB qu'elle perdait à être
    écartée : « Melodic Tom » (117) de FluidR3 sortait à 3,1 dB sous le niveau de FluidSynth, il en est à 0,1.
  - **CE QUI S'ÉLOIGNE DE FLUIDSYNTH, ET POURQUOI.** Les 12 autres rangent leur gauche et leur droite dans plusieurs zones
    de preset, dont Attic ne joue qu'une, par décision de Fabien du 2026-11-24. La zone jouée seule penche déjà d'un côté,
    et la courbe juste la fait pencher davantage : « Square Lead » (80) de FluidR3 passe de 9,5 à 16,0 dB vers la droite,
    au centre chez FluidSynth.
  - **Les trois instruments d'Attic**, par décision de Fabien du 2026-12-24 : le panoramique du canal, l'étalement des voix
    d'unisson du synthé soustractif et la « Largeur du kit » de la batterie se partagent par la même courbe. Leur largeur
    s'entend davantage à réglage égal : à 60 %, la largeur par défaut, le charley fermé penche à droite de 3,4 dB au lieu
    de 2,1. Leurs trois notices le disent, dans les deux langues.
  - **Empreintes réinscrites** : au catalogue, le synthé soustractif, −0,007 dB ; dans les exemples, les six aperçus de
    « Groove étiré et tourné », de −0,17 à −0,26 dB ; au journal de passe, 29 lignes de cet exemple et des deux tangos,
    des niveaux et des écarts seulement. Aucune longueur ne change, et la base rapide n'a pas d'écart. La batterie
    synthétisée n'est dans aucune de ces bases, et la FM n'y joue pas de MIDI : leurs tests seuls les gardent.
  - **Linux.** Rien ne dépend du système : le calcul est le même sous Windows et sous Linux.
  - **Gardes** : `src/audio/sf2-panoramique-rendu.test.ts` compare les deux côtés à 27 relevés de FluidSynth, écrits en
    dur, pour un échantillon mono comme pour un échantillon typé ; sept de ses neuf cas sont rouges sur le code d'avant, et
    un cas de chacun des trois instruments.
