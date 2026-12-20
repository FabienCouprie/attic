// plugins/sequence.ts — Faire entendre une séquence de notes, et la rendre au format que les autres lisent.
//
// POURQUOI CE NŒUD EXISTE. Le flux « séquence » porte des hauteurs qui ne tombent pas sur un
// demi-ton. Sans un rendu qui les respecte, ce flux ne se prouverait pas : il faut entendre le
// quart de ton pour croire qu'il a traversé.
//
// LES DEUX SYNTHÈSES SONT CONTINUES, ET C'EST MESURÉ. La voie FM calcule `440 × 2^((n − 69) / 12)`
// à partir de la hauteur reçue ; la voie SoundFont calcule un rapport de lecture par la même
// formule, augmenté de l'accord de la zone. Ni l'une ni l'autre n'arrondit, de sorte qu'une hauteur
// fractionnaire s'entend à sa fréquence exacte. La vérification vit dans `audio/microtons.test.ts`.
//
// LA SORTIE MIDI PORTE L'ÉCART PAR LE PITCH BEND depuis le 2026-12-05 : le numéro de note d'un
// fichier MIDI est un octet, et ce que la touche ne porte pas va à la molette de son canal
// (`notesVersFichierMidi`). Elle arrondissait auparavant. Un canal n'a qu'une molette : deux notes
// d'une même voix qui sonnent ensemble à deux écarts ne gardent pas chacune le sien, et le message
// compte celles qui en sont déplacées plutôt que de le taire.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { notesVersFichierMidi, rendreSequence } from "../audio";
import { compterMicrotons, dureeSequence, estSequence } from "../audio/sequence";
import { sequenceVersMidiParVoix } from "../audio/corpus-midi";
import { separerPercussions } from "../audio/sequence-percussion";
import { CANAL_PERCUSSION } from "../audio/batterie-midi";
import { presetDuRang } from "../audio/sf2-repli";
import { fusionnerMidis } from "../audio/midi-ecriture";
import { notesDeplacees } from "../audio/midi-pitch-bend-ecriture";
import { ecrireDeplacees } from "./ecrire-demi-tons";
import { CARACTERES_CHOIX, libelleCaractere } from "../audio/timbres";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2, decoderInstrumentSF2 } from "./soundfontGlobal";
import { renduCooperatif } from "./rendu-cooperatif";

const en = () => langueCourante() === "en";

// LES TIMBRES DE LA SYNTHÈSE LOCALE ONT QUITTÉ CE FICHIER pour `audio/timbres.ts`. Ce composant
// était le seul à offrir « Sinus », et deux autres ne pouvaient pas le faire : ils passaient leur
// réglage par une fonction dont le type de retour l'excluait. La table est commune aux trois.

/**
 * Le nom du preset que la SoundFont va réellement employer.
 *
 * POURQUOI LE MESSAGE LE DIT. Fabien a vu « Gun Shot » sur son écran, lu « Yamaha Grand Piano »
 * ailleurs, et entendu une détonation : trois noms pour un seul rendu, dont aucun ne prouvait ce
 * que le moteur faisait. La règle est la même que pour le paquet de bruitage — ce qui a servi est
 * nommé par celui qui a servi, et non par le réglage.
 *
 * LA RÉSOLUTION EST CELLE DU MOTEUR, repli compris : à défaut du rang demandé, la recherche prend
 * son remplaçant General MIDI (`audio/sf2-repli.ts`), et c'est justement ce repli qu'il faut voir.
 */
