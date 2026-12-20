// plugins/separateur-midi-canaux.ts — Un fichier MIDI, un canal par sortie.
//
// DÉCISION 3 DE FABIEN, 2026-12-03 (« Option B ») : un nœud neuf, seize sorties « Canal 1 » à
// « Canal 16 », sans réglage, montrées à la demande ; le répartiteur MIDI reste tel quel. Une entrée k
// du mélangeur MIDI en « Automatique » place une partie d'un seul canal sur le canal k : la sortie k
// rend donc ce que l'entrée k avait apporté. Lot 4 du plan du mélangeur MIDI.
//
// LE DÉCOUPAGE GARDE LES INSTANTS, même quand plusieurs canaux partagent une piste : il est dans
// `audio/midi-par-canal.ts`, qui dit pourquoi `filtrerCanauxMidi` n'y suffisait pas.
//
// DEUX SORTIES À LA NAISSANCE, SEIZE SI ON LES DEMANDE, comme le séparateur de canaux audio : les
// seize existent toujours pour le moteur et les projets enregistrés, et un câble ne disparaît jamais
// parce qu'on a raccourci le nœud (`ui/ports-extensibles.ts`).
import { parseMidi } from "../audio/lire-midi";
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { garderUnCanal } from "../audio/midi-par-canal";
import { inventaireMidi } from "../audio/repartition-midi";

/** Seize canaux MIDI, une sortie chacun. */
const SORTIES = 16;

const en = () => langueCourante() === "en";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "separateur-midi-canaux", nom: "Séparateur MIDI par canal", nomEn: "MIDI Channel Splitter",
    univers: "Traitement", famille: "Montage",
    resume: "Coupe un fichier MIDI en un fichier par canal : la sortie « Canal k » porte les notes du canal k.",
    resumeEn: "Cuts a MIDI file into one file per channel: the « Channel k » output carries the notes of channel k.",
    notice: "Coupe un fichier MIDI en un fichier par canal : la sortie « Canal k » porte les notes du canal k, de 1 à 16.\n\n"
      + "Chaque sortie porte :\n"
      + "• les notes du canal et ses autres événements : changements de programme, contrôleurs, variations de hauteur et pressions ;\n"
      + "• les événements du fichier qui ne sont d'aucun canal : le tempo, la mesure, la tonalité, les textes et les messages système exclusifs.\n"
      + "Chaque événement garde son instant, que le fichier range ses canaux dans des pistes séparées ou tous dans une seule piste, comme le format 0. Les pistes, la résolution et le format du fichier sont gardés.\n\n"
      + "Un canal sans note sort vide, même s'il porte des contrôleurs ou un changement de programme. Le canal 10, que le General MIDI réserve aux percussions, sort par « Canal 10 » comme les autres.\n\n"
      + "Le composant montre deux sorties au départ ; les boutons « + » et « − » l'allongent ou le raccourcissent, jusqu'à seize. Le « − » se refuse tant qu'une sortie branchée se trouve au-delà. Une sortie cachée existe toujours et porte les notes de son canal.\n\n"
      + "Le message donne le nombre de notes et de canaux du fichier, puis, pour chaque canal qui joue, son numéro et son nombre de notes : « c1·19 c10·12 ».",
    noticeEn: "Cuts a MIDI file into one file per channel: the « Channel k » output carries the notes of channel k, from 1 to 16.\n\n"
      + "Each output carries:\n"
      + "• the channel's notes and its other events: program changes, controllers, pitch bends and pressures;\n"
      + "• the file's events that belong to no channel: tempo, time signature, key, texts and system exclusive messages.\n"
      + "Every event keeps its instant, whether the file keeps its channels on separate tracks or all on one track, as format 0 does. The file's tracks, resolution and format are kept.\n\n"
      + "A channel without notes comes out empty, even if it carries controllers or a program change. Channel 10, which General MIDI reserves for percussion, comes out through « Channel 10 » like the others.\n\n"
      + "The node shows two outputs to begin with; the « + » and « − » buttons make it longer or shorter, up to sixteen. The « − » is refused while a connected output lies beyond. A hidden output still exists and carries the notes of its channel.\n\n"
      + "The message gives the number of notes and channels in the file, then, for each channel that plays, its number and its number of notes: « c1·19 c10·12 ».",
    sortiesExtensibles: { min: 1, defaut: 2 },
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: Array.from({ length: SORTIES }, (_, i) => ({ nom: `Canal ${i + 1}`, nomEn: `Channel ${i + 1}`, type: "midi" })),
    parametres: [],
    async executer(ctx) {
      const vide = (): (File | null)[] => Array.from({ length: SORTIES }, () => null);
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: vide(), erreur: true, message: traduire("msg.branchez_un_source_midi") };
      const bytes = new Uint8Array(await fichier.arrayBuffer());
      let parCanal: Map<number, number>;
      try {
        parCanal = inventaireMidi(parseMidi(bytes)).parCanal;
      } catch {
        return { valeurs: vide(), erreur: true, message: en() ? "The MIDI file cannot be read." : "Le fichier MIDI ne se lit pas." };
      }
      if (parCanal.size === 0) return { valeurs: vide(), erreur: true, message: traduire("msg.aucune_note_dans_le_midi") };

      const base = (fichier.name || "midi").replace(/\.midi?$/i, "");
      const valeurs = vide();
      const canaux = [...parCanal.entries()].sort((a, b) => a[0] - b[0]);
      for (const [canal] of canaux) {
        valeurs[canal] = new File([garderUnCanal(bytes, canal) as BlobPart], `${base}-c${canal + 1}.mid`, { type: "audio/midi" });
      }
      const notes = canaux.reduce((s, [, n]) => s + n, 0);
      const tete = en()
        ? `${notes} ${notes > 1 ? "notes" : "note"} · ${canaux.length} ${canaux.length > 1 ? "channels" : "channel"}`
        : `${notes} ${notes > 1 ? "notes" : "note"} · ${canaux.length} ${canaux.length > 1 ? "canaux" : "canal"}`;
      return { valeurs, message: `${tete} · ${canaux.map(([c, n]) => `c${c + 1}·${n}`).join(" ")}` };
    },
  }),
] as FicheAudio[]).map(avecDoc);
