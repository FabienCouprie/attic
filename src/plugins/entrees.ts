// plugins/entrees.ts — Nœuds d'entrée

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { fichierManquant } from "./fichier-attendu";
import { decoderFichier, decoderBlob, filtrerCanauxMidi, rendreMidi, appliquerInstrumentMidi } from "../audio";
import { completer } from "../audio/gammes";

// LES DEUX D'ORIGINE EN TÊTE, et tout le reste à la suite : un projet enregistré résout sa gamme par
// la POSITION du libellé, donc réordonner ferait changer de gamme en silence.
const GAMMES_GENERATEUR = completer(["majeur", "mineur"]);
import { renduCooperatif } from "./rendu-cooperatif";
import { enPart, SouffleDeRendu } from "../audio/souffle-de-rendu";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2_SUIVI, decoderInstrumentSF2 } from "./soundfontGlobal";
import { PARAMETRE_CLE } from "../audio/cles";
import { GENRES_SANS_PERSONNALISE, LIBELLES_HERITES_GENRES } from "./generateurs-aides";
import { frequenceDeTravail } from "../audio/frequence-de-travail";

const entrees: FicheAudio[] = [
  fiche({
    id: "entree-audio", nom: "Entrée audio", nomEn: "Audio input", univers: "Entrées", famille: "Audio",
    resume: "Charge un fichier audio et le transmet sur sa sortie.",
    resumeEn: "Loads an audio file and passes it to its output.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    // Le nœud affiche le fichier chargé (vue dédiée alimentée par `data`) :
    // le moteur ne doit pas écraser cet affichage avec le rendu de sa sortie.
    affichageAutonome: true,
    parametres: [
      { nom: "Chemin", nomEn: "Path", type: "texte", defaut: "", defautEn: "", hidden: true,
        doc: "Chemin du fichier audio chargé depuis l'inspecteur.",
        docEn: "Path of the audio file loaded from the inspector." },
    ],
    async executer(ctx) {
      const fichier = ctx.noeud.data.audioFichier as File | undefined;
      // UN SON NOMMÉ QUE LE NŒUD NE PORTE PLUS SE NOMME, décidé par Fabien le 2026-12-13 (R3) : mesuré,
      // le rapport nommait « voix.wav », et le lancer répondait « Aucun fichier chargé. ». Son chemin
      // est dans son réglage « Chemin » (`ui/fichiers-relus.ts`, `FICHES_AU_CHEMIN`).
      if (!fichier) {
        return fichierManquant(ctx, "audio", { cheminRegle: ctx.paramTexte("Chemin", "") })
          ?? { valeurs: [null], erreur: true, message: traduire("msg.aucun_fichier_charg") };
      }
      const buffer = await decoderFichier(fichier, ctx.runtime);
      // Lire les métadonnées du fichier : l'heure d'enregistrement d'un BWF. Le graphe qu'Attic
      // embarquait dans ses exports n'est plus lu ni écrit depuis le 2026-11-01 : un fichier audio
      // ne porte pas de graphe, et celui qu'on en tirait se reposait sur le canevas à chaque run.
      let heureBwf = "";
      try {
        const arrayBuf = await fichier.arrayBuffer();
        // L'HEURE D'ENREGISTREMENT, QUE LE FICHIER PORTE ET QU'ATTIC JETAIT. Un enregistreur de
        // terrain écrit un bloc `bext` disant à quel instant de la journée son premier échantillon
        // a été pris ; c'est ce chiffre qui permet de reposer plusieurs prises les unes par rapport
        // aux autres sans rien aligner à l'oreille.
        //
        // LA FRÉQUENCE EST CELLE DU FICHIER, ET SÛREMENT PAS CELLE DU TAMPON DÉCODÉ.
        // `TimeReference` compte des échantillons à la cadence du `fmt ` ; `decodeAudioData`
        // rééchantillonne, de sorte qu'un fichier à 44,1 kHz décodé à 48 donnerait une heure
        // fausse de huit pour cent — vingt-quatre minutes d'erreur sur une journée.
        if (fichier.name.toLowerCase().endsWith(".wav")) {
          const { lireBextWav, secondesDepuisMinuit, horloge } = await import("../audio/bext");
          const { frequenceDuFichier } = await import("../audio/frequence-source");
          const bext = lireBextWav(new Uint8Array(arrayBuf));
          const frequence = frequenceDuFichier(arrayBuf) ?? 0;
          const secondes = bext ? secondesDepuisMinuit(bext, frequence) : null;
          // UN DÉPART À ZÉRO N'EST PAS UN DÉPART : la norme fait remplir le champ même quand
          // l'enregistreur n'a pas d'horloge, et l'immense majorité des fichiers de studio y
          // laissent zéro. L'annoncer ferait prendre un remplissage pour un renseignement.
          if (secondes !== null && secondes > 0) {
            heureBwf = traduire("msg.bwf.depart", horloge(secondes),
              [bext!.origine, bext!.dateOrigine].filter(Boolean).join(" · ") || "—");
            // ET L'HEURE VOYAGE AVEC LE SON, sans quoi elle ne serait que dite : c'est elle qui
            // permet au Montage de replacer deux prises l'une par rapport à l'autre.
            const { poserDepart } = await import("../audio/depart-bwf");
            poserDepart(buffer, secondes);
          }
        }
      } catch {}
      return heureBwf ? { valeurs: [buffer], message: heureBwf } : { valeurs: [buffer] };
    },
  }),
  fiche({
    id: "enregistreur-audio", nom: "Enregistreur", nomEn: "Recorder", univers: "Entrées", famille: "Audio",
    resume: "Transmet un enregistrement micro comme source audio.",
    resumeEn: "Passes a microphone recording as audio source.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [],
    async executer(ctx) {
      const blob = ctx.noeud.data.enregistrementBlob as Blob | undefined;
      if (!blob) return { valeurs: [null], erreur: true, message: traduire("msg.aucun_enregistrement") };
      const buffer = await decoderBlob(blob, ctx.runtime);
      return { valeurs: [buffer] };
    },
  }),
  fiche({
    id: "capture-systeme-audio", nom: "Capture système audio", nomEn: "System Audio Capture", univers: "Entrées", famille: "Audio",
    resume: "Capture le son du système (autre application, navigateur, etc.).",
    resumeEn: "Captures system audio (other app, browser, etc.).",
    entrees: [], sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    parametres: [],
    async executer(ctx) {
      const blob = ctx.noeud.data.enregistrementBlob as Blob | undefined;
      if (!blob) return { valeurs: [null], erreur: true, message: traduire("msg.aucune_capture_cliquez_sur_enregistrer_dans_l_inspecteur") };
      const buffer = await decoderBlob(blob, ctx.runtime);
      return { valeurs: [buffer] };
    },
  }),
  fiche({
    id: "capture-midi", nom: "Capture MIDI", nomEn: "MIDI Capture", univers: "Entrées", famille: "Audio",
    resume: "Enregistre une performance jouée sur un clavier ou contrôleur MIDI branché.",
    resumeEn: "Records a performance played on a connected MIDI keyboard or controller.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio" }, { nom: "MIDI", type: "midi" }],
    parametres: [
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2_SUIVI,
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
    ],
    // Même dispositif de synthèse que « Lecteur MIDI » (sorties.ts) : la
    // performance capturée est un fichier MIDI comme un autre une fois
    // enregistrée (posé sur ctx.noeud.data.midiFichier par l'inspecteur).
    async executer(ctx) {
      const midi = ctx.noeud.data.midiFichier as File | undefined;
      // UNE PERFORMANCE NOMMÉE QUE LE NŒUD NE PORTE PLUS se nomme et échoue (V2, V4 du 2026-12-13).
      if (!midi) return fichierManquant(ctx, "midi", { sorties: 2 })
        ?? { valeurs: [null, null], message: traduire("msg.aucune_performance_midi_cliquez_sur_enregistrer_dans_l_inspecteur") };
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const volume = ctx.paramNombre("Volume", 80);
      const { programme: instrument, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", -1));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" = mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      const buffer = await rendreMidi(midi, modeRendu, volume, instrument, banque, undefined, undefined, renduCooperatif(ctx));
      const midiFinal = await appliquerInstrumentMidi(midi, ctx.paramNombre("Instrument", -1));
      return { valeurs: [buffer, midiFinal] };
    },
  }),
  fiche({
    id: "generateur-musical", nom: "Générateur musical", nomEn: "Music Generator", univers: "Entrées", famille: "Génération",
    resume: "Génère une composition multi-pistes à partir d'un script descriptif. Sortie audio + trois sorties MIDI (une par instrument).",
    resumeEn: "Generates a multi-track composition from a descriptive script. Audio output + three MIDI outputs (one per instrument).",
    notice: "Script : genre=pop, tempo=120, cle=C, gamme=majeur, duree=30",
    noticeEn: "Script: genre=pop, tempo=120, cle=C, gamme=majeur, duree=30",
    entrees: [], sorties: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      { nom: "MIDI 1", nomEn: "MIDI 1", type: "midi" },
      { nom: "MIDI 2", nomEn: "MIDI 2", type: "midi" },
      { nom: "MIDI 3", nomEn: "MIDI 3", type: "midi" },
    ],
    parametres: [
      // LA TABLE COMMUNE PLUTÔT QUE NEUF IDENTIFIANTS À LA MAIN : écrits ici, ils portaient
      // « hip-hop » quand la clé de `PROGRESSIONS_GENRE` est « hiphop », et ce genre rendait donc
      // la progression de pop sans qu'aucun message ne le dise.
      { nom: "Genre", nomEn: "Genre", type: "choix",
        options: GENRES_SANS_PERSONNALISE.fr, optionsEn: GENRES_SANS_PERSONNALISE.en,
        optionIds: GENRES_SANS_PERSONNALISE.ids, optionsHeritees: LIBELLES_HERITES_GENRES,
        defaut: "pop", defautEn: "Pop" },
      { ...PARAMETRE_CLE },
      // LES GAMMES VIENNENT DE LA TABLE, comme partout ailleurs. Ce composant n'en proposait que
      // deux, écrites en clair dans sa fiche, quand la boîte à groove en offrait onze : relevé par
      // Fabien, « il n'y a aucune raison pour cela ».
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        options: GAMMES_GENERATEUR.map((g) => g.fr), optionsEn: GAMMES_GENERATEUR.map((g) => g.en),
        optionIds: GAMMES_GENERATEUR.map((g) => g.id), defaut: "Majeur", defautEn: "Major",
        doc: "Gamme sur laquelle la pièce est bâtie. Les accords et la basse laissent ses notes de passage, que la mélodie joue : la bebop dominante y a les accords du mixolydien, et sa mélodie garde la septième majeure. Chaque accord se bâtit un degré sur deux dans la gamme : sa fondamentale, le troisième degré au-dessus et le cinquième. Sur une gamme qui n'a pas sept degrés, ce ne sont pas toujours des triades usuelles : do, mi, la sur la pentatonique majeure, do, ré, mi sur la chromatique.",
        docEn: "Scale the piece is built on. The chords and bass leave out its passing notes, which the melody plays: the bebop dominant gets the mixolydian's chords, and its melody keeps the major seventh. Each chord is built one degree out of two within the scale: its root, the third degree above and the fifth. On a scale without seven degrees, these are not always the usual triads: C, E, A on the major pentatonic, C, D, E on the chromatic." },
      { nom: "Tempo", nomEn: "Tempo", plage: [40,240], defaut: 120, unite: "BPM" },
      { nom: "Durée", nomEn: "Duration", plage: [4,120], defaut: 30, unite: "s" },
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
      { nom: "Instrument 1", nomEn: "Instrument 1", type: "choix", options: ["Piano","Piano électrique","Guitare acoustique","Guitare électrique","Orgue","Clavecin","Vibraphone","Marimba","Cordes","Pad"], optionIds: ["Piano","Piano électrique","Guitare acoustique","Guitare électrique","Orgue","Clavecin","Vibraphone","Marimba","Cordes","Pad"], defaut: "Piano", docEn: "Layer 1: chords.", optionsEn: ["Piano", "Electric piano", "Acoustic guitar", "Electric guitar", "Organ", "Harpsichord", "Vibraphone", "Marimba", "Cords", "Pad"], defautEn: "Piano" },
      { nom: "Instrument 2", nomEn: "Instrument 2", type: "choix", options: ["Basse fretless","Basse acoustique","Basse électrique","Synth bass","Contrebasse","Basse slap"], optionIds: ["Basse fretless","Basse acoustique","Basse électrique","Synth bass","Contrebasse","Basse slap"], defaut: "Basse fretless", docEn: "Layer 2: bass.", optionsEn: ["Fretless bass", "Acoustic bass", "Electric bass", "Synth bass", "Double bass", "Slap bass"], defautEn: "Fretless bass" },
      { nom: "Instrument 3", nomEn: "Instrument 3", type: "choix", options: ["Marimba","Flûte","Trompette","Sax alto","Guitare nylon","Violon","Lead synth","Boîte à musique","Xylophone","Cordes"], optionIds: ["Marimba","Flûte","Trompette","Sax alto","Guitare nylon","Violon","Lead synth","Boîte à musique","Xylophone","Cordes"], defaut: "Marimba", docEn: "Layer 3: melody.", optionsEn: ["Marimba", "Flute", "Trumpet", "Sax alto", "Nylon guitar", "Violin", "Lead synth", "Music box", "Xylophone", "Cords"], defautEn: "Marimba" },
    ],
    async executer(ctx) {
      const genre = ctx.paramTexte("Genre", "pop");
      const cle = ctx.paramTexte("Clé", "C");
      const gamme = ctx.paramTexte("Gamme", "majeur");
      const tempo = ctx.paramNombre("Tempo", 120);
      const duree = ctx.paramNombre("Durée", 30);
      const volume = ctx.paramNombre("Volume", 80);
      const instr1 = ctx.paramTexte("Instrument 1", "Piano");
      const instr2 = ctx.paramTexte("Instrument 2", "Basse fretless");
      const instr3 = ctx.paramTexte("Instrument 3", "Marimba");

      ctx.onProgress(traduire("progress.g_n_ration_du_script"));
      const { genererDepuisScript, analyserMidi, rendreMidiDepuisBytes, rendreAvecSF2Async, mixerCoucheAsync } = await import("../audio");
      const { sf2Chargee } = await import("./soundfontGlobal");

      const script = `genre = ${genre}\ntempo = ${tempo}\ncle = ${cle}\ngamme = ${gamme}\nduree = ${duree}\ninstr1 = ${instr1}\ninstr2 = ${instr2}\ninstr3 = ${instr3}`;
      const { midiBytes, description } = await genererDepuisScript(script);

      let audioBuffer: AudioBuffer;
      const sf2 = sf2Chargee();
      if (sf2) {
        ctx.onProgress(traduire("progress.rendu_soundfont"));
        const { parseMidi } = await import("../audio/lire-midi");
        const parsed = parseMidi(midiBytes);
        const { notes, dureeTotale, canauxInstrument } = analyserMidi(parsed);
        const sr = frequenceDeTravail();
        const dTot = Math.max(dureeTotale, 0.5);
        // Le mélange s'allonge de la queue des enveloppes : `mixerCoucheAsync`.
        let master = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(dTot * sr), sampleRate: sr });
        const cooperatif = renduCooperatif(ctx), souffle = new SouffleDeRendu(cooperatif);
        for (const canal of [0,1,2]) {
          const nc = notes.filter((n: any) => n.canal === canal);
          if (!nc.length) continue;
          const avant = notes.filter((n) => n.canal < canal).length;
          const instCanal = canauxInstrument.get(canal) ?? { programme: 0, banque: 0 };
          const idx = instCanal.programme < sf2.instruments.length ? instCanal.programme : undefined;
          const an = nc.map((n: any) => ({ note: n.note, velocite: n.velocite, debut: n.debut, fin: n.fin }));
          const couche = await rendreAvecSF2Async(sf2, an, volume, idx ?? 0, instCanal.banque, [], enPart(cooperatif, avant, nc.length, notes.length), souffle);
          master = await mixerCoucheAsync(master, couche, souffle);
        }
        audioBuffer = master;
      } else {
        ctx.onProgress(traduire("progress.rendu_fm"));
        audioBuffer = await rendreMidiDepuisBytes(midiBytes, "FM/Oscillateurs", volume, undefined, undefined, undefined, undefined, renduCooperatif(ctx));
      }

      const midi1 = new File([filtrerCanauxMidi(midiBytes, [0]) as BlobPart], "music-gen-track1.mid", { type: "audio/midi" });
      const midi2 = new File([filtrerCanauxMidi(midiBytes, [1]) as BlobPart], "music-gen-track2.mid", { type: "audio/midi" });
      const midi3 = new File([filtrerCanauxMidi(midiBytes, [2]) as BlobPart], "music-gen-track3.mid", { type: "audio/midi" });

      return { valeurs: [audioBuffer, midi1, midi2, midi3], message: traduire(sf2 ? "msg.var_0_rendu_soundfont" : "msg.var_0_rendu_fm", description) };
    },
  }),
];

export const fiches: FicheAudio[] = entrees.map(avecDoc) as FicheAudio[];
