// plugins/boucle-collection.ts — Les deux nœuds qui encadrent un traitement par lot.
//
// CE QU'ILS AJOUTENT À CE QUI EXISTAIT. Le catalogue savait déjà convertir un dossier entier —
// « Conversion WAV→MP3 » et ses voisines lisent un répertoire et en écrivent un autre. Mais ces
// nœuds n'ont ni entrée ni sortie : l'opération est enfermée dedans, et l'on ne peut rien
// intercaler. Ici, le début et la fin sont deux nœuds ordinaires, avec des ports ordinaires : ce
// qu'on met entre eux est un graphe quelconque, et c'est ce graphe qui s'applique à chaque fichier.
//
// LA FORME EST CELLE DES DEUX AUTRES RÉPÉTITIONS DU PROJET, et ce n'est pas un hasard : un début
// et une fin qui encadrent une chaîne, comme « Début de boucle » / « Fin de boucle » et comme
// « Note » / « Fin d'instrument ». Ce qui change est la MÉCANIQUE. Les deux autres recopient la
// chaîne avant l'exécution, et tous les tours vivent alors ensemble — tenable sur une note de deux
// secondes, intenable sur trente morceaux de trois minutes, qui demanderaient 7,5 Go. Celle-ci
// exécute le graphe une fois par fichier, l'un après l'autre, et la mémoire d'une passe est rendue
// avant la suivante. Voir `plugins/lotGlobal.ts` et `ui/hooks/useExecutionGraphe.ts`.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { decoderSansReechantillonner } from "../audio/frequence-source";
import { FICHE_LOT_DEBUT, FICHE_LOT_FIN, FICHE_LOT_FIN_UN_FICHIER, lotCourant } from "./lotGlobal";
import { passeDuDebut } from "./lot-debut";
import { ecrireLeFichierDeLaPasse } from "./lot-fichier-par-passe";
import { joindreAuFichierUnique } from "./lot-un-fichier";
import {
  REGLAGE_DOSSIER_DU_FICHIER, REGLAGE_DOSSIER_SORTIE, REGLAGE_ORDRE_DES_PASSES, REGLAGE_SI_EXISTE,
  REGLAGE_SI_LE_FICHIER_EXISTE, REGLAGE_SUFFIXE,
} from "./lot-reglages";
import { REGLAGE_GRAINES_DES_PASSES } from "./boucleSequencesGlobal";
import { lireProfondeurExport } from "../ui/profondeur-export";
import { decrire } from "../audio/metadonnees";

