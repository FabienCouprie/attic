// plugins/boucle-canal-midi.ts — Les deux nœuds qui encadrent une boucle sur les canaux d'un fichier MIDI.
//
// LOT 4 DU PLAN « LES MÊMES BOUCLES POUR L'AUDIO, LA SÉQUENCE ET LE MIDI », validé par Fabien le 2026-12-19.
// La boucle par voix traite chaque ligne d'une séquence à part ; un fichier MIDI range les siennes par canal,
// avec l'instrument, les contrôleurs et la pédale de chacune. Le pilote la mène comme les autres boucles par
// passes (`boucleSequencesGlobal.ts`), et le calcul est dans `audio/boucle-midi-canaux.ts`.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { reunirCanaux, separerCanaux, type CanalSepare } from "../audio/boucle-midi-canaux";
import { langueCourante, traduire } from "../i18n";
import {
  boucleDuDebut, decouvrirPour, FICHE_CANAL_DEBUT, FICHE_CANAL_FIN, morceauPour, REGLAGE_GRAINES_DES_PASSES,
} from "./boucleSequencesGlobal";
import { finirLaPasse } from "./fin-de-passes";

const en = () => langueCourante() === "en";
const octetsDe = async (f: File) => new Uint8Array(await f.arrayBuffer());

const PORT = { nom: "MIDI", nomEn: "MIDI", type: "midi" } as const;

