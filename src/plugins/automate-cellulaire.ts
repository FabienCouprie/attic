// plugins/automate-cellulaire.ts — Nœud de génération musicale par automate cellulaire.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { genererAutomateCellulaire, REGLES_1D } from "../audio/automate-cellulaire";
import {
  normaliserCle,
  normaliserGamme,
  normaliserTopologie,
  normaliserModeVoix,
  normaliserMapping,
} from "../audio/automate-cellulaire-reglages";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { PARAMETRE_INSTRUMENT_SF2, PARAMETRE_SYNTHESE, normaliserModeSynthèse, sf2Chargee } from "./soundfontGlobal";
import { GAMMES_MELODIE_FR, GAMMES_MELODIE_EN, GAMMES_MELODIE_IDS } from "../audio/generation-melodie";
import { PARAMETRE_CLE } from "../audio/cles";
import { choixFaconOuMelodie } from "../audio/facons-accord";
import { renduCooperatif } from "./rendu-cooperatif";

const reglesOptions = ["Personnalisée", ...REGLES_1D.map(String)];
const reglesOptionsEn = ["Custom", ...REGLES_1D.map(String)];

const FICHES: FicheAudio[] = [
  fiche({
    id: "automate-cellulaire",
    nom: "Automate cellulaire",
    nomEn: "Cellular automaton",
    univers: "Entrées",
    famille: "Génération",
    resume: "Génère une séquence musicale à partir d'un automate cellulaire 1D ou 2D.",
    resumeEn: "Generates a musical sequence from a 1D or 2D cellular automaton.",
    entrees: [],
    sorties: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      { nom: "MIDI", type: "midi" },
    ],
    parametres: [
      {
        nom: "Topologie",
        nomEn: "Topology",
        type: "choix",
        options: ["1D", "2D Conway", "2D Highlife"],
        defaut: "1D",
        optionsEn: ["1D", "2D Conway", "2D Highlife"],
        defautEn: "1D",
        doc: "1D : règles élémentaires 0-255. 2D Conway/Highlife : jeu de la vie et variantes.",
        docEn: "1D: elementary rules 0-255. 2D Conway/Highlife: Game of Life and variants.",
      },
      {
        nom: "Règle",
        nomEn: "Rule",
        type: "choix",
        options: reglesOptions, optionIds: reglesOptions,
        defaut: "90",
        optionsEn: reglesOptionsEn,
        defautEn: "90",
        doc: "Règle 1D classique. « Personnalisée » prend la valeur numérique ci-dessous. Sans effet quand « Topologie » vaut « 2D Conway » ou « 2D Highlife », qui suivent leur propre règle.",
        docEn: "Classic 1D rule. « Custom » takes the numeric value below. Has no effect when « Topology » is « 2D Conway » or « 2D Highlife », which follow their own rule.",
      },
      {
        nom: "Règle personnalisée",
        nomEn: "Custom rule",
        type: "nombre",
        plage: [0, 255],
        pas: 1,
        defaut: 90,
        doc: "Numéro de règle 1D utilisé quand « Règle » vaut « Personnalisée ». Ignoré en mode 2D.",
        docEn: "1D rule number used when « Rule » is « Custom ». Ignored in 2D mode.",
      },
      {
        nom: "Mode voix",
        nomEn: "Voice mode",
        type: "choix",
        // LA FAÇON DE JOUER UN ACCORD, « Mélodie » au rang qu'elle avait : les identifiants étaient
        // les libellés, « Polyphonie », « Mélodie » et « Arpège », que `optionsHeritees` relit.
        ...choixFaconOuMelodie(["plaque", "arpege", "roule"], 1),
        defaut: "Plaqué",
        defautEn: "Block",
        doc: "Plaqué joue ensemble toutes les cellules actives. Mélodie en choisit une par pas. Arpégé les joue dans l'ordre. Roulé les fait partir l'une après l'autre sur le pas, et les tient.",
        docEn: "Block plays all active cells together. Melody picks one per step. Arpeggiated plays them in order. Rolled starts them one after another over the step, and holds them.",
      },
      {
        nom: "Mapping",
        nomEn: "Mapping",
        type: "choix",
        options: ["Hauteur", "Vélocité", "Durée", "Hauteur + vélocité"], optionIds: ["Hauteur","Vélocité","Durée","Hauteur + vélocité"],
        defaut: "Hauteur",
        optionsEn: ["Pitch", "Velocity", "Duration", "Pitch + velocity"],
        defautEn: "Pitch",
        doc: "Ce que représente la position des cellules actives. Hauteur + vélocité combine les deux.",
        docEn: "What the position of active cells represents. Pitch + velocity combines both.",
      },
      {
        nom: "Largeur",
        nomEn: "Width",
        type: "nombre",
        plage: [4, 64],
        pas: 1,
        defaut: 16,
        unite: "cellules",
        uniteEn: "cells",
        doc: "Nombre de cellules par ligne.",
        docEn: "Number of cells per row.",
      },
      {
        nom: "Hauteur",
        nomEn: "Height",
        type: "nombre",
        plage: [4, 64],
        pas: 1,
        defaut: 16,
        unite: "cellules",
        uniteEn: "cells",
        doc: "Hauteur de la grille en mode 2D. Les rangées s'étagent sur trois octaves : le haut de la grille sonne à l'aigu. Sans effet quand « Topologie » vaut « 1D ».",
        docEn: "Grid height in 2D mode. The rows are spread over three octaves: the top of the grid sounds high. No effect when « Topology » is « 1D ».",
      },
      {
        nom: "Générations",
        nomEn: "Generations",
        type: "nombre",
        plage: [4, 256],
        pas: 1,
        defaut: 32,
        unite: "pas",
        uniteEn: "steps",
        doc: "Nombre de générations, et donc de pas de la séquence : chaque génération, en 1D comme en 2D, est un pas. Une ligne éteinte ne joue plus rien : en « Topologie » 1D et sans « Probabilité mutation », la « Règle » 160, qui ne garde une cellule que si ses deux voisines vivent, éteint la ligne en quelques générations, et les suivantes sont muettes.",
        docEn: "Number of generations, hence of steps in the sequence: each generation, in 1D as in 2D, is one step. A dead line plays nothing more: in 1D « Topology » and with no « Mutation probability », « Rule » 160, which keeps a cell only when both its neighbours live, kills the line within a few generations, and the following ones are silent.",
      },
      {
        nom: "Graine", graine: true,
        nomEn: "Seed",
        type: "nombre",
        plage: [0, 999999],
        pas: 1,
        defaut: 0,
        doc: "0 : une configuration fixe au centre, une cellule en 1D ; en 2D, un motif qui vit longtemps (le R-pentomino en Conway, le réplicateur en Highlife). Sinon, une grille tirée au hasard à partir de cette graine.",
        docEn: "0: a fixed pattern in the centre - one cell in 1D; in 2D, a long-lived pattern (the R-pentomino in Conway, the replicator in Highlife). Otherwise, a grid drawn at random from this seed.",
      },
      {
        ...PARAMETRE_CLE,
        doc: "Clé de la gamme utilisée pour mapper les cellules en notes.",
        docEn: "Key of the scale used to map cells to notes.",
      },
      {
        nom: "Gamme",
        nomEn: "Scale",
        type: "choix",
        options: GAMMES_MELODIE_FR,
        defaut: "Pentatonique majeure",
        optionsEn: GAMMES_MELODIE_EN,
        optionIds: GAMMES_MELODIE_IDS,
        defautEn: "Major pentatonic",
        doc: "Gamme utilisée pour convertir les positions de cellules en hauteurs de notes.",
        docEn: "Scale used to convert cell positions into note pitches.",
      },
      {
        nom: "Octave",
        nomEn: "Octave",
        type: "nombre",
        plage: [1, 6],
        pas: 1,
        defaut: 4,
        doc: "Octave de base des notes MIDI générées.",
        docEn: "Base octave of the generated MIDI notes.",
      },
      {
        nom: "Durée note",
        nomEn: "Note duration",
        type: "nombre",
        plage: [0.05, 2],
        pas: 0.05,
        defaut: 0.2,
        unite: "s",
        doc: "Durée de base de chaque pas en secondes.",
        docEn: "Base duration of each step in seconds.",
      },
      {
        nom: "Vélocité",
        nomEn: "Velocity",
        type: "nombre",
        plage: [1, 127],
        pas: 1,
        defaut: 100,
        doc: "Vélocité MIDI de base des notes générées (1-127).",
        docEn: "Base MIDI velocity of the generated notes (1-127).",
      },
      {
        nom: "Volume",
        nomEn: "Volume",
        type: "nombre",
        plage: [0, 100],
        pas: 1,
        defaut: 80,
        unite: "%",
      },
      {
        nom: "Densité max",
        nomEn: "Max density",
        type: "nombre",
        plage: [1, 16],
        pas: 1,
        defaut: 4,
        doc: "Nombre maximum de notes simultanées. Sans effet quand « Mode voix » vaut « Mélodie » ou « Arpégé », qui jouent une note par pas.",
        docEn: "Maximum number of simultaneous notes. Has no effect when « Voice mode » is « Melody » or « Arpeggiated », which play one note per step.",
      },
      {
        nom: "Probabilité mutation",
        nomEn: "Mutation probability",
        type: "nombre",
        plage: [0, 0.5],
        pas: 0.01,
        defaut: 0,
        doc: "Probabilité d'inverser aléatoirement une cellule à chaque génération.",
        docEn: "Probability of randomly flipping a cell at each generation.",
      },
      {
        // LE DÉFAUT RESTE FM, qu'il était : un nœud jamais réglé ne change pas de son quand un
        // SoundFont est chargé.
        ...PARAMETRE_SYNTHESE, defaut: "FM/Oscillateurs",
        doc: "Moteur audio pour le rendu. Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = oscillateurs intégrés. SoundFont = le SoundFont global ; s'il n'y en a aucun de chargé, le rendu passe en FM et le message le dit.",
        docEn: "Audio engine for rendering. Auto = SoundFont if an SF2 file is loaded, else FM. FM = built-in oscillators. SoundFont = the global SoundFont; if none is loaded, the render falls back to FM and the message says so.",
      },
      PARAMETRE_INSTRUMENT_SF2,
    ],
    async executer(ctx) {
      const regleTexte = ctx.paramTexte("Règle", "90");
      const regle = regleTexte === "Personnalisée" || regleTexte === "Custom"
        ? ctx.paramNombre("Règle personnalisée", 90)
        : parseInt(regleTexte, 10) || 90;
      const moteur = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "fm"));
      const res = await genererAutomateCellulaire({
        regle,
        reglePersonnalisee: ctx.paramNombre("Règle personnalisée", 90),
        topologie: normaliserTopologie(ctx.paramTexte("Topologie", "1D")),
        modeVoix: normaliserModeVoix(ctx.paramTexte("Mode voix", "plaque")),
        mapping: normaliserMapping(ctx.paramTexte("Mapping", "Hauteur")),
        largeur: ctx.paramNombre("Largeur", 16),
        hauteur: ctx.paramNombre("Hauteur", 16),
        generations: ctx.paramNombre("Générations", 32),
        graine: ctx.paramNombre("Graine", 0),
        cle: normaliserCle(ctx.paramTexte("Clé", "Do")),
        gamme: normaliserGamme(ctx.paramTexte("Gamme", "Pentatonique majeure")),
        octave: ctx.paramNombre("Octave", 4),
        dureeNote: ctx.paramNombre("Durée note", 0.2),
        velocite: ctx.paramNombre("Vélocité", 100),
        volume: ctx.paramNombre("Volume", 80),
        timbre: moteur === "SoundFont" || (moteur === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs",
        instrument: ctx.paramNombre("Instrument", 0),
        densiteMax: ctx.paramNombre("Densité max", 4),
        probabilite: ctx.paramNombre("Probabilité mutation", 0),
      }, renduCooperatif(ctx));
      return {
        valeurs: [res.audio, res.midi],
        message: traduire("msg.automate_cellulaire", res.notes.length, res.audio.duration.toFixed(1))
          + (res.repliFm ? ` · ${traduire("msg.sf2.non.charge")}` : ""),
      };
    },
  }),
];

export const fiches: FicheAudio[] = FICHES.map(avecDoc) as FicheAudio[];
