// plugins/melangeur-midi.ts — Plusieurs MIDI en un seul, une piste par entrée.
//
// LES ENTRÉES SONT NUMÉROTÉES, et c'est la leçon de la Maquette : l'ordre d'un port qui prend
// plusieurs câbles est celui dans lequel on les a tirés, qui ne se voit nulle part. Des réglages par
// entrée demandent que l'entrée 3 reste l'entrée 3 quoi qu'on branche ensuite.
//
// LES RÉGLAGES PAR ENTRÉE, quatre d'abord, le plafond de huit entrées, deux montrées au départ, et le canal
// « Automatique » par défaut sont les choix de Fabien du 2026-11-23 ; « Volume » et « Réverbe », en
// CC 7 et en CC 91, sa décision du 2026-12-03, qui en fait six ; la transposition au centième, par le
// pitch bend, sa décision du 2026-12-05. Le calcul est dans
// `audio/melange-midi.ts`, qui dit pourquoi le temps se compte en secondes et pourquoi le canal change.
import { fiche, reglagePartage } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante } from "../i18n";
import { avecDoc } from "./notices";
import { lireMidi } from "../audio/midi";
import { melangerMidis, RefusMelange, type CanalDemande, type EntreeMelange } from "../audio/melange-midi";

const en = () => langueCourante() === "en";

/** Le nombre d'entrées déclarées ; l'interface n'en montre que deux au départ. */
const ENTREES = 8;

/** Les numéros des entrées, un littéral chacun, pour que les noms qu'on en tire se vérifient. */
const NUMEROS = [1, 2, 3, 4, 5, 6, 7, 8] as const satisfies { length: typeof ENTREES };

const SEIZE = Array.from({ length: 16 }, (_, k) => String(k + 1));

