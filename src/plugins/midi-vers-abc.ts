// plugins/midi-vers-abc.ts — Nœud « MIDI → ABC ».
// Écrit un fichier MIDI en notation ABC, pour le rendre lisible et modifiable
// en texte. L'écriture vit dans audio/midi-vers-abc.ts, testée.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { midiVersAbc } from "../audio/midi-vers-abc";
import { SIGNATURES } from "../audio/signatures";

const METRIQUES = ["fichier", ...SIGNATURES];
const GRILLES: Record<string, "auto" | number> = { auto: "auto", "2": 2, "4": 4, "8": 8, "3": 3, "6": 6, "12": 12 };

export const fiches: FicheAudio[] = ([
  fiche({
    id: "midi-vers-abc", nom: "MIDI → ABC", nomEn: "MIDI → ABC",
    univers: "Visualisation", famille: "Notation",
    resume: "Écrit un fichier MIDI en notation ABC : une partition en texte, lisible et modifiable par un modèle de langage.",
    resumeEn: "Writes a MIDI file in ABC notation: a text score, readable and editable by a language model.",
    entrees: [{ nom: "MIDI", type: "midi", requis: true }],
    sorties: [
      { nom: "ABC", type: "texte", sousType: "abc" },
      { nom: "Tonalité", nomEn: "Key", type: "texte" },
    ],
    parametres: [
      { nom: "Métrique", nomEn: "Meter", type: "choix",
        options: ["Du fichier", ...SIGNATURES],
        optionsEn: ["From file", ...SIGNATURES],
        optionIds: METRIQUES, defaut: "Du fichier", defautEn: "From file",
        doc: "Où placer les barres. « Du fichier » prend la métrique inscrite dans le MIDI, et 4/4 s'il n'en porte pas. Un fichier peut porter 4/4 pour une musique à trois temps : la métrique se donne alors à la main. Elle n'est pas devinée, parce qu'une métrique mal devinée donne une partition illisible sans le dire.",
        docEn: "Where to put the bar lines. « From file » takes the meter written in the MIDI, and 4/4 when it carries none. A file may carry 4/4 for music in three: the meter is then given by hand. It is not guessed, because a wrongly guessed meter gives an unreadable score without saying so." },
      { nom: "Tonalité", nomEn: "Key", type: "texte", defaut: "Auto", defautEn: "Auto",
        doc: "« Auto » la déduit des notes (méthode de Krumhansl, la même que l'analyse harmonique sur l'audio). Fiable sur de l'harmonie seulement : mesuré sur le Groove Box, juste 24 fois sur 24 sur la partie d'accords, 4 sur 24 sur la mélodie seule, 0 sur 24 sur la basse seule, et la confiance affichée ne permet pas de voir l'erreur. Une ligne seule est donc signalée : la tonalité s'impose alors à la main, sous forme de champ K: d'ABC (« G », « Am », « Ddor », « Bb »…). Elle décide de l'armure, donc de l'orthographe : fa dièse ou sol bémol.",
        docEn: "« Auto » infers it from the notes (Krumhansl's method, the same as the harmonic analysis on audio). Reliable on harmony only: measured on the Groove Box, right 24 times out of 24 on the chord part, 4 out of 24 on the melody alone, 0 out of 24 on the bass alone, and the displayed confidence does not reveal the error. A single line is therefore flagged: the key is then imposed by hand, as an ABC K: field (« G », « Am », « Ddor », « Bb »…). It sets the key signature, hence the spelling: F sharp or G flat." },
      { nom: "Grille", nomEn: "Grid", type: "choix",
        options: ["Automatique", "Croches (1/8)", "Doubles (1/16)", "Triples (1/32)", "Triolets de croches", "Triolets de doubles", "Doubles et triolets"],
        optionsEn: ["Automatic", "Eighths (1/8)", "Sixteenths (1/16)", "32nds (1/32)", "Eighth triplets", "Sixteenth triplets", "Sixteenths and triplets"],
        optionIds: ["auto", "2", "4", "8", "3", "6", "12"], defaut: "Automatique", defautEn: "Automatic",
        doc: "Grille sur laquelle les notes sont calées. Automatique : la plus grossière sur laquelle toutes les notes tombent exactement, s'il y en a une, un MIDI généré ne bouge alors pas d'un tick, sinon les doubles croches. Sur un jeu capturé ou humanisé, les notes sont déplacées et le message les compte. Sous une « Métrique » en seizièmes, de 5/16 à 15/16, le temps est la double croche, et une grille de croches y est affinée en doubles.",
        docEn: "Grid the notes are snapped to. Automatic: the coarsest one on which every note falls exactly, if any, a generated MIDI then does not move by a single tick, otherwise sixteenths. On captured or humanised playing, notes are moved and the message counts them. Under a « Meter » in sixteenths, from 5/16 to 15/16, the beat is the sixteenth, and an eighth grid is refined to sixteenths there." },
      { nom: "Chevauchements", nomEn: "Overlaps", type: "choix",
        options: ["Voix séparées (exact)", "Raccourcir en une ligne"],
        optionsEn: ["Separate voices (exact)", "Shorten into one line"],
        optionIds: ["voix", "raccourcir"], defaut: "Voix séparées (exact)", defautEn: "Separate voices (exact)",
        doc: "Que faire d'une note qui sonne encore quand la suivante commence. Voix séparées : elle part dans une voix de plus, et la partition relue redonne exactement les mêmes notes. Raccourcir : elle est coupée à l'attaque de la suivante, pour qu'une mélodie jouée legato reste sur une seule ligne, plus lisible, et plus facile à modifier pour un modèle de langage, mais la durée des notes coupées est perdue. Les accords ne sont jamais coupés. La mélodie du Groove Box, dont des notes de même hauteur se recouvrent, sort sur deux voix dans le premier mode et une dans le second.",
        docEn: "What to do with a note still sounding when the next one starts. Separate voices: it goes into an extra voice, and the score read back gives exactly the same notes. Shorten: it is cut at the next attack, so a legato melody stays on a single line, more readable, and easier for a language model to edit, but the length of the cut notes is lost. Chords are never cut. The Groove Box melody, whose same-pitch notes overlap, comes out on two voices in the first mode and one in the second." },
      { nom: "Titre", nomEn: "Title", type: "texte", defaut: "", defautEn: "",
        doc: "Titre écrit dans le champ T:. Vide : le nom de piste du fichier, s'il en a un.",
        docEn: "Title written in the T: field. Empty: the file's track name, if any." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File) && !(fichier instanceof Blob)) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.midi_abc.aucun_midi") };
      }
      const octets = new Uint8Array(await fichier.arrayBuffer());
      const metrique = ctx.paramTexte("Métrique", "fichier");
      const tonalite = ctx.paramTexte("Tonalité", "Auto").trim();
      let r;
      try {
        r = midiVersAbc(octets, {
          metrique: METRIQUES.includes(metrique) ? metrique : "fichier",
          tonalite: !tonalite || /^auto$/i.test(tonalite) ? "auto" : tonalite,
          grille: GRILLES[ctx.paramTexte("Grille", "auto")] ?? "auto",
          titre: ctx.paramTexte("Titre", ""),
          chevauchements: ctx.paramTexte("Chevauchements", "voix") === "raccourcir" ? "raccourcir" : "voix",
        });
      } catch (e) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.midi_abc.illisible_var_0", String((e as Error).message ?? e)) };
      }
      if (r.notesEcrites === 0) {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.midi_abc.aucune_note_var_0", r.batterieIgnoree) };
      }

      // Le message dit ce qui a été DÉCIDÉ pour écrire : la tonalité et sa
      // confiance, la grille et si elle était exacte, les notes déplacées, les
      // voix créées. Rien de cela ne se lit dans la partition elle-même.
      const ton = r.tonaliteAuto
        ? traduire("msg.midi_abc.tonalite_auto_var_0_var_1", r.cle, r.tonaliteAuto.confiance.toFixed(2))
        : `K:${r.cle}`;
      const grille = r.grilleExacte
        ? traduire("msg.midi_abc.grille_exacte_var_0", r.subdivisions)
        : traduire("msg.midi_abc.grille_var_0_var_1", r.subdivisions, r.notesDeplacees);
      const raccourcies = r.notesRaccourcies > 0 ? traduire("msg.midi_abc.raccourcies_var_0", r.notesRaccourcies) : "";
      const avert = raccourcies + (r.avertissements.length > 0 ? ` · ${r.avertissements.join(" · ")}` : "");
      return {
        valeurs: [r.abc, r.tonaliteNom === "none" ? null : r.tonaliteNom],
        message: traduire("msg.midi_abc.var_0_var_1_var_2_var_3_var_4", r.notesEcrites, r.voix, r.metrique, ton, grille) + avert,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
