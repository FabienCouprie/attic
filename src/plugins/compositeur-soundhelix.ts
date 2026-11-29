// plugins/compositeur-soundhelix.ts — La fiche de « Composer à la SoundHelix » : une phrase lue par une
// grille de vocabulaire, et le graphe SoundHelix qu'elle décrit, posé sur le canevas.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 4 (plan validé par Fabien le 2026-11-28). Ses décisions :
// la grille est un texte dans un réglage du nœud, enregistré avec le graphe (a) ; la phrase se lit par
// la grille seule, sans modèle de langue, et la même phrase donne le même morceau (b) ; elle produit un
// graphe complet, réglages posés, que l'on retouche ensuite à la main (c).
//
// LE CALCUL EST AILLEURS, et pur : `audio/compositeur-grille.ts` lit la grille, `compositeur-lecture.ts`
// la phrase, `compositeur-graphe.ts` bâtit le graphe, `compositeur-ecriture.ts` en fait la demande au
// moteur, `compositeur-compte-rendu.ts` la Lecture et le message. La pose est celle du canal du lot 2 :
// une signature déjà posée par ce nœud ne se repose pas, et Ctrl+Z retire la pose d'un coup.
//
// PAS DE RÉGLAGE « GRAINE » : une graine à 0 serait tirée à chaque lancer, et la même phrase ne
// donnerait plus le même morceau. La graine est un mot de la grille (« graine 7 »).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc } from "./notices";
import { langueCourante, valeurCanoniqueChoix } from "../i18n";
import { FauteGrille, lireGrille } from "../audio/compositeur-grille";
import { grilleParDefaut } from "../audio/compositeur-grille-defaut";
import { lirePhrase } from "../audio/compositeur-lecture";
import { batirGraphe } from "../audio/compositeur-graphe";
import { versDemande } from "../audio/compositeur-ecriture";
import { ecrireLecture, messageDeLecture } from "../audio/compositeur-compte-rendu";

// Import DYNAMIQUE du registre, comme `prompt-graphe.ts` : `audio/adaptateur` importe `plugins/index`,
// qui importe ce fichier ; un import statique fermerait un cycle.
async function obtenirRegistre() {
  const { registre } = await import("../audio/adaptateur");
  return registre;
}

export const PHRASE_PAR_DEFAUT = "une valse lente et sombre en sol mineur, la mélodie au violon entre tard";
export const PHRASE_PAR_DEFAUT_EN = "a slow dark waltz in g minor, the melody on the violin comes in late";

