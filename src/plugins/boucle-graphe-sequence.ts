// plugins/boucle-graphe-sequence.ts — La boucle de graphe sur une séquence, et sa répétition simple.
//
// LES MÊMES BOUCLES QUE POUR LE SON ET LE MIDI, décision de Fabien du 2026-12-19 : « Les trois types
// doivent bénéficier des mêmes boucles. » Un début, trois fins, et « Boucle de séquence », qui répète
// sans rien rejouer. Le dépliage est celui du cœur, qui lit le rôle que ces fiches déclarent et apparie
// chaque fin à un début de son type (`core/boucle-emboitement.ts`).
//
// CE QU'UNE SÉQUENCE PERMET QU'UN FICHIER MIDI NE PERMET PAS : ses hauteurs sont continues, et elles
// reviennent dans la chaîne à chaque tour sans être arrondies. Une transposition d'un quart de ton
// s'accumule donc juste.

import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { empilerSequences, mettreSequencesBoutABout } from "../audio/boucle-sequence-assemblage";
import { dureeSequence, estSequence, type Sequence } from "../audio/sequence";
import { compterVoix } from "../audio/voix";
import { GRAINES_PAR_TOUR, REGLAGE_GRAINES, REGLAGE_TOURS } from "../core";
import { choixOuiNon } from "../core/oui-non";
import { langueCourante, traduire } from "../i18n";

const en = () => langueCourante() === "en";

/** Les tours reçus : après dépliage, la fin a une arête par tour, dans l'ordre des tours. */
const toursRecus = (entrees: readonly unknown[]): Sequence[] => entrees.filter(estSequence);
const nomDuTour = (rang: number) => `${en() ? "Pass" : "Tour"} ${rang + 1}`;

const SANS_SEQUENCE = () => ({ valeurs: [null], message: en() ? "No sequence on the input." : "Aucune séquence en entrée." });
const SANS_NOTE = () => ({ valeurs: [null], erreur: true, message: en() ? "No pass has any note." : "Aucun tour n'a de note." });
const muets = (tours: readonly Sequence[]) => tours.every((t) => t.notes.length === 0);

/** Ce qu'un assemblage annonce : ce qu'il réunit, ses notes, ses voix s'il y en a plusieurs, sa durée. */
function compteRendu(quoi: string, sequence: Sequence, divergents: number): string {
  const voix = compterVoix(sequence);
  const parties = [quoi, `${sequence.notes.length} notes`];
  if (voix > 1) parties.push(`${voix} ${en() ? "voices" : "voix"}`);
  parties.push(`${dureeSequence(sequence).toFixed(2)} s`);
  if (divergents === 1) parties.push(en() ? "1 pass at another tempo" : "1 tour à un autre tempo");
  if (divergents > 1) parties.push(en() ? `${divergents} passes at another tempo` : `${divergents} tours à un autre tempo`);
  return parties.join(" · ");
}

const TOURS = reglagePartage({
  nom: REGLAGE_TOURS, nomEn: "Passes", type: "nombre", plage: [1, Infinity], pas: 1, defaut: 3,
  doc: "Nombre de fois où la chaîne comprise entre ce composant et sa « Fin de boucle de séquences » (A, B ou C) est jouée. Les effets s'accumulent : si la chaîne transpose d'un demi-ton, le deuxième tour part d'une séquence déjà transposée et monte donc de deux demi-tons. Le nombre est libre ; ce qui l'arrête est le nombre total de copies que le dépliage fabrique, boucles emboîtées comprises, et le composant dit alors ce qui aurait été nécessaire. Lancé sans « Fin de boucle de séquences » en aval, le composant laisse passer la séquence, et ce réglage ne sert pas.",
  docEn: "How many times the chain between this node and its « Sequence Loop End » (A, B or C) is played. Effects accumulate: if the chain transposes by a semitone, the second pass starts from an already transposed sequence and therefore rises by two semitones. The number is free; what stops it is the total number of copies the unrolling builds, nested loops included, and the node then states what would have been needed. Run with no « Sequence Loop End » downstream, the node lets the sequence through, and this setting does nothing.",
});

