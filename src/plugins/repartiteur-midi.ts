// plugins/repartiteur-midi.ts — Un arrangement, quatre instruments.
//
// CE QUI MANQUAIT. « Sampler multi-zones » joue un MIDI avec UNE banque. Un arrangement complet, lui,
// tient dans un seul fichier à plusieurs canaux — mélodie, accords, basse, batterie —, et le jouer
// tel quel envoyait les quatre parties dans la même banque : un piano qui joue aussi la grosse
// caisse, deux octaves trop haut. Ce nœud coupe le fichier en parties, une par instrument.
//
// POURQUOI IL COMPTE PLUS QU'IL N'Y PARAÎT : les quatre parties SORTENT DU MÊME FICHIER, elles
// portent donc le même tempo et la même origine des temps. Quatre séquenceurs séparés se décalent
// dès que l'un change de tempo ; ici, rien à synchroniser.
//
// La logique est dans `audio/repartition-midi.ts`, testée — inventaire, règle de répartition,
// découpage par canaux ou par pistes, et la garantie qui compte : la somme des notes des parties
// égale celle du fichier d'origine.
import { fiche } from "./fiche";
import { parseMidi } from "../audio/lire-midi";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { filtrerCanauxMidi } from "../audio/midi-montage";
import {
  CANAL_BATTERIE_HUMAIN, analyserListeCanaux, analyserListeNumeros, compterNotes, filtrerPistesMidi, inventaireMidi,
  listeCanauxHumaine, repartirCanaux,
} from "../audio/repartition-midi";

/** Les quatre sorties nommées, plus le reste : cinq au total. */
const NB_PARTIES = 4;


