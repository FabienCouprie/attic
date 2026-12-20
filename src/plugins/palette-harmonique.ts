// plugins/palette-harmonique.ts — Nœud « Palette harmonique ».
// Extrait les couleurs dominantes d'une image et les traduit en notes : la teinte
// choisit le degré de la gamme, la luminosité l'octave, la saturation la vélocité,
// et la position horizontale le moment de lecture.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { genererPaletteHarmonique, GAMMES_ACCORDS, type CouleurExtraite } from "../audio";
import { LIBELLES_HERITES_GAMMES } from "../audio/gammes";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { creerAleatoire } from "../core";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2 } from "./soundfontGlobal";
import { PARAMETRE_CLE } from "../audio/cles";
import { choixFaconOuMelodie, faconDe } from "../audio/facons-accord";
import { renduCooperatif } from "./rendu-cooperatif";
import { estAnnulation } from "../core/annulation";

const formatCouleur = (c: CouleurExtraite) => `rgb(${c.r},${c.g},${c.b})`;

export const fiches: FicheAudio[] = ([
  fiche({
    id: "palette-harmonique",
    nom: "Palette harmonique",
    nomEn: "Harmonic Palette",
    univers: "Autres",
    famille: "Génération",
    resume: "Extrait une palette de couleurs dominantes d'une image et génère une mélodie, harmonie ou arpège.",
    resumeEn: "Extracts dominant colors from an image and generates a melody, harmony or arpeggio.",
    entrees: [{ nom: "Image", type: "image" }],
    sorties: [
      { nom: "Audio", nomEn: "Audio", type: "audio" },
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
    ],
    parametres: [
      { ...PARAMETRE_CLE,
        doc: "Fondamentale de la gamme utilisée.", docEn: "Root note of the scale used." },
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
        doc: "Mélodie = une note par couleur ; Plaqué = accord triadique par couleur ; Arpégé = accord triadique joué note après note ; Roulé = la même triade, ses notes parties l'une après l'autre et tenues jusqu'au bout.", docEn: "Melody = one note per color; Block = triad chord per color; Arpeggiated = triad chord played one note after another; Rolled = the same triad, its notes started one after another and held to the end." },
      { nom: "Octave", nomEn: "Octave", type: "nombre", plage: [2, 6], pas: 1, defaut: 4,
        doc: "Octave de base des notes générées.", docEn: "Base octave of generated notes." },
      { nom: "Portée", nomEn: "Range", type: "nombre", plage: [1, 3], pas: 1, defaut: 2,
        doc: "Nombre d'octaves sur lesquels la luminosité peut faire varier les notes.", docEn: "Number of octaves over which lightness can vary notes." },
      { nom: "Durée", nomEn: "Duration", type: "nombre", plage: [1, 60], pas: 1, defaut: 8, unite: "s",
        doc: "Durée totale de la séquence audio/MIDI.", docEn: "Total duration of the audio/MIDI sequence." },
      { nom: "Couleurs", nomEn: "Colors", type: "nombre", plage: [2, 12], pas: 1, defaut: 4,
        doc: "Nombre de couleurs dominantes à extraire.", docEn: "Number of dominant colors to extract." },
      { nom: "Ordre", nomEn: "Order", type: "choix", options: ["Horizontal", "Vertical", "Luminosité", "Saturation"], optionIds: ["Horizontal","Vertical","Luminosité","Saturation"], optionsEn: ["Horizontal", "Vertical", "Brightness", "Saturation"], defaut: "Horizontal", defautEn: "Horizontal",
        doc: "Ordre de lecture des couleurs dans la séquence.", docEn: "Reading order of colors in the sequence." },
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2,
      { nom: "Volume", nomEn: "Volume", type: "nombre", plage: [0, 100], defaut: 80, unite: "%",
        doc: "Volume de sortie.", docEn: "Output volume." },
      { nom: "Tempo", nomEn: "Tempo", type: "nombre", plage: [40, 240], defaut: 120, unite: "BPM",
        doc: "Tempo du fichier MIDI.", docEn: "Tempo of the MIDI file." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "nombre", plage: [0, 999999], pas: 1, defaut: 42,
        doc: "Graine de l'extraction de palette (initialisation k-means++). Valeur par défaut fixe : une même image doit rendre les mêmes couleurs à chaque exécution. La changer peut faire ressortir d'autres teintes dominantes.",
        docEn: "Seed for the palette extraction (k-means++ initialisation). The default is fixed: the same image must yield the same colours on every run. Changing it may surface other dominant hues." },
    ],
    async executer(ctx) {
      const image = ctx.entree(0);
      if (!(image instanceof File)) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.connecter.image") };
      }

      const facon = faconDe(ctx.paramTexte("Mode", "melodie"));
      const mode = facon === "plaque" ? "harmonie" : facon === "arpege" || facon === "roule" ? facon : "melodie";
      const modeRenduBrut = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const modeRendu = modeRenduBrut === "Automatique" ? (sf2Chargee() ? "SoundFont" : "FM/Oscillateurs") : modeRenduBrut;
      const ordre = ctx.paramTexte("Ordre", "Horizontal");
      const ordreValide: any = ["Horizontal", "Vertical", "Luminosité", "Saturation"].includes(ordre)
        ? ordre.toLowerCase() as any
        : "horizontal";

      try {
        const { audio, midi, palette } = await genererPaletteHarmonique(image, {
          cle: ctx.paramTexte("Clé", "C"),
          gamme: ctx.paramTexte("Gamme", "majeur"),
          mode,
          octave: ctx.paramNombre("Octave", 4),
          portee: ctx.paramNombre("Portée", 2),
          duree: ctx.paramNombre("Durée", 8),
          nbCouleurs: ctx.paramNombre("Couleurs", 4),
          ordre: ordreValide,
          modeRendu,
          instrument: ctx.paramNombre("Instrument", 0),
          volume: ctx.paramNombre("Volume", 80),
          tempo: ctx.paramNombre("Tempo", 120),
          hasard: creerAleatoire(ctx.paramNombre("Graine", 42)),
        }, renduCooperatif(ctx));
        const liste = palette.map(formatCouleur).join(", ");
        return { valeurs: [audio, midi], message: traduire("msg.palette_harmonique.resultat", palette.length, liste) };
      } catch (e: any) {
        if (estAnnulation(e)) throw e;
        return { valeurs: [null, null], erreur: true, message: e?.message || traduire("msg.erreur") };
      }
    },
  }),
] as FicheAudio[]).map(avecDoc);