// CE RÉGLAGE N'EST PAS UNE GRAINE, et ne porte donc pas le rôle : c'est un CHOIX, que le dépliage lit.
const GRAINES = reglagePartage({
  nom: REGLAGE_GRAINES, nomEn: "Seeds", type: "choix",
  options: ["Identiques", GRAINES_PAR_TOUR], optionsEn: ["Identical", "One per pass"],
  optionIds: ["Identiques", GRAINES_PAR_TOUR], defaut: "Identiques", defautEn: "Identical",
  doc: "Ce que deviennent les réglages « Graine » des composants de la chaîne. « Identiques » donne à tous les tours la même graine, qu'elle soit posée ou tirée : chaque tour applique donc le même tirage. « Une par tour » la dérive du numéro du tour : les tours diffèrent, et la même graine avec le même nombre de tours rend toujours la même suite. Lancé sans « Fin de boucle de séquences » en aval, ce réglage ne sert pas.",
  docEn: "What becomes of the « Seed » settings of the chain's nodes. « Identical » gives every pass the same seed, whether it was set or drawn: every pass therefore applies the same draw. « One per pass » derives it from the pass number: the passes differ, and the same seed with the same pass count always returns the same series. Run with no « Sequence Loop End » downstream, this setting does nothing.",
});

const PORT = { nom: "Séquence", nomEn: "Sequence", type: "sequence" } as const;

