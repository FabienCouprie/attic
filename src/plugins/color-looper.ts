// plugins/color-looper.ts — Nœud « Color Looper ».
// Séquenceur où chaque pas est une couleur. La liste de couleurs détermine le
// motif : teinte → note, saturation → vélocité, luminosité → octave.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { genererColorLooper, parseCouleurs, GAMMES_ACCORDS } from "../audio";
import { LIBELLES_HERITES_GAMMES } from "../audio/gammes";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2 } from "./soundfontGlobal";
import { avecDoc } from "./notices";
import { traduire } from "../i18n";
import { PARAMETRE_CLE } from "../audio/cles";
import { choixFaconOuMelodie, faconDe } from "../audio/facons-accord";
import { renduCooperatif } from "./rendu-cooperatif";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "color-looper", nomDicte: "boucle de couleurs",
    nom: "Color Looper",
    nomEn: "Color Looper",
    // Une source : il ne reçoit rien et rend du son. Sa place est parmi les entrées, et non
    // dans « Autres », qui est la rubrique qu'on ne consulte pas en travaillant.
    univers: "Entrées",
    famille: "Génération",
    resume: "Séquenceur pas-à-pas dont chaque pas est une couleur.",
    resumeEn: "Step sequencer where each step is a color.",
    entrees: [],
    sorties: [
      { nom: "Audio", nomEn: "Audio", type: "audio" },
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
    ],
    parametres: [
      { nom: "Couleurs", nomEn: "Colors", type: "couleurs", defaut: "#e63946,#2a9d8f,#e9c46a,#8e6fce",
        doc: "Palette de couleurs. Chaque couleur = un pas du séquenceur.",
        docEn: "Color palette. Each color = one step of the sequencer." },
      { ...PARAMETRE_CLE,
        doc: "Fondamentale de la gamme.", docEn: "Root note of the scale." },
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        // LES LIBELLÉS VIENNENT DE LA TABLE, comme les identifiants : ils étaient écrits en clair
        // ici, onze pour une liste qui en compte davantage, ce qui aurait caché les gammes ajoutées.
        options: GAMMES_ACCORDS.map((g) => g.fr), defaut: "Majeur",
        optionsEn: GAMMES_ACCORDS.map((g) => g.en), defautEn: "Major",
        optionIds: GAMMES_ACCORDS.map((g) => g.id),
        optionsHeritees: LIBELLES_HERITES_GAMMES,
        doc: "Gamme dont la teinte de chaque couleur choisit un degré. En « Plaqué », « Arpégé » et « Roulé », chaque couleur bâtit l'accord de son degré, un degré sur deux dans la gamme, et la note de passage de la bebop dominante n'en porte aucun. Sur une gamme qui n'a pas sept degrés, ce ne sont pas toujours des triades usuelles : do, mi, la sur la pentatonique majeure, do, ré, mi sur la chromatique.",
        docEn: "Scale whose degree each colour's hue picks. In « Block », « Arpeggiated » and « Rolled », each colour builds the chord of its degree, one degree out of two within the scale, and the bebop dominant's passing note carries none. On a scale without seven degrees, these are not always the usual triads: C, E, A on the major pentatonic, C, D, E on the chromatic." },
      { nom: "Mode", nomEn: "Mode", type: "choix", ...choixFaconOuMelodie(["plaque", "arpege", "roule"]), defaut: "Mélodie", defautEn: "Melody",
        doc: "Mélodie = une note par pas ; Plaqué = accord triadique par pas ; Arpégé = notes de l'accord en succession rapide ; Roulé = les mêmes départs, chaque note tenue jusqu'au bout du pas.", docEn: "Melody = one note per step; Block = triad chord per step; Arpeggiated = chord notes played in quick succession; Rolled = the same onsets, each note held to the end of the step." },
      { nom: "Octave", nomEn: "Octave", type: "nombre", plage: [2, 6], pas: 1, defaut: 4,
        doc: "Octave de base.", docEn: "Base octave." },
      { nom: "Portée", nomEn: "Range", type: "nombre", plage: [1, 3], pas: 1, defaut: 2,
        doc: "Octaves de variation permises par la luminosité.", docEn: "Allowed octave variation from lightness." },
      { nom: "Tempo", nomEn: "Tempo", type: "nombre", plage: [40, 240], defaut: 120, unite: "BPM",
        doc: "Vitesse du séquenceur.", docEn: "Sequencer speed." },
      { nom: "Durée note", nomEn: "Note duration", type: "nombre", plage: [0.05, 2], pas: 0.05, defaut: 0.5,
        doc: "Durée de chaque note en fraction de temps (1 = temps entier, 0.5 = croche, 0.25 = double-croche). Sans effet quand « Mode » vaut « Arpégé » ou « Roulé » : les trois notes de l'accord s'y partagent le pas.", docEn: "Duration of each note as a fraction of a beat (1 = quarter, 0.5 = eighth, 0.25 = sixteenth). Has no effect when « Mode » is « Arpeggiated » or « Rolled »: the chord's three notes share the step there." },
      { nom: "Mesures", nomEn: "Bars", type: "nombre", plage: [1, 16], pas: 1, defaut: 2,
        doc: "Nombre de répétitions du motif de couleurs.", docEn: "Number of repetitions of the color pattern." },
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2,
      { nom: "Volume", nomEn: "Volume", type: "nombre", plage: [0, 100], defaut: 80, unite: "%",
        doc: "Volume de sortie.", docEn: "Output volume." },
    ],
    async executer(ctx) {
      const facon = faconDe(ctx.paramTexte("Mode", "melodie"));
      const mode = facon === "arpege" ? "arpeges" : facon === "roule" ? "roule" : facon === "plaque" ? "harmonie" : "melodie";
      const modeRenduBrut = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const modeRendu = modeRenduBrut === "Automatique" ? (sf2Chargee() ? "SoundFont" : "FM/Oscillateurs") : modeRenduBrut;
      const { audio, midi, notes } = await genererColorLooper({
        couleurs: ctx.paramTexte("Couleurs", "#e63946,#2a9d8f,#e9c46a,#8e6fce"),
        cle: ctx.paramTexte("Clé", "C"),
        gamme: ctx.paramTexte("Gamme", "majeur"),
        mode,
        octave: ctx.paramNombre("Octave", 4),
        portee: ctx.paramNombre("Portée", 2),
        tempo: ctx.paramNombre("Tempo", 120),
        dureeNote: ctx.paramNombre("Durée note", 0.5),
        mesures: ctx.paramNombre("Mesures", 2),
        modeRendu,
        instrument: ctx.paramNombre("Instrument", 0),
        volume: ctx.paramNombre("Volume", 80),
      }, renduCooperatif(ctx));
      const nbCouleurs = parseCouleurs(ctx.paramTexte("Couleurs", "#e63946,#2a9d8f,#e9c46a,#8e6fce")).length;
      const nbNotes = notes.length;
      return { valeurs: [audio, midi], message: traduire("msg.color_looper.resultat", nbCouleurs, nbNotes, audio.duration.toFixed(1)) };
    },
  }),
] as FicheAudio[]).map(avecDoc);