const NOTICE = "Lit une phrase par une grille de vocabulaire et pose sur le canevas le graphe SoundHelix qu'elle décrit : l'harmonie, la matrice d'activité, une voix par rôle, le mélangeur, le groove et le point d'écoute, câblés et réglés. Le graphe posé se retouche ensuite à la main ; le nœud peut être supprimé sans qu'il cesse de jouer.\n\nLa phrase vient de l'entrée « Prompt », ou du réglage du même nom quand rien n'y est branché. « Grille » donne le vocabulaire, une ligne par entrée : des mots et leurs synonymes séparés par |, puis =>, puis des affectations cible.Réglage=valeur séparées par ;. La cible est harmonie, matrice, melange, groove, ecoute, un rôle déclaré par voix=, un nœud d'un rôle (batterie.roulement), ou {voix}, le rôle nommé dans la même proposition. Le réglage porte le nom français du réglage du nœud. [section] range les entrées, [toujours] porte ce qui se pose avant toute phrase, [bloc nom] des lignes qu'une valeur @nom cite ; # ouvre un commentaire. Les cases {n} et {note} prennent un nombre et un nom de note.\n\nLa lecture ne dépend que de la phrase et de la grille : la même phrase sous la même grille rend le même graphe. La phrase se coupe aux signes de ponctuation ; la correspondance la plus longue l'emporte, et à égalité la ligne la plus haute. « et » s'efface, « avec » ouvre la proposition suivante, « sans » la coupe. Un mot plus tardif remplace le précédent sur le même réglage. Un nombre est borné à la plage de son réglage et un choix ramené à l'un des siens ; un réglage inconnu est écarté, et chaque écart se dit.\n\nLes entrées « Son 1 » à « Son 3 » reçoivent des sons. Une voix que la grille fait jouer par un son, par l'affectation {voix}.son=k, sonne avec une banque faite du son branché sur « Son k » : la note d'origine du son est détectée, et chaque touche le transpose depuis elle. Le graphe posé reprend le câble de « Son k » vers cette banque. Un son ne joue qu'une voix ; la batterie et les claves ne jouent sur aucun son. Une voix qui demande un son non branché garde son instrument, et le message le dit. La tonalité et le groove s'appliquent à toutes les voix avant leur répartition : les voix jouées par un son restent au ton et au pas des autres, et un mélangeur réunit leur rendu et celui du point d'écoute avant la sortie audio.\n\nLe graphe se pose à droite du nœud, plus bas s'il chevaucherait des nœuds déjà là. Un second lancer de la même lecture n'ajoute rien ; une lecture nouvelle se pose à côté des précédentes, sans rien remplacer. Ctrl+Z retire une pose entière.\n\nLa sortie « Lecture » écrit chaque mot lu dans la syntaxe de la grille, ses affectations résolues, si bien qu'une ligne se recopie dans « Grille ». Suivent, en commentaire, les réglages déduits, les remplacements, les rôles que {voix} a pris par repli, les mots ignorés, les écarts et le tableau des voix.\n\nLe message donne le nombre de mots lus, les mots ignorés, les remplacements, les écarts, et le nombre de nœuds et de câbles demandés. Une faute de grille arrête le nœud et donne le numéro de sa ligne ; aucun graphe n'est alors demandé.";

const NOTICE_EN = "Reads a sentence through a vocabulary grid and places on the canvas the SoundHelix graph it describes: the harmony, the activity matrix, one voice per role, the mixer, the groove and the listening point, wired and set. The placed graph can then be edited by hand; the node can be deleted without the graph ceasing to play.\n\nThe sentence comes from the « Prompt » input, or from the setting of the same name when nothing is connected. « Grid » gives the vocabulary, one line per entry: words and their synonyms separated by |, then =>, then assignments target.Setting=value separated by ;. The target is harmony, matrix, mixer, groove or listening, a role declared by an assignment such as voix=melodie, a node of a role written role.node, or {voix}, the role named in the same clause. The setting carries the French name of the node's setting. [section] sorts the entries, [always] carries what is set before any sentence, [block name] lines that a value @name cites; # opens a comment. The slots {n} and {note} take a number and a note name.\n\nThe reading depends only on the sentence and the grid: the same sentence under the same grid gives the same graph. The sentence is cut at punctuation marks; the longest match wins, and on a tie the highest line. « and » is erased, « with » opens the next clause, « without » cuts it. A later word replaces the earlier one on the same setting. A number is clamped to its setting's range and a choice brought back to one of its own; an unknown setting is left out, and each deviation is stated.\n\nThe « Sound 1 » to « Sound 3 » inputs receive sounds. A voice that the grid has played by a sound, through the assignment {voix}.son=k, sounds with a bank made from the sound connected to « Sound k »: the sound's source note is detected, and each key transposes it from there. The placed graph copies the cable of « Sound k » to that bank. A sound plays only one voice; the drums and the claves play on no sound. A voice that asks for an unconnected sound keeps its instrument, and the message says so. The key and the groove apply to all voices before they are split: the voices played by a sound stay in the key and the timing of the others, and a mixer joins their rendering and that of the listening point before the audio output.\n\nThe graph is placed to the right of the node, lower down if it would overlap nodes already there. A second run of the same reading adds nothing; a new reading is placed beside the previous ones, replacing nothing. Ctrl+Z removes a whole placement.\n\nThe « Reading » output writes each word read in the grid's syntax, its assignments resolved, so that a line can be copied into « Grid ». Then come, as comments, the derived settings, the replacements, the roles {voix} took by fallback, the ignored words, the deviations and the table of voices.\n\nThe message gives the number of words read, the ignored words, the replacements, the deviations, and the number of nodes and cables requested. A grid error stops the node and gives its line number; no graph is then requested.";