function presetSf2(programme: number, banque: number): string {
  const sf = sf2Chargee();
  if (!sf) return "?";
  const prog = programme >= 0 ? programme : 0;
  const bq = banque >= 0 ? banque : 0;
  const { preset, repli } = presetDuRang(sf.presets, prog, bq);
  if (!preset) return "?";
  return repli ? `${preset.nom} ${en() ? "(fallback)" : "(repli)"}` : preset.nom;
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "rendu-sequence",
    // L'IDENTIFIANT NE SUIT PAS LE NOM, et c'est délibéré : il est inscrit dans les graphes déjà
    // enregistrés, et le changer les rendrait illisibles. Seul l'affichage bouge.
    nom: "Point d'écoute séquence", nomEn: "Sequence Listening Point",
    univers: "Sorties", famille: "Écoute",
    resume: "Joue une séquence de notes en gardant ses écarts au tempérament, et en rend aussi le MIDI.",
    resumeEn: "Plays a note sequence keeping its deviations from equal temperament, and also returns the MIDI.",
    notice: "Fait entendre une séquence de notes reçue sur son entrée, et en rend un fichier MIDI.\n\nLes hauteurs d'une séquence peuvent ne pas tomber sur un demi-ton. Les deux synthèses les respectent : la voie FM calcule la fréquence directement depuis la hauteur reçue, la voie SoundFont en déduit une vitesse de lecture de l'échantillon. Un quart de ton s'entend donc à sa fréquence exacte, et non à celle de la touche voisine.\n\nLa sortie MIDI garde aussi ces écarts. Le numéro de note d'un fichier MIDI est entier : chaque note y prend la touche la plus proche, et ce qui reste s'écrit par le pitch bend de son canal, sous une étendue de deux demi-tons écrite au départ. Un canal n'a qu'un pitch bend : quand deux notes d'une même voix sonnent ensemble à deux écarts différents, la dernière partie impose le sien à l'autre, et le message dit combien de notes en sont déplacées. Pour garder les écarts dans une partition écrite, graver en MusicXML, dont le champ d'altération accepte les fractions de demi-ton.\n\nQuand la séquence porte plusieurs voix, chacune a sa piste et son canal dans le fichier MIDI, le dixième canal, celui de la batterie, étant sauté. Deux voix qui chantent la même note la gardent donc chacune. Le message dit alors le nombre de pistes.\n\nUne note écrite sur le canal de batterie du General MIDI, le dixième, est une frappe : son numéro y désigne un tambour et non une fréquence. Au SoundFont, ces frappes jouent un kit de sa banque 128 : le kit choisi sous « Instrument » s'il en est un, le kit 0 sinon, un preset d'une autre banque ne les touchant pas. En FM, ou sans kit dans le SoundFont, elles passent par le synthétiseur de percussions. Elles ne suivent pas « Timbre », et le message dit combien il y en a. Une percussion qui sonne encore à la fin de la séquence y est coupée, comme l'est une note tenue au-delà. Dans le fichier MIDI, ces frappes ont leur propre piste, sur ce même dixième canal.\n\n« Synthèse » choisit le moteur, et la synthèse locale est prise par défaut, contrairement à l'usage ailleurs. Une SoundFont apporte à chaque partiel le spectre entier d'un instrument échantillonné : douze partiels deviennent douze pianos plaqués sur trois octaves, et l'agrégat calculé disparaît sous eux. Elle reste offerte pour une mélodie ordinaire. « Automatique » la prend dès qu'un fichier SF2 est chargé.\n\nLe message commence par le moteur qui a réellement rendu, et non par le réglage : « Automatique » ne dit pas lequel a servi.\n\n« Instrument » choisit le programme de la SoundFont, quand elle est employée.\n\n« Timbre » décide de ce que devient chaque note en synthèse locale, et le choix n'est pas décoratif. « Sinus » rend exactement la hauteur demandée, une sinusoïde et rien d'autre : un agrégat calculé s'entend alors tel qu'il a été écrit. Les trois autres modulent la fréquence, ce qui ajoute à chaque note une huitaine de partiels qu'elle n'avait pas. Sur une série harmonique de douze partiels à 110 hertz, dont les plus forts sont les plus graves, le timbre brillant laisse un pour cent de l'énergie sous 500 hertz et en porte quatre-vingt-dix-neuf entre 500 hertz et 4 kilohertz : ce n'est plus le spectre calculé que l'on entend. Ces timbres conviennent à une mélodie, pas à un spectre.\n\n« Volume » règle le niveau du rendu.\n\n« Tempo » n'agit pas sur ce qu'on entend, les temps d'une séquence étant en secondes. Il est inscrit dans le fichier MIDI, où il décide de la valeur des notes à la relecture.\n\nLe message donne le nombre de notes, la durée, le nombre de hauteurs hors du demi-ton, et celui des notes que la sortie MIDI déplace. Une écriture microtonale traverse donc la synthèse et le fichier sans perdre ses écarts.",
    noticeEn: "Plays a note sequence received on its input, and returns a MIDI file of it.\n\nThe pitches of a sequence need not fall on a semitone. Both synthesis paths respect them: the FM path computes the frequency straight from the pitch received, the SoundFont path derives a sample playback rate from it. A quarter tone is therefore heard at its exact frequency, not at that of the neighbouring key.\n\nThe MIDI output keeps those deviations too. The note number of a MIDI file is whole: each note takes the nearest key there, and what remains is written through the pitch bend of its channel, under a range of two semitones written at the start. A channel has a single pitch bend: when two notes of one voice sound together at two different deviations, the later one imposes its own on the other, and the message states how many notes are moved off their pitch. To keep the deviations in a written score, engrave to MusicXML, whose alteration field accepts fractions of a semitone.\n\nWhen the sequence carries several voices, each has its own track and channel in the MIDI file, the tenth channel, that of the drums, being skipped. Two voices singing the same note therefore each keep it. The message then states the number of tracks.\n\nA note written on the General MIDI drum channel, the tenth, is a drum hit: its number there names a drum and not a frequency. With the SoundFont, those hits play a kit from its bank 128: the kit chosen under « Instrument » if it is one, kit 0 otherwise, a preset from another bank leaving them alone. In FM, or with no kit in the SoundFont, they go through the percussion synthesiser. They do not follow « Timbre », and the message states how many there are. A drum still sounding at the end of the sequence is cut there, as is a note held beyond it. In the MIDI file, those notes have a track of their own, on that same tenth channel.\n\n« Synthesis » selects the engine, and local synthesis is taken by default, unlike the usage elsewhere. A SoundFont brings each partial the whole spectrum of a sampled instrument: twelve partials become twelve pianos struck across three octaves, and the computed aggregate vanishes beneath them. It remains available for an ordinary melody. « Auto » takes it as soon as an SF2 file is loaded.\n\nThe message starts with the engine that actually rendered, not with the setting: « Auto » does not say which one served.\n\n« Instrument » selects the SoundFont program, when it is used.\n\n« Timbre » decides what each note becomes in local synthesis, and the choice is not decorative. « Sine » renders exactly the pitch asked for, a sine wave and nothing else: a computed aggregate is then heard as it was written. The other three modulate the frequency, which adds some eight partials each note did not have. On a harmonic series of twelve partials at 110 hertz, whose strongest are the lowest, the bright timbre leaves one percent of the energy below 500 hertz and puts ninety-nine between 500 hertz and 4 kilohertz: what is heard is no longer the computed spectrum. Those timbres suit a melody, not a spectrum.\n\n« Volume » sets the level of the rendering.\n\n« Tempo » has no effect on what is heard, the times of a sequence being in seconds. It is written into the MIDI file, where it decides the note values on reading back.\n\nThe message gives the number of notes, the duration, how many pitches fall off the semitone, and how many notes the MIDI output moves off their pitch. A microtonal writing therefore passes through the synthesis and the file without losing its offsets.",
    entrees: [{ nom: "Séquence", nomEn: "Sequence", type: "sequence" }],
    sorties: [
      { nom: "Audio", nomEn: "Audio", type: "audio" },
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
    ],
    parametres: [
      // LA SYNTHÈSE LOCALE PAR DÉFAUT, ET NON « AUTOMATIQUE » COMME AILLEURS. Relevé par Fabien à
      // l'écoute, deux fois : le son restait une explosion après la correction du timbre, parce
      // qu'une SoundFont était chargée et qu'« Automatique » la préfère. Or un échantillon de piano
      // ou de cordes apporte à CHAQUE partiel son spectre entier : douze partiels deviennent douze
      // instruments plaqués sur trois octaves, et l'agrégat calculé disparaît sous eux. La
      // SoundFont reste offerte, pour une mélodie ordinaire, et le message dit toujours quel
      // moteur a rendu.
      { ...PARAMETRE_SYNTHESE, defaut: "FM/Oscillateurs", defautEn: "FM/Oscillators",
        doc: "Synthèse locale par défaut : c'est la seule qui rende une note comme une sinusoïde, donc un agrégat tel qu'il a été calculé. La SoundFont apporte à chaque partiel le spectre entier d'un instrument échantillonné.",
        docEn: "Local synthesis by default: it is the only one that renders a note as a sine wave, hence an aggregate as it was computed. The SoundFont brings each partial the whole spectrum of a sampled instrument." },
      // LE SÉLECTEUR SIMPLE, SANS « SUIVRE LE MIDI » : ce nœud ne reçoit pas de fichier MIDI, donc
      // il n'y a aucun changement de programme à suivre. L'option y proposait un comportement sans
      // objet, qui se résolvait silencieusement au programme 0.
      { ...PARAMETRE_INSTRUMENT_SF2,
        doc: "Preset du SoundFont global à utiliser pour le rendu. Sans effet quand « Synthèse » vaut « FM/Oscillateurs ». Chargez d'abord un fichier SF2 dans la barre d'outils. Les kits de percussion (banque 128) sont inclus s'ils sont présents. Un kit choisi joue aussi les frappes du canal 10 ; un preset d'une autre banque ne les touche pas.",
        docEn: "Preset of the loaded global SoundFont to use for rendering. No effect when « Synthesis » is « FM/Oscillators ». Load an SF2 file from the toolbar first. Drum kits (bank 128) are included if present. A kit picked here also plays the channel 10 hits; a preset from another bank leaves them alone." },
      { nom: "Timbre", nomEn: "Timbre", type: "choix",
        options: CARACTERES_CHOIX.fr, optionsEn: CARACTERES_CHOIX.en,
        optionIds: CARACTERES_CHOIX.ids,
        defaut: "Sinus", defautEn: "Sine",
        doc: "Le timbre de chaque note en synthèse locale. « Sinus » ne rend que la hauteur demandée ; les trois autres modulent et ajoutent leurs propres partiels.",
        docEn: "The timbre of each note in local synthesis. « Sine » renders only the pitch asked for; the other three modulate and add partials of their own." },
      { nom: "Volume", nomEn: "Volume", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Le niveau du rendu.", docEn: "The level of the rendering." },
      { nom: "Tempo", nomEn: "Tempo", plage: [20, 300], pas: 1, defaut: 120, unite: "BPM",
        doc: "Inscrit dans le fichier MIDI ; sans effet sur ce qu'on entend. Sans effet du tout quand la séquence reçue porte son propre tempo, qui l'emporte.",
        docEn: "Written into the MIDI file; no effect on what is heard. No effect at all when the received sequence carries its own tempo, which prevails." },
    ],
    async executer(ctx) {
      const entree = ctx.entree(0);
      if (!estSequence(entree)) return { valeurs: [null, null], message: traduire("msg.aucune_entr_e") };
      if (entree.notes.length === 0) {
        return {
          valeurs: [null, null], erreur: true,
          message: en() ? "The sequence is empty." : "La séquence est vide.",
        };
      }
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const volume = ctx.paramNombre("Volume", 80);
      const tempo = ctx.paramNombre("Tempo", 120);
      const { programme, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", 0));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" =
        mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";

      // LE TIMBRE DÉCIDE SI L'ON ENTEND LE SPECTRE CALCULÉ OU AUTRE CHOSE. Voir `CARACTERES_FM` :
      // un timbre modulé ajoute à chaque note une huitaine de bandes latérales, et l'agrégat
      // entendu n'est plus celui qu'on a écrit. D'où la sinusoïde par défaut sur ce flux.
      const timbre = ctx.paramTexte("Timbre", "pur") as "pur" | "douce" | "brillante" | "percutante";
      // La durée voulue est transmise : une séquence qui se termine par un silence dure plus
      // longtemps que sa dernière note, et le rendu doit garder ce silence.
      const audio = await rendreSequence(
        entree.notes, modeRendu, volume, renduCooperatif(ctx), programme, banque, timbre, dureeSequence(entree));
      // UNE PISTE PAR VOIX, QUAND LA SÉQUENCE EN PORTE PLUSIEURS. Écrites sur une seule piste et un
      // seul canal, les quatre voix d'un choral arrivaient fondues dans un séquenceur, et deux voix à
      // l'unisson n'y faisaient plus qu'une note : un canal ne tient qu'une note par hauteur. Chaque
      // voix a désormais sa piste et son canal, le dixième étant sauté. Une séquence d'une seule voix
      // garde le fichier d'avant, à l'octet.
      //
      // LES FRAPPES DE BATTERIE ONT LEUR PISTE, SUR LE DIXIÈME CANAL, celui où le rendu les joue.
      // L'écriture commune pose toutes les notes d'un fichier sur le canal qu'on lui donne, sans lire
      // celui de chaque note : une frappe partait donc sur le canal de sa voix, où un lecteur la
      // jouait comme une hauteur. Elles s'écrivent à part, comme le font les nœuds de batterie.
      const { frappes: coups, hauteurs } = separerPercussions(entree.notes);
      const tempoMidi = entree.tempo ?? tempo;
      const voix = new Set(hauteurs.map((n) => n.voix ?? 0)).size;
      const parties: Uint8Array[] = [];
      if (hauteurs.length > 0) {
        parties.push(voix > 1
          ? await sequenceVersMidiParVoix({ ...entree, notes: hauteurs, tempo: tempoMidi })
          : new Uint8Array(await notesVersFichierMidi(hauteurs, tempoMidi).arrayBuffer()));
      }
      if (coups.length > 0) {
        parties.push(new Uint8Array(await notesVersFichierMidi(coups, tempoMidi, CANAL_PERCUSSION).arrayBuffer()));
      }
      const midi = coups.length === 0 && voix <= 1
        ? notesVersFichierMidi(entree.notes, tempoMidi)
        : new File([new Uint8Array(parties.length > 1 ? fusionnerMidis(parties) : parties[0])],
          "transcription.mid", { type: "audio/midi" });
      const nbPistes = (hauteurs.length > 0 ? voix : 0) + (coups.length > 0 ? 1 : 0);
      const pistes = nbPistes > 1 ? ` · ${nbPistes} ${en() ? "MIDI tracks" : "pistes MIDI"}` : "";
      // CE QUE LE MIDI PORTE, ET CE QU'IL DÉPLACE. Chaque voix a son canal, donc sa molette.
      const microtons = compterMicrotons({ ...entree, notes: hauteurs });
      const parVoix = [...new Set(hauteurs.map((n) => n.voix ?? 0))].map((v) => hauteurs.filter((n) => (n.voix ?? 0) === v));
      const deplacees = parVoix.reduce((s, notes) => s + notesDeplacees(notes), 0);
      const perte = [
        microtons === 0
          ? (en() ? "every pitch on a semitone" : "toutes les hauteurs sur un demi-ton")
          : (en() ? `${microtons} pitches off the semitone, through the pitch bend in the MIDI` : `${microtons} hauteurs hors du demi-ton, par le pitch bend dans le MIDI`),
        ecrireDeplacees(deplacees, en()),
      ].filter(Boolean).join(" · ");
      // LE MOTEUR EN TÊTE DU MESSAGE, et non le réglage : « Automatique » ne dit pas ce qui a
      // rendu. Deux écoutes ont été perdues à chercher dans le calcul un défaut qui venait de là.
      const moteur = modeRendu === "SoundFont"
        ? `SoundFont · ${presetSf2(programme, banque)}`
        : libelleCaractere(timbre, en());
      // LA BATTERIE N'EST PAS RENDUE PAR LE MOTEUR ANNONCÉ, et le message le dit : sans cela, un
      // rythme qui ne réagit à aucun réglage de timbre passerait pour un défaut du timbre.
      const part = coups.length === 0 ? ""
        : ` · ${coups.length} ${en() ? "on the drum kit" : "à la batterie"}`;
      return {
        valeurs: [audio, midi],
        message: `${moteur}${part} · ${entree.notes.length} notes · `
          + `${dureeSequence(entree).toFixed(2)} s${pistes} · ${perte}`,
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