export const fiches: FicheAudio[] = ([
  fiche({
    id: FICHE_LOT_DEBUT, nom: "Début de boucle collection", nomEn: "Collection Loop Start",
    univers: "Collections", famille: "Conversion",
    resume: "Ouvre un traitement par lot : le graphe est exécuté une fois par fichier audio du dossier, et ce composant rend le fichier de la passe en cours.",
    resumeEn: "Opens a batch: the graph is run once per audio file in the folder, and this node returns the file of the current pass.",
    notice: "Applique un graphe à chaque fichier d'un dossier. Ce composant ouvre le lot, et une fin de boucle collection le referme, qu'elle écrive du son, du MIDI ou une séquence. Ce qu'on met entre les deux est un graphe quelconque (un égaliseur, une réverbération, une normalisation en sonie, une chaîne entière) et c'est ce graphe qui s'applique à chaque fichier du dossier.\n\nLe graphe est exécuté une fois par fichier, l'un après l'autre, et non recopié autant de fois qu'il y a de fichiers. La distinction n'est pas théorique : une répétition qui déplie la chaîne avant l'exécution fait vivre tous les tours ensemble. C'est sans conséquence sur une note de deux secondes, et cela demanderait 7,5 Go sur trente morceaux de trois minutes. Ici la mémoire d'une passe est rendue avant la suivante, et le nombre de fichiers n'a donc pas de plafond.\n\n« Ordre » dit l'ordre des passes, qui est celui des noms. « Alphabétique » compare les noms caractère par caractère : « Piste 10 » y passe avant « Piste 2 ». « Numérique » lit les chiffres comme des nombres : « Piste 2 » passe avant « Piste 10 ». L'ordre ne dépend jamais de celui que le système de fichiers rend : un lot dont l'ordre changerait d'une exécution à l'autre rendrait tout journal incomparable.\n\n« Graines » dit ce que deviennent les graines des composants rejoués à chaque passe : « Une par passe » mêle le numéro de la passe à chacune, « Identiques » leur donne à toutes la même. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.\n\nUne boucle peut se placer dans le lot, quel que soit son type : boucle de graphe, boucle par voix, par créneau ou par cercle. Elle est alors menée entière pour chaque fichier.\n\nUn graphe ne mène qu'un lot : quand plusieurs débuts de boucle collection y sont posés, le premier le mène, et les autres le disent sans rien rendre.",
    noticeEn: "Applies a graph to every file in a folder. This node opens the batch, and a collection loop end closes it, whether it writes sound, MIDI or a sequence. What is placed between them is any graph at all (an equaliser, a reverb, a loudness normalisation, a whole chain) and it is that graph which is applied to every file in the folder.\n\nThe graph is run once per file, one after another, rather than copied as many times as there are files. The distinction is not theoretical: a repetition that unrolls the chain before execution makes every turn live at once. That is harmless on a two-second note, and would ask for 7.5 GB on thirty three-minute tracks. Here a pass releases its memory before the next one, so the number of files has no ceiling.\n\n« Order » sets the order of the passes, which is that of the names. « Alphabetical » compares names character by character: « Track 10 » comes before « Track 2 ». « Numeric » reads digits as numbers: « Track 2 » comes before « Track 10 ». The order never depends on the one the file system returns: a batch whose order changed between runs would make any log incomparable.\n\n« Seeds » says what becomes of the seeds of the nodes replayed at each pass: « One per pass » mixes the number of the pass into each, « Identical » gives them all the same one. A seed at zero is drawn once for all the passes, and putting it back makes them all again.\n\nA loop can be placed inside the batch, whatever its type: graph loop, loop by voice, by slot or by circle. It is then run whole for each file.\n\nA graph leads only one batch: when several collection loop starts are laid in it, the first one leads it, and the others say so and return nothing.",
    entrees: [],
    sorties: [{ nom: "Audio", nomEn: "Audio", type: "audio" }],
    parametres: [
      { nom: "Dossier", nomEn: "Folder", type: "dossier", defaut: "", defautEn: "",
        doc: "Le dossier dont chaque fichier audio sera traité. Les extensions reconnues sont wav, wave, ogg, mp3, flac, m4a, aac, aif et aiff ; tout le reste est ignoré sans bruit. Le nombre de passes est le nombre de fichiers trouvés, et il se lit sur ce composant dès le lancement.",
        docEn: "The folder whose every audio file will be processed. Recognised extensions are wav, wave, ogg, mp3, flac, m4a, aac, aif and aiff; everything else is quietly ignored. The number of passes is the number of files found, and it is shown on this node as soon as the run starts." },
      REGLAGE_ORDRE_DES_PASSES,
      REGLAGE_GRAINES_DES_PASSES,
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      const passe = passeDuDebut(ctx.noeud.id, en ? "No audio file in this folder." : "Aucun fichier audio dans ce dossier.");
      if (passe.refus) return passe.refus;
      const { fichier, rang } = passe;

      const api = window.api;
      if (!api?.lireFichierAudio) {
        return { valeurs: [null], message: en ? "Electron required." : "Electron requis." };
      }
      try {
        const lu = await api.lireFichierAudio(fichier.chemin);
        if (!lu?.url) throw new Error(en ? "no data" : "aucune donnée");
        const reponse = await fetch(lu.url);
        const octets = await reponse.arrayBuffer();
        // À la fréquence de la source : un lot ne convertit pas ce qu'on ne lui a pas demandé.
        const audio = await decoderSansReechantillonner(octets);
        return {
          valeurs: [audio],
          message: `${rang} · ${fichier.nom}\n${audio.duration.toFixed(1)} s`,
        };
      } catch (e: any) {
        // Un fichier illisible ne doit pas arrêter le lot : la passe échoue, les suivantes passent.
        return {
          valeurs: [null],
          message: `${rang} · ${fichier.nom}\n${e?.message ?? String(e)}`,
        };
      }
    },
  }),
  fiche({
    id: FICHE_LOT_FIN, nom: "Fin de boucle collection", nomEn: "Collection Loop End",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot : écrit le résultat de chaque passe dans le dossier de sortie, sous le nom du fichier d'origine.",
    resumeEn: "Closes a batch: writes each pass's result into the output folder, under the source file's name.",
    notice: "Ce composant écrit le résultat de chaque passe dans le dossier de sortie, sous le nom de sa source, augmenté du suffixe s'il y en a un. Il referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début : un dossier de fichiers MIDI dont la chaîne rend du son sort ainsi en dossier de sons.\n\nQuand un fichier de ce nom s'y trouve déjà, le réglage décide : la passe est refusée et le fichier existant reste intact, ou il est écrasé. Un fichier écrit par le lot en cours n'est remplacé dans aucun cas : deux sources dont les noms ne diffèrent que par l'extension donnent le même nom de sortie, et le journal nomme la seconde.\n\nLe composant ne fait rien d'autre qu'écrire : sans lui, un lot calculerait trente résultats et n'en garderait aucun, chaque passe effaçant la précédente.\n\nLe nom d'un fichier écrit est celui de sa source, son extension remplacée. C'est ce qui rend un lot relisible : le dossier de sortie se compare au dossier d'entrée fichier par fichier, et l'on voit tout de suite ce qui manque. Un suffixe peut s'ajouter pour distinguer deux passages successifs du même lot.\n\nLa profondeur d'écriture est celle de la barre d'outils, comme pour toute sauvegarde, 24 bits par défaut.\n\nLe dossier de sortie doit différer du dossier d'entrée, et le composant refuse s'ils sont les mêmes. À extension identique, chaque fichier écraserait sa propre source, et le lot détruirait ce qu'il traite, sans que rien ne le signale avant la fin.\n\nQuand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, l'écriture attend la dernière de ses passes, qui porte le résultat entier.\n\nUne passe qui échoue avant ce composant, parce que son fichier est illisible ou qu'un composant échoue entre les deux, n'écrit rien ; le journal la nomme sur sa ligne, et reste complet même quand la dernière passe du lot échoue.\n\nLa sortie texte est le journal du lot, une ligne par fichier, complet à la dernière passe. C'est ce qu'on relit pour savoir lesquels sont passés.",
    noticeEn: "This node writes the result of each pass into the output folder, under the name of its source, plus the suffix if there is one. It closes the batch opened by a collection loop start, whatever the type of that start: a folder of MIDI files whose chain returns sound thus comes out as a folder of sounds.\n\nWhen a file of that name is already there, the setting decides: the pass is refused and the existing file left intact, or it is overwritten. A file written by the current batch is never replaced: two sources whose names differ only by their extension give the same output name, and the log names the second one.\n\nThe node does nothing but write: without it a batch would compute thirty results and keep none, each pass erasing the one before.\n\nA written file's name is its source's, with the extension replaced. That is what makes a batch readable back: the output folder compares to the input folder file by file, and one sees at once what is missing. A suffix can be added to tell two successive runs of the same batch apart.\n\nThe bit depth is the toolbar's, as for any save, 24-bit by default.\n\nThe output folder must differ from the input folder, and the node refuses if they are the same. At identical extension every file would overwrite its own source, and the batch would destroy what it processes, with nothing to say so until the end.\n\nWhen a loop by voice, by slot or by circle stands between the start of the batch and this node, writing waits for the last of its passes, which carries the whole result.\n\nA pass that fails before this node, because its file is unreadable or a node between the two fails, writes nothing; the log names it on its line, and stays complete even when the last pass of the batch fails.\n\nThe text output is the batch log, one line per file, complete at the last pass. It is read back to know which ones went through.",
    entrees: [
      { nom: "Audio", nomEn: "Audio", type: "audio" },
    ],
    sorties: [{ nom: "Journal", nomEn: "Log", type: "texte" }],
    // Une passe en échec en amont arrive ici et se nomme au journal : voir `IndicesMoteur`.
    recoitLesEchecs: true,
    parametres: [
      REGLAGE_DOSSIER_SORTIE,
      { nom: "Format", nomEn: "Format", type: "choix",
        options: ["WAV", "MP3"], optionsEn: ["WAV", "MP3"], optionIds: ["wav", "mp3"],
        defaut: "WAV", defautEn: "WAV",
        doc: "Le format des fichiers écrits. Le WAV suit la profondeur choisie dans la barre d'outils ; le MP3 est encodé à 192 kbit/s, et n'a pas de profondeur.",
        docEn: "The format of the written files. WAV follows the bit depth chosen in the toolbar; MP3 is encoded at 192 kbps, and has no bit depth." },
      REGLAGE_SI_EXISTE,
      REGLAGE_SUFFIXE,
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const format = ctx.paramTexte("Format", "wav") === "mp3" ? "mp3" : "wav";
      return ecrireLeFichierDeLaPasse({
        noeudId: ctx.noeud.id, signal: ctx.signal, en: langueCourante() === "en", echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        valeur: entree instanceof AudioBuffer ? entree : null,
        dossier: ctx.paramTexte("Dossier sortie", ""), suffixe: ctx.paramTexte("Suffixe", ""), extension: format,
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser", api: window.api,
        async produire(audio, nom, source) {
          const { bufferVersWavBlob, bufferVersMp3Blob } = await import("../audio");
          // La provenance part avec le fichier : dans le dossier de livraison, chaque sortie dit de
          // quelle source elle vient.
          const bits = lireProfondeurExport();
          const provenance = { noeud: "Fin de boucle collection", source, nomFichier: nom };
          const blob = format === "mp3"
            ? await bufferVersMp3Blob(audio, 192, undefined, decrire(audio, provenance))
            : bufferVersWavBlob(audio, undefined, false, { bits, ixml: decrire(audio, provenance, bits).ixml });
          return { octets: await blob.arrayBuffer(), detail: `${audio.duration.toFixed(1)} s` };
        },
      });
    },
  }),
  // LA TROISIÈME FIN DU LOT, demandée par Fabien le 2026-12-12 : rassembler un dossier en un seul
  // fichier. Une fiche à part plutôt qu'un réglage de la fin ci-dessus, par sa décision : ses réglages
  // ne sont pas ceux d'une écriture par fichier, et les deux fins peuvent servir un même lot. L'étude
  // et ses relevés sont dans `CHANGELOG.md` ; l'écriture au fil, dans `plugins/lot-un-fichier.ts`.
  fiche({
    id: FICHE_LOT_FIN_UN_FICHIER, nom: "Fin de boucle collection, un seul fichier", nomEn: "Collection Loop End, Single File",
    univers: "Collections", famille: "Conversion",
    resume: "Referme un traitement par lot en rassemblant le résultat de chaque passe dans un seul fichier WAV, dans l'ordre des passes.",
    resumeEn: "Closes a batch by gathering each pass's result into a single WAV file, in the order of the passes.",
    notice: "Ce composant rassemble dans un seul fichier WAV le résultat de chaque passe d'un lot, dans l'ordre des passes. Il referme le lot qu'ouvre un début de boucle collection, quel que soit le type de ce début ; un « Début de boucle collection » et ce composant reliés directement mettent bout à bout tous les fichiers audio d'un dossier.\n\nLe fichier s'écrit au fil des passes : chaque résultat est ajouté au bout du fichier, puis la mémoire qu'il occupait est rendue. La mémoire employée ne dépend donc ni du nombre de fichiers ni de la durée totale. Jusqu'à la fin du lot, le fichier s'écrit à côté, sous un nom de travail : « compilation.attic-lot.wav » pour « compilation ». Il ne prend son nom qu'à la fin d'un lot complet ; un fichier existant de ce nom garde jusque-là son contenu. L'en-tête est réécrit après chaque passe, de sorte qu'un lot arrêté, ou coupé par un arrêt d'Attic, laisse sous le nom de travail un fichier lisible qui contient tout ce qui a été joint ; le journal d'Attic le dit, et en nomme les passes faites.\n\n« Dossier sortie » est le dossier où le fichier est écrit, et « Nom » son nom, auquel l'extension .wav s'ajoute. Le dossier de sortie doit différer du dossier d'entrée : un lot suivant sur ce dossier y trouverait le fichier et le prendrait pour une source. « Si le fichier existe » décide au premier résultat joint : « Signaler une erreur » laisse le fichier existant intact et ne joint rien, « Écraser » le remplace à la fin du lot. Un fichier que le lot en cours écrit déjà, par une autre fin réglée sur le même nom, n'est remplacé dans aucun cas : la seconde fin ne joint rien et le dit.\n\nQuand une boucle par voix, par créneau ou par cercle se trouve entre le début du lot et ce composant, il attend la dernière de ses passes, qui porte le résultat entier.\n\n« Chevauchement » est la durée du fondu enchaîné entre deux résultats successifs. À zéro, les résultats se suivent sans recouvrement. Les deux rampes sont linéaires et complémentaires, et un chevauchement plus long que l'un des deux résultats est ramené à sa durée.\n\nLe fichier est à la fréquence de travail, celle du son que le composant reçoit. Le premier résultat joint fixe le nombre de canaux du fichier ; les suivants y sont ramenés, et le journal le dit sur leur ligne : un mono est copié sur chaque canal, une stéréo ramenée au mono en est la moyenne. La profondeur d'écriture est celle de la barre d'outils au premier résultat joint, 24 bits par défaut.\n\nUn fichier WAV ne dépasse pas 4 Gio, soit 4 h 30 de stéréo en 24 bits à 44,1 kHz. Le résultat qui ferait dépasser cette taille n'est pas joint, ni aucun des suivants : le fichier garde l'ordre des passes plutôt que de sauter un morceau, et reste sous son nom de travail, comme après une écriture refusée.\n\nUne passe qui échoue avant ce composant, parce que son fichier est illisible ou qu'un composant échoue entre les deux, n'est pas jointe ; le journal la nomme sur sa ligne, et reste complet même quand la dernière passe du lot échoue.\n\nLa sortie texte est le journal du lot : le chemin du fichier, puis une ligne par passe avec sa durée, et, quand le fichier n'a pas pris son nom à la fin, où il est resté.",
    noticeEn: "This node gathers each pass's result of a batch into a single WAV file, in the order of the passes. It closes the batch opened by a collection loop start, whatever the type of that start; a « Collection Loop Start » and this node wired directly put every audio file of a folder end to end.\n\nThe file is written as the passes go: each result is appended to the end of the file, then the memory it took is released. The memory used therefore depends neither on the number of files nor on the total duration. Until the end of the batch, the file is written beside it, under a working name: « compilation.attic-lot.wav » for « compilation ». It takes its name only at the end of a complete batch; an existing file of that name keeps its content until then. The header is rewritten after each pass, so a batch that is stopped, or cut off by Attic stopping, leaves under the working name a readable file holding everything joined so far; Attic's log says so, and names the passes done.\n\n« Output folder » is the folder where the file is written, and « Name » its name, to which the .wav extension is added. The output folder must differ from the input folder: a later batch on that folder would find the file there and take it for a source. « If the file exists » decides at the first joined result: « Report an error » leaves the existing file intact and joins nothing, « Overwrite » replaces it at the end of the batch. A file the current batch is already writing, through another end set to the same name, is never replaced: the second end joins nothing and says so.\n\nWhen a loop by voice, by slot or by circle stands between the start of the batch and this node, it waits for the last of its passes, which carries the whole result.\n\n« Overlap » is the duration of the crossfade between two successive results. At zero, the results follow one another without overlap. The two ramps are linear and complementary, and an overlap longer than either result is brought back to its duration.\n\nThe file is at the working sample rate, that of the sound the node receives. The first joined result sets the number of channels of the file; the following ones are brought to it, and the log says so on their line: a mono is copied onto every channel, a stereo brought down to mono is their mean. The bit depth is the toolbar's at the first joined result, 24-bit by default.\n\nA WAV file does not exceed 4 GiB, that is 4 h 30 of 24-bit stereo at 44.1 kHz. The result that would exceed that size is not joined, nor any of the following ones: the file keeps the order of the passes rather than skip a piece, and stays under its working name, as after a refused write.\n\nA pass that fails before this node, because its file is unreadable or a node between the two fails, is not joined; the log names it on its line, and stays complete even when the last pass of the batch fails.\n\nThe text output is the batch log: the path of the file, then one line per pass with its duration, and, when the file did not take its name at the end, where it stayed.",
    entrees: [{ nom: "Audio", nomEn: "Audio", type: "audio" }],
    sorties: [{ nom: "Journal", nomEn: "Log", type: "texte" }],
    // Une passe en échec en amont arrive ici et se nomme au journal : voir `IndicesMoteur`.
    recoitLesEchecs: true,
    parametres: [
      REGLAGE_DOSSIER_DU_FICHIER,
      { nom: "Nom", nomEn: "Name", type: "texte", defaut: "compilation", defautEn: "compilation",
        placeholder: "compilation", placeholderEn: "compilation",
        doc: "Le nom du fichier, auquel l'extension .wav s'ajoute. Les caractères qu'un nom de fichier ne peut pas porter sont retirés.",
        docEn: "The name of the file, to which the .wav extension is added. Characters a file name cannot carry are removed." },
      REGLAGE_SI_LE_FICHIER_EXISTE,
      { nom: "Chevauchement", nomEn: "Overlap", plage: [0, 600], pas: 0.1, defaut: 0, unite: "s",
        doc: "La durée du fondu enchaîné entre deux résultats successifs. À zéro, ils se suivent sans recouvrement. Un chevauchement plus long que l'un des deux résultats est ramené à sa durée.",
        docEn: "The duration of the crossfade between two successive results. At zero, they follow one another without overlap. An overlap longer than either result is brought back to its duration." },
    ],
    async executer(ctx) {
      return joindreAuFichierUnique({
        lot: lotCourant(), noeudId: ctx.noeud.id, signal: ctx.signal, audio: ctx.entree(0), echecEnAmont: ctx.entreeEnEchec?.(0) === true,
        dossier: ctx.paramTexte("Dossier sortie", ""), nom: ctx.paramTexte("Nom", "compilation"),
        ecraser: ctx.paramTexte("Si le fichier existe", "erreur") === "ecraser",
        chevauchement: ctx.paramNombre("Chevauchement", 0),
        // La profondeur de la barre d'outils, lue ici comme pour la fin ci-dessus ; le module qui
        // écrit ne lit rien de l'interface.
        bits: lireProfondeurExport(), en: langueCourante() === "en", api: window.api,
      });
    },
  }),
] as FicheAudio[]).map(avecDoc);
