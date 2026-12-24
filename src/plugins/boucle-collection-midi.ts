// plugins/boucle-collection-midi.ts — Un traitement par lot sur un dossier de fichiers MIDI.
//
// LES MÊMES BOUCLES QUE POUR LE SON, décision de Fabien du 2026-12-19 : « Y compris pour les boucles de
// collection. » Le pilotage est celui du lot (`lotGlobal.ts`, `ui/moteur/pilotes.ts`), et les refus, le
// journal et l'écriture sont communs aux trois types (`lot-fichier-par-passe.ts`, `lot-rassemblement.ts`).
//
// LE FICHIER RESTE UN FICHIER MIDI DE BOUT EN BOUT : rien n'est traduit en séquence au passage, ce qui
// perdrait les instruments, les contrôleurs, la pédale et les changements de tempo.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { mettreToursBoutABout, RefusDeTour, type FinDeTour } from "../audio/boucle-midi-assemblage";
import { lireMidi } from "../audio/midi";
import { langueCourante } from "../i18n";
import { REGLAGE_GRAINES_DES_PASSES } from "./boucleSequencesGlobal";
import { passeDuDebut } from "./lot-debut";
import { ecrireLeFichierDeLaPasse } from "./lot-fichier-par-passe";
import { pontDuRassemblement, rassemblerEnUnFichier } from "./lot-rassemblement";
import { rassembleurEnReecriture } from "./lot-reecriture";
import {
  REGLAGE_DOSSIER_DU_FICHIER, REGLAGE_DOSSIER_SORTIE, REGLAGE_ORDRE_DES_PASSES, REGLAGE_SI_EXISTE,
  REGLAGE_SI_LE_FICHIER_EXISTE, REGLAGE_SUFFIXE,
} from "./lot-reglages";
import { FICHE_LOT_MIDI_DEBUT, FICHE_LOT_MIDI_FIN, FICHE_LOT_MIDI_FIN_UN_FICHIER, lotCourant } from "./lotGlobal";
import { octetsLus } from "./partition-source";

const en = () => langueCourante() === "en";
const PORT = { nom: "MIDI", nomEn: "MIDI", type: "midi" } as const;
const JOURNAL = { nom: "Journal", nomEn: "Log", type: "texte" } as const;

const octetsDe = async (f: File) => new Uint8Array(await f.arrayBuffer());

/** Ce qu'un refus de réunir devient dans le journal, une ligne par passe. */
function raisonDe(e: unknown): Error {
  if (!(e instanceof RefusDeTour)) return e instanceof Error ? e : new Error(String(e));
  return new Error(e.raison === "illisible"
    ? (en() ? "unreadable MIDI" : "MIDI illisible")
    : (en() ? "MIDI timed in SMPTE frames, which is not read" : "MIDI compté en images SMPTE, qui ne se lisent pas"));
}

