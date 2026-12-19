// plugins/boucle-collection-nombre.ts — Un traitement par lot sans dossier de départ.
//
// FABRIQUER, ET NON PARCOURIR. Les trois autres débuts prennent leurs passes dans un dossier ; celui-ci
// en demande un nombre, et la chaîne calcule chaque pièce. Il sert aux trois types, décision de Fabien du
// 2026-12-19 : ce qu'il rend ne dépend d'aucun, et n'importe quelle fin de collection le referme.
//
// CE QUI EST REJOUÉ N'EST PAS LE MÊME QUE SUR UN DOSSIER. Ce début n'apporte rien à la chaîne : le
// générateur sans entrée qui fait la pièce ne descend pas de lui. Le pilote rejoue donc tout ce qui
// alimente les fins de collection (`corpsDuLot`, dans `ui/moteur/pilotes.ts`).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { REGLAGE_GRAINES_DES_PASSES } from "./boucleSequencesGlobal";
import { passeDuDebut } from "./lot-debut";
import {
  FICHE_LOT_NOMBRE_DEBUT, lotCourant, PIECES_MAX, PIECES_PAR_DEFAUT, PREFIXE_PAR_DEFAUT, REGLAGE_PIECES, REGLAGE_PREFIXE,
} from "./lotGlobal";

export const fiches: FicheAudio[] = [
  fiche({
    id: FICHE_LOT_NOMBRE_DEBUT, nom: "Début de boucle collection par nombre", nomEn: "Collection Loop Start by Count",
    univers: "Collections", famille: "Conversion",
    resume: "Ouvre un traitement par lot sans dossier de départ : ce qui alimente les fins de boucle collection est calculé une fois par pièce demandée.",
    resumeEn: "Opens a batch with no input folder: what feeds the collection loop ends is computed once per piece asked for.",
    notice: "Fabrique une collection : le graphe est exécuté une fois par pièce demandée, l'une après l'autre, et une fin de boucle collection range chaque résultat. Aucun dossier n'est lu.\n\n"
      + "Tout ce qui alimente une fin de boucle collection est calculé de nouveau à chaque passe, les générateurs sans entrée compris, que ce composant y soit relié ou non. Ce qui n'alimente aucune de ces fins et ne dépend pas de ce composant n'est calculé qu'une fois.\n\n"
      + "N'importe quelle fin de boucle collection referme ce lot : la fin du type que rend la chaîne, son, MIDI ou séquence, écrit un fichier par pièce ou les rassemble en un seul.\n\n"
      + "Une boucle peut se placer dans le lot, quel que soit son type : boucle de graphe, boucle par voix, par créneau ou par cercle. Elle est alors menée entière pour chaque pièce.\n\n"
      + "« Pièces » fixe le nombre de passes, cent mille au plus.\n\n"
      + "« Préfixe » commence le nom de chaque pièce, suivi d'un tiret et de son rang sur trois chiffres au moins : piece-001, piece-002. Une fin qui écrit un fichier par passe le nomme ainsi. Un préfixe vide laisse le rang seul.\n\n"
      + "« Graines » dit ce que deviennent les graines des composants rejoués à chaque passe. « Une par passe » mêle le numéro de la passe à chacune : les pièces diffèrent, et la même graine refait la même collection. « Identiques » leur donne à toutes la même, et les pièces ne diffèrent alors que par ce que la sortie « Rang » change. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.\n\n"
      + "Un graphe ne mène qu'un lot : quand plusieurs débuts de boucle collection y sont posés, le premier le mène, et les autres le disent sans rien rendre.\n\n"
      + "La sortie « Rang » rend le numéro de la pièce en cours, à partir de un. Le message donne ce numéro sur le nombre de pièces, et le nom de la pièce.",
    noticeEn: "Makes a collection: the graph is run once per piece asked for, one after another, and a collection loop end stores each result. No folder is read.\n\n"
      + "Everything that feeds a collection loop end is computed again at each pass, generators without input included, whether this node is wired to it or not. What feeds none of these ends and does not depend on this node is computed only once.\n\n"
      + "Any collection loop end closes this batch: the end of the type the chain returns, sound, MIDI or sequence, writes one file per piece or gathers them into a single one.\n\n"
      + "A loop can be placed inside the batch, whatever its type: graph loop, loop by voice, by slot or by circle. It is then run whole for each piece.\n\n"
      + "« Pieces » sets the number of passes, one hundred thousand at most.\n\n"
      + "« Prefix » begins the name of each piece, followed by a hyphen and its rank on at least three digits: piece-001, piece-002. An end that writes one file per pass names it so. An empty prefix leaves the rank alone.\n\n"
      + "« Seeds » says what becomes of the seeds of the nodes replayed at each pass. « One per pass » mixes the number of the pass into each: the pieces differ, and the same seed makes the same collection again. « Identical » gives them all the same one, and the pieces then differ only by what the « Rank » output changes. A seed at zero is drawn once for all the passes, and putting it back makes them all again.\n\n"
      + "A graph leads only one batch: when several collection loop starts are laid in it, the first one leads it, and the others say so and return nothing.\n\n"
      + "The « Rank » output returns the number of the current piece, from one. The message gives this number out of the number of pieces, and the name of the piece.",
    entrees: [], sorties: [{ nom: "Rang", nomEn: "Rank", type: "texte" }],
    parametres: [
      // « PIÈCES » ET « PRÉFIXE » SONT LUS PAR LE PLAN DU LOT (`piecesAFabriquer`), et non par l'exécuteur :
      // le nombre de passes et leurs noms sont fixés avant la première.
      // LE CHAMP RESTE OUVERT, comme sur tous les débuts de boucle (décision de Fabien, tenue par
      // `boucle-deux-mecaniques.test.ts`) ; ce que la borne arrête se dit dans le message.
      { nom: REGLAGE_PIECES, nomEn: "Pieces", plage: [1, Infinity], pas: 1, defaut: PIECES_PAR_DEFAUT,
        doc: "Combien de pièces, donc combien de fois la chaîne est calculée. Le nombre est libre ; un lot s'arrête à 100 000 pièces, et le message dit alors combien en étaient demandées.",
        docEn: "How many pieces, hence how many times the chain is computed. The number is free; a batch stops at 100,000 pieces, and the message then says how many were asked for." },
      { nom: REGLAGE_PREFIXE, nomEn: "Prefix", type: "texte", defaut: PREFIXE_PAR_DEFAUT, defautEn: PREFIXE_PAR_DEFAUT,
        doc: "Le début du nom de chaque pièce, avant son rang. Vide, il laisse le rang seul. Les caractères qu'un nom de fichier ne peut pas porter sont retirés.",
        docEn: "The beginning of the name of each piece, before its rank. Empty, it leaves the rank alone. Characters a file name cannot carry are removed." },
      REGLAGE_GRAINES_DES_PASSES,
    ],
    async executer(ctx) {
      const en = langueCourante() === "en";
      const passe = passeDuDebut(ctx.noeud.id, en ? "No piece asked for." : "Aucune pièce demandée.");
      if (passe.refus) return passe.refus;
      const demandees = Math.round(ctx.paramNombre(REGLAGE_PIECES, PIECES_PAR_DEFAUT));
      const trop = demandees > PIECES_MAX ? `\n${en ? `${demandees} pieces asked for` : `${demandees} pièces demandées`}` : "";
      return { valeurs: [String((lotCourant()?.index ?? 0) + 1)], message: `${passe.rang} · ${passe.fichier.nom}${trop}` };
    },
  }),
];