export const fiches: FicheAudio[] = ([
  fiche({
    // UN NOM PARLÉ, parce que le moteur vocal jette « soundhelix » : relevé par
    // `tests-e2e/lexique-dictee.spec.ts`, le mot est dans `lexique-vosk.ts`.
    id: "composer-soundhelix", nomDicte: "composer un morceau", nomDicteEn: "compose a piece",
    nom: "Composer à la SoundHelix", nomEn: "Compose in the SoundHelix Way",
    univers: "Entrées", famille: "Génération",
    resume: "Lit une phrase par une grille de vocabulaire et pose le graphe SoundHelix qu'elle décrit.",
    resumeEn: "Reads a sentence through a vocabulary grid and places the SoundHelix graph it describes.",
    notice: NOTICE, noticeEn: NOTICE_EN,
    entrees: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", sousType: "prompt", requis: false },
      // LES SONS (lot 5) : leur rang est celui que `{voix}.son=k` désigne, et que la reprise recopie.
      { nom: "Son 1", nomEn: "Sound 1", type: "audio", requis: false },
      { nom: "Son 2", nomEn: "Sound 2", type: "audio", requis: false },
      { nom: "Son 3", nomEn: "Sound 3", type: "audio", requis: false },
    ],
    sorties: [{ nom: "Lecture", nomEn: "Reading", type: "texte" }],
    parametres: [
      { nom: "Prompt", nomEn: "Prompt", type: "texte", defaut: PHRASE_PAR_DEFAUT, defautEn: PHRASE_PAR_DEFAUT_EN,
        doc: "La phrase lue quand rien n'est branché sur l'entrée « Prompt ».",
        docEn: "The sentence read when nothing is connected to the « Prompt » input." },
      { nom: "Grille", nomEn: "Grid", type: "texte", defaut: grilleParDefaut("fr"), defautEn: grilleParDefaut("en"),
        doc: "Le vocabulaire, une ligne par entrée : mots | synonymes => cible.Réglage=valeur ; … Sections [nom], [toujours] et [bloc nom], commentaires après #.",
        docEn: "The vocabulary, one line per entry: words | synonyms => target.Setting=value ; … Sections [name], [always] and [block name], comments after #." },
    ],
    async executer(ctx) {
      const langue = langueCourante() === "en" ? "en" : "fr";
      const branchee = ctx.entree(0);
      const phrase = typeof branchee === "string" && branchee.trim() !== ""
        ? branchee : ctx.paramTexte("Prompt", langue === "en" ? PHRASE_PAR_DEFAUT_EN : PHRASE_PAR_DEFAUT);
      let grille;
      try {
        grille = lireGrille(ctx.paramTexte("Grille", grilleParDefaut(langue)));
      } catch (e) {
        if (e instanceof FauteGrille) return { valeurs: [null], erreur: true, message: langue === "en" ? e.en : e.message };
        throw e;
      }
      const lecture = lirePhrase(phrase, grille);
      const registre = await obtenirRegistre();
      // UN SON EST BRANCHÉ QUAND SON ENTRÉE PORTE UNE VALEUR : le son lui-même ne sert qu'au graphe posé,
      // où la reprise recopie son câble vers la banque.
      const branches = [1, 2, 3].filter((k) => ctx.entree(k) != null);
      const g = batirGraphe(lecture, {
        parametres: (id) => registre.trouverDef(id)?.parametres,
        canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
      }, phrase, branches);
      return {
        valeurs: [ecrireLecture(lecture, g, langue)],
        moteur: { grapheACreer: versDemande(g) },
        message: messageDeLecture(lecture, g, langue),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