export const fiches: FicheAudio[] = [
  fiche({
    id: FICHE_LOT_MIDI_DEBUT, nom: "Début de boucle collection MIDI", nomEn: "MIDI Collection Loop Start",
    univers: "Collections", famille: "Conversion",
    resume: "Ouvre un traitement par lot : le graphe est exécuté une fois par fichier MIDI du dossier, et ce composant rend le fichier de la passe en cours.",
    resumeEn: "Opens a batch: the graph is run once per MIDI file in the folder, and this node returns the file of the current pass.",
    notice: "Applique un graphe à chaque fichier MIDI d'un dossier. Ce composant ouvre le lot, et une fin de boucle collection le referme : tout ce qui est placé entre les deux est exécuté une fois par fichier, l'un après l'autre. La mémoire d'une passe est rendue avant la suivante, et le nombre de fichiers n'a pas de plafond.\n\n"
      + "N'importe quelle fin de boucle collection referme ce lot. « Fin de boucle collection MIDI » écrit un fichier MIDI par passe ; quand la chaîne rend du son ou une séquence, la fin du même type écrit le résultat.\n\n"
      + "Une boucle peut se placer dans le lot, quel que soit son type : boucle de graphe, boucle par voix, par créneau ou par cercle. Elle est alors menée entière pour chaque fichier.\n\n"
      + "« Dossier » désigne le dossier lu. Les extensions reconnues sont .mid et .midi ; les autres fichiers sont ignorés.\n\n"
      + "« Ordre » dit l'ordre des passes, qui est celui des noms. « Alphabétique » compare les noms caractère par caractère : « Piste 10 » y passe avant « Piste 2 ». « Numérique » lit les chiffres comme des nombres : « Piste 2 » passe avant « Piste 10 ».\n\n"
      + "« Graines » dit ce que deviennent les graines des composants rejoués à chaque passe : « Une par passe » mêle le numéro de la passe à chacune, « Identiques » leur donne à toutes la même. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.\n\n"
      + "Un graphe ne mène qu'un lot : quand plusieurs débuts de boucle collection y sont posés, le premier le mène, et les autres le disent sans rien rendre.\n\n"
      + "La sortie « MIDI » rend le fichier de la passe, tel qu'il est sur le disque. Le message donne le rang de la passe, le nom du fichier, son nombre de notes et sa durée. Un fichier illisible met la passe en échec, et le lot continue avec le suivant.",
    noticeEn: "Applies a graph to every MIDI file in a folder. This node opens the batch, and a collection loop end closes it: everything placed between the two is run once per file, one after another. The memory of a pass is released before the next one, and the number of files has no ceiling.\n\n"
      + "Any collection loop end closes this batch. « MIDI Collection Loop End » writes one MIDI file per pass; when the chain returns a sound or a sequence, the end of the same type writes the result.\n\n"
      + "A loop can be placed inside the batch, whatever its type: graph loop, loop by voice, by slot or by circle. It is then run whole for each file.\n\n"
      + "« Folder » names the folder read. The recognised extensions are .mid and .midi; other files are ignored.\n\n"
      + "« Order » sets the order of the passes, which is that of the names. « Alphabetical » compares names character by character: « Track 10 » comes before « Track 2 ». « Numeric » reads digits as numbers: « Track 2 » comes before « Track 10 ».\n\n"
      + "« Seeds » says what becomes of the seeds of the nodes replayed at each pass: « One per pass » mixes the number of the pass into each, « Identical » gives them all the same one. A seed at zero is drawn once for all the passes, and putting it back makes them all again.\n\n"
      + "A graph leads only one batch: when several collection loop starts are laid in it, the first one leads it, and the others say so and return nothing.\n\n"
      + "The « MIDI » output returns the file of the pass, as it is on disk. The message gives the rank of the pass, the name of the file, its number of notes and its duration. An unreadable file fails the pass, and the batch goes on with the next one.",
    entrees: [], sorties: [PORT],
    parametres: [
      { nom: "Dossier", nomEn: "Folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier dont chaque fichier MIDI sera traité. Les extensions reconnues sont .mid et .midi. Le nombre de passes est le nombre de fichiers trouvés, et il se lit sur ce composant dès le lancement.",
        docEn: "The folder whose every MIDI file will be processed. The recognised extensions are .mid and .midi. The number of passes is the number of files found, and it is shown on this node as soon as the run starts." },
      REGLAGE_ORDRE_DES_PASSES,
      REGLAGE_GRAINES_DES_PASSES,
    ],
    async executer(ctx) {
      const passe = passeDuDebut(ctx.noeud.id, en() ? "No MIDI file in this folder." : "Aucun fichier MIDI dans ce dossier.");
      if (passe.refus) return passe.refus;
      const { fichier, rang } = passe;
      const api = window.api;
      if (!api?.lireBinaire) return { valeurs: [null], message: en() ? "Electron required." : "Electron requis." };
      // UN FICHIER ILLISIBLE MET LA PASSE EN ÉCHEC SANS ARRÊTER LE LOT : la fin le nomme à son rang, et
      // les suivantes passent. Le drapeau d'erreur évite à la chaîne de tourner sur une entrée vide.
      try {
        const octets = octetsLus(await api.lireBinaire(fichier.chemin));
        if (!octets) throw new Error(en() ? "unreadable file" : "fichier illisible");
        const midi = new File([octets as BlobPart], fichier.nom, { type: "audio/midi" });
        // L'ANALYSEUR DIT EN ANGLAIS quel octet lui manque ; c'est le fichier qui compte ici.
        const { notes, dureeTotale } = await lireMidi(midi).catch(() => { throw new Error(en() ? "unreadable MIDI" : "MIDI illisible"); });
        return { valeurs: [midi], message: `${rang} · ${fichier.nom}\n${notes.length} notes · ${dureeTotale.toFixed(1)} s` };
      } catch (e: unknown) {
        return { valeurs: [null], erreur: true, message: `${rang} · ${fichier.nom}\n${e instanceof Error ? e.message : String(e)}` };
      }
    },
  }),
  fiche({
    id: FICHE_LOT_MIDI_FIN, nom: "Fin de boucle collection MIDI", nomEn: "MIDI Collection Loop End",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot : écrit le fichier MIDI de chaque passe dans le dossier de sortie, sous le nom du fichier d'origine.",
    resumeEn: "Closes a batch: writes each pass's MIDI file into the output folder, under the source file's name.",
    notice: "Écrit le fichier MIDI de chaque passe d'un lot dans le dossier de sortie. Ce composant referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début : un dossier de sons dont la chaîne rend du MIDI sort ainsi en dossier de fichiers MIDI.\n\n"
      + "Le nom d'un fichier écrit est celui de sa source, l'extension remplacée par .mid. « Suffixe » s'ajoute avant l'extension. Le fichier est écrit tel que le composant le reçoit, avec ses pistes, ses canaux, ses instruments et son tempo.\n\n"
      + "« Dossier sortie » est le dossier où les fichiers sont écrits. Il doit différer du dossier d'entrée, et le composant refuse s'ils sont les mêmes : chaque résultat y remplacerait sa propre source.\n\n"
      + "« Si le fichier existe » décide quand un fichier de ce nom se trouve déjà dans le dossier de sortie : « Signaler une erreur » refuse la passe et laisse le fichier intact, « Écraser » le remplace. Un fichier écrit par le lot en cours n'est remplacé dans aucun cas : deux sources dont les noms ne diffèrent que par l'extension donnent le même nom de sortie, et le journal nomme la seconde.\n\n"
      + "Quand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, l'écriture attend la dernière de ses passes, qui porte le résultat entier.\n\n"
      + "Une passe qui échoue avant ce composant n'écrit rien, et le journal la nomme sur sa ligne.\n\n"
      + "La sortie « Journal » donne une ligne par passe : le nom du fichier écrit, son nombre de notes et sa durée, ou la raison du refus.",
    noticeEn: "Writes each pass's MIDI file of a batch into the output folder. This node closes the batch opened by a collection loop start, whatever the type of that start: a folder of sounds whose chain returns MIDI thus comes out as a folder of MIDI files.\n\n"
      + "A written file's name is its source's, with the extension replaced by .mid. « Suffix » is added before the extension. The file is written as the node receives it, with its tracks, its channels, its instruments and its tempo.\n\n"
      + "« Output folder » is the folder where the files are written. It must differ from the input folder, and the node refuses if they are the same: each result would replace its own source there.\n\n"
      + "« If the file exists » decides when a file of that name is already in the output folder: « Report an error » refuses the pass and leaves the file intact, « Overwrite » replaces it. A file written by the current batch is never replaced: two sources whose names differ only by their extension give the same output name, and the log names the second one.\n\n"
      + "When a loop by voice, by slot or by circle stands between the start of the batch and this node, writing waits for the last of its passes, which carries the whole result.\n\n"
      + "A pass that fails before this node writes nothing, and the log names it on its line.\n\n"
      + "The « Log » output gives one line per pass: the name of the file written, its number of notes and its duration, or the reason for the refusal.",
    entrees: [PORT], sorties: [JOURNAL],
    // Une passe en échec en amont arrive ici et se nomme au journal : voir `IndicesMoteur`.
    recoitLesEchecs: true,
    parametres: [REGLAGE_DOSSIER_SORTIE, REGLAGE_SI_EXISTE, REGLAGE_SUFFIXE],
    async executer(ctx) {
      const entree = ctx.entree(0);
      return ecrireLeFichierDeLaPasse({
        noeudId: ctx.noeud.id, signal: ctx.signal, en: en(), echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        valeur: entree instanceof File ? entree : null,
        dossier: ctx.paramTexte("Dossier sortie", ""), suffixe: ctx.paramTexte("Suffixe", ""), extension: "mid",
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser", api: window.api,
        async produire(midi) {
          const { notes, dureeTotale } = await lireMidi(midi);
          return { octets: await octetsDe(midi), detail: `${notes.length} notes · ${dureeTotale.toFixed(1)} s` };
        },
      });
    },
  }),
  fiche({
    id: FICHE_LOT_MIDI_FIN_UN_FICHIER, nom: "Fin de boucle collection MIDI, un seul fichier", nomEn: "MIDI Collection Loop End, Single File",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot en mettant bout à bout les fichiers MIDI de toutes les passes dans un seul fichier.",
    resumeEn: "Closes a batch by putting every pass's MIDI file end to end in a single file.",
    notice: "Met bout à bout, dans un seul fichier MIDI, le résultat de chaque passe d'un lot, dans l'ordre des passes. Ce composant referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début.\n\n"
      + "Chaque résultat garde son tempo, changements compris, ses canaux et ses pistes ; la batterie reste au canal 10. Les instruments, les volumes, le pitch bend et les autres contrôleurs réglés par un résultat reviennent à leur valeur de départ avant le suivant, et une pédale tenue à la fin y est relâchée.\n\n"
      + "« Fin de passe » dit où un résultat finit et où le suivant commence :\n"
      + "• « Fin du fichier » : à la fin du fichier, silence de fin compris quand le fichier l'écrit.\n"
      + "• « Fin de la mesure » : à la barre de mesure qui suit, selon la signature du fichier, 4/4 s'il n'en porte aucune.\n\n"
      + "« Silence » ajoute un temps de repos entre deux résultats, en secondes. À zéro, ils se touchent.\n\n"
      + "« Dossier sortie » est le dossier où le fichier est écrit, et « Nom » son nom, auquel l'extension .mid s'ajoute. Le dossier de sortie doit différer du dossier d'entrée : un lot suivant y prendrait le fichier pour une source. « Si le fichier existe » décide au premier résultat joint : « Signaler une erreur » laisse le fichier existant intact et ne joint rien, « Écraser » le remplace à la fin du lot. Un fichier que le lot en cours écrit déjà, par une autre fin réglée sur le même nom, n'est remplacé dans aucun cas : la seconde fin ne joint rien et le dit.\n\n"
      + "Jusqu'à la fin du lot, le fichier s'écrit à côté, sous un nom de travail : « compilation.attic-lot.mid » pour « compilation ». Il ne prend son nom qu'à la fin d'un lot complet ; un fichier existant de ce nom garde jusque-là son contenu. Un lot arrêté laisse sous le nom de travail un fichier lisible qui contient ce qui a été joint.\n\n"
      + "Quand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, seul est joint le résultat de la dernière de ses passes, qui est le résultat entier.\n\n"
      + "Une passe qui échoue avant ce composant, ou dont le MIDI ne se lit pas, n'est pas jointe, et le journal la nomme sur sa ligne.\n\n"
      + "La sortie « Journal » donne le chemin du fichier, puis une ligne par passe avec sa durée et son nombre de notes.",
    noticeEn: "Puts each pass's result of a batch end to end in a single MIDI file, in the order of the passes. This node closes the batch opened by a collection loop start, whatever the type of that start.\n\n"
      + "Each result keeps its tempo, changes included, its channels and its tracks; drums stay on channel 10. The instruments, volumes, pitch bend and other controllers set by a result return to their starting value before the next one, and a pedal held at the end is released there.\n\n"
      + "« End of pass » says where a result ends and where the next one starts:\n"
      + "• « End of file »: at the end of the file, closing silence included when the file writes it.\n"
      + "• « End of bar »: at the bar line that follows, by the file's time signature, 4/4 if it carries none.\n\n"
      + "« Silence » adds a rest between two results, in seconds. At zero they touch.\n\n"
      + "« Output folder » is the folder where the file is written, and « Name » its name, to which the .mid extension is added. The output folder must differ from the input folder: a later batch would take the file for a source there. « If the file exists » decides at the first joined result: « Report an error » leaves the existing file intact and joins nothing, « Overwrite » replaces it at the end of the batch. A file the current batch is already writing, through another end set to the same name, is never replaced: the second end joins nothing and says so.\n\n"
      + "Until the end of the batch, the file is written beside it, under a working name: « compilation.attic-lot.mid » for « compilation ». It takes its name only at the end of a complete batch; an existing file of that name keeps its content until then. A stopped batch leaves under the working name a readable file holding what was joined.\n\n"
      + "When a loop by voice, by slot or by circle stands between the start of the batch and this node, only the result of the last of its passes is joined, which is the whole result.\n\n"
      + "A pass that fails before this node, or whose MIDI cannot be read, is not joined, and the log names it on its line.\n\n"
      + "The « Log » output gives the path of the file, then one line per pass with its duration and its number of notes.",
    entrees: [PORT], sorties: [JOURNAL],
    recoitLesEchecs: true,
    parametres: [
      REGLAGE_DOSSIER_DU_FICHIER,
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "compilation", defautEn: "compilation",
        placeholder: "compilation", placeholderEn: "compilation",
        doc: "Le nom du fichier, auquel l'extension .mid s'ajoute. Les caractères qu'un nom de fichier ne peut pas porter sont retirés.",
        docEn: "The name of the file, to which the .mid extension is added. Characters a file name cannot carry are removed." },
      REGLAGE_SI_LE_FICHIER_EXISTE,
      { nom: "Fin de passe", nomEn: "End of pass", type: "choix",
        options: ["Fin du fichier", "Fin de la mesure"], optionsEn: ["End of file", "End of bar"], optionIds: ["fichier", "mesure"],
        defaut: "Fin du fichier", defautEn: "End of file",
        doc: "Où un résultat finit et où le suivant commence : à la fin du fichier, ou à la barre de mesure qui la suit, selon la signature du fichier.",
        docEn: "Where a result ends and where the next one starts: at the end of the file, or at the bar line that follows it, by the file's time signature." },
      { nom: "Silence", nomEn: "Silence", type: "curseur", plage: [0, 30], pas: 0.05, defaut: 0, unite: "s",
        doc: "Le temps de repos ajouté entre deux résultats. À zéro, ils se touchent. Rien n'est ajouté après le dernier.",
        docEn: "The rest added between two results. At zero they touch. Nothing is added after the last one." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const finDeTour: FinDeTour = ctx.paramTexte("Fin de passe", "fichier") === "mesure" ? "mesure" : "fichier";
      const silence = ctx.paramNombre("Silence", 0);
      const reunir = async (fichiers: readonly File[], entreDeux: number) =>
        mettreToursBoutABout(await Promise.all(fichiers.map(octetsDe)), { silence: entreDeux, finDeTour });
      return rassemblerEnUnFichier<File>({
        lot: lotCourant(), noeudId: ctx.noeud.id, signal: ctx.signal, en: en(), echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        valeur: entree instanceof File ? entree : null,
        dossier: ctx.paramTexte("Dossier sortie", ""), nom: ctx.paramTexte("Nom", "compilation"), extension: "mid",
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser",
        api: window.api, pontComplet: pontDuRassemblement,
        commencer: (_premier, chemin, api) => rassembleurEnReecriture<File>({
          chemin, api, silence,
          // CHAQUE RÉSULTAT SE RÉUNIT D'ABORD SEUL : un fichier que l'assemblage refuse se nomme à son rang,
          // au lieu de faire tomber tous les autres à l'écriture.
          mesurer: async (f) => { try { return await reunir([f], 0); } catch (e) { throw raisonDe(e); } },
          reunir: (fichiers) => reunir(fichiers, silence),
        }),
      });
    },
  }),
];
