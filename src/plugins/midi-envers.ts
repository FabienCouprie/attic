// plugins/midi-envers.ts — Nœud « MIDI à l'envers ».
//
// Demande de Fabien, 2026-12-19 : « pourrait-on construire un node qui prend un midi et le retourne joué
// à l'envers ? », puis « Oui, construis-le » à un nœud neuf, `motif-retrograde` gardant le son des graphes
// qui l'emploient. Celui-ci retourne le fichier entier, ses canaux, sa batterie et ses tempos compris. Le
// retournement et ce qu'il décide sont dans `audio/midi-envers.ts` ; ce fichier n'est que la prise.
//
// PAS DE RÉGLAGE « INSTRUMENT » : chaque canal garde le sien, et en imposer un seul déferait le morceau.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { parseMidi } from "../audio/lire-midi";
import { ErreurAnnulation } from "../core/annulation";
import { respirer } from "../core/respirer";
import { analyserMidi } from "../audio";
import { rendreMidiDepuisBytes } from "../audio/midi-montage";
import { retournerMidi, type MidiEnvers } from "../audio/midi-envers";
import { normaliserModeSynthèse, PARAMETRE_SYNTHESE, sf2Chargee } from "./soundfontGlobal";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "midi-envers", nom: "MIDI à l'envers", nomEn: "Reversed MIDI",
    univers: "Traitement", famille: "Effets",
    resume: "Joue un fichier MIDI entier à l'envers, avec ses instruments, sa batterie et ses tempos.",
    resumeEn: "Plays a whole MIDI file backwards, with its instruments, its drums and its tempos.",
    notice: "Retourne un fichier MIDI entier : la dernière note est jouée la première, et chaque note commence là où elle finissait.\n\n"
      + "Le fichier retourné garde :\n"
      + "• les pistes, leur nom et leur ordre ;\n"
      + "• la hauteur, la durée, la vélocité et le canal de chaque note, avec l'instrument qu'elle avait ;\n"
      + "• le rythme des percussions : une frappe du canal 10 est retournée par son attaque, et une frappe posée sur un temps reste sur un temps ;\n"
      + "• les changements de tempo, de mesure et de tonalité, sur les mêmes passages ;\n"
      + "• le volume, le panoramique, les autres contrôleurs, le pitch bend et la pédale de maintien, sur les mêmes passages.\n\n"
      + "Un canal ne joue qu'un instrument à la fois : des notes d'un même canal qui finissaient ensemble avec deux instruments commencent ensemble avec un seul, celui du plus grand nombre.\n\n"
      + "Le retournement se fait autour de la barre de mesure qui ferme le morceau. Les barres de mesure restent ainsi des barres de mesure ; un silence à la fin du fichier passe au début, et un silence au début passe à la fin.\n\n"
      + "Les paroles et les textes suivent la note qu'ils accompagnent. Les messages système exclusifs placés après la première note sont retirés.\n\n"
      + "Réglages :\n"
      + "• « Synthèse » choisit le rendu de la sortie « Audio » ;\n"
      + "• « Volume » fixe le niveau de la sortie « Audio », sans changer la sortie « MIDI ».\n\n"
      + "Sorties :\n"
      + "• « Audio » rend le morceau retourné, chaque canal avec son instrument ;\n"
      + "• « MIDI » rend le fichier retourné, avec tous ses changements d'instrument.\n\n"
      + "Le message donne le nombre de notes et de canaux, la durée, et l'instant de la première note quand un silence la précède.",
    noticeEn: "Reverses a whole MIDI file: the last note is played first, and each note begins where it used to end.\n\n"
      + "The reversed file keeps:\n"
      + "• the tracks, their names and their order;\n"
      + "• the pitch, duration, velocity and channel of each note, with the instrument it had;\n"
      + "• the rhythm of the percussion: a hit on channel 10 is reversed by its attack, and a hit placed on a beat stays on a beat;\n"
      + "• the changes of tempo, time signature and key, over the same passages;\n"
      + "• the volume, the pan, the other controllers, the pitch bend and the sustain pedal, over the same passages.\n\n"
      + "A channel plays only one instrument at a time: notes of one channel that ended together with two instruments begin together with a single one, that of the greater number.\n\n"
      + "The piece is reversed around the bar line that closes it. Bar lines therefore stay bar lines; a silence at the end of the file moves to the beginning, and a silence at the beginning moves to the end.\n\n"
      + "Lyrics and texts follow the note they go with. System exclusive messages placed after the first note are removed.\n\n"
      + "Settings:\n"
      + "• « Synthesis » chooses how the « Audio » output is rendered;\n"
      + "• « Volume » sets the level of the « Audio » output, without changing the « MIDI » output.\n\n"
      + "Outputs:\n"
      + "• « Audio » gives the reversed piece, each channel with its instrument;\n"
      + "• « MIDI » gives the reversed file, with all its instrument changes.\n\n"
      + "The message gives the number of notes and channels, the duration, and the instant of the first note when a silence comes before it.",
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "Audio", nomEn: "Audio", type: "audio" }, { nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: [
      { ...PARAMETRE_SYNTHESE,
        doc: "Rendu de la sortie « Audio ». Automatique prend le SoundFont quand un fichier SF2 est chargé, et la synthèse FM sinon.",
        docEn: "How the « Audio » output is rendered. Auto takes the SoundFont when an SF2 file is loaded, and FM synthesis otherwise." },
      { nom: "Volume", nomEn: "Volume", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Niveau de la sortie « Audio ». Le fichier MIDI garde ses vélocités et ses volumes.",
        docEn: "Level of the « Audio » output. The MIDI file keeps its velocities and volumes." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      }
      let envers: MidiEnvers | null;
      try {
        envers = retournerMidi(new Uint8Array(await fichier.arrayBuffer()));
      } catch (e) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.midi_envers.illisible", e instanceof Error ? e.message : String(e)) };
      }
      if (!envers) return { valeurs: [null, null], erreur: true, message: traduire("msg.aucune_note") };

      const synthese = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const rendu = synthese === "SoundFont" || (synthese === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      let affiche = 0;
      const audio = await rendreMidiDepuisBytes(envers.octets, rendu, ctx.paramNombre("Volume", 80), undefined, undefined, undefined, undefined, {
        verifier: () => { if (ctx.signal?.aborted) throw new ErreurAnnulation(); },
        respirer,
        progres: (fait, total) => {
          if (Date.now() - affiche < 150) return;
          affiche = Date.now();
          ctx.onProgress?.(traduire("progress.midi_envers.rendu", String(Math.round((100 * fait) / Math.max(1, total)))));
        },
      });

      const { notes } = analyserMidi(parseMidi(envers.octets));
      const silence = notes.reduce((m, n) => Math.min(m, n.debut), Infinity);
      const messages = [traduire("msg.midi_envers.resultat", String(notes.length), String(new Set(notes.map((n) => n.canal)).size), audio.duration.toFixed(1))];
      if (silence >= 0.05) messages.push(traduire("msg.midi_envers.silence", silence.toFixed(1)));
      if (envers.exclusifs > 0) messages.push(traduire("msg.midi_envers.exclusifs", String(envers.exclusifs)));
      const nom = `${(fichier.name || "midi").replace(/\.midi?$/i, "")}-envers.mid`;
      return { valeurs: [audio, new File([envers.octets as BlobPart], nom, { type: "audio/midi" })], message: messages.join(" · ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);
