// plugins/sorties.ts — Nœuds de sortie

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { rendreMidi, appliquerInstrumentMidi } from "../audio";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2_SUIVI, decoderInstrumentSF2 } from "./soundfontGlobal";
import { entreeAudio, sansEntree } from "./lire-entree";
import { SALLE_PAR_DEFAUT, type Salle } from "../audio/reverbe-de-bus";
import { pochetteDuRun } from "./pochette-entree";
import { messageDesRemplaces, messagePresetsRecus, messageRangsRemplaces, soundFontDuRendu } from "./presets-recus";
import { rangsDe } from "../audio/soundfont-attic";
import type { RangRemplace } from "../audio/sf2-repli";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "sortie-audio", nom: "Sortie audio", nomEn: "Audio output", univers: "Sorties", famille: "Écoute",
    resume: "Point d'écoute final. Joue le signal reçu et permet l'export.",
    resumeEn: "Final output. Plays the received signal and enables export.",
    // Ce que ce nœud fait entendre est ce que son bouton enregistre : le fichier porte donc son
    // bloc de métadonnées iXML.
    apercuEstLeFichier: true,
    // LA POCHETTE EST LE SECOND PORT ET ELLE EST FACULTATIVE : un graphe enregistré avant elle n'a de
    // câble que vers le premier, et sans image le fichier est celui d'avant, octet pour octet.
    entrees: [{ nom: "Audio", type: "audio" }, { nom: "Pochette", nomEn: "Cover", type: "image", requis: false }],
    sorties: [{ nom: "Durée", nomEn: "Duration", type: "controle", sousType: "duree" }],
    parametres: [
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 100, unite: "%" },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(audio)) return audio;
      const vol = ctx.paramNombre("Volume", 100);
      let sortie = audio;
      if (vol < 100) {
        sortie = new AudioBuffer({ numberOfChannels: audio.numberOfChannels, length: audio.length, sampleRate: audio.sampleRate });
        const g = vol / 100;
        for (let c = 0; c < audio.numberOfChannels; c++) {
          const src = audio.getChannelData(c), dst = sortie.getChannelData(c);
          for (let i = 0; i < audio.length; i++) dst[i] = src[i] * g;
        }
      }
      const valeurs = [sortie, { debut: 0, duree: sortie.duration }];
      // LA POCHETTE PART PAR LE CANAL D'AFFICHAGE, et c'est le fichier qui la porte : l'aperçu de ce
      // nœud est le fichier qu'il livre, et le shell transmet ce canal à son écriture.
      const image = ctx.entree(1);
      if (image == null) return { valeurs };
      return { valeurs, ...(await pochetteDuRun(image)) };
   },
 }),
  fiche({
    id: "sortie-midi", nom: "Sortie MIDI", nomEn: "MIDI output", univers: "Sorties", famille: "Écoute",
    resume: "Reçoit un fichier MIDI, le synthétise en audio et le transmet.",
    resumeEn: "Receives a MIDI file, synthesizes it to audio and passes it along.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "MIDI", type: "midi" }, { nom: "Durée", nomEn: "Duration", type: "controle", sousType: "duree" }],
    parametres: [
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2_SUIVI,
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: [null, null, null], message: traduire("msg.aucun_fichier_midi") };
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const volume = ctx.paramNombre("Volume", 80);
      const { programme: instrument, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", -1));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" = mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      const remplaces: RangRemplace[] = [];
      const buffer = await rendreMidi(fichier, modeRendu, volume, instrument, banque, undefined, undefined, remplaces);
      const midiFinal = await appliquerInstrumentMidi(fichier, ctx.paramNombre("Instrument", -1));
      return { valeurs: [buffer, midiFinal, { debut: 0, duree: buffer.duration }], ...messageDesRemplaces(remplaces) };
   },
  }),
  fiche({
    id: "lecteur-midi", nom: "Lecteur MIDI", nomEn: "MIDI Player", univers: "Entrées", famille: "Audio",
    resume: "Lit un fichier MIDI depuis l'inspecteur et le synthétise + transmet le MIDI.",
    resumeEn: "Loads a MIDI file from the inspector, synthesizes it and passes the MIDI along.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio" }, { nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Chemin", nomEn: "Path", type: "texte", defaut: "", defautEn: "", hidden: true,
        doc: "Chemin du fichier MIDI chargé depuis l'inspecteur.",
        docEn: "Path of the MIDI file loaded from the inspector." },
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2_SUIVI,
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
    ],
    async executer(ctx) {
      const midi = ctx.noeud.data.midiFichier as File | undefined;
      if (!midi) return { valeurs: [null, null], message: traduire("msg.chargez_un_fichier_midi") };
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const volume = ctx.paramNombre("Volume", 80);
      const { programme: instrument, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", -1));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" = mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      const remplaces: RangRemplace[] = [];
      const buffer = await rendreMidi(midi, modeRendu, volume, instrument, banque, undefined, undefined, remplaces);
      const midiFinal = await appliquerInstrumentMidi(midi, ctx.paramNombre("Instrument", -1));
      return { valeurs: [buffer, midiFinal], ...messageDesRemplaces(remplaces) };
   },
  }),
  fiche({
    id: "point-ecoute-midi", nom: "Point d'écoute MIDI", nomEn: "MIDI Listening Point", univers: "Sorties", famille: "Écoute",
    resume: "Auditionne le MIDI sans interrompre la chaîne.",
    resumeEn: "Auditions the MIDI without interrupting the chain.",
    // L'ENTRÉE « SOUNDFONT » EST LA SECONDE (lot 3 des sons d'Attic dans le SoundFont, 2026-12-04) :
    // un graphe enregistré avant elle garde son câble MIDI au rang 0, et sans elle le rendu est celui
    // d'avant. Voir `presets-recus.ts`.
    entrees: [
      { nom: "MIDI", type: "midi", requis: false },
      { nom: "SoundFont", nomEn: "SoundFont", type: "soundfont", requis: false },
    ],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "MIDI", type: "midi" }],
    parametres: [
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2_SUIVI,
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
      // LA SALLE, décisions 2 et 4 de Fabien du 2026-12-03 : le fichier porte les envois (CC 91),
      // le nœud qui rend le son porte la salle. Voir `audio/reverbe-de-bus.ts`.
      { nom: "Réverbe", nomEn: "Reverb", type: "curseur", plage: [0, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Envoi de chaque canal vers la salle, au départ du fichier. Un contrôleur 91 du fichier le remplace sur son canal, à son instant. À 0 %, seuls les canaux qui reçoivent un contrôleur 91 sonnent dans la salle.",
        docEn: "Send of each channel to the room, from the start of the file. A controller 91 in the file replaces it on its channel, from its instant. At 0 %, only channels that receive a controller 91 sound in the room." },
      { nom: "Taille de la salle", nomEn: "Room size", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "Taille de la salle : les retards de son réseau, de 23 à 79 ms à 50 %, doublés à 100 %, réduits de moitié à 0 %. Sans effet quand aucun canal n'envoie rien.",
        docEn: "Size of the room: the delays of its network, 23 to 79 ms at 50 %, doubled at 100 %, halved at 0 %. No effect when no channel sends anything." },
      { nom: "Durée de la réverbe", nomEn: "Reverb time", type: "curseur", plage: [0.1, 10], pas: 0.1, defaut: 2, unite: "s",
        doc: "Temps que met la réverbe à perdre 60 dB dans le grave ; l'aigu s'éteint en 0,35 fois ce temps. Sans effet quand aucun canal n'envoie rien.",
        docEn: "Time the reverb takes to lose 60 dB in the low range; the high range dies away in 0.35 times this time. No effect when no channel sends anything." },
    ],
    async executer(ctx) {
      console.log("[attic] Point d'écoute MIDI : exécution démarrée");
      const midi = ctx.entree(0);
      if (!(midi instanceof File)) return { valeurs: [null, null], message: traduire("msg.aucun_midi") };
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const volume = ctx.paramNombre("Volume", 80);
      const { programme: instrument, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", -1));
      // LES PRESETS REÇUS S'AJOUTENT AU SOUNDFONT CHARGÉ, pour ce rendu seulement ; sans SoundFont
      // chargé, ils suffisent au mode « Automatique ».
      const { recus, sf2 } = soundFontDuRendu(ctx.entree(1));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" = mode === "SoundFont" || (mode === "Automatique" && sf2) ? "SoundFont" : "FM/Oscillateurs";
      console.log(`[attic] Point d'écoute MIDI : mode=${mode}, modeRendu=${modeRendu}, sf2Chargee=${!!sf2Chargee()}, presets reçus=${recus ? rangsDe(recus).length : 0}, instrument=${instrument}, banque=${banque}`);
      const salle: Salle = {
        reverbe: ctx.paramNombre("Réverbe", SALLE_PAR_DEFAUT.reverbe),
        taille: ctx.paramNombre("Taille de la salle", SALLE_PAR_DEFAUT.taille),
        duree: ctx.paramNombre("Durée de la réverbe", SALLE_PAR_DEFAUT.duree),
      };
      const remplaces: RangRemplace[] = [];
      const buffer = await rendreMidi(midi, modeRendu, volume, instrument, banque, salle, recus && sf2 ? sf2 : undefined, remplaces);
      const midiFinal = await appliquerInstrumentMidi(midi, ctx.paramNombre("Instrument", -1));
      console.log(`[attic] Point d'écoute MIDI : buffer rendu, durée=${buffer.duration}`);
      const messages = [
        ...(recus ? [messagePresetsRecus(recus, modeRendu !== "SoundFont")] : []),
        ...(remplaces.length > 0 ? [messageRangsRemplaces(remplaces)] : []),
      ];
      if (messages.length === 0) return { valeurs: [buffer, midiFinal] };
      return { valeurs: [buffer, midiFinal], message: messages.join(" · ") };
   },
  }),
] as FicheAudio[]).map(avecDoc);
