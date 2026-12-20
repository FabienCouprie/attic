// plugins/theorie-avancee.ts — Cinq outils de théorie, d'analyse et de combinatoire.
//
// Trois d'entre eux viennent de traditions savantes distinctes — le Tonnetz de Riemann, le
// contrepoint de Fux, les canons par pavage de Vuza — et deux de la musique du XXᵉ siècle
// et de l'analyse par ordinateur. Ce qu'ils ont en commun : chacun porte un critère de
// vérité extérieur au code, qu'il s'agisse d'un traité, d'un théorème ou d'une suite
// publiée, et c'est ce qui les rend vérifiables.

import { fiche, lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import type { NomDuRenduMidi } from "./effets-aides";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire, langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import {
  cheminLePlusCourt, lireOperations, nomTriade, notesDe, parcourir, reconnaitre,
  voixParcimonieuses, type Operation, type Triade,
} from "../audio/tonnetz";
import { bilan, verifier } from "../audio/contrepoint";
import { canonEnNotes, canonEnTexte, chercherMotifs, construire } from "../audio/canon-pavage";
import { serie, statistiques, versHauteurs, voix, type ModeHauteur } from "../audio/norgard";
import {
  analyserAutoSimilarite, type DemandeAutoSimilarite, type ResultatAutoSimilarite,
} from "../audio/auto-similarite";
import { parUneFois } from "./hors-lot";
import { notesDuMidi } from "../audio/midi";
import { hauteurOuRefus } from "../audio/noms-de-notes";
import { lireListe } from "../audio/listes-musicales";
import { Note as NoteTonal } from "tonal";
import { accordDuSymbole } from "../audio/symboles-accords";
import { PARAMETRE_INSTRUMENT_SF2, PARAMETRE_SYNTHESE, decoderInstrumentSF2, normaliserModeSynthèse, sf2Chargee } from "./soundfontGlobal";
import { entreeAudio, sansEntree } from "./lire-entree";

import type { Note } from "../audio/note";
import { completer, degresDeGamme } from "../audio/gammes";
import { PARAMETRE_TONIQUE } from "../audio/cles";
import { renduCooperatif } from "./rendu-cooperatif";

// LES DEGRÉS VIENNENT DE LA TABLE COMMUNE, `audio/gammes.ts`. Une table privée ici redisait
// ce qu'elle dit, et sept copies du même savoir ne restent pas d'accord : les anciennes
// orthographes, « pentatonique majeur » sans accord entre autres, y sont des alias.

// LA GAMME DE LA SÉRIE INFINIE OFFRE LA TABLE ENTIÈRE DES GAMMES TEMPÉRÉES depuis le 2026-11-14,
// décision de Fabien : les quatre d'origine d'abord, sous leurs libellés, puisqu'un projet ancien se
// résout par la position, et les vingt et une autres après. La lecture par degrés compte des rangs
// dans n'importe quelle gamme, et rien ne la bornait à quatre.
const GAMMES_SERIE_AJOUTEES = completer(["majeur", "mineur", "pentatonique-majeure", "chromatique"]).slice(4);

type NoteSimple = Note;

/**
 * Rend l'audio et le MIDI d'une suite de notes, avec les réglages de synthèse du nœud.
 *
 * LA FICHE QUI L'APPELLE DÉCLARE LES QUATRE RÉGLAGES DU RENDU, et le compilateur l'exige.
 */
async function rendre<N extends string>(ctx: ContexteQuiDeclare<N, NomDuRenduMidi>, notes: NoteSimple[]): Promise<[AudioBuffer, File]> {
  const { notesVersFichierMidi, appliquerInstrumentMidi, rendreSequence } = await import("../audio");
  const lu = lecteurDe<NomDuRenduMidi>(ctx);
  const instrument = lu.paramNombre("Instrument", 0);
  const mode = normaliserModeSynthèse(lu.paramTexte("Synthèse", "Automatique"));
  const modeRendu: "FM/Oscillateurs" | "SoundFont" =
    mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
  const { programme, banque } = decoderInstrumentSF2(instrument);
  const midi = notesVersFichierMidi(notes, lu.paramNombre("Tempo", 120), 0);
  return [
    await rendreSequence(notes, modeRendu, lu.paramNombre("Volume", 80), renduCooperatif(ctx), programme, banque),
    await appliquerInstrumentMidi(midi, instrument),
  ];
}

// LES DURÉES SE COMPTENT EN TEMPS, ET LE TEMPO LES CONVERTIT, depuis le 2026-11-26, décision de
// Fabien après son relevé « le paramètre tempo n'opère pas ». Les trois fiches qui rendent par cette
// aide comptaient leurs durées en secondes, et « Tempo » ne faisait que convertir ces secondes en
// ticks du fichier MIDI, si bien qu'aucun instant ne bougeait, ni dans le son ni dans le MIDI. Les
// anciens réglages en secondes ne sont pas relus : ce sont des ruptures déclarées.
const PARAMETRES_RENDU = [
  reglagePartage({ nom: "Tempo", nomEn: "Tempo", type: "nombre", plage: [40, 300] as [number, number], pas: 1, defaut: 120, unite: "BPM",
    doc: "Nombre de temps par minute. Il fixe la durée d'un temps, donc la vitesse du son comme celle du MIDI, et le fichier MIDI produit le porte.",
    docEn: "Beats per minute. It sets the length of a beat, hence the speed of the sound as well as of the MIDI, and the produced MIDI file carries it." }),
  { ...PARAMETRE_SYNTHESE,
    doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM.",
    docEn: "Auto = SoundFont if an SF2 file is loaded, else FM." },
  PARAMETRE_INSTRUMENT_SF2,
  reglagePartage({ nom: "Volume", nomEn: "Volume", type: "nombre", plage: [0, 100] as [number, number], pas: 1, defaut: 80, unite: "%",
    doc: "Volume du rendu audio.", docEn: "Output volume." }),
];

/**
 * Lit une triade majeure ou mineure : « C », « Am », « F# mineur », « D major », « Bb minor », ou tout
 * symbole que le lecteur des symboles lit et qui en est une, « D/F# ». Null pour le reste.
 *
 * CE QUI NE SE LIT PAS N'EST PLUS REMPLACÉ PAR LE DÉFAUT, revue des notations en texte du 2026-11-22 :
 * « Cmaj7 », « Am7 », « Cdim » ou « H » partaient tous de do majeur, sans un mot, et « D major » aussi.
 * Le Tonnetz ne connaît que les triades majeures et mineures ; le nœud refuse le reste en le nommant.
 * Le commentaire disait aussi lire « Do majeur » : les noms de notes français n'ont jamais été lus.
 */
function lireTriade(texte: string): Triade | null {
  const t = texte.trim().toLowerCase();
  const m = /^([a-g])([#b]?)\s*(m|min|mineur|minor|maj|major|majeur)?$/.exec(t);
  if (m) {
    const base: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
    const alteration = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
    return {
      fondamentale: ((base[m[1]] + alteration) % 12 + 12) % 12,
      type: m[3] && !m[3].startsWith("maj") ? "mineur" : "majeur",
    };
  }
  const c = accordDuSymbole(texte);
  if (!c?.tonic) return null;
  const racine = NoteTonal.chroma(c.tonic)!;
  const intervalles = [...new Set(c.notes.map((n) => (NoteTonal.chroma(n)! - racine + 12) % 12))].sort((a, b) => a - b).join(",");
  if (intervalles === "0,4,7") return { fondamentale: racine, type: "majeur" };
  if (intervalles === "0,3,7") return { fondamentale: racine, type: "mineur" };
  return null;
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "tonnetz", nomDicte: "réseau de hauteurs", nomDicteEn: "tone network", nom: "Tonnetz", nomEn: "Tonnetz",
    univers: "Traitement", famille: "Effets",
    resume: "Enchaîne les accords par les trois transformations néo-riemanniennes P, L et R, qui ne déplacent qu'une voix.",
    resumeEn: "Chains chords through the three neo-Riemannian transformations P, L and R, each moving a single voice.",
    entrees: [{ nom: "MIDI", type: "midi", requis: false }],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "MIDI", type: "midi" },
      { nom: "Chemin", nomEn: "Path", type: "texte" },
    ],
    parametres: [
      { nom: "Accord de départ", nomEn: "Starting chord", type: "texte", defaut: "C", defautEn: "C",
        doc: "L'accord d'où l'on part, une triade majeure ou mineure : « C » ou « C major » pour do majeur, « Am » pour la mineur, « F#m » pour fa dièse mineur, « D/F# » pour ré majeur. Un autre accord, « Cmaj7 », « Cdim », ou un texte illisible est refusé, et le message le nomme. Un MIDI branché en entrée l'emporte, et sa première triade sert de départ.",
        docEn: "The chord to start from, a major or minor triad: « C » or « C major » for C major, « Am » for A minor, « F#m » for F sharp minor, « D/F# » for D major. Another chord, « Cmaj7 », « Cdim », or unreadable text is refused, and the message names it. A MIDI file on the input wins, and its first triad is used as the start." },
      { nom: "Mode", nomEn: "Mode", type: "choix",
        options: ["Suite d'opérations", "Chemin vers un accord"],
        optionsEn: ["Sequence of operations", "Path to a chord"],
        optionIds: ["suite", "chemin"], defaut: "Suite d'opérations", defautEn: "Sequence of operations",
        doc: "« Suite » applique les opérations qu'on écrit. « Chemin » cherche le plus court trajet vers l'accord d'arrivée, en P, L et R : c'est la mesure de distance propre à l'espace de Riemann, et aucune distance tonale ne la donne. Une arrivée qui est le départ rend l'accord seul, en zéro opération.",
        docEn: "« Sequence » applies the operations written out. « Path » finds the shortest route to the destination chord, in P, L and R: the distance measure proper to Riemann's space, which no tonal distance gives. A destination that is the start returns the chord alone, in zero operations." },
      { nom: "Opérations", nomEn: "Operations", type: "texte", defaut: "PLRLPR", defautEn: "PLRLPR",
        doc: "Les opérations à appliquer, dans l'ordre. P échange majeur et mineur sur la même fondamentale, L et R conduisent vers les accords voisins. « PLPLPL » parcourt le cycle hexatonique et revient au départ. Les composées N, S et H valent chacune un pas : N, « RLP », mène do majeur à fa mineur ; S, « LPR », à do dièse mineur ; H, « LPL », à la bémol mineur, et elles déplacent plus d'une voix. Espaces, virgules et tirets séparent ; une autre lettre fait refuser le composant, et le message la nomme.",
        docEn: "The operations to apply, in order. P swaps major and minor on the same root, L and R lead to the neighbouring chords. « PLPLPL » walks the hexatonic cycle and returns to the start. The compounds N, S and H each count as one step: N, « RLP », leads C major to F minor; S, « LPR », to C sharp minor; H, « LPL », to A flat minor, and they move more than one voice. Spaces, commas and hyphens separate; any other letter makes the node refused, and the message names it." },
      { nom: "Accord d'arrivée", nomEn: "Destination chord", type: "texte", defaut: "G#m", defautEn: "G#m",
        doc: "En mode « Chemin », l'accord à atteindre, une triade majeure ou mineure écrite comme l'accord de départ ; un autre accord est refusé, et le message le nomme. Do majeur et sol dièse mineur n'ont aucune note commune et sont pourtant à trois opérations l'un de l'autre : c'est le pôle hexatonique.",
        docEn: "In « Path » mode, the chord to reach, a major or minor triad written like the starting chord; another chord is refused, and the message names it. C major and G sharp minor share no note and are yet three operations apart: the hexatonic pole." },
      { nom: "Valeur d'un accord", nomEn: "Chord value", type: "nombre", plage: [0.25, 8], pas: 0.25, defaut: 2,
        unite: "temps", uniteEn: "beats",
        doc: "Durée de chaque accord, en temps : 1 vaut une noire, 2 une blanche, 4 une ronde. « Tempo » fixe la durée d'un temps.",
        docEn: "Length of each chord, in beats: 1 is a quarter note, 2 a half note, 4 a whole note. « Tempo » sets the length of a beat." },
      { nom: "Note de base", nomEn: "Base note", type: "nombre", plage: [36, 84], pas: 1, defaut: 60,
        doc: "Hauteur autour de laquelle les accords sont placés. Les voix suivent ensuite le chemin le plus court, ce qui fait entendre la parcimonie.",
        docEn: "Pitch the chords are placed around. The voices then follow the shortest path, which is what makes the parsimony audible." },
      ...PARAMETRES_RENDU,
    ],
    async executer(ctx) {
      const entree = await notesDuMidi(ctx.entree(0));
      const en = langueCourante() === "en";
      const texteDepart = ctx.paramTexte("Accord de départ", "C");
      let depart = lireTriade(texteDepart);
      if (entree && entree.length >= 3) {
        const reconnu = reconnaitre(entree.slice(0, 3).map((n) => n.note));
        if (reconnu) depart = reconnu;
      }
      if (!depart) {
        return { valeurs: [null, null, null], erreur: true,
          message: traduire("msg.tonnetz.accord_illisible_var_0_var_1", texteDepart, en ? "Starting chord" : "Accord de départ") };
      }
      const mode = ctx.paramTexte("Mode", "suite");
      // LE NOMBRE D'OPÉRATIONS S'ACCORDE : « 1 opérations » s'écrivait, et zéro en est une en français.
      const compte = (n: number) => `${n} ${en ? (n === 1 ? "operation" : "operations") : (n <= 1 ? "opération" : "opérations")}`;
      let operations: Operation[] = [];
      let entete = "";
      if (mode === "chemin") {
        const texteArrivee = ctx.paramTexte("Accord d'arrivée", "G#m");
        const arrivee = lireTriade(texteArrivee);
        if (!arrivee) {
          return { valeurs: [null, null, null], erreur: true,
            message: traduire("msg.tonnetz.accord_illisible_var_0_var_1", texteArrivee, en ? "Destination chord" : "Accord d'arrivée") };
        }
        const chemin = cheminLePlusCourt(depart, arrivee);
        if (!chemin) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.tonnetz.sansChemin") };
        // UNE ARRIVÉE QUI EST LE DÉPART REND L'ACCORD SEUL, en zéro opération : elle répondait « Aucune
        // opération lisible ». Décision de Fabien du 2026-11-22, « The chord alone ».
        operations = chemin;
        entete = `${nomTriade(depart)} → ${nomTriade(arrivee)} : ${compte(chemin.length)}`;
      } else {
        // CE QUI N'EST PAS UNE OPÉRATION EST REFUSÉ, ET NOMMÉ ; un texte vide l'est aussi. Revue des
        // notations en texte, 2026-11-22.
        const lu = lireOperations(ctx.paramTexte("Opérations", "PLRLPR"));
        if ("refus" in lu) {
          return { valeurs: [null, null, null], erreur: true, message: traduire("msg.tonnetz.operation_illisible_var_0", lu.refus) };
        }
        if (lu.operations.length === 0) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.tonnetz.sansOperation") };
        operations = lu.operations;
      }

      const suite = parcourir(depart, operations);
      const accords = voixParcimonieuses(suite, Math.round(ctx.paramNombre("Note de base", 60)));
      const duree = ctx.paramNombre("Valeur d'un accord", 2) * 60 / ctx.paramNombre("Tempo", 120);
      const notes: NoteSimple[] = [];
      accords.forEach((accord, i) => {
        for (const note of accord) {
          notes.push({ note, velocite: 90, debut: i * duree, fin: i * duree + duree * 0.95 });
        }
      });
      const lignes = suite.map((t, i) => {
        const op = i === 0 ? "  " : ` ${operations[i - 1]}`;
        return `${op} ${nomTriade(t).padEnd(4)} ${accords[i].join(" ")}   [${notesDe(t).join(",")}]`;
      });
      const [audio, midi] = await rendre(ctx, notes);
      return {
        valeurs: [audio, midi, [entete, ...lignes].filter(Boolean).join("\n")],
        message: traduire("msg.tonnetz.resultat", suite.length, operations.join("") || compte(0)),
      };
    },
  }),
  fiche({
    id: "contrepoint-especes", nom: "Contrepoint d'espèces", nomEn: "Species Counterpoint",
    univers: "Autres", famille: "Théorie",
    resume: "Vérifie un contrepoint de première espèce contre les règles de Fux et annote chaque infraction.",
    resumeEn: "Checks a first-species counterpoint against Fux's rules and annotates every infringement.",
    entrees: [{ nom: "MIDI", type: "midi", requis: false }],
    sorties: [{ nom: "Rapport", nomEn: "Report", type: "texte" }],
    parametres: [
      { nom: "Voix grave", nomEn: "Lower voice", type: "texte", defaut: "C4 D4 E4 F4 E4 D4 C4",
        defautEn: "C4 D4 E4 F4 E4 D4 C4",
        doc: "Le cantus firmus, une note par temps. Un MIDI branché en entrée l'emporte : ses notes sont réparties en deux voix par leur hauteur. Un nom avec son octave, en lettres ou en noms français, avec #, b, ♯ ou ♭ : A3, F#5, Sib2, Ré4. Une note illisible ou sans octave est refusée, et nommée.",
        docEn: "The cantus firmus, one note per beat. A MIDI file on the input wins: its notes are split into two voices by pitch. A name with its octave, in letters or French names, with #, b, ♯ or ♭: A3, F#5, Sib2, Re4. An unreadable note, or one without an octave, is refused and named." },
      { nom: "Voix aiguë", nomEn: "Upper voice", type: "texte", defaut: "G4 F4 G4 A4 G4 B4 C5",
        defautEn: "G4 F4 G4 A4 G4 B4 C5",
        doc: "Le contrepoint, une note par temps, autant de notes que la voix grave. La valeur par défaut est un exercice juste : le composant ne doit rien y trouver. Un nom avec son octave, en lettres ou en noms français, avec #, b, ♯ ou ♭ : A3, F#5, Sib2, Ré4. Une note illisible ou sans octave est refusée, et nommée.",
        docEn: "The counterpoint, one note per beat, as many notes as the lower voice. The default is a correct exercise: the node should find nothing in it. A name with its octave, in letters or French names, with #, b, ♯ or ♭: A3, F#5, Sib2, Re4. An unreadable note, or one without an octave, is refused and named." },
      { nom: "Unissons intérieurs", nomEn: "Inner unisons", type: "choix",
        options: ["Interdits", "Permis"], optionsEn: ["Forbidden", "Allowed"],
        optionIds: ["interdits", "permis"], defaut: "Interdits", defautEn: "Forbidden",
        doc: "Fux interdit l'unisson ailleurs qu'au début et à la fin, parce que les deux voix s'y confondent et que l'on n'entend plus qu'une ligne.",
        docEn: "Fux forbids the unison anywhere but at the start and the end, because the two voices merge there and only one line is heard." },
    ],
    async executer(ctx) {
      // LE SEUL LECTEUR DES NOMS DE NOTES, revue des notations en texte du 2026-11-22. Un nom illisible
      // était jeté, et l'exercice jugé sur une voix amputée, « C4 X4 E4 F4 » sur trois notes contre
      // quatre ; un nom sans octave prenait l'octave 4. Décision de Fabien : il est refusé, et nommé.
      const lire = (texte: string): { hauteurs: number[] } | { refus: string } => {
        const hauteurs: number[] = [];
        for (const mot of texte.split(/[\s,]+/).filter(Boolean)) {
          const lue = hauteurOuRefus(mot);
          if ("refus" in lue) return lue;
          hauteurs.push(lue.midi);
        }
        return { hauteurs };
      };
      let basse: number[], haute: number[];
      const entree = await notesDuMidi(ctx.entree(0));
      if (entree && entree.length > 0) {
        // Deux voix dans un même MIDI : à chaque instant, la plus grave et la plus aiguë.
        const parInstant = new Map<number, number[]>();
        for (const n of entree) {
          const cle = Math.round(n.debut * 100);
          parInstant.set(cle, [...(parInstant.get(cle) ?? []), n.note]);
        }
        const instants = [...parInstant.keys()].sort((a, b) => a - b);
        basse = instants.map((i) => Math.min(...parInstant.get(i)!));
        haute = instants.map((i) => Math.max(...parInstant.get(i)!));
      } else {
        const grave = lire(ctx.paramTexte("Voix grave", "C4 D4 E4 F4 E4 D4 C4"));
        if ("refus" in grave) return { valeurs: [null], erreur: true, message: grave.refus };
        const aigue = lire(ctx.paramTexte("Voix aiguë", "G4 F4 G4 A4 G4 B4 C5"));
        if ("refus" in aigue) return { valeurs: [null], erreur: true, message: aigue.refus };
        basse = grave.hauteurs;
        haute = aigue.hauteurs;
      }
      if (basse.length === 0 || haute.length === 0) {
        return { valeurs: [null], erreur: true, message: traduire("msg.contrepoint.vide") };
      }
      const infractions = verifier(basse, haute, {
        unissonsInterieurs: ctx.paramTexte("Unissons intérieurs", "interdits") === "permis",
      });
      const b = bilan(infractions);
      const en = langueCourante() === "en";
      const rapport = infractions.length === 0
        ? (en ? "No infringement: the exercise respects the rules of first species."
          : "Aucune infraction : l'exercice respecte les règles de la première espèce.")
        : infractions.map((i) => `${i.gravite === "erreur" ? "✗" : "·"} ${en ? i.en : i.fr}`).join("\n");
      return {
        valeurs: [rapport],
        message: traduire("msg.contrepoint.resultat", b.erreurs, b.avis),
      };
    },
  }),
  fiche({
    id: "canon-pavage", nom: "Canon par pavage", nomEn: "Tiling Canon",
    univers: "Entrées", famille: "Génération",
    resume: "Construit un canon rythmique où chaque pulsation est frappée par une voix et une seule.",
    resumeEn: "Builds a rhythmic canon where each pulse is struck by one voice and one only.",
    entrees: [],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "MIDI", type: "midi" },
      { nom: "Grille", nomEn: "Grid", type: "texte" },
    ],
    parametres: [
      { nom: "Pulsations", nomEn: "Pulses", type: "nombre", plage: [2, 48], pas: 1, defaut: 12,
        doc: "Longueur du cycle. Le motif et les entrées doivent le paver exactement : leur produit vaut donc toujours ce nombre.",
        docEn: "Cycle length. The motif and the entries must tile it exactly: their product therefore always equals this number." },
      { nom: "Motif", nomEn: "Motif", type: "texte", defaut: "0 1 2", defautEn: "0 1 2",
        doc: "Les positions frappées par une voix, en numéros de pulsation entiers, de 0 à « Pulsations » moins un, séparés par des espaces, des virgules ou des points-virgules. Vide, le composant cherche lui-même un motif qui pave. Un motif dont un jeton ne se lit pas, ou qui sort du cycle, est refusé, et le message le nomme ; un motif qui ne pave pas est refusé aussi.",
        docEn: "The positions struck by one voice, as whole pulse numbers, from 0 to « Pulses » minus one, separated by spaces, commas or semicolons. Empty, the node searches for a tiling motif itself. A motif with an unreadable token, or one that leaves the cycle, is refused, and the message names it; a motif that does not tile is refused too." },
      { nom: "Taille cherchée", nomEn: "Searched size", type: "nombre", plage: [2, 12], pas: 1, defaut: 3,
        doc: "Nombre de frappes par voix, quand le motif est laissé vide. Il doit diviser le nombre de pulsations.",
        docEn: "Number of onsets per voice, when the motif is left empty. It must divide the number of pulses." },
      { nom: "Valeur d'un pas", nomEn: "Step value", type: "nombre", plage: [0.1, 2], pas: 0.05, defaut: 0.4,
        unite: "temps", uniteEn: "beats",
        doc: "Durée d'une pulsation, en temps : 1 vaut une noire, 0,5 une croche, 0,25 une double croche. « Tempo » fixe la durée d'un temps.",
        docEn: "Length of one pulse, in beats: 1 is a quarter note, 0.5 an eighth, 0.25 a sixteenth. « Tempo » sets the length of a beat." },
      { nom: "Répétitions", nomEn: "Repeats", type: "nombre", plage: [1, 16], pas: 1, defaut: 4,
        doc: "Nombre de tours joués.", docEn: "Number of cycles played." },
      { nom: "Hauteurs", nomEn: "Pitches", type: "texte", defaut: "60 64 67 72", defautEn: "60 64 67 72",
        doc: "Une hauteur par voix, en numéro MIDI de 0 à 127 ou en nom de note avec son octave, « C4 », « Do4 ». C'est ce qui rend le pavage audible : à hauteur unique, on n'entendrait qu'une pulsation régulière, ce qu'est justement tout canon par pavage, sans entendre qu'elle est partagée. Une hauteur décimale sonne telle quelle ; le fichier MIDI la porte aussi, par la touche la plus proche et le pitch bend pour le reste, et le message le dit. Une liste vide, ou dont un jeton ne se lit pas, est refusée.",
        docEn: "One pitch per voice, as a MIDI number from 0 to 127 or a note name with its octave, « C4 ». This is what makes the tiling audible: on a single pitch one would hear only a steady pulse, which is exactly what every tiling canon is, without hearing that it is shared. A decimal pitch sounds as written; the MIDI file carries it too, through the nearest key and the pitch bend for the rest, and the message says so. An empty list, or one with an unreadable token, is refused." },
      ...PARAMETRES_RENDU,
    ],
    async executer(ctx) {
      const n = Math.round(ctx.paramNombre("Pulsations", 12));
      // LE MOTIF, PAR LE SEUL LECTEUR DES LISTES. Revue des notations en texte, 2026-11-22 : « 0;1;2 »
      // se lisait « 0 », « 1.5 » se lisait 1, un jeton illisible était jeté, et un motif tout
      // illisible lançait la recherche comme s'il était vide. Une position hors du cycle se repliait :
      // décision de Fabien du même jour, « Refuse it, named ». Le vide seul, que la documentation
      // définit, fait chercher.
      const reglageMotif = "Motif";
      const texte = ctx.paramTexte("Motif", "0 1 2").trim();
      let motif: number[];
      if (!texte) {
        const trouves = chercherMotifs(n, Math.round(ctx.paramNombre("Taille cherchée", 3)), 1);
        if (trouves.length === 0) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.canon.introuvable") };
        motif = trouves[0];
      } else {
        const lu = lireListe(texte, "positions", reglageMotif);
        if ("refus" in lu) return { valeurs: [null, null, null], erreur: true, message: lu.refus };
        const hors = lu.valeurs.filter((p) => p >= n);
        if (hors.length) {
          return { valeurs: [null, null, null], erreur: true, message: traduire("msg.motif.hors_cycle_var_0_var_1_var_2", reglageMotif, hors.slice(0, 3).map((p) => `« ${p} »`).join(", "), n - 1) };
        }
        motif = lu.valeurs;
      }
      // UN MOTIF QUI NE PAVE PAS EST UN REFUS, en erreur : il partait sans le drapeau, et le nœud
      // s'annonçait vert sans rien rendre.
      const canon = construire(motif, n);
      if (!canon) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.canon.nePavePas", motif.join(" "), n) };
      // LES HAUTEURS, PAR LE SEUL LECTEUR DES LISTES. Revue des notations en texte, 2026-11-22 :
      // « 60;64;67;72 » mettait les quatre voix sur do, un jeton illisible décalait les voix, 200
      // s'écrivait dans le fichier MIDI, et une liste vide jouait do. Décision de Fabien du même jour,
      // « Keep it in the sound » : une hauteur décimale sonne telle quelle. Le fichier MIDI, qui ne
      // porte que des touches entières, l'arrondissait ; depuis le 2026-12-05, il en écrit le reste par
      // le pitch bend, et le message le dit. Les notes d'un canon ne se recouvrent pas : aucune n'est
      // déplacée par celle qui la suit.
      const en = langueCourante() === "en";
      const lue = lireListe(ctx.paramTexte("Hauteurs", "60 64 67 72"), "hauteurs", en ? "Pitches" : "Hauteurs");
      if ("refus" in lue) return { valeurs: [null, null, null], erreur: true, message: lue.refus };
      const hauteurs = lue.valeurs;
      const pas = ctx.paramNombre("Valeur d'un pas", 0.4) * 60 / ctx.paramNombre("Tempo", 120);
      const notes = canonEnNotes(canon, pas, hauteurs, Math.round(ctx.paramNombre("Répétitions", 4)));
      const fractions = [...new Set(hauteurs.filter((h) => !Number.isInteger(h)))];
      const grille = [
        `${en ? "Motif" : "Motif"} : ${canon.rythme.join(" ")}`,
        `${en ? "Entries" : "Entrées"} : ${canon.entrees.join(" ")}`,
        `${canon.entrees.length} ${en ? "voices" : "voix"} × ${canon.rythme.length} ${en ? "onsets" : "frappes"} = ${canon.n}`,
        canon.vuza
          ? (en ? "Aperiodic motif and entries: a Vuza canon." : "Motif et entrées apériodiques : un canon de Vuza.")
          : (en ? "Periodic motif or entries: an ordinary tiling." : "Motif ou entrées périodiques : un pavage ordinaire."),
        "",
        canonEnTexte(canon),
      ].join("\n");
      const [audio, midi] = await rendre(ctx, notes);
      return {
        valeurs: [audio, midi, grille],
        message: traduire("msg.canon.resultat", canon.entrees.length, canon.rythme.length, canon.n)
          + (fractions.length ? ` · ${traduire("msg.canon.midi_bend_var_0", fractions.join(", "))}` : ""),
      };
    },
  }),
  fiche({
    id: "serie-infinie", nomDicte: "série de l'infini", nomDicteEn: "infinity series", nom: "Série de l'infini (Nørgård)", nomEn: "Infinity Series (Nørgård)",
    univers: "Entrées", famille: "Génération",
    resume: "Engendre la suite auto-similaire de Per Nørgård, et ses voix plus lentes qui forment un canon exact.",
    resumeEn: "Generates Per Nørgård's self-similar sequence, and its slower voices which form an exact canon.",
    entrees: [],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "MIDI", type: "midi" },
      { nom: "Suite", nomEn: "Sequence", type: "texte" },
    ],
    parametres: [
      { nom: "Notes", nomEn: "Notes", type: "nombre", plage: [4, 1000], pas: 1, defaut: 64,
        doc: "Nombre de termes engendrés.", docEn: "Number of terms generated." },
      { nom: "Voix", nomEn: "Voices", type: "nombre", plage: [1, 3], pas: 1, defaut: 1,
        doc: "Superpose la suite prise un terme sur un, sur deux et sur quatre. Ce n'est pas un effet : au pas 4, la suite se retrouve identique à elle-même, si bien que la voix lente est la même mélodie et que le contrepoint se tient tout seul. C'est le procédé de la Deuxième Symphonie.",
        docEn: "Superimposes the sequence taken every term, every two and every four. This is not an effect: at stride 4 the sequence comes back identical to itself, so the slow voice is the same melody and the counterpoint holds by itself. It is the procedure of the Second Symphony." },
      { ...PARAMETRE_TONIQUE,
        doc: "La note d'où part la suite, dont le premier terme vaut toujours zéro.",
        docEn: "The note the sequence starts from, its first term always being zero." },
      { nom: "Octave", nomEn: "Octave", type: "nombre", plage: [2, 6], pas: 1, defaut: 4,
        doc: "Octave de la tonique.", docEn: "Octave of the tonic." },
      { nom: "Lecture", nomEn: "Reading", type: "choix",
        options: ["Demi-tons", "Degrés de la gamme"], optionsEn: ["Semitones", "Scale degrees"],
        optionIds: ["demi-tons", "degres"], defaut: "Demi-tons", defautEn: "Semitones",
        doc: "En demi-tons, la suite se déploie chromatiquement et sort de toute tonalité : c'est la lecture de Nørgård. En degrés, chaque entier compte un degré de la gamme et le résultat reste tonal, même structure, tout autre caractère. Lorsque « Gamme » vaut « Chromatique », les deux lectures rendent les mêmes notes, chaque degré y valant un demi-ton.",
        docEn: "In semitones the sequence unfolds chromatically and leaves any key behind: that is Nørgård's reading. In degrees each integer counts a scale step and the result stays tonal, same structure, quite another character. When « Scale » is « Chromatic », both readings give the same notes, each degree there being a semitone." },
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        options: ["Majeure", "Mineure", "Pentatonique", "Chromatique", ...GAMMES_SERIE_AJOUTEES.map((g) => g.fr)],
        optionsEn: ["Major", "Minor", "Pentatonic", "Chromatic", ...GAMMES_SERIE_AJOUTEES.map((g) => g.en)],
        // LES IDENTIFIANTS SONT CEUX DE `audio/gammes.ts`, et ils ne l'étaient pas : cette liste de
        // quatre était écrite à la main avec des alias, et le plancher de longueur du registre des
        // nomenclatures la laissait passer, puisqu'il ne regardait que les listes de cinq et plus.
        optionIds: ["majeur", "mineur", "pentatonique-majeure", "chromatique", ...GAMMES_SERIE_AJOUTEES.map((g) => g.id)],
        optionsHeritees: { majeure: "majeur", mineure: "mineur", pentatonique: "pentatonique-majeure" },
        defaut: "Majeure", defautEn: "Major",
        doc: "La gamme employée en lecture par degrés. Sans effet quand « Lecture » vaut « Demi-tons ».", docEn: "The scale used when reading by degrees. Without effect when « Reading » is « Semitones »." },
      { nom: "Valeur d'une note", nomEn: "Note value", type: "nombre", plage: [0.1, 4], pas: 0.05, defaut: 0.5,
        unite: "temps", uniteEn: "beats",
        doc: "Durée de chaque note de la voix rapide, en temps : 1 vaut une noire, 0,5 une croche, 0,25 une double croche. « Tempo » fixe la durée d'un temps.",
        docEn: "Length of each note of the fast voice, in beats: 1 is a quarter note, 0.5 an eighth, 0.25 a sixteenth. « Tempo » sets the length of a beat." },
      ...PARAMETRES_RENDU,
    ],
    async executer(ctx) {
      const longueur = Math.round(ctx.paramNombre("Notes", 64));
      const nombreVoix = Math.round(ctx.paramNombre("Voix", 1));
      const tonique = (parseInt(ctx.paramTexte("Tonique", "0"), 10) || 0)
        + (Math.round(ctx.paramNombre("Octave", 4)) + 1) * 12;
      const mode = ctx.paramTexte("Lecture", "demi-tons") as ModeHauteur;
      const gamme = degresDeGamme(ctx.paramTexte("Gamme", "majeur"), "majeur");
      const duree = ctx.paramNombre("Valeur d'une note", 0.5) * 60 / ctx.paramNombre("Tempo", 120);

      const notes: NoteSimple[] = [];
      for (let v = 0; v < nombreVoix; v++) {
        const pas = 2 ** v;
        const combien = Math.max(2, Math.floor(longueur / pas));
        const valeurs = voix(combien, pas);
        // Chaque voix est d'autant plus lente et plus grave qu'elle prend un terme sur plus.
        const hauteurs = versHauteurs(valeurs, tonique - 12 * v, mode, gamme);
        hauteurs.forEach((note, i) => {
          notes.push({
            note, velocite: v === 0 ? 96 : 76,
            debut: i * duree * pas, fin: i * duree * pas + duree * pas * 0.9,
          });
        });
      }
      const valeurs = serie(longueur);
      const s = statistiques(valeurs);
      const en = langueCourante() === "en";
      const texte = [
        valeurs.slice(0, 64).join(" ") + (longueur > 64 ? " …" : ""),
        "",
        `${en ? "Range" : "Étendue"} : ${s.minimum} … ${s.maximum} · ${s.distinctes} ${
          en ? "distinct values" : "valeurs distinctes"}`,
        en
          ? "Every fourth term repeats the sequence identically; every second term gives its inversion."
          : "Un terme sur quatre redonne la suite à l'identique ; un terme sur deux donne son inversion.",
      ].join("\n");
      const [audio, midi] = await rendre(ctx, notes);
      return {
        valeurs: [audio, midi, texte],
        message: traduire("msg.norgard.resultat", notes.length, nombreVoix, s.minimum, s.maximum),
      };
    },
  }),
  fiche({
    id: "auto-similarite", nom: "Matrice d'auto-similarité", nomEn: "Self-Similarity Matrix",
    univers: "Visualisation", famille: "Analyse",
    resume: "Dessine la forme d'un morceau et en détecte les articulations, par la méthode de Foote.",
    resumeEn: "Draws a piece's form and detects its boundaries, by Foote's method.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "Matrice", nomEn: "Matrix", type: "image" },
      { nom: "Structure", nomEn: "Structure", type: "texte" },
    ],
    parametres: [
      { nom: "Trame", nomEn: "Frame", type: "nombre", plage: [0.1, 2], pas: 0.1, defaut: 0.5, unite: "s",
        doc: "Durée d'une trame d'analyse. Courte, on voit le détail des accords ; longue, on voit les grandes sections. C'est le réglage qui décide de l'échelle à laquelle on regarde la forme.",
        docEn: "Length of one analysis frame. Short, the chord detail shows; long, the large sections do. This setting decides the scale at which the form is looked at." },
      { nom: "Taille du noyau", nomEn: "Kernel size", type: "nombre", plage: [2, 40], pas: 1, defaut: 8, unite: " trames", uniteEn: " frames",
        doc: "Demi-largeur du noyau en damier glissé le long de la diagonale. Il ne s'accorde qu'aux endroits où « avant » et « après » se ressemblent chacun sans se ressembler entre eux ; c'est-à-dire aux frontières.",
        docEn: "Half-width of the checkerboard kernel slid along the diagonal. It only matches where « before » and « after » each resemble themselves without resembling each other; that is, at boundaries." },
      { nom: "Seuil", nomEn: "Threshold", type: "nombre", plage: [1, 99], pas: 1, defaut: 40, unite: "%",
        doc: "Hauteur minimale d'un pic pour être retenu comme frontière. Bas, on découpe finement ; haut, on ne garde que les articulations franches.",
        docEn: "Minimum peak height to count as a boundary. Low, the cut is fine; high, only the clear articulations remain." },
      { nom: "Écart minimal", nomEn: "Minimum gap", type: "nombre", plage: [1, 40], pas: 1, defaut: 6, unite: " trames", uniteEn: " frames",
        doc: "Distance minimale entre deux frontières. Un pic large donne sinon trois ou quatre maxima qui décrivent tous la même articulation.",
        docEn: "Minimum distance between two boundaries. A broad peak otherwise gives three or four maxima all describing the same articulation." },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 3 });
      if (sansEntree(audio)) return audio;
      const dureeTrame = ctx.paramNombre("Trame", 0.5);
      // HORS DU FIL : le premier canal part copié, et toute l'analyse se fait dans le worker,
      // jusqu'au dessin de la matrice. Seul le texte, qui suit la langue, se rédige ici. Sans
      // worker, en test, la même analyse tourne dans le fil.
      const r = await parUneFois<DemandeAutoSimilarite, ResultatAutoSimilarite>({
        mono: audio.getChannelData(0), sampleRate: audio.sampleRate, dureeTrame,
        noyau: ctx.paramNombre("Taille du noyau", 8), seuil: ctx.paramNombre("Seuil", 40),
        ecartMinimal: ctx.paramNombre("Écart minimal", 6),
      }, {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/auto-similarite-worker.ts", import.meta.url), { type: "module" }),
        calcul: analyserAutoSimilarite,
      });
      if (r.svg === null) return { valeurs: [null, null, null], message: traduire("msg.similarite.tropCourt") };
      const { parties, frontieres: trouvees, nombreTrames } = r;
      const en = langueCourante() === "en";
      const temps = (trame: number) => `${(trame * dureeTrame).toFixed(1)} s`;
      const texte = [
        `${nombreTrames} ${en ? "frames of" : "trames de"} ${dureeTrame.toFixed(1)} s · ${
          parties.length} ${en ? "sections" : "sections"}`,
        "",
        ...parties.map((p, i) => `${en ? "Section" : "Section"} ${i + 1} : ${temps(p.debut)} → ${temps(p.fin)}`),
        "",
        trouvees.length === 0
          ? (en ? "No boundary found: either the piece is homogeneous, or the threshold is too high."
            : "Aucune frontière trouvée : soit le morceau est homogène, soit le seuil est trop haut.")
          : `${en ? "Boundaries" : "Frontières"} : ${trouvees.map(temps).join(" · ")}`,
      ].join("\n");
      return {
        valeurs: [audio, r.svg, texte],
        message: traduire("msg.similarite.resultat", parties.length, nombreTrames),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