export const fiches: FicheAudio[] = [
  fiche({
    id: FICHE_CANAL_DEBUT, nom: "Début de boucle par canal MIDI", nomEn: "MIDI Channel Loop Start",
    univers: "Traitement", famille: "Montage", boucleParPasses: true,
    resume: "Ouvre une boucle : le graphe est exécuté une fois par canal du fichier MIDI, et ce composant rend le canal de la passe en cours.",
    resumeEn: "Opens a loop: the graph is run once per channel of the MIDI file, and this node returns the channel of the current pass.",
    notice: "Ouvre une boucle sur les canaux d'un fichier MIDI : le graphe est exécuté une fois par canal qui porte des notes, dans l'ordre des canaux, et ce composant rend à chaque passe un fichier réduit à ce canal.\n\n"
      + "Ce qui est posé entre ce composant et « Fin de boucle par canal MIDI » s'applique donc à chaque canal séparément, et la fin les réunit.\n\n"
      + "Le fichier d'une passe porte :\n"
      + "• les notes du canal et ses autres événements : changements de programme, contrôleurs, variations de hauteur et pressions ;\n"
      + "• le tempo, la mesure, la tonalité et les messages système exclusifs du fichier ;\n"
      + "• les noms, les paroles et les textes des pistes où ce canal joue. Ceux d'une piste que plusieurs canaux partagent, ou qui ne porte aucune note, suivent le premier de ces canaux.\n"
      + "Les notes gardent leur canal et leur instant, silence du début compris.\n\n"
      + "Le nombre de passes n'est pas réglé : il est celui des canaux qui jouent, seize au plus, et il n'est connu qu'une fois l'amont exécuté. Un canal sans note ne fait pas de passe, même s'il porte des réglages.\n\n"
      + "« Graines » dit ce que deviennent les graines des composants rejoués à chaque passe : « Une par passe » mêle le numéro de la passe à chacune, « Identiques » leur donne à toutes la même. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.\n\n"
      + "Cette boucle peut en contenir une autre, par créneau par exemple, ou se placer dans un traitement par lot. Elle ne se place pas entre un « Début de boucle » de graphe et sa fin ; le montage inverse est licite.\n\n"
      + "La sortie « MIDI » rend le fichier du canal en cours. Le message donne le numéro du canal, le rang de la passe et le nombre de notes.",
    noticeEn: "Opens a loop over the channels of a MIDI file: the graph is run once per channel that carries notes, in the order of the channels, and this node returns at each pass a file reduced to that channel.\n\n"
      + "What is laid between this node and « MIDI Channel Loop End » therefore applies to each channel separately, and the end reunites them.\n\n"
      + "The file of a pass carries:\n"
      + "• the channel's notes and its other events: program changes, controllers, pitch bends and pressures;\n"
      + "• the file's tempo, time signature, key and system exclusive messages;\n"
      + "• the names, lyrics and texts of the tracks where this channel plays. Those of a track shared by several channels, or carrying no note, follow the first of these channels.\n"
      + "The notes keep their channel and their instant, opening silence included.\n\n"
      + "The number of passes is not set: it is that of the channels that play, sixteen at most, and it is known only once the upstream has run. A channel without notes makes no pass, even if it carries settings.\n\n"
      + "« Seeds » says what becomes of the seeds of the nodes replayed at each pass: « One per pass » mixes the number of the pass into each, « Identical » gives them all the same one. A seed at zero is drawn once for all the passes, and putting it back makes them all again.\n\n"
      + "This loop can contain another one, by slot for instance, or stand inside a batch. It is not laid between a graph « Loop Start » and its end; the reverse layout is allowed.\n\n"
      + "The « MIDI » output returns the file of the current channel. The message gives the number of the channel, the rank of the pass and the number of notes.",
    entrees: [PORT], sorties: [PORT],
    parametres: [REGLAGE_GRAINES_DES_PASSES],
    async executer(ctx) {
      const entree = ctx.entree(0);
      if (!(entree instanceof File)) return { valeurs: [null], erreur: true, message: traduire("msg.branchez_un_source_midi") };
      // LA SÉPARATION SE FAIT À LA PREMIÈRE PASSE, celle qui découvre : les suivantes relisent ce qu'elle a publié.
      const b = boucleDuDebut(ctx.noeud.id);
      let canaux = (b?.morceaux ?? []) as CanalSepare[];
      if (canaux.length === 0) {
        try {
          canaux = separerCanaux(await octetsDe(entree));
        } catch {
          return { valeurs: [null], erreur: true, message: en() ? "The MIDI file cannot be read." : "Le fichier MIDI ne se lit pas." };
        }
        if (canaux.length === 0) return { valeurs: [null], erreur: true, message: traduire("msg.aucune_note_dans_le_midi") };
        decouvrirPour(ctx.noeud.id, canaux);
      }
      const courant = morceauPour<CanalSepare>(ctx.noeud.id) ?? canaux[0];
      const base = (entree.name || "midi").replace(/\.midi?$/i, "");
      return {
        valeurs: [new File([courant.octets as BlobPart], `${base}-c${courant.canal + 1}.mid`, { type: "audio/midi" })],
        message: `${en() ? "channel" : "canal"} ${courant.canal + 1} (${(b?.index ?? 0) + 1}/${canaux.length}) · ${courant.notes} ${courant.notes > 1 ? "notes" : "note"}`,
      };
    },
  }),
  fiche({
    id: FICHE_CANAL_FIN, nom: "Fin de boucle par canal MIDI", nomEn: "MIDI Channel Loop End",
    univers: "Traitement", famille: "Montage", boucleParPasses: true,
    resume: "Referme une boucle par canal MIDI et réunit dans un seul fichier ce que chaque passe a produit.",
    resumeEn: "Closes a MIDI channel loop and reunites in a single file what each pass produced.",
    notice: "Referme une boucle par canal MIDI et réunit dans un seul fichier ce que chaque passe a produit. Toutes les passes commencent à l'instant zéro, et les pistes de chacune restent séparées.\n\n"
      + "Le tempo, la mesure et la tonalité sont ceux de la première passe qui joue, changements compris. Une passe d'un autre tempo garde ses notes à la même seconde. La durée est celle de la passe la plus longue.\n\n"
      + "« Canaux » dit sur quels canaux les passes jouent :\n"
      + "• « Automatique » : une passe dont les notes tiennent sur un seul canal revient sur le canal dont elle est partie, quel que soit celui où la chaîne a écrit. Une passe qui joue au canal 10, celui de la batterie, y reste, et une passe qui occupe plusieurs canaux les garde.\n"
      + "• « Gardés » : chaque passe garde les canaux que la chaîne lui a donnés.\n\n"
      + "Deux passes sur un même canal y partagent l'instrument et les contrôleurs, et deux notes de même hauteur peuvent s'y interrompre l'une l'autre. Le message le dit quand cela arrive, hors du canal 10.\n\n"
      + "Une passe qui ne rend aucune note, ou qui échoue, laisse son canal hors du fichier ; les autres sont réunies, et le message la nomme.\n\n"
      + "Les passes intermédiaires rendent ce qu'elles ont reçu, non la réunion : tant que la boucle tourne, la réunion n'existe pas encore. Sans début de boucle par canal en amont, le composant laisse passer ce qu'il reçoit.\n\n"
      + "La sortie « MIDI » porte la réunion. Le message donne le rang de la passe, et à la dernière le nombre de canaux réunis, de notes et la durée.",
    noticeEn: "Closes a MIDI channel loop and reunites in a single file what each pass produced. All the passes start at time zero, and the tracks of each stay separate.\n\n"
      + "The tempo, time signature and key are those of the first pass that plays, changes included. A pass at another tempo keeps its notes at the same second. The length is that of the longest pass.\n\n"
      + "« Channels » says on which channels the passes play:\n"
      + "• « Automatic »: a pass whose notes fit on a single channel returns to the channel it started from, whichever one the chain wrote to. A pass playing on channel 10, the drums' channel, stays there, and a pass occupying several channels keeps them.\n"
      + "• « Kept »: each pass keeps the channels the chain gave it.\n\n"
      + "Two passes on the same channel share its instrument and controllers, and two notes of the same pitch can interrupt each other there. The message says so when it happens, outside channel 10.\n\n"
      + "A pass that returns no note, or that fails, leaves its channel out of the file; the others are reunited, and the message names it.\n\n"
      + "The intermediate passes return what they received, not the reunion: as long as the loop runs, the reunion does not yet exist. With no channel loop start upstream, the node passes through what it receives.\n\n"
      + "The « MIDI » output carries the reunion. The message gives the rank of the pass, and at the last one the number of channels reunited, of notes and the length.",
    entrees: [PORT], sorties: [PORT],
    // Une passe en échec en amont arrive ici, et les autres se réunissent sans elle : voir `fin-de-passes.ts`.
    recoitLesEchecs: true,
    parametres: [
      { nom: "Canaux", nomEn: "Channels", type: "choix",
        options: ["Automatique", "Gardés"], optionsEn: ["Automatic", "Kept"], optionIds: ["automatique", "gardes"],
        defaut: "Automatique", defautEn: "Automatic",
        doc: "Les canaux des passes réunies. Automatique : une passe qui tient sur un canal revient sur celui dont elle est partie, le canal 10 de la batterie gardé, plusieurs canaux gardés. Gardés : les canaux que la chaîne a écrits. Quand la chaîne n'a changé aucun canal, les deux se valent.",
        docEn: "The channels of the reunited passes. Automatic: a pass that fits on one channel returns to the one it started from, the drums' channel 10 kept, several channels kept. Kept: the channels the chain wrote. When the chain changed no channel, both are the same." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      const canaux = ctx.paramTexte("Canaux", "automatique") === "gardes" ? "gardes" : "automatique";
      return finirLaPasse<CanalSepare, File>({
        noeudId: ctx.noeud.id, en: en(), rendu: entree instanceof File ? entree : null,
        mot: en() ? ["channel reunited", "channels reunited"] : ["canal réuni", "canaux réunis"],
        nommer: (_rang, { canal }) => `${en() ? "channel" : "canal"} ${canal + 1}`,
        async reunir(passes) {
          const r = reunirCanaux(await Promise.all(passes.map(async (p) => ({ octets: await octetsDe(p.rendu), canal: p.morceau.canal }))), canaux);
          return r && {
            valeur: new File([r.octets as BlobPart], "canaux.mid", { type: "audio/midi" }),
            detail: `${r.notes} ${r.notes > 1 ? "notes" : "note"} · ${r.duree.toFixed(2)} s`
              + (r.partages ? (en() ? " · passes share a channel" : " · des passes partagent un canal") : ""),
            reunies: passes.length - r.vides.length, vides: r.vides,
          };
        },
      });
    },
  }),
];
