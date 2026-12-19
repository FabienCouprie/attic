// plugins/boucle-collection-sequence.ts — Un traitement par lot sur un dossier de pièces, lues en séquences.
//
// CE QUE LE CORPUS NE FAISAIT PAS. « Fabriquer un corpus » parcourt aussi un dossier, mais il lit tout à
// la première passe, s'arrête à 256 pièces, ne prend que du MIDI et ne se referme que par sa propre fin.
// Le lot charge une pièce à la fois, sans plafond, et n'importe quelle fin le referme. Décision de
// Fabien du 2026-12-19 : une vraie paire, comme pour le son et le MIDI.
//
// LA LECTURE EST CELLE DE « LIRE UN CORPUS » (`lirePiece`) : un fichier MIDI donne une voix par piste,
// une partition une voix par partie. L'écriture est celle de « Fabriquer un corpus ».

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { mettreSequencesBoutABout } from "../audio/boucle-sequence-assemblage";
import { sequenceVersMidiParVoix } from "../audio/corpus-midi";
import { sequenceVersMusicXMLParVoix } from "../audio/musicxml-parties";
import { dureeSequence, estSequence, type Sequence } from "../audio/sequence";
import { compterVoix } from "../audio/voix";
import { langueCourante } from "../i18n";
import { REGLAGE_GRAINES_DES_PASSES } from "./boucleSequencesGlobal";
import { lirePiece } from "./lire-corpus";
import { passeDuDebut } from "./lot-debut";
import { ecrireLeFichierDeLaPasse } from "./lot-fichier-par-passe";
import { pontDuRassemblement, rassemblerEnUnFichier } from "./lot-rassemblement";
import { rassembleurEnReecriture } from "./lot-reecriture";
import {
  REGLAGE_DOSSIER_DU_FICHIER, REGLAGE_DOSSIER_SORTIE, REGLAGE_FORMAT_SEQUENCE, REGLAGE_ORDRE_DES_PASSES,
  REGLAGE_SI_EXISTE, REGLAGE_SI_LE_FICHIER_EXISTE, REGLAGE_SUFFIXE,
} from "./lot-reglages";
import { FICHE_LOT_SEQUENCE_DEBUT, FICHE_LOT_SEQUENCE_FIN, FICHE_LOT_SEQUENCE_FIN_UN_FICHIER, lotCourant } from "./lotGlobal";

const en = () => langueCourante() === "en";
const PORT = { nom: "Séquence", nomEn: "Sequence", type: "sequence" } as const;
const JOURNAL = { nom: "Journal", nomEn: "Log", type: "texte" } as const;

const EXTENSION = { midi: "mid", musicxml: "musicxml" } as const;
type FormatEcrit = keyof typeof EXTENSION;
const formatDe = (choix: string): FormatEcrit => (choix === "musicxml" ? "musicxml" : "midi");

/** Les octets d'une séquence dans le format demandé. `titre` est celui de la partition. */
const octetsDe = async (s: Sequence, format: FormatEcrit, titre: string): Promise<Uint8Array> =>
  format === "midi" ? sequenceVersMidiParVoix(s) : new TextEncoder().encode(sequenceVersMusicXMLParVoix(s, { titre }));

const SANS_NOTE = () => (en() ? "the sequence has no note" : "la séquence n'a aucune note");
const comptes = (s: Sequence) => {
  const voix = compterVoix(s);
  return `${s.notes.length} notes${voix > 1 ? ` · ${voix} ${en() ? "voices" : "voix"}` : ""} · ${dureeSequence(s).toFixed(1)} s`;
};