export const fiches: FicheAudio[] = [
  fiche({
    id: "boucle-graphe-sequence-debut", nom: "Début de boucle de séquences", nomEn: "Sequence Loop Start",
    univers: "Traitement", famille: "Montage", debutDeBoucle: "reboucle",
    resume: "Marque le début d'une boucle de graphe sur une séquence : ce qui suit est rejoué N fois, chaque tour partant du résultat du précédent.",
    resumeEn: "Marks the start of a graph loop on a sequence: what follows is replayed N times, each pass starting from the previous result.",
    notice: "Ouvre une boucle de graphe sur une séquence. Tout ce qui est branché entre ce composant et une « Fin de boucle de séquences » (A, B ou C) est joué « Tours » fois, et chaque tour part du résultat du précédent : si la chaîne transpose d'un demi-ton, le deuxième tour transpose une séquence déjà transposée, donc de deux demi-tons au total, le troisième de trois, et ainsi de suite. Les hauteurs passent d'un tour à l'autre sans être arrondies au demi-ton.\n\n"
      + "La fin de boucle décide de ce qui est gardé des tours : « Fin de boucle de séquences A » les met bout à bout, « B » ne garde que le dernier, « C » les empile.\n\n"
      + "« Tours » fixe le nombre de passages. La chaîne est recopiée autant de fois avant l'exécution, et le temps de calcul est celui de tous les tours.\n\n"
      + "« Graines » décide de ce que deviennent les réglages « Graine » des composants de la chaîne. « Identiques » donne à tous les tours la même graine. « Une par tour » la dérive du numéro du tour : les tours diffèrent, et la même graine avec le même nombre de tours rend toujours la même suite.\n\n"
      + "Ce qui entre dans la boucle depuis l'extérieur par un autre port alimente identiquement chaque tour. Ce qui en sort ailleurs que par la fin de boucle ne sort qu'une fois, au dernier tour. Un composant placé hors de la boucle et relié à la chaîne reçoit ce que ce tour rend ; relié à ce début, il reçoit ce dont ce tour part.\n\n"
      + "Une boucle peut en contenir une autre, y compris d'un autre type : une boucle sur une séquence peut entourer une boucle sur un son ou sur un fichier MIDI, et l'inverse. Chaque début se referme alors par une fin du même type, la boucle intérieure avant l'extérieure. Un début dont la fin est d'un autre type est refusé, et les deux composants le disent. Le nombre de copies est le produit des tours, et il est plafonné.\n\n"
      + "Une boucle menée par passes, par voix, par créneau ou par cercle, ne se place pas entre ce composant et sa fin ; le montage inverse est licite.\n\n"
      + "L'entrée « Séquence » reçoit la séquence du premier tour. La sortie « Séquence » rend à chaque tour celle dont il part.",
    noticeEn: "Opens a graph loop on a sequence. Everything wired between this node and a « Sequence Loop End » (A, B or C) is played « Passes » times, and each pass starts from the previous result: if the chain transposes by a semitone, the second pass transposes an already transposed sequence, so by two semitones in total, the third by three, and so on. Pitches go from one pass to the next without being rounded to the semitone.\n\n"
      + "The loop end decides what is kept of the passes: « Sequence Loop End A » puts them end to end, « B » keeps only the last one, « C » stacks them.\n\n"
      + "« Passes » sets the number of runs. The chain is copied as many times before execution, and the computation time is that of all the passes.\n\n"
      + "« Seeds » decides what becomes of the « Seed » settings of the chain's nodes. « Identical » gives every pass the same seed. « One per pass » derives it from the pass number: the passes differ, and the same seed with the same pass count always returns the same series.\n\n"
      + "Anything entering the loop from outside through another port feeds every pass identically. Anything leaving it other than through the loop end leaves only once, on the last pass. A node placed outside the loop and wired to the chain receives what that pass returns; wired to this start, it receives what that pass starts from.\n\n"
      + "A loop can contain another one, including one of another type: a loop on a sequence can surround a loop on a sound or on a MIDI file, and the reverse. Each start is then closed by an end of the same type, the inner loop before the outer one. A start whose end is of another type is refused, and both nodes say so. The number of copies is the product of the passes, and it is capped.\n\n"
      + "A pass-driven loop, by voice, by slot or by circle, is not laid between this node and its end; the reverse layout is allowed.\n\n"
      + "The « Sequence » input receives the sequence of the first pass. The « Sequence » output returns, at each pass, the one it starts from.",
    entrees: [PORT], sorties: [PORT],
    parametres: [TOURS, GRAINES],
    async executer(ctx) {
      // JAMAIS EXÉCUTÉ DANS UNE BOUCLE DÉPLIÉE, où les copies de la chaîne le remplacent. S'il
      // s'exécute, c'est qu'elle ne l'a pas été : la séquence passe, et le moteur dit la raison.
      const recue = ctx.entree(0);
      return { valeurs: [estSequence(recue) ? recue : null], message: traduire("msg.boucle.nonDepliee") };
    },
  }),
  fiche({
    id: "boucle-graphe-sequence-fin-a", nom: "Fin de boucle de séquences A", nomEn: "Sequence Loop End A",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et met bout à bout les séquences de tous les tours.",
    resumeEn: "Closes a graph loop and puts every pass's sequence end to end.",
    notice: "Referme une boucle de graphe et met bout à bout les séquences de tous les tours, dans l'ordre où elles ont été produites. Elle referme « Début de boucle de séquences », et aussi « Début de boucle sur un plan » quand la chaîne rend une séquence.\n\n"
      + "Chaque tour commence à la fin du précédent, sa durée déclarée comprise : un silence sur lequel un tour se termine est gardé.\n\n"
      + "« Silence » ajoute un temps de repos entre deux tours, en secondes. À zéro, ils se touchent.\n\n"
      + "« Une voix par tour » dit ce que deviennent les voix. Sur « Non », la voix d'un tour continue au tour suivant : une séquence à deux voix en garde deux, et son écriture rythmique suit quand les tours se touchent et gardent le même tempo. Sur « Oui », chaque tour reçoit ses propres voix, à son nom, et se grave sur sa propre portée.\n\n"
      + "Les notes gardent leurs instants en secondes. Le tempo d'écriture est celui du premier tour qui en déclare un, et le message dit combien de tours en portaient un autre.\n\n"
      + "La sortie « Séquence » porte l'assemblage. Le message donne le nombre de tours, de notes, de voix quand il y en a plusieurs, et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant met bout à bout les séquences qu'il reçoit.",
    noticeEn: "Closes a graph loop and puts every pass's sequence end to end, in the order they were produced. It closes « Sequence Loop Start », and also « Plan Loop Start » when the chain returns a sequence.\n\n"
      + "Each pass starts at the end of the previous one, its declared length included: a silence on which a pass ends is kept.\n\n"
      + "« Silence » adds a rest between two passes, in seconds. At zero they touch.\n\n"
      + "« One voice per pass » says what becomes of the voices. On « No », the voice of a pass goes on into the next one: a sequence in two voices keeps two, and its written rhythm follows when the passes touch and keep the same tempo. On « Yes », each pass receives voices of its own, under its name, and is engraved on its own staff.\n\n"
      + "The notes keep their instants in seconds. The written tempo is that of the first pass declaring one, and the message says how many passes carried another.\n\n"
      + "The « Sequence » output carries the assembly. The message gives the number of passes, of notes, of voices when there are several, and the duration. With no loop start upstream, nothing is replayed: the node puts the sequences it receives end to end.",
    entrees: [PORT], sorties: [PORT],
    parametres: [
      { nom: "Silence", nomEn: "Silence", type: "curseur", plage: [0, 30], pas: 0.05, defaut: 0, unite: "s",
        doc: "Le temps de repos ajouté entre deux tours. À zéro, ils se touchent. Rien n'est ajouté après le dernier : avec un seul tour, ce réglage ne sert pas.",
        docEn: "The rest added between two passes. At zero they touch. Nothing is added after the last one: with a single pass, this setting does nothing." },
      { nom: "Une voix par tour", nomEn: "One voice per pass", type: "choix",
        ...choixOuiNon("non"), defaut: "Non", defautEn: "No",
        doc: "« Non » continue les voix d'un tour à l'autre. « Oui » donne à chaque tour ses propres voix, donc sa propre portée.",
        docEn: "« No » carries the voices on from one pass to the next. « Yes » gives each pass voices of its own, hence its own staff." },
    ],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_SEQUENCE();
      if (muets(tours)) return SANS_NOTE();
      const { sequence, divergents } = mettreSequencesBoutABout(tours, {
        silence: Math.max(0, ctx.paramNombre("Silence", 0)), nomDuTour,
        voix: ctx.paramTexte("Une voix par tour", "non") === "oui" ? "par-tour" : "continuees",
      });
      return { valeurs: [sequence], message: compteRendu(`${tours.length} ${en() ? "passes" : "tours"}`, sequence, divergents) };
    },
  }),
  fiche({
    id: "boucle-graphe-sequence-fin-b", nom: "Fin de boucle de séquences B", nomEn: "Sequence Loop End B",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et ne garde que la séquence du dernier tour.",
    resumeEn: "Closes a graph loop and keeps only the last pass's sequence.",
    notice: "Referme une boucle de graphe et ne garde que la séquence du dernier tour, telle qu'elle a été produite, ses voix et son écriture comprises. Elle referme « Début de boucle de séquences », et aussi « Début de boucle sur un plan » quand la chaîne rend une séquence.\n\n"
      + "Les tours précédents sont calculés, chacun partant du résultat du précédent, mais ils ne sortent pas d'ici : la sortie a la durée d'un seul tour.\n\n"
      + "La sortie « Séquence » porte la séquence du dernier tour. Le message donne le nombre de tours et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant rend la dernière séquence qu'il reçoit.",
    noticeEn: "Closes a graph loop and keeps only the last pass's sequence, as it was produced, its voices and its written rhythm included. It closes « Sequence Loop Start », and also « Plan Loop Start » when the chain returns a sequence.\n\n"
      + "The earlier passes are computed, each starting from the previous result, but they do not come out here: the output lasts a single pass.\n\n"
      + "The « Sequence » output carries the last pass's sequence. The message gives the number of passes and the duration. With no loop start upstream, nothing is replayed: the node returns the last sequence it receives.",
    entrees: [PORT], sorties: [PORT],
    parametres: [],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_SEQUENCE();
      const derniere = tours[tours.length - 1];
      return { valeurs: [derniere], message: traduire("msg.boucle.dernier", tours.length, dureeSequence(derniere).toFixed(2)) };
    },
  }),
  fiche({
    id: "boucle-graphe-sequence-fin-c", nom: "Fin de boucle de séquences C", nomEn: "Sequence Loop End C",
    univers: "Traitement", famille: "Montage", finDeBoucle: true,
    resume: "Referme une boucle de graphe et empile les séquences de tous les tours, chaque tour à sa voix.",
    resumeEn: "Closes a graph loop and stacks every pass's sequence, each pass in its own voice.",
    notice: "Referme une boucle de graphe et empile les séquences de tous les tours : elles partent toutes à l'instant zéro. Elle referme « Début de boucle de séquences », et aussi « Début de boucle sur un plan » quand la chaîne rend une séquence.\n\n"
      + "Chaque tour devient une voix, au nom du tour, et se grave sur sa propre portée. Un tour qui porte plusieurs voix les garde toutes, sous des numéros à lui.\n\n"
      + "Les notes gardent leurs instants en secondes, et la durée est celle du tour le plus long. Le tempo d'écriture est celui du premier tour qui en déclare un, et le message dit combien de tours en portaient un autre.\n\n"
      + "La sortie « Séquence » porte l'empilement. Le message donne le nombre de tours, de notes, de voix, et la durée. Sans début de boucle en amont, rien n'est rejoué : le composant empile les séquences qu'il reçoit.",
    noticeEn: "Closes a graph loop and stacks every pass's sequence: they all start at time zero. It closes « Sequence Loop Start », and also « Plan Loop Start » when the chain returns a sequence.\n\n"
      + "Each pass becomes a voice, under the name of the pass, and is engraved on its own staff. A pass carrying several voices keeps them all, under numbers of its own.\n\n"
      + "The notes keep their instants in seconds, and the duration is that of the longest pass. The written tempo is that of the first pass declaring one, and the message says how many passes carried another.\n\n"
      + "The « Sequence » output carries the stack. The message gives the number of passes, of notes, of voices, and the duration. With no loop start upstream, nothing is replayed: the node stacks the sequences it receives.",
    entrees: [PORT], sorties: [PORT],
    parametres: [],
    async executer(ctx) {
      const tours = toursRecus(ctx.entrees());
      if (tours.length === 0) return SANS_SEQUENCE();
      if (muets(tours)) return SANS_NOTE();
      const { sequence, divergents } = empilerSequences(tours, nomDuTour);
      return { valeurs: [sequence], message: compteRendu(`${tours.length} ${en() ? "stacked passes" : "tours empilés"}`, sequence, divergents) };
    },
  }),
  fiche({
    id: "boucle-sequence", nom: "Boucle de séquence", nomEn: "Sequence Loop",
    univers: "Traitement", famille: "Montage",
    resume: "Répète une séquence un nombre de fois donné.",
    resumeEn: "Repeats a sequence a given number of times.",
    notice: "Rejoue la séquence reçue « Répétitions » fois à la suite, à l'identique. Chaque répétition commence à la fin de la précédente, la durée déclarée de la séquence comprise : un silence sur lequel elle se termine est gardé.\n\n"
      + "« Silence » ajoute un temps de repos entre deux répétitions, en secondes. À zéro, elles se touchent.\n\n"
      + "Les voix, le tempo et le titre sont gardés. L'écriture rythmique l'est aussi quand les répétitions se touchent et que la séquence dure ce que cette écriture dure.\n\n"
      + "L'entrée « Séquence » reçoit la séquence à répéter. La sortie « Séquence » rend l'ensemble, et le message donne le nombre de répétitions, de notes et la durée.",
    noticeEn: "Replays the received sequence « Repeats » times in a row, unchanged. Each repetition starts at the end of the previous one, the declared length of the sequence included: a silence on which it ends is kept.\n\n"
      + "« Silence » adds a rest between two repetitions, in seconds. At zero they touch.\n\n"
      + "The voices, the tempo and the title are kept. So is the written rhythm, when the repetitions touch and the sequence lasts what this writing lasts.\n\n"
      + "The « Sequence » input receives the sequence to repeat. The « Sequence » output returns the whole, and the message gives the number of repetitions, of notes, and the duration.",
    entrees: [PORT], sorties: [PORT],
    parametres: [
      { nom: "Répétitions", nomEn: "Repeats", plage: [1, 32], pas: 1, defaut: 4,
        doc: "Nombre de fois où la séquence est rejouée à la suite.",
        docEn: "Number of times the sequence is replayed in a row." },
      { nom: "Silence", nomEn: "Silence", type: "curseur", plage: [0, 30], pas: 0.05, defaut: 0, unite: "s",
        doc: "Le temps de repos ajouté entre deux répétitions. À zéro, elles se touchent. Avec une seule répétition, ce réglage ne sert pas.",
        docEn: "The rest added between two repetitions. At zero they touch. With a single repetition, this setting does nothing." },
    ],
    async executer(ctx) {
      const recue = ctx.entree(0);
      if (!estSequence(recue)) return SANS_SEQUENCE();
      const fois = Math.max(1, Math.round(ctx.paramNombre("Répétitions", 4)));
      const { sequence } = mettreSequencesBoutABout(Array.from({ length: fois }, () => recue), {
        silence: Math.max(0, ctx.paramNombre("Silence", 0)), voix: "continuees", nomDuTour,
      });
      return { valeurs: [sequence], message: compteRendu(`${fois} ${en() ? "repeats" : "répétitions"}`, sequence, 0) };
    },
  }),
];
