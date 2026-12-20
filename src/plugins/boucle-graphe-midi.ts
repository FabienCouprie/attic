// plugins/boucle-graphe-midi.ts — La boucle de graphe sur un fichier MIDI : un début et trois fins.
//
// LES MÊMES BOUCLES QUE POUR LE SON, décision de Fabien du 2026-12-19 : « Les trois types doivent
// bénéficier des mêmes boucles. » Des fiches distinctes et non un port de plus sur celles du son : le
// type d'un port n'est pas réglable, et le graphe doit dire ce qui circule.
//
// LE DÉPLIAGE EST CELUI DU SON : il lit le rôle que ces fiches déclarent, et les deux réglages du début
// sous les noms que le cœur leur donne. Il apparie chaque fin à un début de son type, ce qui laisse une
// boucle MIDI et une boucle de son s'emboîter (`core/boucle-emboitement.ts`).
//
// CE QUI N'A PAS D'ÉQUIVALENT EN MIDI. Un fondu entre deux tours n'existe pas : « Silence » et « Fin de
// tour » règlent le raccord. Et empiler des notes ne sature pas un fichier : la fin C n'a pas de niveau,
// elle a des canaux.

import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { GRAINES_PAR_TOUR, REGLAGE_GRAINES, REGLAGE_TOURS } from "../core";
import { empilerTours, mettreToursBoutABout, RefusDeTour, type CanauxDesTours, type FinDeTour } from "../audio/boucle-midi-assemblage";
import { RefusMelange } from "../audio/melange-midi";
import { lireMidi } from "../audio/midi";
import { langueCourante, traduire } from "../i18n";

const en = () => langueCourante() === "en";

const SANS_FICHIER = () => ({ valeurs: [null], message: traduire("msg.aucun_fichier_midi_en_entr_e") });
/** Les tours reçus : après dépliage, la fin a une arête par tour, dans l'ordre des tours. */
const toursRecus = (entrees: readonly unknown[]): File[] => entrees.filter((v): v is File => v instanceof File);
const octetsDe = (fichiers: readonly File[]) => Promise.all(fichiers.map(async (f) => new Uint8Array(await f.arrayBuffer())));
const enFichier = (octets: Uint8Array) => new File([octets as BlobPart], "boucle.mid", { type: "audio/midi" });

/** Ce qu'un refus de réunir les tours devient à l'écran ; toute autre erreur se propage. */
function direLeRefus(e: unknown) {
  if (e instanceof RefusMelange) {
    return { valeurs: [null], erreur: true, message: en() ? "No pass has any note." : "Aucun tour n'a de note." };
  }
  if (!(e instanceof RefusDeTour)) throw e;
  const n = e.rang + 1;
  const message = e.raison === "illisible"
    ? (en() ? `The MIDI of pass ${n} cannot be read.` : `Le MIDI du tour ${n} ne se lit pas.`)
    : (en() ? `The MIDI of pass ${n} counts its time in SMPTE frames, which is not read.` : `Le MIDI du tour ${n} compte son temps en images SMPTE, qui ne se lisent pas.`);
  return { valeurs: [null], erreur: true, message };
}

const TOURS = reglagePartage({
  nom: REGLAGE_TOURS, nomEn: "Passes", type: "nombre", plage: [1, Infinity], pas: 1, defaut: 3,
  doc: "Nombre de fois où la chaîne comprise entre ce composant et sa « Fin de boucle MIDI » (A, B ou C) est jouée. Les effets s'accumulent : si la chaîne transpose d'un demi-ton, le deuxième tour part d'un fichier déjà transposé et monte donc de deux demi-tons. Le nombre est libre ; ce qui l'arrête est le nombre total de copies que le dépliage fabrique, boucles emboîtées comprises, et le composant dit alors ce qui aurait été nécessaire. Lancé sans « Fin de boucle MIDI » en aval, le composant laisse passer le fichier, et ce réglage ne sert pas.",
  docEn: "How many times the chain between this node and its « MIDI Loop End » (A, B or C) is played. Effects accumulate: if the chain transposes by a semitone, the second pass starts from an already transposed file and therefore rises by two semitones. The number is free; what stops it is the total number of copies the unrolling builds, nested loops included, and the node then states what would have been needed. Run with no « MIDI Loop End » downstream, the node lets the file through, and this setting does nothing.",
});