export const fiches: FicheAudio[] = ([
  fiche({
    id: "repartiteur-midi", nom: "Répartiteur MIDI", nomEn: "MIDI Splitter",
    univers: "Traitement", famille: "Montage",
    resume: "Coupe un fichier MIDI en parties, une par instrument, pour les jouer avec quatre banques différentes.",
    resumeEn: "Splits a MIDI file into parts, one per instrument, to play them with four different banks.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: [
      { nom: "Partie 1", nomEn: "Part 1", type: "midi" },
      { nom: "Partie 2", nomEn: "Part 2", type: "midi" },
      { nom: "Partie 3", nomEn: "Part 3", type: "midi" },
      { nom: "Batterie", nomEn: "Drums", type: "midi" },
      { nom: "Reste", nomEn: "Rest", type: "midi" },
    ],
    parametres: [
      { nom: "Répartition", nomEn: "Split by", type: "choix",
        options: ["Automatique", "Par canaux", "Par pistes"],
        optionsEn: ["Automatic", "By channels", "By tracks"],
        optionIds: ["auto", "canaux", "pistes"], defaut: "Automatique", defautEn: "Automatic",
        doc: "Automatique : le composant regarde ce que le fichier contient et répartit seul, le canal 10, que le General MIDI réserve aux percussions, part toujours sur la sortie Batterie, et les autres canaux remplissent les parties dans l'ordre de leur numéro. Par canaux : vous écrivez les canaux de chaque partie ci-dessous. Par pistes : les mêmes cases désignent alors des numéros de pistes, ce qu'il faut pour les fichiers dont les voix partagent un canal, un logiciel de notation écrit souvent les quatre voix d'un chœur sur le canal 1, séparées par pistes.",
        docEn: "Automatic: the node looks at what the file holds and splits on its own, channel 10, which General MIDI reserves for percussion, always goes to the Drums output, and the other channels fill the parts in channel order. By channels: you write each part's channels below. By tracks: the same boxes then mean track numbers, which is what files whose voices share a channel need, a notation program often writes a choir's four voices on channel 1, separated by tracks." },
      { nom: "Partie 1", nomEn: "Part 1", type: "texte", defaut: "1",
        doc: "Canaux (ou pistes) de la première partie : « 1 », « 1,2 », « 1-3 ». Les canaux se comptent de 1 à 16, comme sur un appareil. Ignoré en mode automatique. Vide, la partie n'a pas de canal, et ses notes vont au « Reste ». Un canal hors de 1 à 16, une piste nulle ou un jeton illisible, dans celle-ci comme dans les suivantes, fait refuser le composant, et le message le nomme.",
        docEn: "Channels (or tracks) of the first part: « 1 », « 1,2 », « 1-3 ». Channels count from 1 to 16, as on a device. Ignored in automatic mode. Empty, the part has no channel, and its notes go to « Rest ». A channel outside 1 to 16, a track zero or an unreadable token, in this part as in the following ones, makes the node refused, and the message names it." },
      { nom: "Partie 2", nomEn: "Part 2", type: "texte", defaut: "2",
        doc: "Canaux (ou pistes) de la deuxième partie.", docEn: "Channels (or tracks) of the second part." },
      { nom: "Partie 3", nomEn: "Part 3", type: "texte", defaut: "3",
        doc: "Canaux (ou pistes) de la troisième partie.", docEn: "Channels (or tracks) of the third part." },
      { nom: "Batterie", nomEn: "Drums", type: "texte", defaut: "10",
        doc: "Canaux (ou pistes) de la batterie. 10 par défaut, la convention du General MIDI. Cette sortie demande une banque d'un autre genre (un kit, où une touche est un son et non une hauteur) et c'est pourquoi elle est nommée.",
        docEn: "Channels (or tracks) of the drums. 10 by default, the General MIDI convention. This output needs a different kind of bank (a kit, where a key is a sound and not a pitch) hence its name." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) {
        return { valeurs: [null, null, null, null, null], erreur: true, message: traduire("msg.branchez_un_source_midi") };
      }
      const bytes = new Uint8Array(await fichier.arrayBuffer());
      const inv = inventaireMidi(parseMidi(bytes));
      if (inv.notesTotal === 0) {
        return { valeurs: [null, null, null, null, null], erreur: true, message: traduire("msg.aucune_note_dans_le_midi") };
      }
      const mode = ctx.paramTexte("Répartition", "auto");
      const noms = ["Partie 1", "Partie 2", "Partie 3", "Batterie"] as const;
      const base = (fichier.name || "midi").replace(/\.midi?$/i, "");

      /** Découpe une partie et la rend en fichier, ou null si elle ne contient rien. */
      const decouper = (numeros: number[], suffixe: string, parPiste: boolean): File | null => {
        if (numeros.length === 0) return null;
        const octets = parPiste ? filtrerPistesMidi(bytes, numeros) : filtrerCanauxMidi(bytes, numeros);
        // Une partie sans une seule note ne sort pas : un fichier vide ferait échouer le sampler en
        // aval sur « aucune note », sans dire que c'est la répartition qui est en cause.
        if (compterNotes(octets) === 0) return null;
        return new File([octets as BlobPart], `${base}-${suffixe}.mid`, { type: "audio/midi" });
      };

      let listes: number[][];
      let reste: number[];
      const parPiste = mode === "pistes";
      if (mode === "auto") {
        const r = repartirCanaux(inv, NB_PARTIES);
        listes = r.parties;
        reste = r.reste;
      } else {
        // UN CANAL OU UNE PISTE QUI NE SE LIT PAS EST REFUSÉ, ET NOMMÉ ; une partie vide n'a pas de canal, et
        // ses notes vont au « Reste ». Revue des notations en texte, passe de complétude, 2026-11-22.
        const nomsEn = { "Partie 1": "Part 1", "Partie 2": "Part 2", "Partie 3": "Part 3", Batterie: "Drums" } as const;
        listes = [];
        for (const n of noms) {
          const lu = parPiste ? analyserListePistes(ctx.paramTexte(n, "")) : analyserListeCanaux(ctx.paramTexte(n, ""));
          if ("refus" in lu) {
            return {
              valeurs: [null, null, null, null, null], erreur: true,
              message: traduire(parPiste ? "msg.midi.piste_var_0_var_1" : "msg.midi.canal_var_0_var_1", langueCourante() === "en" ? nomsEn[n] : n, lu.refus),
            };
          }
          listes.push("canaux" in lu ? lu.canaux : lu.numeros);
        }
        const assignees = new Set(listes.flat());
        reste = parPiste
          ? inv.pistes.map((p) => p.numero).filter((p) => !assignees.has(p))
          : [...inv.parCanal.keys()].filter((c) => !assignees.has(c)).sort((a, b) => a - b);
      }

      const sorties = listes.map((l, i) => decouper(l, `p${i + 1}`, parPiste));
      const fichierReste = decouper(reste, "reste", parPiste);

      // Le message dit OÙ EST PASSÉ QUOI, avec le compte de notes : c'est la seule façon de voir
      // d'un coup d'œil qu'une partie est vide parce qu'elle n'a rien reçu, et non parce que le
      // sampler qui la joue est mal réglé.
      const etiquette = (i: number): string => {
        const l = listes[i];
        if (l.length === 0) return `${i + 1}:—`;
        const notes = sorties[i] ? compterNotes(parPiste ? filtrerPistesMidi(bytes, l) : filtrerCanauxMidi(bytes, l)) : 0;
        const quoi = parPiste ? `p${l.join("+")}` : `c${listeCanauxHumaine(l).replace(/, /g, "+")}`;
        return `${i + 1}:${quoi}·${notes}`;
      };
      const morceaux = [0, 1, 2].map(etiquette);
      morceaux.push(`bat:${listes[3].length ? etiquette(3).split(":")[1] : "—"}`);
      if (reste.length) morceaux.push(traduire("msg.midi.reste", parPiste ? reste.join("+") : listeCanauxHumaine(reste)));

      return {
        valeurs: [...sorties, fichierReste],
        message: `${traduire("msg.midi.reparti", String(inv.notesTotal), String(inv.parCanal.size), String(inv.pistes.length))} · ${morceaux.join(" ")}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);

/** Une liste de numéros de pistes : les règles des canaux, sans la borne 16. */
const analyserListePistes = (texte: string) => analyserListeNumeros(texte);

export { analyserListePistes, CANAL_BATTERIE_HUMAIN };
