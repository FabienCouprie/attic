// plugins/cercle-pulsant.ts — Une animation et une mélodie qui sont la même chose.
//
// La logique est dans `audio/cercle-pulsant.ts`, testée ; ce fichier n'est que la prise.

import type { AffichageAnimation } from "./formes-des-canaux";
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire, langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import {
  accordsDepuisPulsations, frappesDuCercle, notesDepuisPulsations,
  pulsations, pulsationsDepuisNotes, svgAnime,
  type ModeAccords, type ModeDuCercle, type OptionsCercle,
} from "../audio/cercle-pulsant";
import { camelotToAccord } from "../audio/camelot";
import { CANAL_PERCUSSION, PERCUSSIONS_JOUABLES, choixPercussion } from "../audio/batterie-midi";
import { GAMMES } from "../audio/gammes";
import { QUALITES } from "../audio/qualites-accords";
import { echantillonsDeBattements } from "../audio/pulsation";
import { estSequence } from "../audio/sequence";
import { choixOuiNon } from "../core/oui-non";
import { frequenceDeTravail } from "../audio/frequence-de-travail";
import {
  sf2Chargee, normaliserModeSynthèse, decoderInstrumentSF2,
  PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2,
} from "./soundfontGlobal";
import { noteMidiDeFrequence } from "../audio/commun";
import { renduCooperatif } from "./rendu-cooperatif";

/** La fréquence d'échantillonnage du battement rendu, la même que celle du composant Pulsation. */
const SR = () => frequenceDeTravail();

/** La hauteur en demi-tons d'une fréquence : la même conversion que dans `plugins/pulsation.ts`. */
const hauteurDe = (hertz: number) => noteMidiDeFrequence(Math.max(1, hertz));