// CE RÉGLAGE N'EST PAS UNE GRAINE, et ne porte donc pas le rôle : c'est un CHOIX, que le dépliage lit.
const GRAINES = reglagePartage({
  nom: REGLAGE_GRAINES, nomEn: "Seeds", type: "choix",
  options: ["Identiques", GRAINES_PAR_TOUR], optionsEn: ["Identical", "One per pass"],
  optionIds: ["Identiques", GRAINES_PAR_TOUR], defaut: "Identiques", defautEn: "Identical",
  doc: "Ce que deviennent les réglages « Graine » des composants de la chaîne. « Identiques » donne à tous les tours la même graine, qu'elle soit posée ou tirée : chaque tour applique donc le même tirage. « Une par tour » la dérive du numéro du tour : les tours diffèrent, et la même graine avec le même nombre de tours rend toujours la même suite. Lancé sans « Fin de boucle MIDI » en aval, ce réglage ne sert pas.",
  docEn: "What becomes of the « Seed » settings of the chain's nodes. « Identical » gives every pass the same seed, whether it was set or drawn: every pass therefore applies the same draw. « One per pass » derives it from the pass number: the passes differ, and the same seed with the same pass count always returns the same series. Run with no « MIDI Loop End » downstream, this setting does nothing.",
});

const PORT = { nom: "MIDI", nomEn: "MIDI", type: "midi" } as const;