export const fiches: FicheAudio[] = [
  fiche({
    id: FICHE_LOT_SEQUENCE_DEBUT, nom: "Début de boucle collection de séquences", nomEn: "Sequence Collection Loop Start",
    univers: "Collections", famille: "Conversion",
    resume: "Ouvre un traitement par lot : le graphe est exécuté une fois par fichier MIDI ou MusicXML du dossier, et ce composant rend la séquence de la passe en cours.",
    resumeEn: "Opens a batch: the graph is run once per MIDI or MusicXML file in the folder, and this node returns the sequence of the current pass.",
    notice: "Applique un graphe à chaque pièce d'un dossier, lue en séquence. Ce composant ouvre le lot, et une fin de boucle collection le referme : tout ce qui est placé entre les deux est exécuté une fois par fichier, l'un après l'autre. La mémoire d'une passe est rendue avant la suivante, et le nombre de fichiers n'a pas de plafond.\n\n"
      + "N'importe quelle fin de boucle collection referme ce lot. « Fin de boucle collection de séquences » écrit un fichier MIDI ou MusicXML par passe ; quand la chaîne rend du son ou du MIDI, la fin du même type écrit le résultat.\n\n"
      + "Une boucle peut se placer dans le lot, quel que soit son type : boucle de graphe, boucle par voix, par créneau ou par cercle. Elle est alors menée entière pour chaque fichier.\n\n"
      + "« Dossier » désigne le dossier lu. Un fichier MIDI, .mid ou .midi, donne une voix par piste qui porte des notes, ses changements de tempo suivis. Une partition MusicXML, .musicxml, .xml ou .mxl, donne une voix par partie. Les autres fichiers sont ignorés.\n\n"
      + "« Ordre » dit l'ordre des passes, qui est celui des noms. « Alphabétique » compare les noms caractère par caractère : « Piste 10 » y passe avant « Piste 2 ». « Numérique » lit les chiffres comme des nombres : « Piste 2 » passe avant « Piste 10 ».\n\n"
      + "« Graines » dit ce que deviennent les graines des composants rejoués à chaque passe : « Une par passe » mêle le numéro de la passe à chacune, « Identiques » leur donne à toutes la même. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.\n\n"
      + "Un graphe ne mène qu'un lot : quand plusieurs débuts de boucle collection y sont posés, le premier le mène, et les autres le disent sans rien rendre.\n\n"
      + "La sortie « Séquence » rend la pièce de la passe. Le message donne le rang de la passe, le nom du fichier, son nombre de notes, de voix et sa durée. Un fichier illisible ou sans note met la passe en échec, et le lot continue avec le suivant.",
    noticeEn: "Applies a graph to every piece in a folder, read as a sequence. This node opens the batch, and a collection loop end closes it: everything placed between the two is run once per file, one after another. The memory of a pass is released before the next one, and the number of files has no ceiling.\n\n"
      + "Any collection loop end closes this batch. « Sequence Collection Loop End » writes one MIDI or MusicXML file per pass; when the chain returns a sound or MIDI, the end of the same type writes the result.\n\n"
      + "A loop can be placed inside the batch, whatever its type: graph loop, loop by voice, by slot or by circle. It is then run whole for each file.\n\n"
      + "« Folder » names the folder read. A MIDI file, .mid or .midi, gives one voice per track that carries notes, its tempo changes followed. A MusicXML score, .musicxml, .xml or .mxl, gives one voice per part. Other files are ignored.\n\n"
      + "« Order » sets the order of the passes, which is that of the names. « Alphabetical » compares names character by character: « Track 10 » comes before « Track 2 ». « Numeric » reads digits as numbers: « Track 2 » comes before « Track 10 ».\n\n"
      + "« Seeds » says what becomes of the seeds of the nodes replayed at each pass: « One per pass » mixes the number of the pass into each, « Identical » gives them all the same one. A seed at zero is drawn once for all the passes, and putting it back makes them all again.\n\n"
      + "A graph leads only one batch: when several collection loop starts are laid in it, the first one leads it, and the others say so and return nothing.\n\n"
      + "The « Sequence » output returns the piece of the pass. The message gives the rank of the pass, the name of the file, its number of notes, of voices, and its duration. A file that is unreadable or has no note fails the pass, and the batch goes on with the next one.",
    entrees: [], sorties: [PORT],
    parametres: [
      { nom: "Dossier", nomEn: "Folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier dont chaque pièce sera traitée. Les extensions reconnues sont .mid, .midi, .musicxml, .xml et .mxl. Le nombre de passes est le nombre de fichiers trouvés, et il se lit sur ce composant dès le lancement.",
        docEn: "The folder whose every piece will be processed. The recognised extensions are .mid, .midi, .musicxml, .xml and .mxl. The number of passes is the number of files found, and it is shown on this node as soon as the run starts." },
      REGLAGE_ORDRE_DES_PASSES,
      REGLAGE_GRAINES_DES_PASSES,
    ],
    async executer(ctx) {
      const passe = passeDuDebut(ctx.noeud.id, en() ? "No MIDI or MusicXML file in this folder." : "Aucun fichier MIDI ou MusicXML dans ce dossier.");
      if (passe.refus) return passe.refus;
      const { fichier, rang } = passe;
      const api = window.api;
      if (!api?.lireBinaire || !api.lireTexte) return { valeurs: [null], message: en() ? "Electron required." : "Electron requis." };
      const echouer = (raison: string) => ({ valeurs: [null], erreur: true, message: `${rang} · ${fichier.nom}\n${raison}` });
      try {
        // L'ANALYSEUR DIT EN ANGLAIS quel octet lui manque ; c'est le fichier qui compte ici.
        const piece = await lirePiece(api, fichier.chemin, fichier.nom).catch(() => ({ refus: en() ? "unreadable file" : "fichier illisible" }));
        if ("refus" in piece) return echouer(piece.refus);
        if (piece.sequence.notes.length === 0) return echouer(en() ? "no note" : "aucune note");
        return { valeurs: [piece.sequence], message: `${rang} · ${fichier.nom}\n${comptes(piece.sequence)}` };
      } catch (e: unknown) {
        return echouer(e instanceof Error ? e.message : String(e));
      }
    },
  }),
  fiche({
    id: FICHE_LOT_SEQUENCE_FIN, nom: "Fin de boucle collection de séquences", nomEn: "Sequence Collection Loop End",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot : écrit la séquence de chaque passe en fichier MIDI ou MusicXML dans le dossier de sortie, sous le nom du fichier d'origine.",
    resumeEn: "Closes a batch: writes each pass's sequence as a MIDI or MusicXML file into the output folder, under the source file's name.",
    notice: "Écrit la séquence de chaque passe d'un lot dans le dossier de sortie. Ce composant referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début.\n\n"
      + "« Format » dit ce qui est écrit. « MIDI » écrit une piste par voix, chacune sur son canal, sous l'extension .mid. « MusicXML » écrit une partition, une partie par voix, en clé de fa pour une voix dont la plupart des notes sont sous le do central, sous l'extension .musicxml ; elle porte pour titre le nom du fichier.\n\n"
      + "Le nom d'un fichier écrit est celui de sa source, l'extension remplacée. « Suffixe » s'ajoute avant l'extension.\n\n"
      + "« Dossier sortie » est le dossier où les fichiers sont écrits. Il doit différer du dossier d'entrée, et le composant refuse s'ils sont les mêmes : chaque résultat y remplacerait sa propre source.\n\n"
      + "« Si le fichier existe » décide quand un fichier de ce nom se trouve déjà dans le dossier de sortie : « Signaler une erreur » refuse la passe et laisse le fichier intact, « Écraser » le remplace. Un fichier écrit par le lot en cours n'est remplacé dans aucun cas : deux sources dont les noms ne diffèrent que par l'extension donnent le même nom de sortie, et le journal nomme la seconde.\n\n"
      + "Quand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, l'écriture attend la dernière de ses passes, qui porte le résultat entier.\n\n"
      + "Une passe qui échoue avant ce composant, ou dont la séquence n'a aucune note, n'écrit rien, et le journal la nomme sur sa ligne.\n\n"
      + "La sortie « Journal » donne une ligne par passe : le nom du fichier écrit, son nombre de notes, de voix et sa durée, ou la raison du refus.",
    noticeEn: "Writes each pass's sequence of a batch into the output folder. This node closes the batch opened by a collection loop start, whatever the type of that start.\n\n"
      + "« Format » says what is written. « MIDI » writes one track per voice, each on its channel, with the .mid extension. « MusicXML » writes a score, one part per voice, in bass clef for a voice most of whose notes are below middle C, with the .musicxml extension; its title is the name of the file.\n\n"
      + "A written file's name is its source's, with the extension replaced. « Suffix » is added before the extension.\n\n"
      + "« Output folder » is the folder where the files are written. It must differ from the input folder, and the node refuses if they are the same: each result would replace its own source there.\n\n"
      + "« If the file exists » decides when a file of that name is already in the output folder: « Report an error » refuses the pass and leaves the file intact, « Overwrite » replaces it. A file written by the current batch is never replaced: two sources whose names differ only by their extension give the same output name, and the log names the second one.\n\n"
      + "When a loop by voice, by slot or by circle stands between the start of the batch and this node, writing waits for the last of its passes, which carries the whole result.\n\n"
      + "A pass that fails before this node, or whose sequence has no note, writes nothing, and the log names it on its line.\n\n"
      + "The « Log » output gives one line per pass: the name of the file written, its number of notes, of voices, and its duration, or the reason for the refusal.",
    entrees: [PORT], sorties: [JOURNAL],
    // Une passe en échec en amont arrive ici et se nomme au journal : voir `IndicesMoteur`.
    recoitLesEchecs: true,
    parametres: [REGLAGE_DOSSIER_SORTIE, REGLAGE_FORMAT_SEQUENCE, REGLAGE_SI_EXISTE, REGLAGE_SUFFIXE],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const format = formatDe(ctx.paramTexte("Format", "midi"));
      return ecrireLeFichierDeLaPasse<Sequence>({
        noeudId: ctx.noeud.id, en: en(), echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        valeur: estSequence(entree) ? entree : null,
        dossier: ctx.paramTexte("Dossier sortie", ""), suffixe: ctx.paramTexte("Suffixe", ""), extension: EXTENSION[format],
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser", api: window.api,
        async produire(sequence, nom) {
          if (sequence.notes.length === 0) throw new Error(SANS_NOTE());
          return { octets: await octetsDe(sequence, format, nom.replace(/\.[^.]+$/, "")), detail: comptes(sequence) };
        },
      });
    },
  }),
  fiche({
    id: FICHE_LOT_SEQUENCE_FIN_UN_FICHIER, nom: "Fin de boucle collection de séquences, un seul fichier", nomEn: "Sequence Collection Loop End, Single File",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot en mettant bout à bout les séquences de toutes les passes dans un seul fichier MIDI ou MusicXML.",
    resumeEn: "Closes a batch by putting every pass's sequence end to end in a single MIDI or MusicXML file.",
    notice: "Met bout à bout, dans un seul fichier, la séquence de chaque passe d'un lot, dans l'ordre des passes. Ce composant referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début.\n\n"
      + "Les voix se continuent d'un résultat au suivant, par leur rang : la première voix de chacun s'écrit sur la même piste ou la même partie. Chaque résultat commence où finit le précédent, silence de fin compris.\n\n"
      + "« Format » dit ce qui est écrit. « MIDI » écrit une piste par voix, sous l'extension .mid. « MusicXML » écrit une partition, une partie par voix, sous l'extension .musicxml ; elle porte pour titre le nom du fichier.\n\n"
      + "Le fichier porte le tempo du premier résultat. Les notes des autres gardent leur durée en secondes, et le journal dit à la fin combien ont été écrits à un autre tempo que le leur.\n\n"
      + "« Silence » ajoute un temps de repos entre deux résultats, en secondes. À zéro, ils se touchent.\n\n"
      + "« Dossier sortie » est le dossier où le fichier est écrit, et « Nom » son nom, auquel l'extension du format s'ajoute. Le dossier de sortie doit différer du dossier d'entrée : un lot suivant y prendrait le fichier pour une source. « Si le fichier existe » décide au premier résultat joint : « Signaler une erreur » laisse le fichier existant intact et ne joint rien, « Écraser » le remplace à la fin du lot. Un fichier que le lot en cours écrit déjà, par une autre fin réglée sur le même nom, n'est remplacé dans aucun cas : la seconde fin ne joint rien et le dit.\n\n"
      + "Jusqu'à la fin du lot, le fichier s'écrit à côté, sous un nom de travail : « compilation.attic-lot.mid » pour « compilation ». Il ne prend son nom qu'à la fin d'un lot complet ; un fichier existant de ce nom garde jusque-là son contenu. Un lot arrêté laisse sous le nom de travail un fichier lisible qui contient ce qui a été joint.\n\n"
      + "Quand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, seul est joint le résultat de la dernière de ses passes, qui est le résultat entier.\n\n"
      + "Une passe qui échoue avant ce composant, ou dont la séquence n'a aucune note, n'est pas jointe, et le journal la nomme sur sa ligne.\n\n"
      + "La sortie « Journal » donne le chemin du fichier, puis une ligne par passe avec sa durée et son nombre de notes.",
    noticeEn: "Puts each pass's sequence of a batch end to end in a single file, in the order of the passes. This node closes the batch opened by a collection loop start, whatever the type of that start.\n\n"
      + "Voices continue from one result to the next, by their rank: the first voice of each is written on the same track or the same part. Each result starts where the previous one ends, closing silence included.\n\n"
      + "« Format » says what is written. « MIDI » writes one track per voice, with the .mid extension. « MusicXML » writes a score, one part per voice, with the .musicxml extension; its title is the name of the file.\n\n"
      + "The file carries the tempo of the first result. The notes of the others keep their duration in seconds, and the log says at the end how many were written at a tempo other than their own.\n\n"
      + "« Silence » adds a rest between two results, in seconds. At zero they touch.\n\n"
      + "« Output folder » is the folder where the file is written, and « Name » its name, to which the extension of the format is added. The output folder must differ from the input folder: a later batch would take the file for a source there. « If the file exists » decides at the first joined result: « Report an error » leaves the existing file intact and joins nothing, « Overwrite » replaces it at the end of the batch. A file the current batch is already writing, through another end set to the same name, is never replaced: the second end joins nothing and says so.\n\n"
      + "Until the end of the batch, the file is written beside it, under a working name: « compilation.attic-lot.mid » for « compilation ». It takes its name only at the end of a complete batch; an existing file of that name keeps its content until then. A stopped batch leaves under the working name a readable file holding what was joined.\n\n"
      + "When a loop by voice, by slot or by circle stands between the start of the batch and this node, only the result of the last of its passes is joined, which is the whole result.\n\n"
      + "A pass that fails before this node, or whose sequence has no note, is not joined, and the log names it on its line.\n\n"
      + "The « Log » output gives the path of the file, then one line per pass with its duration and its number of notes.",
    entrees: [PORT], sorties: [JOURNAL],
    recoitLesEchecs: true,
    parametres: [
      REGLAGE_DOSSIER_DU_FICHIER,
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "compilation", defautEn: "compilation",
        placeholder: "compilation", placeholderEn: "compilation",
        doc: "Le nom du fichier, auquel l'extension du format s'ajoute. Les caractères qu'un nom de fichier ne peut pas porter sont retirés.",
        docEn: "The name of the file, to which the extension of the format is added. Characters a file name cannot carry are removed." },
      REGLAGE_FORMAT_SEQUENCE,
      REGLAGE_SI_LE_FICHIER_EXISTE,
      { nom: "Silence", nomEn: "Silence", type: "curseur", plage: [0, 30], pas: 0.05, defaut: 0, unite: "s",
        doc: "Le temps de repos ajouté entre deux résultats. À zéro, ils se touchent. Rien n'est ajouté après le dernier.",
        docEn: "The rest added between two results. At zero they touch. Nothing is added after the last one." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const format = formatDe(ctx.paramTexte("Format", "midi"));
      const nom = ctx.paramTexte("Nom", "compilation");
      const silence = ctx.paramNombre("Silence", 0);
      return rassemblerEnUnFichier<Sequence>({
        lot: lotCourant(), noeudId: ctx.noeud.id, en: en(), echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        valeur: estSequence(entree) ? entree : null,
        dossier: ctx.paramTexte("Dossier sortie", ""), nom, extension: EXTENSION[format],
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser",
        api: window.api, pontComplet: pontDuRassemblement,
        commencer: (_premiere, chemin, api) => rassembleurEnReecriture<Sequence>({
          chemin, api, silence,
          async mesurer(s) {
            if (s.notes.length === 0) throw new Error(SANS_NOTE());
            return { notes: s.notes.length, duree: dureeSequence(s) };
          },
          async reunir(sequences) {
            const { sequence, divergents } = mettreSequencesBoutABout(sequences, { silence, voix: "continuees", nomDuTour: String });
            const un = divergents === 1;
            const remarque = divergents === 0 ? null
              : en() ? `written at the tempo of the first result: ${divergents} other${un ? "" : "s"} had another one`
                : `écrit au tempo du premier résultat : ${divergents} autre${un ? "" : "s"} en ${un ? "avait" : "avaient"} un différent`;
            return { octets: await octetsDe(sequence, format, nom), remarque };
          },
        }),
      });
    },
  }),
];