/** « Selon la roue » : la saturation choisit l'anneau, donc le mode, comme avant tout réglage. */
const SELON_LA_ROUE = "roue";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "cercle-pulsant", nomDicte: "cercle qui bat", nom: "Cercle pulsant", nomEn: "Pulsing Circle",
    univers: "Entrées", famille: "Génération",
    resume: "Une animation et un son tirés de la même suite de pulsations : un battement sourd, un rythme frappé ou une mélodie et ses accords, la couleur donnant la tonalité.",
    resumeEn: "An animation and a sound drawn from the same series of pulses: a dull beat, a struck rhythm or a melody and its chords, colour giving the key.",
    notice: `Produit une animation, un cercle qui pulse en changeant de taille et de couleur, et le son correspondant, à partir d'une même suite de pulsations.

Chaque pulsation est définie par trois valeurs : un instant, un rayon et une couleur. L'animation et le son dérivent de cette suite, de sorte que les frappes tombent exactement sur les instants dessinés.

« Mode » choisit ce qui est rendu. L'image est la même dans les trois cas :
• « Pulsation » : une sinusoïde grave qui retombe vite, une par pulsation audible ; « Fréquence du battement » en donne la hauteur et « Longueur du battement » le temps d'extinction
• « Rythme » : la voix de batterie choisie sous « Percussion », frappée à chaque pulsation audible
• « Mélodie et accords » : les degrés de la gamme et l'accord de chaque case traversée
• « Accords seuls » : l'harmonie sans la ligne qui la parcourt. Les accords montent alors d'une octave, le registre de la mélodie étant libre

L'entrée « Pulsation » reçoit une suite de notes dont les débuts remplacent les instants engendrés. La durée reçue s'applique alors, et « Durée », « Pulsation initiale » et « Pulsation finale » restent sans effet. La vélocité des notes reçues donne le rayon, dans l'amplitude fixée par « Respiration ». La couleur reste réglée ici, et continue de donner la tonalité et le registre.

La couleur détermine la tonalité par la roue de Camelot :
• la teinte sélectionne la case, une par tranche de trente degrés
• la saturation sélectionne l'anneau : sous 50 %, l'anneau A (mineur) ; au-dessus, l'anneau B (majeur)
• la clarté sélectionne le registre, d'une octave en dessous à une octave au-dessus

La roue de Camelot classe les douze tonalités en cercle suivant la règle d'enchaînement employée par les disc-jockeys : case voisine, même numéro dans l'autre anneau, ou sept cases plus loin. La teinte étant également circulaire, deux teintes voisines correspondent à deux tonalités compatibles, et le réglage « Parcours de teinte » produit une suite de modulations cohérentes. Une correspondance directe entre teinte et demi-tons associerait au contraire deux tonalités sans relation à deux couleurs voisines.

« Graine » décide de tout ce qui est tiré au sort : la phase et la vitesse de la respiration, l'irrégularité des instants, la taille de chaque pulsation et l'errance de la tonalité, ainsi que le bruit de la caisse claire et du clap quand le synthétiseur de percussions les joue. Deux graines donnent deux pièces dont les blocs de son et de silence tombent à des endroits différents.

« Irrégularité » décide de combien chaque intervalle entre deux pulsations s'écarte de la cadence réglée, en part de cette cadence. À zéro, les pulsations tombent sur une grille exacte et seule la taille des cercles varie. L'écart étant relatif, une pièce qui accélère garde la même irrégularité perçue d'un bout à l'autre.

« Errance » décide de la part des changements de case où la tonalité quitte le parcours réglé pour un autre mouvement de la roue, tiré au sort : la case voisine, le même numéro dans l'autre anneau, ou sept cases plus loin. Les trois sont des enchaînements que la roue autorise, la suite reste donc une suite de modulations qui tiennent, et deux graines donnent deux progressions différentes. L'écart pris est gardé, et le parcours continue de tourner par-dessus. Un changement d'anneau se voit sur la couleur, la saturation passant du vif au terne, puisque c'est la saturation qui désigne l'anneau. À zéro, la suite des tonalités ne dépend plus que de « Teinte » et « Parcours de teinte », et la graine ne touche plus que le rayon.

Le rayon détermine la frappe :
• le rayon au moment de la pulsation fixe le degré dans la gamme de la case ; un rayon élevé donne une note grave
• le même rayon fixe la vélocité ; un rayon élevé donne une frappe forte
• « Respiration » règle l'amplitude de variation du rayon, donc l'étendue de gamme parcourue
• en dessous de « Seuil de silence », la pulsation est dessinée mais rien n'est émis

En mode « Mélodie et accords », deux réglages ouvrent les tables complètes :
• « Gamme » : sur « Selon la roue », l'anneau donne le majeur ou le mineur. Une des ${GAMMES.length} gammes nommées s'applique à toutes les cases, qui ne donnent plus que la tonique
• « Qualité des accords » : sur « Selon la roue », l'anneau donne la triade majeure ou mineure. Une des ${QUALITES.length} qualités nommées s'applique à toutes les cases, qui ne donnent plus que la fondamentale

Les accords sont transposés une octave sous la mélodie :
• « Tenus » : un accord par tonalité, maintenu jusqu'à la modulation suivante
• « Frappés » : le même accord répété à chaque pulsation audible
• une case dont toutes les pulsations sont sous le seuil ne reçoit aucun accord
• « Nuance des accords » règle leur vélocité ; celle de la mélodie varie de 50 à 120

Sorties :
• « Mélodie » : en mode « Pulsation », les battements, tous à la même hauteur, ce qui permet de les écrire en rythme mesuré ; en mode « Rythme », les frappes sur le canal de batterie ; en mode « Mélodie et accords », la mélodie ; en mode « Accords seuls », l'harmonie, portée là aussi pour qu'un composant branché derrière la trouve sans avoir à changer de port selon le mode
• « Accords » : l'harmonie en fichier MIDI distinct, instrumentable séparément. Vide en modes « Pulsation » et « Rythme »
• « Audio » : ce que le mode choisi fait entendre, rendu avec le moteur et l'instrument sélectionnés
• « Parcours » : le mode employé, la liste des tonalités traversées et l'instant de début de chacune

L'animation est affichée dans le composant et n'est pas disponible sur un port de sortie. Elle est produite au format SVG animé par SMIL, c'est-à-dire décrite par des balises temporelles et non par une suite d'images ; les traitements d'image ne s'y appliquent pas.`,
    noticeEn: `Produces an animation (a circle that pulses, changing size and colour) and the corresponding sound, from a single series of pulses.

Each pulse is defined by three values: an instant, a radius and a colour. The animation and the sound are both derived from this series, so that the strikes fall exactly on the instants drawn.

« Mode » chooses what is rendered. The picture is the same in all three cases:
• « Pulse »: a low sine that dies away fast, one per audible pulse; « Beat frequency » gives its pitch and « Beat length » its decay time
• « Rhythm »: the drum voice chosen under « Percussion », struck at each audible pulse
• « Melody and chords »: the degrees of the scale and the chord of each position travelled
• « Chords only »: the harmony without the line that runs through it. The chords then rise an octave, the melody's register being free

The « Pulse » input takes a series of notes whose onsets replace the generated instants. The received length then applies, and « Duration », « Initial rate » and « Final rate » have no effect. The velocity of the received notes gives the radius, within the amplitude set by « Breathing ». The colour stays set here, and still gives the key and the register.

Colour determines the key through the Camelot wheel:
• hue selects the position, one per thirty-degree slice
• saturation selects the ring: below 50 %, ring A (minor); above, ring B (major)
• lightness selects the register, from one octave below to one octave above

The Camelot wheel arranges the twelve keys in a circle following the mixing rule used by disc jockeys: adjacent position, same number in the other ring, or seven positions away. Hue being circular as well, two neighbouring hues correspond to two compatible keys, and the « Hue journey » setting produces a coherent sequence of modulations. A direct mapping from hue to semitones would instead assign two unrelated keys to two neighbouring colours.

« Seed » sets everything that is drawn: the phase and speed of the breathing, the irregularity of the instants, the size of each pulse and the wander of the key, as well as the noise of the snare and clap when the drum synthesizer plays them. Two seeds give two pieces whose blocks of sound and silence fall in different places.

« Irregularity » sets how far each interval between two pulses departs from the set rate, as a share of that rate. At zero, the pulses fall on an exact grid and only the size of the circles varies. The departure being relative, a piece that accelerates keeps the same perceived irregularity throughout.

« Wander » sets the share of position changes where the key leaves the set journey for another move of the wheel, drawn at random: the adjacent position, the same number in the other ring, or seven positions away. All three are progressions the wheel allows, so the sequence stays one of modulations that hold, and two seeds give two different progressions. The departure taken is kept, and the journey keeps turning on top of it. A ring change shows in the colour, saturation going from vivid to dull, since it is saturation that selects the ring. At zero, the sequence of keys depends only on « Hue » and « Hue journey », and the seed only affects the radius.

The radius determines the strike:
• the radius at the moment of the pulse sets the degree in the scale of the position; a large radius gives a low note
• the same radius sets the velocity; a large radius gives a loud strike
• « Breathing » sets the amplitude of the radius variation, hence the range of the scale covered
• below « Silence threshold », the pulse is drawn but nothing is emitted

In « Melody and chords » mode, two settings open the full tables:
• « Scale »: on « From the wheel », the ring gives major or minor. One of the ${GAMMES.length} named scales applies to every position, which then gives only the tonic
• « Chord quality »: on « From the wheel », the ring gives the major or minor triad. One of the ${QUALITES.length} named qualities applies to every position, which then gives only the root

The chords are transposed one octave below the melody:
• « Held »: one chord per key, sustained until the next modulation
• « Struck »: the same chord repeated at each audible pulse
• a position whose pulses are all below the threshold receives no chord
• « Chord dynamic » sets their velocity; that of the melody ranges from 50 to 120

Outputs:
• « Melody »: in « Pulse » mode, the beats, all at the same pitch, so they can be written as a measured rhythm; in « Rhythm » mode, the strikes on the drum channel; in « Melody and chords » mode, the melody; in « Chords only » mode, the harmony, carried there as well so a node connected after it finds it without having to change port according to the mode
• « Chords »: the harmony as a separate MIDI file, instrumentable independently. Empty in « Pulse » and « Rhythm » modes
• « Audio »: what the chosen mode sounds, rendered with the selected engine and instrument
• « Journey »: the mode used, the list of keys travelled and the start instant of each

The animation is displayed in the node and is not available on an output port. It is produced as SVG animated by SMIL, that is described by time tags rather than a sequence of images; image processing does not apply to it.`,
    entrees: [{ nom: "Pulsation", nomEn: "Pulse", type: "sequence", requis: false }],
    sorties: [
      { nom: "Mélodie", nomEn: "Melody", type: "midi" },
      { nom: "Audio", type: "audio" },
      { nom: "Parcours", nomEn: "Journey", type: "texte" },
      { nom: "Accords", nomEn: "Chords", type: "midi" },
    ],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix",
        options: ["Pulsation", "Rythme", "Mélodie et accords", "Accords seuls"],
        optionsEn: ["Pulse", "Rhythm", "Melody and chords", "Chords only"],
        optionIds: ["pulsation", "rythme", "melodie", "accords"], defaut: "Pulsation", defautEn: "Pulse",
        doc: "Ce que le cercle fait entendre. Pulsation : un seul son sourd par frappe, une sinusoïde grave qui retombe vite. Rythme : la percussion choisie à la place de ce son. Mélodie et accords : les degrés de la gamme et l'accord de la case traversée. Accords seuls : l'harmonie sans la ligne qui la parcourt, dans le registre de la mélodie.",
        docEn: "What the circle sounds. Pulse: a single dull tone per strike, a low sine that dies away fast. Rhythm: the chosen percussion in place of that tone. Melody and chords: the degrees of the scale and the chord of the position travelled. Chords only: the harmony without the line that runs through it, in the register of the melody." },
      { nom: "Durée", nomEn: "Duration", type: "curseur", plage: [2, 120], pas: 1, defaut: 20, unite: "s",
        doc: "Durée de l'animation, et de la pièce : les deux sont égales. Sans effet quand une pulsation est reçue à l'entrée, qui apporte la sienne.",
        docEn: "Length of the animation, and of the piece: the two are equal. Without effect when a pulse is received at the input, which brings its own." },
      { nom: "Pulsation initiale", nomEn: "Initial rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 1.6, unite: "/s",
        doc: "Battements par seconde au début. Sous un par seconde, on entend des événements isolés ; au-delà de cinq, une texture.",
        docEn: "Beats per second at the start. Below one per second one hears isolated events; beyond five, a texture." },
      { nom: "Pulsation finale", nomEn: "Final rate", type: "curseur", plage: [0.2, 12], pas: 0.1, defaut: 3.2, unite: "/s",
        doc: "Battements par seconde à la fin. Différente de l'initiale, la cadence glisse continûment de l'une à l'autre : ce n'est pas un changement de tempo mais une accélération, que rien ne découpe en paliers.",
        docEn: "Beats per second at the end. Different from the initial one, the rate slides continuously from one to the other: not a tempo change but an acceleration, cut into no steps." },
      { nom: "Teinte", nomEn: "Hue", type: "curseur", plage: [0, 359], pas: 1, defaut: 210, unite: "°",
        doc: "Couleur de départ. Zéro est le rouge, 120 le vert, 240 le bleu. Chaque trentaine de degrés avance d'une case sur la roue de Camelot, donc d'une tonalité.",
        docEn: "Starting colour. Zero is red, 120 green, 240 blue. Every thirty degrees moves one position on the Camelot wheel, hence one key." },
      { nom: "Parcours de teinte", nomEn: "Hue journey", type: "curseur", plage: [-720, 720], pas: 15, defaut: 150, unite: "°",
        doc: "De combien la couleur tourne sur toute la durée. À zéro, la pièce reste dans une seule tonalité. À 360, elle fait le tour complet des douze, et comme les cases voisines sont compatibles, chaque passage est une modulation qui tient.",
        docEn: "How far the colour turns over the whole duration. At zero the piece stays in one key. At 360 it goes round all twelve, and since neighbouring positions are compatible, each passage is a modulation that holds." },
      { nom: "Saturation", nomEn: "Saturation", type: "curseur", plage: [0, 100], pas: 1, defaut: 70, unite: "%",
        doc: "Vivacité de la couleur, et mode de la pièce : sous 50 %, l'anneau mineur ; au-dessus, le majeur.",
        docEn: "Vividness of the colour, and mode of the piece: below 50 %, the minor ring; above, the major." },
      { nom: "Clarté", nomEn: "Lightness", type: "curseur", plage: [0, 100], pas: 1, defaut: 55, unite: "%",
        doc: "Clarté de la couleur, et registre de la mélodie et des accords : une couleur sombre descend d'une octave, une couleur claire monte d'une octave. Sur le son, n'agit que lorsque « Mode » vaut « Mélodie et accords » ou « Accords seuls » ; en Pulsation et en Rythme, elle ne change que l'image.",
        docEn: "Lightness of the colour, and register of the melody and chords: a dark colour drops an octave, a light one rises an octave. On the sound, acts only when « Mode » is « Melody and chords » or « Chords only »; in Pulse and Rhythm it changes only the picture." },
      { nom: "Respiration", nomEn: "Breathing", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Amplitude des variations de taille. À zéro, le cercle garde son diamètre et la mélodie son degré : seule la tonalité change encore. Au maximum, le cercle passe du point au disque plein, et la mélodie parcourt toute la gamme.",
        docEn: "Amplitude of the size variation. At zero the circle keeps its diameter and the melody its degree: only the key still changes. At maximum the circle goes from a dot to a full disc, and the melody covers the whole scale." },
      { nom: "Irrégularité", nomEn: "Irregularity", type: "curseur", plage: [0, 60], pas: 1, defaut: 0, unite: "%",
        doc: "De combien chaque intervalle entre deux pulsations s'écarte de la cadence réglée, en part de cette cadence. À zéro, les pulsations tombent sur une grille exacte. L'écart étant relatif, une pièce qui accélère garde la même irrégularité perçue d'un bout à l'autre.",
        docEn: "How far each interval between two pulses departs from the set rate, as a share of that rate. At zero, the pulses fall on an exact grid. The departure being relative, a piece that accelerates keeps the same perceived irregularity throughout." },
      { nom: "Errance", nomEn: "Wander", type: "curseur", plage: [0, 100], pas: 1, defaut: 25, unite: "%",
        doc: "Part des changements de case où la tonalité quitte le parcours réglé pour un autre mouvement de la roue : la case voisine, le même numéro dans l'autre anneau, ou sept cases plus loin. Ce sont les trois enchaînements que la roue autorise, la suite reste donc une suite de modulations qui tiennent. À zéro, la suite des tonalités ne dépend plus que de « Teinte » et « Parcours de teinte », et la graine ne touche plus que le rayon. Sans parcours de teinte, aucune case n'est traversée et ce réglage n'a rien où s'appliquer.",
        docEn: "Share of position changes where the key leaves the set journey for another move of the wheel: the adjacent position, the same number in the other ring, or seven positions away. These are the three progressions the wheel allows, so the sequence stays one of modulations that hold. At zero, the sequence of keys depends only on « Hue » and « Hue journey », and the seed only affects the radius. Without a hue journey, no position is travelled and this setting has nothing to apply to." },
      { nom: "Seuil de silence", nomEn: "Silence threshold", type: "curseur", plage: [0, 90], pas: 1, defaut: 45, unite: "%",
        doc: "Taille en deçà de laquelle la pulsation ne sonne pas : elle est alors dessinée et muette. Le rayon ne descend jamais sous cent moins la respiration, si bien qu'un seuil plus bas que cette valeur ne coupe rien. À respiration 65 %, un seuil sous 35 % est sans effet.",
        docEn: "Size below which the pulse does not sound: it is then drawn and silent. The radius never falls below one hundred minus the breathing, so a threshold lower than that cuts nothing. At 65 % breathing, a threshold under 35 % has no effect." },
      { nom: "Fréquence du battement", nomEn: "Beat frequency", type: "curseur", plage: [30, 400], pas: 1, defaut: 60, unite: "Hz",
        doc: "La hauteur du son sourd qui marque chaque frappe. N'agit qu'en mode Pulsation. Sans effet quand « Mode » ne vaut pas « Pulsation ».",
        docEn: "The pitch of the dull tone that marks each strike. Acts in Pulse mode only. No effect when « Mode » is not « Pulse »." },
      { nom: "Longueur du battement", nomEn: "Beat length", type: "curseur", plage: [10, 600], pas: 5, defaut: 120, unite: "ms",
        doc: "Le temps que met un battement à s'éteindre. N'agit qu'en mode Pulsation. Sans effet quand « Mode » ne vaut pas « Pulsation ».",
        docEn: "The time a beat takes to die away. Acts in Pulse mode only. No effect when « Mode » is not « Pulse »." },
      { nom: "Percussion", nomEn: "Percussion", type: "choix",
        ...choixPercussion(),
        defaut: "Grosse caisse", defautEn: "Kick",
        doc: "La voix de batterie frappée à chaque pulsation audible. N'agit que lorsque « Mode » vaut « Rythme ».",
        docEn: "The drum voice struck at each audible pulse. Acts only when « Mode » is « Rhythm »." },
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        options: ["Selon la roue", ...GAMMES.map((g) => g.fr)],
        optionsEn: ["From the wheel", ...GAMMES.map((g) => g.en)],
        optionIds: [SELON_LA_ROUE, ...GAMMES.map((g) => g.id)],
        defaut: "Selon la roue", defautEn: "From the wheel",
        doc: "La gamme où la mélodie prend ses degrés. Selon la roue : la saturation choisit majeur ou mineur. Une gamme nommée s'impose partout, la case ne donnant plus que la tonique. N'agit que lorsque « Mode » vaut « Mélodie et accords ».",
        docEn: "The scale the melody takes its degrees from. From the wheel: saturation picks major or minor. A named scale applies throughout, the position then giving only the tonic. Acts only when « Mode » is « Melody and chords »." },
      { nom: "Qualité des accords", nomEn: "Chord quality", type: "choix",
        options: ["Selon la roue", ...QUALITES.map((q) => q.fr)],
        optionsEn: ["From the wheel", ...QUALITES.map((q) => q.en)],
        optionIds: [SELON_LA_ROUE, ...QUALITES.map((q) => q.id)],
        defaut: "Selon la roue", defautEn: "From the wheel",
        doc: "La qualité des accords posés sur chaque case. Selon la roue : la triade majeure ou mineure de l'anneau. Une qualité nommée s'impose partout, la case ne donnant plus que la fondamentale. N'agit que lorsque « Mode » vaut « Mélodie et accords » ou « Accords seuls ».",
        docEn: "The quality of the chords laid on each position. From the wheel: the major or minor triad of the ring. A named quality applies throughout, the position then giving only the root. Acts only when « Mode » is « Melody and chords » or « Chords only »." },
      { nom: "Accords", nomEn: "Chords", type: "choix",
        options: ["Tenus", "Frappés", "Aucun"], optionsEn: ["Held", "Struck", "None"],
        optionIds: ["tenus", "frappes", "aucun"], defaut: "Tenus", defautEn: "Held",
        doc: "La triade de tonique de chaque case traversée, une octave sous la mélodie. Tenus : un accord par tonalité, gardé jusqu'à la modulation suivante. Frappés : le même accord rejoué à chaque pulsation audible. Une case traversée pendant que le cercle est rétracté ne sonne pas. N'agit que lorsque « Mode » vaut « Mélodie et accords » ou « Accords seuls ».",
        docEn: "The tonic triad of each position travelled, an octave below the melody. Held: one chord per key, kept until the next modulation. Struck: the same chord replayed at every audible pulse. A position travelled while the circle is contracted does not sound. Acts only when « Mode » is « Melody and chords » or « Chords only »." },
      { nom: "Nuance des accords", nomEn: "Chord dynamic", type: "curseur", plage: [0, 100], pas: 1, defaut: 55, unite: "%",
        doc: "Force de frappe des accords. La mélodie va de 50 à 120 sur la même échelle : au-delà de ces valeurs, l'harmonie passe devant elle. N'agit que lorsque « Mode » vaut « Mélodie et accords » ou « Accords seuls », et que « Accords » ne vaut pas « Aucun ».",
        docEn: "Striking force of the chords. The melody runs from 50 to 120 on the same scale: beyond those values the harmony moves in front of it. Acts only when « Mode » is « Melody and chords » or « Chords only », and « Chords » is not « None »." },
      { nom: "Échos", nomEn: "Echoes", type: "choix", ...choixOuiNon(), defaut: "Oui", defautEn: "Yes",
        doc: "Laisser un anneau s'ouvrir et s'effacer à chaque frappe audible, sur la durée de la note. Ne règle que l'animation montrée dans le composant : aucune sortie n'en dépend.",
        docEn: "Let a ring open and fade at each audible stroke, over the length of the note. Sets only the animation shown in the node: no output depends on it." },
      { nom: "Taille", nomEn: "Size", type: "curseur", plage: [200, 1200], pas: 20, defaut: 600, unite: "px",
        doc: "Côté de l'image carrée. Ne règle que l'animation montrée dans le composant : aucune sortie n'en dépend.", docEn: "Side of the square image. Sets only the animation shown in the node: no output depends on it." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "curseur", plage: [0, 999999], pas: 1, defaut: 7,
        doc: "Graine de l'irrégularité des tailles. Une même graine rejoue la même pièce, image comprise.",
        docEn: "Seed for the irregularity of the sizes. The same seed replays the same piece, picture included." },
      { ...PARAMETRE_SYNTHESE,
        doc: `${PARAMETRE_SYNTHESE.doc} Sans effet quand « Mode » vaut « Pulsation » : le battement y est une sinusoïde calculée ici. Quand « Mode » vaut « Rythme », la batterie joue au SoundFont un kit de sa banque 128 : le kit choisi sous « Instrument » s'il en est un, le kit 0 sinon. En FM, ou sans kit dans le SoundFont, elle passe par le synthétiseur de percussions.`,
        docEn: `${PARAMETRE_SYNTHESE.docEn} Without effect when « Mode » is « Pulse »: the beat there is a sine computed here. When « Mode » is « Rhythm », the drums play, with the SoundFont, a kit from its bank 128: the kit picked under « Instrument » if it is one, kit 0 otherwise. In FM, or with no kit in the SoundFont, they go through the drum synthesizer.` },
      PARAMETRE_INSTRUMENT_SF2,
      { nom: "Volume", nomEn: "Volume", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Volume du rendu sonore.", docEn: "Level of the rendered sound." },
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      const gammeChoisie = ctx.paramTexte("Gamme", SELON_LA_ROUE);
      const qualiteChoisie = ctx.paramTexte("Qualité des accords", SELON_LA_ROUE);
      const o: OptionsCercle = {
        dureeSec: ctx.paramNombre("Durée", 20),
        pulsationDebut: ctx.paramNombre("Pulsation initiale", 1.6),
        pulsationFin: ctx.paramNombre("Pulsation finale", 3.2),
        teinteDebut: ctx.paramNombre("Teinte", 210),
        teinteParcours: ctx.paramNombre("Parcours de teinte", 150),
        saturation: ctx.paramNombre("Saturation", 70) / 100,
        clarte: ctx.paramNombre("Clarté", 55) / 100,
        respiration: ctx.paramNombre("Respiration", 80) / 100,
        irregularite: ctx.paramNombre("Irrégularité", 0) / 100,
        errance: ctx.paramNombre("Errance", 25) / 100,
        seuilSilence: ctx.paramNombre("Seuil de silence", 45) / 100,
        graine: Math.round(ctx.paramNombre("Graine", 7)),
        gamme: gammeChoisie === SELON_LA_ROUE ? undefined : gammeChoisie,
        qualite: qualiteChoisie === SELON_LA_ROUE ? undefined : qualiteChoisie,
      };

      // UNE PULSATION REÇUE DICTE LES INSTANTS, et apporte sa durée avec elle : la suite reçue est
      // datée, et la tronquer sur le réglage « Durée » couperait ce qu'on vient de brancher.
      const recue = ctx.entree(0);
      const dictee = estSequence(recue) ? (recue.notes ?? []) : null;
      if (dictee && dictee.length > 0) {
        o.dureeSec = Math.max(
          (estSequence(recue) ? recue.duree : undefined) ?? 0,
          dictee.reduce((m: number, n: { fin: number }) => Math.max(m, n.fin), 0),
        ) || o.dureeSec;
      }
      const p = dictee && dictee.length > 0 ? pulsationsDepuisNotes(dictee, o) : pulsations(o);
      if (p.length === 0) return { valeurs: [null, null, null, null], message: traduire("msg.cerclePulsant.vide") };

      const modeDuCercle = ctx.paramTexte("Mode", "pulsation") as ModeDuCercle;
      const { notes, codes } = notesDepuisPulsations(p, o);
      // La roue de Camelot code des TONALITÉS : la suite des cases traversées est une suite
      // d'accords, et la mélodie seule ne la faisait pas entendre. Voir `audio/cercle-pulsant.ts`.
      // EN MODE « ACCORDS SEULS » ILS MONTENT D'UNE OCTAVE, et ce n'est pas un détail de goût : ils
      // sont posés une octave SOUS la mélodie pour lui laisser l'avant-plan, or ici il n'y a pas de
      // mélodie devant. Les laisser en bas les rendrait sourds sans raison.
      const accords = modeDuCercle !== "melodie" && modeDuCercle !== "accords" ? [] : accordsDepuisPulsations(
        p, o, ctx.paramTexte("Accords", "tenus") as ModeAccords,
        ctx.paramNombre("Nuance des accords", 55) / 100,
        modeDuCercle === "accords" ? 5 : 4);
      const svg = svgAnime(p, o, {
        taille: Math.round(ctx.paramNombre("Taille", 600)),
        echos: ctx.paramTexte("Échos", "oui") !== "non",
      });

      const { notesVersFichierMidi, rendreSequence } = await import("../audio");
      const tempo = 60 * Math.max(0.2, (o.pulsationDebut + o.pulsationFin) / 2);

      // LE RENDU SE RÈGLE, COMME SUR LES AUTRES GÉNÉRATEURS DE NOTES. Le moteur et l'instrument
      // étaient écrits en dur — FM, programme 0 —, si bien qu'un SoundFont chargé restait sans
      // effet sur un composant qui sort pourtant du MIDI.
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" =
        mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      const { programme, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", 0));
      const prog = Math.max(0, programme);
      const banc = Math.max(0, banque);
      // CE QUI SORT DÉPEND DU MODE, et les trois se rendent chacun sur son chemin. Une seule chose
      // leur est commune, et c'est celle qui compte : la suite de pulsations, donc l'image. Les
      // trois modes dessinent exactement le même cercle et n'en diffèrent que par ce qu'il fait
      // entendre.
      const frappes = frappesDuCercle(p, o);
      const volume = ctx.paramNombre("Volume", 80);
      let midi: File | null = null;
      let midiAccords: File | null = null;
      let audio: AudioBuffer;
      let sonnantes = notes.length;

      if (modeDuCercle === "pulsation") {
        const frequence = ctx.paramNombre("Fréquence du battement", 60);
        const longueur = ctx.paramNombre("Longueur du battement", 120) / 1000;
        const x = echantillonsDeBattements(frappes, {
          frequence, longueur, niveau: volume / 100, duree: o.dureeSec, sampleRate: SR(),
        });
        const ctxOff = new OfflineAudioContext(1, Math.max(1, x.length), SR());
        audio = ctxOff.createBuffer(1, Math.max(1, x.length), SR());
        audio.getChannelData(0).set(x);
        // Les frappes sortent aussi en MIDI, toutes à la même hauteur : c'est ce qui permet de les
        // écrire en rythme mesuré, où seules les durées comptent.
        const hauteur = Math.round(Math.min(108, Math.max(21, hauteurDe(frequence))));
        const battements = frappes.map((f, i) => ({
          note: hauteur, velocite: f.force, debut: f.instant,
          fin: Math.min(o.dureeSec, i + 1 < frappes.length ? frappes[i + 1].instant : f.instant + longueur),
        }));
        midi = battements.length ? notesVersFichierMidi(battements, tempo, 0, banc, prog) : null;
        sonnantes = frappes.length;
      } else if (modeDuCercle === "rythme") {
        const voix = Math.round(Number(ctx.paramTexte("Percussion", String(PERCUSSIONS_JOUABLES[0].note))))
          || PERCUSSIONS_JOUABLES[0].note;
        // LE CANAL FAIT LA PERCUSSION, ici comme dans le fichier écrit : le rendu partage les notes
        // sur le canal dix et les envoie à un kit du SoundFont, ou au synthétiseur de batterie en FM
        // et sans kit : voir `rendreFrappes` de `audio/midi-sequence.ts`.
        const coups = frappes.map((f, i) => ({
          note: voix, velocite: f.force, debut: f.instant,
          fin: Math.min(o.dureeSec, i + 1 < frappes.length ? frappes[i + 1].instant : f.instant + 0.25),
          canal: CANAL_PERCUSSION,
        }));
        midi = coups.length ? notesVersFichierMidi(coups, tempo, CANAL_PERCUSSION, banc, prog) : null;
        audio = await rendreSequence(coups, modeRendu, volume, renduCooperatif(ctx), prog, banc, undefined, undefined, o.graine);
        sonnantes = coups.length;
      } else if (modeDuCercle === "accords") {
        // L'HARMONIE SEULE, et elle sort par les DEUX ports MIDI. « Accords » la porte à sa place,
        // et « Mélodie » la porte aussi parce que c'est le port qu'un composant branché derrière
        // lit en premier : la laisser vide obligerait à savoir lequel choisir selon le mode.
        midiAccords = accords.length ? notesVersFichierMidi(accords, tempo, 0, banc, prog) : null;
        midi = midiAccords;
        audio = await rendreSequence(accords, modeRendu, volume, renduCooperatif(ctx), prog, banc);
        sonnantes = accords.length;
      } else {
        // Le troisième argument est le CANAL, non le programme : instrument et banque sont les
        // quatrième et cinquième.
        midi = notesVersFichierMidi(notes, tempo, 0, banc, prog);
        midiAccords = accords.length ? notesVersFichierMidi(accords, tempo, 0, banc, prog) : null;
        // L'audio du composant est la pièce entière : la mélodie et les accords y sont rendus
        // ensemble, tandis que les deux sorties MIDI permettent de les instrumenter séparément.
        audio = await rendreSequence([...notes, ...accords], modeRendu, volume, renduCooperatif(ctx), prog, banc);
      }

      // Le parcours : la suite des tonalités traversées, sans répéter celles qui durent.
      const etapes: { code: string; depuis: number }[] = [];
      codes.forEach((c, i) => {
        if (etapes.length === 0 || etapes[etapes.length - 1].code !== c) etapes.push({ code: c, depuis: p[i].temps });
      });
      const nomDuMode = { pulsation: en ? "Pulse" : "Pulsation", rythme: en ? "Rhythm" : "Rythme",
        melodie: en ? "Melody and chords" : "Mélodie et accords",
        accords: en ? "Chords only" : "Accords seuls" }[modeDuCercle];
      const lignes = [
        `${en ? "Mode" : "Mode"} : ${nomDuMode}`,
        ...(dictee && dictee.length > 0
          ? [`${en ? "Pulse received" : "Pulsation reçue"} : ${dictee.length} ${en ? "notes" : "notes"}`] : []),
        "",
        `${en ? "Keys travelled" : "Tonalités traversées"} : ${etapes.length}`,
        "",
        ...etapes.map((e) => `  ${e.depuis.toFixed(1).padStart(6)} s   ${e.code.padEnd(4)} ${camelotToAccord(e.code) ?? ""}`),
        "",
        `${en ? "Pulses" : "Pulsations"} : ${p.length}   ${en ? "of which silent" : "dont muettes"} : ${p.length - frappes.length}`,
      ];

      return {
        valeurs: [midi, audio, lignes.join("\n"), midiAccords],
        // L'animation se regarde ici, et ne sort pas : voir l'en-tête de ce fichier. Elle passe
        // par `affichage`, n'étant que le dessin de CE run : le réglage qui la rendrait fausse
        // l'efface, comme la remise à zéro.
        affichage: { animationSvg: svg } satisfies AffichageAnimation,
        // LES ACCORDS SE COMPTENT PAR LEURS DÉBUTS, et non en divisant par trois. Une qualité
        // nommée peut en avoir quatre sons ou cinq : la division rendait un compte faux dès qu'on
        // sortait de la triade, et un compte à virgule arrondi ne se voit pas.
        message: `${nomDuMode} · ${traduire("msg.cerclePulsant.resume",
          String(p.length), String(sonnantes),
          String(new Set(accords.map((a) => a.debut)).size), String(etapes.length))}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