export const fiches: FicheAudio[] = [
  fiche({
    id: "boucle-graphe-midi-debut", nom: "Début de boucle MIDI", nomEn: "MIDI Loop Start",
    univers: "Traitement", famille: "Montage", debutDeBoucle: "reboucle",
    resume: "Marque le début d'une boucle de graphe sur un fichier MIDI : ce qui suit est rejoué N fois, chaque tour partant du résultat du précédent.",
    resumeEn: "Marks the start of a graph loop on a MIDI file: what follows is replayed N times, each pass starting from the previous result.",
    notice: "Ouvre une boucle de graphe sur un fichier MIDI. Tout ce qui est branché entre ce composant et une « Fin de boucle MIDI » (A, B ou C) est joué « Tours » fois, et chaque tour part du résultat du précédent : si la chaîne transpose d'un demi-ton, le deuxième tour transpose un fichier déjà transposé, donc de deux demi-tons au total, le troisième de trois, et ainsi de suite.\n\n"
      + "La fin de boucle décide de ce qui est gardé des tours : « Fin de boucle MIDI A » les met bout à bout, « B » ne garde que le dernier, « C » les empile.\n\n"
      + "« Tours » fixe le nombre de passages. La chaîne est recopiée autant de fois avant l'exécution, et le temps de calcul est celui de tous les tours.\n\n"
      + "« Graines » décide de ce que deviennent les réglages « Graine » des composants de la chaîne. « Identiques » donne à tous les tours la même graine. « Une par tour » la dérive du numéro du tour : les tours diffèrent, et la même graine avec le même nombre de tours rend toujours la même suite.\n\n"
      + "Ce qui entre dans la boucle depuis l'extérieur par un autre port alimente identiquement chaque tour. Ce qui en sort ailleurs que par la fin de boucle ne sort qu'une fois, au dernier tour. Un composant placé hors de la boucle et relié à la chaîne reçoit ce que ce tour rend ; relié à ce début, il reçoit ce dont ce tour part.\n\n"
      + "Une boucle peut en contenir une autre, y compris d'un autre type : une boucle sur un son peut entourer une boucle MIDI, et l'inverse. Chaque début se referme alors par une fin du même type, la boucle intérieure avant l'extérieure. Un début dont la fin est d'un autre type est refusé, et les deux composants le disent. Le nombre de copies est le produit des tours, et il est plafonné.\n\n"
      + "Une boucle menée par passes, par voix, par créneau ou par cercle, ne se place pas entre ce composant et sa fin ; le montage inverse est licite.\n\n"
      + "L'entrée « MIDI » reçoit le fichier du premier tour. La sortie « MIDI » rend à chaque tour le fichier dont il part.",
    noticeEn: "Opens a graph loop on a MIDI file. Everything wired between this node and a « MIDI Loop End » (A, B or C) is played « Passes » times, and each pass starts from the previous result: if the chain transposes by a semitone, the second pass transposes an already transposed file, so by two semitones in total, the third by three, and so on.\n\n"
      + "The loop end decides what is kept of the passes: « MIDI Loop End A » puts them end to end, « B » keeps only the last one, « C » stacks them.\n\n"
      + "« Passes » sets the number of runs. The chain is copied as many times before execution, and the computation time is that of all the passes.\n\n"
      + "« Seeds » decides what becomes of the « Seed » settings of the chain's nodes. « Identical » gives every pass the same seed. « One per pass » derives it from the pass number: the passes differ, and the same seed with the same pass count always returns the same series.\n\n"
      + "Anything entering the loop from outside through another port feeds every pass identically. Anything leaving it other than through the loop end leaves only once, on the last pass. A node placed outside the loop and wired to the chain receives what that pass returns; wired to this start, it receives what that pass starts from.\n\n"
      + "A loop can contain another one, including one of another type: a loop on a sound can surround a MIDI loop, and the reverse. Each start is then closed by an end of the same type, the inner loop before the outer one. A start whose end is of another type is refused, and both nodes say so. The number of copies is the product of the passes, and it is capped.\n\n"
      + "A pass-driven loop, by voice, by slot or by circle, is not laid between this node and its end; the reverse layout is allowed.\n\n"
      + "The « MIDI » input receives the file of the first pass. The « MIDI » output returns, at each pass, the file it starts from.",
    entrees: [PORT], sorties: [PORT],
    parametres: [TOURS, GRAINES],
    async executer(ctx) {
      // JAMAIS EXÉCUTÉ DANS UNE BOUCLE DÉPLIÉE, où les copies de la chaîne le remplacent. S'il
      // s'exécute, c'est qu'elle ne l'a pas été : le fichier passe, et le moteur dit la raison.
      const recu = ctx.entree(0);
      return { valeurs: [recu instanceof File ? recu : null], message: traduire("msg.boucle.nonDepliee") };
    },
  }),
  fiche({
    id: "boucle-graphe-midi-fin-a", nom: "Fin de boucle MIDI A", nomEn: "MIDI Loop End A",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et met bout à bout les fichiers MIDI de tous les tours.",
    resumeEn: "Closes a graph loop and puts every pass's MIDI file end to end.",
    notice: "Referme une boucle de graphe et met bout à bout les fichiers MIDI de tous les tours, dans l'ordre où ils ont été produits. Elle referme « Début de boucle MIDI », et aussi « Début de boucle sur un plan » quand la chaîne rend du MIDI.\n\n"
      + "Chaque tour garde son tempo, changements compris, ses canaux et ses pistes ; la batterie reste au canal 10. Les instruments, les volumes, le pitch bend et les autres contrôleurs réglés par un tour reviennent à leur valeur de départ avant le suivant, et une pédale tenue à la fin d'un tour y est relâchée.\n\n"
      + "« Fin de tour » dit où un tour finit et où le suivant commence :\n"
      + "• « Fin du fichier » : à la fin du fichier du tour, silence de fin compris quand le fichier l'écrit.\n"
      + "• « Fin de la mesure » : à la barre de mesure qui suit, selon la signature du fichier, 4/4 s'il n'en porte aucune. Une note qui déborde la barre de moins d'un seizième de noire y est ramenée, sans ajouter de mesure.\n\n"
      + "« Silence » ajoute un temps de repos entre deux tours, en secondes. À zéro, ils se touchent.\n\n"
      + "La sortie « MIDI » porte le fichier obtenu. Le message donne le nombre de tours, de notes et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant met bout à bout les fichiers qu'il reçoit.",
    noticeEn: "Closes a graph loop and puts every pass's MIDI file end to end, in the order they were produced. It closes « MIDI Loop Start », and also « Plan Loop Start » when the chain returns MIDI.\n\n"
      + "Each pass keeps its tempo, changes included, its channels and its tracks; drums stay on channel 10. The instruments, volumes, pitch bend and other controllers set by a pass return to their starting value before the next one, and a pedal held at the end of a pass is released there.\n\n"
      + "« End of pass » says where a pass ends and where the next one starts:\n"
      + "• « End of file »: at the end of the pass's file, closing silence included when the file writes it.\n"
      + "• « End of bar »: at the bar line that follows, by the file's time signature, 4/4 if it carries none. A note overrunning the bar line by less than a sixteenth of a quarter note is brought back to it, without adding a bar.\n\n"
      + "« Silence » adds a rest between two passes, in seconds. At zero they touch.\n\n"
      + "The « MIDI » output carries the file obtained. The message gives the number of passes, of notes, and the duration. With no loop start upstream, nothing is replayed: the node puts the files it receives end to end.",
    entrees: [PORT], sorties: [PORT],
    parametres: [
      { nom: "Fin de tour", nomEn: "End of pass", type: "choix",
        options: ["Fin du fichier", "Fin de la mesure"], optionsEn: ["End of file", "End of bar"], optionIds: ["fichier", "mesure"],
        defaut: "Fin du fichier", defautEn: "End of file",
        doc: "Où un tour finit et où le suivant commence : à la fin du fichier du tour, ou à la barre de mesure qui la suit, selon la signature du fichier.",
        docEn: "Where a pass ends and where the next one starts: at the end of the pass's file, or at the bar line that follows it, by the file's time signature." },
      { nom: "Silence", nomEn: "Silence", type: "curseur", plage: [0, 30], pas: 0.05, defaut: 0, unite: "s",
        doc: "Le temps de repos ajouté entre deux tours. À zéro, ils se touchent. Rien n'est ajouté après le dernier : avec un seul tour, ce réglage ne sert pas.",
        docEn: "The rest added between two passes. At zero they touch. Nothing is added after the last one: with a single pass, this setting does nothing." },
    ],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_FICHIER();
      const finDeTour: FinDeTour = ctx.paramTexte("Fin de tour", "fichier") === "mesure" ? "mesure" : "fichier";
      try {
        const r = mettreToursBoutABout(await octetsDe(tours), { silence: ctx.paramNombre("Silence", 0), finDeTour });
        return {
          valeurs: [enFichier(r.octets)],
          message: `${tours.length} ${en() ? "passes" : "tours"} · ${r.notes} notes · ${r.duree.toFixed(2)} s`,
        };
      } catch (e) {
        return direLeRefus(e);
      }
    },
  }),
  fiche({
    id: "boucle-graphe-midi-fin-b", nom: "Fin de boucle MIDI B", nomEn: "MIDI Loop End B",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et ne garde que le fichier MIDI du dernier tour.",
    resumeEn: "Closes a graph loop and keeps only the last pass's MIDI file.",
    notice: "Referme une boucle de graphe et ne garde que le fichier MIDI du dernier tour, tel qu'il a été produit. Elle referme « Début de boucle MIDI », et aussi « Début de boucle sur un plan » quand la chaîne rend du MIDI.\n\n"
      + "Les tours précédents sont calculés, chacun partant du résultat du précédent, mais ils ne sortent pas d'ici : la sortie a la durée d'un seul tour.\n\n"
      + "La sortie « MIDI » porte le fichier du dernier tour. Le message donne le nombre de tours et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant rend le dernier fichier qu'il reçoit.",
    noticeEn: "Closes a graph loop and keeps only the last pass's MIDI file, as it was produced. It closes « MIDI Loop Start », and also « Plan Loop Start » when the chain returns MIDI.\n\n"
      + "The earlier passes are computed, each starting from the previous result, but they do not come out here: the output lasts a single pass.\n\n"
      + "The « MIDI » output carries the last pass's file. The message gives the number of passes and the duration. With no loop start upstream, nothing is replayed: the node returns the last file it receives.",
    entrees: [PORT], sorties: [PORT],
    parametres: [],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_FICHIER();
      const dernier = tours[tours.length - 1];
      const { dureeTotale } = await lireMidi(dernier);
      return { valeurs: [dernier], message: traduire("msg.boucle.dernier", tours.length, dureeTotale.toFixed(2)) };
    },
  }),
  fiche({
    id: "boucle-graphe-midi-fin-c", nom: "Fin de boucle MIDI C", nomEn: "MIDI Loop End C",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et empile les fichiers MIDI de tous les tours, une piste par tour.",
    resumeEn: "Closes a graph loop and stacks every pass's MIDI file, one track per pass.",
    notice: "Referme une boucle de graphe et empile les fichiers MIDI de tous les tours : ils partent tous à l'instant zéro, une piste par tour. Elle referme « Début de boucle MIDI », et aussi « Début de boucle sur un plan » quand la chaîne rend du MIDI.\n\n"
      + "Le fichier obtenu a le tempo du premier tour, et les instants des autres y sont convertis : chaque note garde sa seconde. La durée est celle du tour le plus long.\n\n"
      + "« Canaux » dit sur quels canaux les tours jouent :\n"
      + "• « Automatique » : un tour dont les notes tiennent sur un canal reçoit un canal à lui, dans l'ordre des tours, et garde ainsi son instrument. La batterie reste au canal 10, et un tour qui occupe plusieurs canaux les garde. Quinze canaux sont disponibles ; au-delà, ils resservent.\n"
      + "• « Gardés » : chaque tour garde ses canaux.\n\n"
      + "Deux tours sur un même canal y partagent l'instrument et les contrôleurs, et deux notes de même hauteur peuvent s'y interrompre l'une l'autre. Le message le dit quand cela arrive, hors du canal 10.\n\n"
      + "La sortie « MIDI » porte le fichier obtenu. Le message donne le nombre de tours, de notes et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant empile les fichiers qu'il reçoit.",
    noticeEn: "Closes a graph loop and stacks every pass's MIDI file: they all start at time zero, one track per pass. It closes « MIDI Loop Start », and also « Plan Loop Start » when the chain returns MIDI.\n\n"
      + "The file obtained has the tempo of the first pass, and the instants of the others are converted to it: every note keeps its second. The duration is that of the longest pass.\n\n"
      + "« Channels » says on which channels the passes play:\n"
      + "• « Automatic »: a pass whose notes fit on one channel receives a channel of its own, in the order of the passes, and so keeps its instrument. Drums stay on channel 10, and a pass occupying several channels keeps them. Fifteen channels are available; beyond that, they are used again.\n"
      + "• « Kept »: each pass keeps its channels.\n\n"
      + "Two passes on the same channel share its instrument and controllers, and two notes of the same pitch can interrupt each other there. The message says so when it happens, outside channel 10.\n\n"
      + "The « MIDI » output carries the file obtained. The message gives the number of passes, of notes, and the duration. With no loop start upstream, nothing is replayed: the node stacks the files it receives.",
    entrees: [PORT], sorties: [PORT],
    parametres: [
      { nom: "Canaux", nomEn: "Channels", type: "choix",
        options: ["Automatique", "Gardés"], optionsEn: ["Automatic", "Kept"], optionIds: ["automatique", "gardes"],
        defaut: "Automatique", defautEn: "Automatic",
        doc: "Les canaux des tours empilés. Automatique : un canal par tour quand ses notes tiennent sur un seul, le canal 10 de la batterie gardé, plusieurs canaux gardés. Gardés : les canaux de chaque tour. Avec un seul tour joué sur le canal 1, les deux se valent.",
        docEn: "The channels of the stacked passes. Automatic: one channel per pass when its notes fit on one, the drums' channel 10 kept, several channels kept. Kept: the channels of each pass. With a single pass played on channel 1, both are the same." },
    ],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_FICHIER();
      const canaux: CanauxDesTours = ctx.paramTexte("Canaux", "automatique") === "gardes" ? "gardes" : "automatique";
      try {
        const r = empilerTours(await octetsDe(tours), canaux);
        const fichier = enFichier(r.octets);
        const { dureeTotale } = await lireMidi(fichier);
        const partages = r.partages ? (en() ? " · passes share a channel" : " · des tours partagent un canal") : "";
        return {
          valeurs: [fichier],
          message: `${tours.length} ${en() ? "stacked passes" : "tours empilés"} · ${r.notes} notes · ${dureeTotale.toFixed(2)} s${partages}`,
        };
      } catch (e) {
        return direLeRefus(e);
      }
    },
  }),
];