/** Le choix lu, en canal du fichier : de 0 à 15, ou l'une des deux règles. */
function canalDemande(valeur: string): CanalDemande {
  if (valeur === "garder") return "garder";
  const n = Number(valeur);
  return Number.isInteger(n) && n >= 1 && n <= 16 ? n - 1 : "auto";
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "melangeur-midi", nom: "Mélangeur MIDI", nomEn: "MIDI Mixer",
    univers: "Traitement", famille: "Montage",
    resume: "Réunit plusieurs fichiers MIDI en un seul, une piste par entrée, chacune avec sa vélocité, son canal, sa transposition, son volume et son envoi de réverbération.",
    resumeEn: "Joins several MIDI files into one, one track per input, each with its own velocity, channel, transposition, volume and reverb send.",
    notice: "Réunit plusieurs fichiers MIDI en un seul, une piste par entrée, chacune avec sa vélocité, son canal, sa transposition, son volume et son envoi de réverbération.\n\nLe composant montre deux entrées au départ ; les boutons « + » et « − », sous ses entrées, l'allongent ou le raccourcissent, jusqu'à huit. Les entrées sont numérotées : l'entrée 3 reste l'entrée 3 quel que soit l'ordre dans lequel les câbles ont été tirés. Chaque entrée a six réglages, qui n'apparaissent que pour les entrées branchées.\n\n« Vélocité » multiplie la vélocité de chaque note de l'entrée, en pour cent. Le résultat est borné de 1 à 127 : une note ne devient jamais muette, et aucune ne dépasse le maximum du format.\n\n« Canal » choisit le canal MIDI de l'entrée :\n• « Automatique » place l'entrée sur le canal de son numéro quand toutes ses notes tiennent sur un seul canal. Une entrée jouée sur le canal 10, que le General MIDI réserve aux percussions, y reste. Une entrée dont les notes occupent plusieurs canaux les garde.\n• « Garder » laisse chaque événement sur son canal d'origine.\n• Un numéro de 1 à 16 place toutes les notes de l'entrée sur ce canal.\nUn canal ne porte qu'un instrument pour tout le fichier, et deux notes de même hauteur sur un même canal se referment l'une l'autre : deux entrées laissées sur un même canal sonnent avec un seul instrument. Quand une entrée change de canal, les événements de ses canaux qui ne portent aucune de ses notes sont retirés.\n\n« Transposition » déplace les hauteurs de l'entrée, en demi-tons, au centième. La partie entière, arrondie au plus proche, déplace les numéros de note ; le reste, d'au plus un demi-ton, s'écrit par le pitch bend de chacun des canaux de l'entrée dans le fichier rendu :\n• un canal sans pitch bend reçoit au départ une étendue de deux demi-tons, puis un bend qui vaut ce reste ;\n• un canal qui en porte déjà voit son étendue élargie d'un demi-ton, et chacun de ses bends réécrit à cette échelle puis décalé du reste.\n2,38 donne ainsi deux demi-tons sur les notes et 0,38 sur la molette. Les notes du canal 10 ne sont ni transposées ni désaccordées : leur numéro y désigne un instrument de percussion et non une hauteur. Une note qui sortirait de l'étendue MIDI, de 0 à 127, est retirée, et le message en donne le nombre.\n\n« Volume » règle le niveau de l'entrée, de −40 à +4 dB, au pas de 0,5. Il s'écrit en contrôleurs de volume du General MIDI (CC 7), sur les canaux de l'entrée dans le fichier rendu :\n• chaque CC 7 de l'entrée est multiplié par 10^(g/40) pour un gain de g dB ;\n• un canal qui ne porte aucun CC 7 au départ en reçoit un, 100 × 10^(g/40), 100 étant le volume d'un canal qui n'en a reçu aucun.\nLe facteur suit la courbe concave du volume de la norme SoundFont 2.01, où une valeur v retranche 40 × log10(127 / v) dB. Une valeur est bornée à 127 : un CC 7 déjà haut monte moins que le gain demandé, et le message donne les décibels perdus au plus fort, « volume plafonné ». À 0 dB, rien n'est écrit.\n\n« Réverbe » règle l'envoi de l'entrée vers la réverbération, de 0 à 100 %. Il s'écrit en contrôleur 91, l'envoi de réverbération du General MIDI, au départ de chacun des canaux de l'entrée : 127 × r / 100, arrondi. Les contrôleurs 91 que l'entrée portait sont retirés. À 0 %, rien n'est écrit, et ceux de l'entrée sont gardés. La salle elle-même, sa taille et sa durée, se règle là où le fichier est rendu en son.\n\nUn canal n'a qu'un volume, qu'un envoi et qu'un pitch bend. Deux entrées placées sur un même canal se les partagent : à un même instant, le contrôleur de l'entrée au plus grand numéro l'emporte, et le pitch bend de l'une désaccorde aussi les notes de l'autre. Le message le signale dès que l'une d'elles règle un volume ou une réverbe, ou une transposition qui n'est pas un nombre entier de demi-tons.\n\n« Muet » retire l'entrée du mélange.\n\nLes entrées sont alignées en secondes : chacune garde ses instants tels que son propre tempo les donne. Le fichier rendu porte le tempo, la résolution, la mesure et la tonalité de la première entrée mélangée qui a des notes. Les instants des entrées d'un autre tempo ou d'une autre résolution y sont convertis, chacun arrondi au tick le plus proche ; ceux des entrées de même tempo et de même résolution sont gardés tels quels.\n\nLa sortie « MIDI » porte le fichier, une piste par entrée mélangée, dans l'ordre de leurs numéros. Une entrée muette ou sans note n'a pas de piste.\n\nLe message donne le nombre de pistes, le nombre de notes, la durée et le tempo écrit, puis, pour chaque entrée branchée, ses canaux dans le fichier et son nombre de notes, ou « muette ».",
    noticeEn: "Joins several MIDI files into one, one track per input, each with its own velocity, channel, transposition, volume and reverb send.\n\nThe node shows two inputs to begin with; the « + » and « - » buttons under its inputs make it longer or shorter, up to eight. Inputs are numbered: input 3 stays input 3 whatever order the cables were drawn in. Each input has six settings, which only appear for connected inputs.\n\n« Velocity » multiplies the velocity of each note of the input, in percent. The result is bounded from 1 to 127: a note never becomes silent, and none exceeds the format's maximum.\n\n« Channel » selects the input's MIDI channel:\n• « Automatic » puts the input on the channel of its number when all its notes fit on one channel. An input played on channel 10, which General MIDI reserves for percussion, stays there. An input whose notes occupy several channels keeps them.\n• « Keep » leaves every event on its original channel.\n• A number from 1 to 16 puts all the input's notes on that channel.\nA channel carries one instrument for the whole file, and two notes of the same pitch on one channel close each other: two inputs left on one channel sound with a single instrument. When an input changes channel, the events of its channels that carry none of its notes are removed.\n\n« Transpose » moves the input's pitches, in semitones, to the hundredth. The whole part, rounded to the nearest, moves the note numbers; the rest, at most a semitone, is written through the pitch bend of each of the input's channels in the rendered file:\n• a channel without pitch bend receives a range of two semitones at the start, then a bend worth that rest;\n• a channel that already carries some has its range widened by a semitone, and each of its bends rewritten on that scale then shifted by the rest.\n2.38 thus gives two semitones on the notes and 0.38 on the wheel. Notes on channel 10 are neither transposed nor detuned: their number there names a percussion instrument and not a pitch. A note that would leave the MIDI range, 0 to 127, is removed, and the message gives their number.\n\n« Volume » sets the input's level, from −40 to +4 dB, in steps of 0.5. It is written as General MIDI volume controllers (CC 7), on the input's channels in the rendered file:\n• each CC 7 of the input is multiplied by 10^(g/40) for a gain of g dB;\n• a channel that carries no CC 7 at the start receives one, 100 × 10^(g/40), 100 being the volume of a channel that has received none.\nThe factor follows the concave volume curve of the SoundFont 2.01 specification, where a value v takes away 40 × log10(127 / v) dB. A value is bounded at 127: a CC 7 that is already high rises less than the gain asks, and the message gives the decibels lost at the loudest, « volume capped ». At 0 dB, nothing is written.\n\n« Reverb » sets the input's send to the reverberation, from 0 to 100 %. It is written as controller 91, the General MIDI reverb send, at the start of each of the input's channels: 127 × r / 100, rounded. The controllers 91 the input carried are removed. At 0 %, nothing is written, and the input's own are kept. The room itself, its size and its time, is set where the file is rendered to sound.\n\nA channel has one volume, one send and one pitch bend. Two inputs placed on one channel share them: at one instant, the controller of the input with the higher number wins, and the pitch bend of one also detunes the notes of the other. The message says so as soon as one of them sets a volume or a reverb, or a transposition that is not a whole number of semitones.\n\n« Mute » takes the input out of the mix.\n\nInputs are aligned in seconds: each keeps its instants as its own tempo gives them. The rendered file carries the tempo, resolution, time signature and key of the first mixed input that has notes. The instants of inputs of another tempo or resolution are converted to it, each rounded to the nearest tick; those of inputs of the same tempo and resolution are kept as they are.\n\nThe « MIDI » output carries the file, one track per mixed input, in the order of their numbers. A muted input or one without notes has no track.\n\nThe message gives the number of tracks, the number of notes, the length and the written tempo, then, for each connected input, its channels in the file and its number of notes, or « muted ».",
    entrees: NUMEROS.map((n) => ({ nom: `MIDI ${n}`, nomEn: `MIDI ${n}`, type: "midi", requis: false })),
    entreesExtensibles: { min: 2, defaut: 2 },
    sorties: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    parametres: NUMEROS.flatMap((n, k) => [
      reglagePartage({ nom: `Vélocité ${n}`, nomEn: `Velocity ${n}`, type: "curseur", plage: [1, 200], pas: 1, defaut: 100, unite: "%", port: k,
        doc: `Facteur appliqué à la vélocité de chaque note de l'entrée ${n}. Le résultat est borné de 1 à 127.`,
        docEn: `Factor applied to the velocity of each note of input ${n}. The result is bounded from 1 to 127.` }),
      reglagePartage({ nom: `Canal ${n}`, nomEn: `Channel ${n}`, type: "choix", port: k,
        options: ["Automatique", "Garder", ...SEIZE], optionsEn: ["Automatic", "Keep", ...SEIZE],
        optionIds: ["auto", "garder", ...SEIZE], defaut: "Automatique", defautEn: "Automatic",
        doc: `Canal MIDI de l'entrée ${n}. Automatique : le canal ${n} quand ses notes tiennent sur un seul canal, le canal 10 de la batterie gardé, plusieurs canaux gardés. Garder : les canaux d'origine. Un numéro : toutes ses notes sur ce canal.`,
        docEn: `MIDI channel of input ${n}. Automatic: channel ${n} when its notes fit on one channel, the drums' channel 10 kept, several channels kept. Keep: the original channels. A number: all its notes on that channel.` }),
      reglagePartage({ nom: `Transposition ${n}`, nomEn: `Transpose ${n}`, type: "curseur", plage: [-24, 24], pas: 0.01, defaut: 0, unite: " ½-ton", uniteEn: "st", port: k,
        doc: `Déplacement des hauteurs de l'entrée ${n}, en demi-tons, au centième. La partie entière, arrondie au plus proche, déplace les notes ; le reste s'écrit par le pitch bend des canaux de l'entrée. Une note du canal 10, que l'entrée y soit jouée ou que « Canal ${n} » l'y place, n'est ni transposée ni désaccordée ; une note qui sortirait de 0 à 127 est retirée.`,
        docEn: `Shift of input ${n}'s pitches, in semitones, to the hundredth. The whole part, rounded to the nearest, moves the notes; the rest is written through the pitch bend of the input's channels. A note on channel 10, whether the input is played there or « Channel ${n} » puts it there, is neither transposed nor detuned; a note that would leave 0 to 127 is removed.` }),
      reglagePartage({ nom: `Volume ${n}`, nomEn: `Volume ${n}`, type: "curseur", plage: [-40, 4], pas: 0.5, defaut: 0, unite: "dB", port: k,
        doc: `Niveau de l'entrée ${n}, écrit en contrôleurs de volume (CC 7) sur ses canaux : chaque CC 7 est multiplié par 10^(g/40), et un canal qui n'en porte aucun au départ en reçoit un, 100 × 10^(g/40). Une valeur est bornée à 127. À 0 dB, rien n'est écrit.`,
        docEn: `Level of input ${n}, written as volume controllers (CC 7) on its channels: each CC 7 is multiplied by 10^(g/40), and a channel that carries none at the start receives one, 100 × 10^(g/40). A value is bounded at 127. At 0 dB, nothing is written.` }),
      reglagePartage({ nom: `Réverbe ${n}`, nomEn: `Reverb ${n}`, type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%", port: k,
        doc: `Envoi de réverbération de l'entrée ${n} : un contrôleur 91 au départ de chacun de ses canaux, 127 × r / 100, qui remplace les contrôleurs 91 de l'entrée. À 0 %, rien n'est écrit, et ceux de l'entrée sont gardés.`,
        docEn: `Reverb send of input ${n}: a controller 91 at the start of each of its channels, 127 × r / 100, which replaces the input's own controllers 91. At 0 %, nothing is written, and the input's own are kept.` }),
      reglagePartage({ nom: `Muet ${n}`, nomEn: `Mute ${n}`, type: "case", plage: [0, 1], pas: 1, defaut: 0, port: k,
        doc: `Retire l'entrée ${n} du mélange.`,
        docEn: `Takes input ${n} out of the mix.` }),
    ]),
    async executer(ctx) {
      const entrees: EntreeMelange[] = [];
      const muettes: number[] = [];
      for (const [k, n] of NUMEROS.entries()) {
        const recu = ctx.entree(k);
        if (!(recu instanceof File)) continue;
        if (ctx.paramNombre(`Muet ${n}`, 0) !== 0) { muettes.push(k); continue; }
        entrees.push({
          rang: k,
          octets: new Uint8Array(await recu.arrayBuffer()),
          velocite: ctx.paramNombre(`Vélocité ${n}`, 100) / 100,
          // AU CENTIÈME depuis le 2026-12-05 : la valeur était arrondie au demi-ton.
          transposition: Math.round(ctx.paramNombre(`Transposition ${n}`, 0) * 100) / 100,
          canal: canalDemande(ctx.paramTexte(`Canal ${n}`, "auto")),
          gain: ctx.paramNombre(`Volume ${n}`, 0),
          envoi: ctx.paramNombre(`Réverbe ${n}`, 0),
        });
      }
      if (entrees.length === 0) {
        return {
          valeurs: [null], erreur: true,
          message: muettes.length
            ? (en() ? "Every connected input is muted." : "Toutes les entrées branchées sont muettes.")
            : (en() ? "Connect a MIDI file to an input." : "Branchez un fichier MIDI sur une entrée."),
        };
      }
      let melange;
      try {
        melange = melangerMidis(entrees);
      } catch (e) {
        if (!(e instanceof RefusMelange)) throw e;
        const quoi = e.raison === "illisible"
          ? (en() ? `MIDI ${e.rang! + 1} cannot be read.` : `MIDI ${e.rang! + 1} ne se lit pas.`)
          : e.raison === "smpte"
            ? (en() ? `MIDI ${e.rang! + 1} counts its time in SMPTE frames, which is not read.` : `MIDI ${e.rang! + 1} compte son temps en images SMPTE, qui ne se lisent pas.`)
            : (en() ? "No note is left to mix." : "Aucune note ne reste à mélanger.");
        return { valeurs: [null], erreur: true, message: quoi };
      }
      const fichier = new File([melange.octets as BlobPart], "melange.mid", { type: "audio/midi" });
      const { notes, dureeTotale } = await lireMidi(fichier);

      // LE MESSAGE DIT OÙ EST PASSÉE CHAQUE ENTRÉE, son canal et ses notes : c'est ce qui distingue
      // d'un coup d'œil deux entrées fondues sur un canal de deux entrées séparées, qui sonnent
      // pareil tant qu'un instrument n'a pas été choisi.
      const etiquettes = new Map<number, string>();
      for (const b of melange.bilans) {
        const canaux = b.canaux.length ? `c${b.canaux.map((c) => c + 1).join("+")}` : "—";
        const hors = b.horsClavier ? ` −${b.horsClavier} ${en() ? "out of range" : "hors étendue"}` : "";
        const plafond = b.plafond ? ` ${en() ? "volume capped" : "volume plafonné"} −${b.plafond.toFixed(1)} dB` : "";
        const bend = b.bend ? ` bend ${b.bend > 0 ? "+" : ""}${b.bend.toFixed(2)}${b.elargis.length ? (en() ? " range widened" : " étendue élargie") : ""}` : "";
        etiquettes.set(b.rang, `${b.rang + 1}:${canaux}·${b.notes}${hors}${plafond}${bend}`);
      }
      for (const k of muettes) etiquettes.set(k, `${k + 1}:${en() ? "muted" : "muette"}`);
      // UN CANAL PARTAGÉ N'A QU'UN VOLUME, QU'UN ENVOI ET QU'UNE MOLETTE, le dernier écrit : le message le
      // dit dès qu'une des entrées qui s'y retrouvent en règle un, ou y écrit un pitch bend.
      const partages = melange.partages.map(({ canal, rangs, reglage, molette }) => {
        const numeros = rangs.map((r) => r + 1);
        const liste = `${numeros.slice(0, -1).join(", ")} ${en() ? "and" : "et"} ${numeros.at(-1)}`;
        const quoi = [
          ...(reglage ? [en() ? "one volume, one reverb" : "un seul volume, une seule réverbe"] : []),
          ...(molette ? [en() ? `one pitch bend, input ${numeros.at(-1)}'s at a same instant` : `un seul pitch bend, celui de l'entrée ${numeros.at(-1)} à un même instant`] : []),
        ].join(", ");
        return en()
          ? ` · c${canal + 1} shared by inputs ${liste}: ${quoi}`
          : ` · c${canal + 1} partagé par les entrées ${liste} : ${quoi}`;
      }).join("");
      const pistes = melange.bilans.filter((b) => b.piste !== null).length;
      const bpm = Number(melange.tempo.toFixed(1));
      const tete = `${pistes} ${en() ? (pistes > 1 ? "tracks" : "track") : (pistes > 1 ? "pistes" : "piste")} · `
        + `${notes.length} ${notes.length > 1 ? "notes" : "note"} · ${dureeTotale.toFixed(2)} s · ${bpm} BPM`;
      return {
        valeurs: [fichier],
        message: `${tete} · ${[...etiquettes.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t).join(" ")}${partages}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
