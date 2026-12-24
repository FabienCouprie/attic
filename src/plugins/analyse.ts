// plugins/analyse.ts — Nœuds d'analyse

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc, avecNomDicte } from "./notices";
import { classerGenre, detecterAccords, accordsVersTexte } from "../audio";
import { fichesMeyda } from "./analyse-meyda";
import { langueCourante, traduire } from "../i18n";
import { annoncerModele } from "./message-modele";
import { entreeAudio, sansEntree } from "./lire-entree";
import { fichierManquant } from "./fichier-attendu";
import { genererSvgGoniometre, mesurerStereo, pointsGoniometre, verdictStereo } from "../audio/stereo-correlation";
import { candidatsOctave, fiabiliteTempo, ramenerDansPlage } from "../audio/tempo-octave";
import { notesVersMusicXML } from "../audio/musicxml";
import { SIGNATURES } from "../audio/signatures";

/**
 * Les métriques que la gravure MusicXML écrit, c'est-à-dire toute la table.
 *
 * ELLE N'EN A PORTÉ QUE DIX-SEPT, et la raison était un défaut de la gravure et non une borne du
 * format : sa grille se comptait en noires et sa longueur de mesure s'ARRONDISSAIT, de sorte qu'une
 * mesure qui ne fait pas un nombre entier de noires déplaçait les barres sans que rien ne le dise.
 * La grille descend désormais au moins à l'unité du dénominateur, donc les trente tombent juste.
 */
const METRIQUES = [...SIGNATURES];
import { estSequence } from "../audio/sequence";
import { arbreDe, voixDe } from "../audio/voix";
import { decrireAnalyse, type AnalyseResultat } from "../audio/analyse";
import { mesurerAnalyse, type DemandeAnalyse, type MesuresAnalyse } from "../audio/analyse-mesures";
import { parUneFois } from "./hors-lot";
import { bornesOrdonnees, courbeDeTempo, sequenceDesTemps, type BornesSuivi } from "../audio/suivi-temps";
import { CADENCE } from "../audio/courbe";
import { decrireEmotion, demandeEmotion } from "../audio/emotion";
import { mesurerEmotion, type DemandeEmotion, type MesuresEmotion } from "../audio/emotion-mesures";

/**
 * L'analyse d'ensemble HORS DU FIL : le premier canal part COPIÉ, le tampon reçu appartenant au nœud
 * amont, et seul le rapport se rédige ici, `traduire` n'ayant pas sa place dans un worker. Sans
 * worker, en test, la même mesure tourne dans le fil.
 */
function mesurerHorsDuFil(audio: AudioBuffer, signal: AbortSignal | undefined, suivi?: BornesSuivi): Promise<MesuresAnalyse> {
  return parUneFois<DemandeAnalyse, MesuresAnalyse>(
    { mono: audio.getChannelData(0), sampleRate: audio.sampleRate, ...(suivi ? { suivi } : {}) },
    {
      signal,
      creerWorker: () => new Worker(new URL("../workers/analyse-worker.ts", import.meta.url), { type: "module" }),
      calcul: mesurerAnalyse,
    },
  );
}

async function analyserHorsDuFil(audio: AudioBuffer, signal: AbortSignal | undefined): Promise<AnalyseResultat> {
  return decrireAnalyse(await mesurerHorsDuFil(audio, signal));
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "analyse-audio", nom: "Analyse audio", univers: "Visualisation", famille: "Analyse",
    resume: "Analyse tempo, tonalité, type chanson/instrumental.",
    entrees: [{ nom: "Piste", nomEn: "Track", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "Analyse", nomEn: "Analysis", type: "texte" }],
    parametres: [],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(audio)) return audio;
      const resultat = await analyserHorsDuFil(audio, ctx.signal);
      return { valeurs: [audio, resultat.description] };
   }, nomEn: "Audio Analysis", resumeEn: "Analyse tempo, key, song/instrumental type.",
 }),
  fiche({
    id: "musicxml", nomDicte: "partition en fichier", nomDicteEn: "music x m l", nom: "MusicXML", nomEn: "MusicXML", univers: "Visualisation", famille: "Analyse",
    resume: "Convertit un MIDI en partition MusicXML, le format que lisent MuseScore, Finale et Sibelius.",
    resumeEn: "Converts MIDI into a MusicXML score, the format MuseScore, Finale and Sibelius read.",
    // UNE SECONDE ENTRÉE, APRÈS LA PREMIÈRE ET NON À SA PLACE : les arêtes enregistrées visent le
    // port zéro, qui reste le MIDI. Elle existe parce que ce format est le SEUL des trois que le
    // composant sait écrire à savoir porter un quart de ton, son champ d'altération acceptant les
    // fractions de demi-ton ; un fichier MIDI, lui, arrondit avant même d'arriver ici.
    // UNE TROISIÈME ENTRÉE, ENCORE APRÈS LES AUTRES. L'arbre rythmique porte ce qu'une suite de
    // durées ne dit pas : qu'un tiers de temps est un triolet et non un arrondi. Sans lui, la
    // gravure ramène tout sur une grille binaire et écrit trois durées approchées là où la pièce
    // en a trois exactes. Avec lui, elle écrit un triolet.
    entrees: [
      { nom: "MIDI", type: "midi", requis: false },
      { nom: "Séquence", nomEn: "Sequence", type: "sequence", requis: false },
      { nom: "Arbre", nomEn: "Tree", type: "texte", requis: false },
    ],
    sorties: [{ nom: "MusicXML", nomEn: "MusicXML", type: "texte" }, { nom: "Fichier", nomEn: "File", type: "fichier" }],
    parametres: [
      { nom: "Titre", nomEn: "Title", type: "texte", defaut: "Attic", defautEn: "Attic",
        doc: "Titre inscrit dans la partition.", docEn: "Title written into the score." },
      { nom: "Tempo", nomEn: "Tempo", type: "nombre", plage: [20, 300], pas: 1, defaut: 120, unite: "BPM",
        doc: "Tempo servant à convertir les secondes en valeurs de note, quand l'entrée n'en porte pas : le tempo d'une séquence ou d'un fichier MIDI l'emporte. Un tempo faux ne change pas les hauteurs, mais donne des durées fausses.",
        docEn: "Tempo used to turn seconds into note values, when the input carries none: the tempo of a sequence or of a MIDI file prevails. A wrong tempo does not change the pitches, but gives wrong durations." },
      { nom: "Métrique", nomEn: "Time signature", type: "choix",
        options: [...METRIQUES], optionsEn: [...METRIQUES],
        optionIds: [...METRIQUES], defaut: "4/4", defautEn: "4/4",
        doc: "Métrique de la partition. Elle décide du découpage en mesures. Une métrique dont l'unité est plus courte que la valeur demandée dans « Quantification » affine la grille d'écriture d'autant, une mesure devant tomber sur un nombre entier d'unités.",
        docEn: "Time signature of the score. It decides how bars are cut. A time signature whose unit is shorter than the value asked for in « Quantization » refines the writing grid accordingly, a bar having to fall on a whole number of units." },
      { nom: "Quantification", nomEn: "Quantization", type: "choix",
        options: ["Double-croche", "Croche", "Noire"], optionsEn: ["Sixteenth", "Eighth", "Quarter"],
        optionIds: ["16", "8", "4"], defaut: "Double-croche", defautEn: "Sixteenth",
        doc: "Plus petite valeur écrite. Une note jouée entre deux cases est ramenée sur la grille : c'est ce qui rend la partition lisible, et ce qui lui fait perdre le détail de l'interprétation. Sans effet sous une « Métrique » en seizièmes, de 5/16 à 15/16 : la grille y descend déjà à la double croche, la valeur la plus fine offerte ici.",
        docEn: "Smallest value written. A note played between two slots is snapped to the grid: that is what makes the score readable, and what loses the detail of the performance. No effect under a « Time signature » in sixteenths, from 5/16 to 15/16: the grid there already goes down to the sixteenth, the finest value offered here." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      const recue = ctx.entree(1);
      // L'ARBRE PORTÉ PAR LA SÉQUENCE SERT QUAND LE PORT N'EST PAS BRANCHÉ. Un arbre tiré sur son
      // propre câble reste prioritaire, puisqu'on l'a branché exprès ; mais une séquence qui porte
      // déjà son écriture n'a plus besoin d'un second câble, et les deux ne peuvent plus se
      // désaccorder en chemin. Celui qui vient de la séquence n'est retenu que s'il décrit encore
      // ses notes, ce dont `arbreDe` répond.
      const porte = estSequence(recue) ? arbreDe(recue) : null;
      const arbreEntree = ctx.entree(2);

      // PLUSIEURS VOIX FONT PLUSIEURS PORTÉES, et il y faut l'écriture de chacune. Une voix sans
      // arbre n'a pas de mesures à graver ; le chemin polyphonique demande donc que toutes soient
      // écrites, et à défaut la gravure reprend le chemin ordinaire, ce que le message dit.
      const lesVoix = estSequence(recue) ? voixDe(recue) : [];
      if (typeof arbreEntree !== "string" && lesVoix.length > 1 && lesVoix.every((v) => v.arbre)) {
        const { lireArbre } = await import("../audio/arbre-rythmique");
        const { voixVersMusicXML } = await import("../audio/musicxml-arbre");
        const parties = lesVoix.map((v, i) => ({
          mesures: lireArbre(v.arbre as string),
          hauteurs: v.notes.map((n) => n.note),
          nom: v.nom ?? `${langueCourante() === "en" ? "Voice" : "Voix"} ${i + 1}`,
        }));
        const xmlVoix = voixVersMusicXML(parties, {
          titre: ctx.paramTexte("Titre", "Attic"),
          tempo: (estSequence(recue) ? recue.tempo : undefined) ?? ctx.paramNombre("Tempo", 120),
        });
        const nomV = `${(ctx.paramTexte("Titre", "Attic") || "attic").replace(/[^\w-]+/g, "-")}.musicxml`;
        return {
          valeurs: [xmlVoix, new File([xmlVoix], nomV, { type: "application/vnd.recordare.musicxml+xml" })],
          message: `${lesVoix.length} ${langueCourante() === "en" ? "staves" : "portées"} · `
            + `${[...xmlVoix.matchAll(/<note>/g)].length} notes · `
            + `${[...xmlVoix.matchAll(/<tuplet type="start"/g)].length} n-olets`,
        };
      }

      const arbreTexte = typeof arbreEntree === "string" && arbreEntree.trim().length > 0
        ? arbreEntree
        : porte?.arbre;
      // L'ARBRE PASSE AVANT TOUT LE RESTE : lui seul sait qu'un tiers de temps est un triolet, et
      // c'est la seule information que ni un fichier MIDI ni une suite de durées ne peuvent rendre.
      if (typeof arbreTexte === "string" && arbreTexte.trim().length > 0) {
        const { lireArbre } = await import("../audio/arbre-rythmique");
        const { arbreVersMusicXML } = await import("../audio/musicxml-arbre");
        let mesures;
        try {
          mesures = lireArbre(arbreTexte);
        } catch (err: any) {
          return { valeurs: [null, null], erreur: true, message: String(err?.message ?? err) };
        }
        if (mesures.length === 0) return { valeurs: [null, null], erreur: true, message: traduire("msg.aucune_note_fournie") };
        const hauteurs = estSequence(recue) ? recue.notes.map((n) => n.note) : [60];
        const xmlArbre = arbreVersMusicXML(mesures, hauteurs, {
          titre: ctx.paramTexte("Titre", "Attic"),
          tempo: (estSequence(recue) ? recue.tempo : undefined) ?? ctx.paramNombre("Tempo", 120),
        });
        const nomA = `${(ctx.paramTexte("Titre", "Attic") || "attic").replace(/[^\w-]+/g, "-")}.musicxml`;
        const nolets = [...xmlArbre.matchAll(/<tuplet type="start"/g)].length;
        const en = langueCourante() === "en";
        const dOu = arbreTexte === porte?.arbre
          ? (en ? "tree carried by the sequence" : "arbre porté par la séquence")
          : (en ? "tree input" : "entrée Arbre");
        return {
          valeurs: [xmlArbre, new File([xmlArbre], nomA, { type: "application/vnd.recordare.musicxml+xml" })],
          message: `${mesures.length} mesures · ${[...xmlArbre.matchAll(/<note>/g)].length} notes · ${nolets} n-olets · ${dOu}`,
        };
      }
      // LA SÉQUENCE PASSE D'ABORD, quand elle est branchée : elle porte les cents que l'autre
      // entrée a déjà perdus, et les reprendre depuis le MIDI reviendrait à les jeter deux fois.
      // LE TEMPO QUE PORTE L'ENTRÉE L'EMPORTE SUR LE RÉGLAGE, qui ne sert qu'à défaut : une séquence à 90 se
      // quantifiait à 120, et ses noires se lisaient en valeurs fausses. Le chemin à plusieurs portées le
      // faisait déjà. Décision de Fabien du 2026-11-22, « The input's tempo », revue des notations en texte.
      const tempoReglage = ctx.paramNombre("Tempo", 120);
      let notes: { note: number; debut: number; fin: number; velocite: number }[];
      let tempo = tempoReglage;
      if (estSequence(recue)) {
        notes = recue.notes;
        tempo = recue.tempo ?? tempoReglage;
      } else if (fichier instanceof File) {
        const { lireMidiEnSequence } = await import("../audio/midi-lecture-sequence");
        const lu = await lireMidiEnSequence(fichier, -1, tempoReglage);
        notes = lu.sequence?.notes ?? [];
        tempo = lu.tempo;
      } else {
        return { valeurs: [null, null], erreur: true, message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      }
      if (notes.length === 0) {
        return { valeurs: [null, null], erreur: true, message: traduire(estSequence(recue) ? "msg.aucune_note_fournie" : "msg.aucune_note") };
      }
      const [num, den] = ctx.paramTexte("Métrique", "4/4").split("/").map((v: string) => parseInt(v, 10));
      const xml = notesVersMusicXML(
        notes.map((n: any) => ({ note: n.note, debut: n.debut, fin: n.fin, velocite: n.velocite })),
        {
          titre: ctx.paramTexte("Titre", "Attic"),
          tempo,
          metrique: [num || 4, den || 4],
          quantification: parseInt(ctx.paramTexte("Quantification", "16"), 10) || 16,
        },
      );
      const nom = `${(ctx.paramTexte("Titre", "Attic") || "attic").replace(/[^\w-]+/g, "-")}.musicxml`;
      const sortie = new File([xml], nom, { type: "application/vnd.recordare.musicxml+xml" });
      const mesures = (xml.match(/<measure /g) ?? []).length;
      // La clé choisie sur le registre se dit : une portée en clé de fa ne se devine pas au message.
      const cle = traduire(xml.includes("<sign>F</sign>") ? "msg.musicxml.cle.fa" : "msg.musicxml.cle.sol");
      return { valeurs: [xml, sortie], message: `${traduire("msg.musicxml.resultat", notes.length, mesures)} · ${cle}` };
    },
  }),
  fiche({
    id: "detecteur-tempo", nom: "Détecteur de tempo", nomEn: "Tempo Detector", univers: "Visualisation", famille: "Analyse",
    resume: "Estime le tempo d'un audio et le rend comme valeur réutilisable.",
    resumeEn: "Estimates an audio track's tempo and outputs it as a reusable value.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "Tempo", nomEn: "Tempo", type: "controle", sousType: "tempo" },
      { nom: "Rapport", nomEn: "Report", type: "texte" },
      // DEUX SORTIES AJOUTÉES EN FIN DE LISTE, et non entre les autres : les arêtes enregistrées
      // visent les ports par leur rang, et « Tempo » comme « Rapport » gardent le leur.
      { nom: "Temps", nomEn: "Beats", type: "sequence" },
      { nom: "Courbe de tempo", nomEn: "Tempo curve", type: "courbe" },
    ],
    parametres: [
      { nom: "Correction d'octave", nomEn: "Octave correction", type: "choix",
        options: ["Ramener dans la plage", "Aucune"],
        optionsEn: ["Fold into range", "None"],
        optionIds: ["plage", "aucune"],
        defaut: "Ramener dans la plage", defautEn: "Fold into range",
        doc: "Une détection de tempo ne distingue pas 70 BPM d'un 140 BPM compté un temps sur deux : les deux expliquent le signal, et aucune règle ne tranche à tous les coups. Mesuré sur des motifs de boîte à rythmes, la détection brute divise volontiers par deux : 100 ressort à 50, 140 à 70, mais un vrai 75 ressort bien à 75. Replier dans 80 : 160 redresse les deux premiers et double le troisième. Le repli est donc actif par défaut, parce que c'est le cas le plus fréquent quand on veut alimenter un paramètre Tempo, mais rien n'est caché : le rapport donne toujours la valeur brute et les lectures également plausibles. Mettez « Aucune » pour un morceau que vous savez lent.",
        docEn: "Tempo detection cannot tell 70 BPM from a 140 BPM counted every other beat: both explain the signal, and NO rule settles it every time. Measured on drum-machine patterns, raw detection readily halves: 100 comes out as 50, 140 as 70, but a genuine 75 does come out as 75. Folding into 80-160 fixes the first two and doubles the third. Folding is therefore on by default, because that is the common case when feeding a Tempo parameter, but nothing is hidden: the report always gives the raw value and the equally plausible readings. Settings: « None » for a track you know to be slow." },
      { nom: "Plage basse", nomEn: "Range low", type: "nombre", plage: [40, 140], pas: 1, defaut: 80,
        doc: "Borne basse de la plage de repli, et tempo le plus lent que le suivi des temps admet. Sur « Tempo », sans effet quand « Correction d'octave » vaut « Aucune » ; sur « Temps » et « Courbe de tempo », toujours lue.", docEn: "Lower bound of the folding range, and slowest tempo the beat tracking allows. On « Tempo », no effect when « Octave correction » is « None »; on « Beats » and « Tempo curve », always read." },
      { nom: "Plage haute", nomEn: "Range high", type: "nombre", plage: [80, 240], pas: 1, defaut: 160,
        doc: "Borne haute de la plage de repli, et tempo le plus rapide que le suivi des temps admet. Pour le repli, la plage doit couvrir au moins une octave (le double de la borne basse) : plus étroite, aucun tempo n'a toujours un double ou une moitié dedans, et le repli est abandonné. Sur « Tempo », sans effet quand « Correction d'octave » vaut « Aucune » ; sur « Temps » et « Courbe de tempo », toujours lue. Le suivi prend les deux bornes dans l'ordre croissant, quel que soit l'ordre où elles sont réglées.", docEn: "Upper bound of the folding range, and fastest tempo the beat tracking allows. For folding, the range must span at least an octave (twice the lower bound): narrower, no tempo is sure to have its double or half inside, and folding is dropped. On « Tempo », no effect when « Octave correction » is « None »; on « Beats » and « Tempo curve », always read. The tracking takes the two bounds in increasing order, whatever order they are set in." },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 5 });
      if (sansEntree(audio)) return audio;
      const correction = ctx.paramTexte("Correction d'octave", "plage");
      const bas = ctx.paramNombre("Plage basse", 80), haut = ctx.paramNombre("Plage haute", 160);
      const bornes = bornesOrdonnees(bas, haut);
      const mesures = await mesurerHorsDuFil(audio, ctx.signal, bornes);
      const brut = decrireAnalyse(mesures);
      const bpm = correction === "aucune" ? Math.round(brut.tempo) : ramenerDansPlage(brut.tempo, bas, haut);
      const fiabilite = traduire(`msg.tempo.${fiabiliteTempo(brut.tempoConfiance, brut.tempo)}`);
      const autres = candidatsOctave(bpm).filter((v) => v !== bpm);
      const rapport = [
        `${bpm} BPM — ${fiabilite}`,
        `${traduire("msg.tempo.brut")} ${Math.round(brut.tempo)} BPM`,
        `${traduire("msg.tempo.autres")} ${autres.join(", ")} BPM`,
      ].join("\n");
      // LES TEMPS SUIVIS NE TOUCHENT NI À « TEMPO » NI AU MESSAGE : un graphe enregistré qui lit le
      // tempo reçoit la même valeur qu'avant, et l'empreinte du composant reste la même.
      const temps = mesures.suivi ?? [];
      return {
        valeurs: [
          audio, bpm, rapport,
          temps.length > 0 ? sequenceDesTemps(temps, audio.duration) : null,
          courbeDeTempo(temps, audio.duration, bornes, CADENCE),
        ],
        message: `${bpm} BPM · ${fiabilite}`,
      };
    },
  }),
  fiche({
    id: "goniometre", nomDicte: "image de la stéréo", nom: "Goniomètre", nomEn: "Goniometer", univers: "Visualisation", famille: "Analyse",
    resume: "Mesure la largeur stéréo, la corrélation de phase et ce que le mix perdrait en mono.",
    resumeEn: "Measures stereo width, phase correlation and what the mix would lose in mono.",
    entrees: [{ nom: "Audio", type: "audio", sousType: "stereo" }],
    sorties: [
      { nom: "Audio", type: "audio", sousType: "stereo" },
      { nom: "Goniomètre", nomEn: "Goniometer", type: "image" },
      { nom: "Mesures", nomEn: "Measurements", type: "texte" },
    ],
    parametres: [
      { nom: "Points", nomEn: "Points", type: "nombre", plage: [200, 20000], pas: 100, defaut: 3000,
        doc: "Nombre de points dessinés dans la figure. Plus il y en a, plus le nuage est dense, et plus le SVG est lourd.",
        docEn: "Number of points drawn in the figure. More points means a denser cloud, and a heavier SVG." },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 3 });
      if (sansEntree(audio)) return audio;
      const gauche = audio.getChannelData(0);
      // Un fichier mono n'a qu'un canal : c'est alors le même des deux côtés, et la
      // mesure dira « mono » — ce qui est la vérité, et non une erreur.
      const droite = audio.numberOfChannels > 1 ? audio.getChannelData(1) : gauche;
      const mesure = mesurerStereo(gauche, droite);
      const points = pointsGoniometre(gauche, droite, ctx.paramNombre("Points", 3000));
      const svg = new File([genererSvgGoniometre(mesure, points)], "goniometre.svg", { type: "image/svg+xml" });
      const verdict = traduire(`msg.stereo.${verdictStereo(mesure.correlation)}`);
      const rapport = [
        `${traduire("msg.stereo.correlation")} ${mesure.correlation.toFixed(3)} — ${verdict}`,
        `L ${mesure.rmsGauche.toFixed(1)} dB · R ${mesure.rmsDroite.toFixed(1)} dB · mono ${mesure.rmsMono.toFixed(1)} dB`,
        `${traduire("msg.stereo.perteMono")} ${mesure.perteMono.toFixed(1)} dB`,
      ].join("\n");
      return {
        valeurs: [audio, svg, rapport],
        message: `r = ${mesure.correlation.toFixed(2)} · ${verdict}`,
      };
    },
  }),
  fiche({
    id: "analyse-emotionnelle", nom: "Analyse émotionnelle", nomEn: "Emotional Analysis", univers: "Visualisation", famille: "Analyse",
    resume: "Associe une émotion à un morceau à partir de sa musique seule (tempo, mode, énergie, timbre), aucun texte ni parole analysés.",
    resumeEn: "Associates an emotion with a track from its music alone (tempo, mode, energy, timbre), no text or lyrics analyzed.",
    notice: "Estimation heuristique combinant le tempo, le mode majeur/mineur, l'intensité sonore et la brillance spectrale en un score valence/arousal (modèle circomplex de Russell), reprojeté ensuite sur une émotion nommée. Purement acoustique : ne lit ni paroles ni métadonnées.",
    noticeEn: "Heuristic estimate combining tempo, major/minor mode, loudness and spectral brightness into a valence/arousal score (Russell's circumplex model), then mapped to a named emotion. Purely acoustic: does not read lyrics or metadata.",
    entrees: [{ nom: "Piste", nomEn: "Track", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "Analyse", nomEn: "Analysis", type: "texte" }],
    parametres: [],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(audio)) return audio;
      // HORS DU FIL, comme l'analyse d'ensemble : les canaux partent copiés, le worker les mélange, et
      // seuls la combinaison et le rapport se font ici. Sans worker, en test, la même mesure.
      const resultat = decrireEmotion(await parUneFois<DemandeEmotion, MesuresEmotion>(demandeEmotion(audio), {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/emotion-worker.ts", import.meta.url), { type: "module" }),
        calcul: mesurerEmotion,
      }));
      return { valeurs: [audio, resultat.description], message: traduire("emotion.verdict", resultat.emotion, Math.round(resultat.confiance * 100)) };
   },
 }),
  fiche({
    id: "lecteur-analyse", nom: "Lecteur d'analyse", univers: "Visualisation", famille: "Analyse",
    resume: "Affiche le résultat d'une analyse et permet l'écoute.",
    entrees: [{ nom: "Audio", type: "audio" }, { nom: "Analyse", nomEn: "Analysis", type: "texte" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [],
    async executer(ctx) {
      const audioIn = ctx.entree(0);
      const texte = ctx.entree(1);
      if (typeof texte !== "string") return { valeurs: [null], message: traduire("msg.branchez_la_sortie_analyse") };
      return { valeurs: [audioIn instanceof AudioBuffer ? audioIn : null], message: texte };
   }, nomEn: "Analysis Player", resumeEn: "Displays an analysis result and allows listening.",
 }),
  fiche({
    id: "classificateur-genre", nomDicteEn: "genre detector", nom: "Classificateur de genre", univers: "Visualisation", famille: "Analyse",
    resume: "Identifie le genre musical d'un morceau via IA ou heuristiques.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }, { nom: "Genres", type: "texte" }],
    parametres: [
      { nom: "Mode", type: "choix", options: ["IA (ONNX)","Heuristique"], optionsEn: ["AI (ONNX)", "Heuristic"], optionIds: ["ai", "heuristic"], defaut: "IA (ONNX)", defautEn: "AI (ONNX)", nomEn: "Mode" },
      { nom: "Durée", plage: [5,120], defaut: 30, unite: "s", nomEn: "Duration" },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(audio)) return audio;
      const duree = ctx.paramNombre("Durée", 30);
      const mode = ctx.paramTexte("Mode", "ai");
      let buf: ArrayBuffer | undefined;
      if (mode === "ai") {
        // UN MODÈLE NOMMÉ QUE LE NŒUD NE PORTE PLUS échoue et se nomme, au lieu du modèle intégré (V4).
        const manque = fichierManquant(ctx, "modele", { sorties: 2, cle: "msg.modele_introuvable", cleSansChemin: "msg.modele_introuvable_sans_chemin" });
        if (manque) return manque;
        // Un modèle personnel remplace l'intégré, et l'heuristique n'en a pas : rien ne manque alors.
        await annoncerModele(ctx, "classificateur-genre", traduire("progress.extraction_des_caract_ristiques"), ctx.noeud.data.modeleFichier ? ["genre"] : []);
        if (ctx.noeud.data.modeleFichier) {
          buf = await (ctx.noeud.data.modeleFichier as File).arrayBuffer();
        } else if (typeof window !== "undefined" && window.api?.lireBinaire) {
          const rep = await window.api.lireBinaire("oonx/model_genre.onnx");
          if (rep?.donnees) {
            const b = rep.donnees as Buffer;
            buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
          }
        }
      }
      ctx.onProgress(traduire("progress.classification"));
      const genres = await classerGenre(audio, duree, buf, mode === "ai");
      if (!genres.length) return { valeurs: [audio, null], message: traduire("msg.classification_non_disponible") };
      const descr = genres[0].description || genres.map((g: any) => `${g.genre} (${Math.round(g.confiance*100)}%)`).join(" · ");
      const source = genres[0].description?.includes("modèle ONNX") ? "ONNX" : traduire("msg.classification.heuristique");
      return { valeurs: [audio, descr], message: traduire("msg.var_0_var_1_var_2", genres[0].genre, Math.round(genres[0].confiance*100), source) };
   }, nomEn: "Genre Classifier", resumeEn: "Identifies the musical genre of a song via AI or heuristics.",
 }),
  // Les quatre descripteurs Meyda, à leur place de toujours : `plugins/analyse-meyda.ts`.
  ...fichesMeyda,
  fiche({
    id: "detecteur-accords", nom: "Détecteur d'accords", nomEn: "Chord Detector", univers: "Visualisation", famille: "Analyse",
    resume: "Détecte la progression d'accords dans le signal audio.",
    resumeEn: "Detects the chord progression in the audio signal.",
    entrees: [{ nom: "Audio", type: "audio" }],
    // LA PROGRESSION SORT PAR UN PORT, ET NON PLUS SEULEMENT PAR LE MESSAGE. Ce composant était le
    // SEUL détecteur de sa famille dont la trouvaille ne pouvait pas quitter le nœud : l'analyse
    // audio, l'analyse émotionnelle, le classeur de genre, le détecteur de tempo et le goniomètre
    // rendent tous la leur. Elle était calculée, écrite dans le message, et perdue là.
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "Accords", nomEn: "Chords", type: "texte" },
    ],
    parametres: [
      { nom: "Fenêtre d'analyse", nomEn: "Analysis window", plage: [0.1, 5], pas: 0.1, defaut: 0.5, unite: "s",
        doc: "Durée de chaque fenêtre d'analyse. Plus courte = plus précis temporellement mais moins stable ; plus longue = plus stable mais moins détaillé.",
        docEn: "Duration of each analysis window. Shorter = more time-precise but less stable; longer = more stable but less detailed." },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(audio)) return audio;
      const langue = langueCourante();
      const fenetre = ctx.paramNombre("Fenêtre d'analyse", 0.5);
      ctx.onProgress(traduire("progress.analyse_harmonique"));
      const accords = detecterAccords(audio, fenetre, (p) => ctx.onProgress(traduire("progress.analyse_var_0", p)));
      const texte = accordsVersTexte(accords, langue);
      // AUCUN ACCORD N'EST UNE RÉPONSE, non une panne : la sortie porte alors la phrase que
      // `accordsVersTexte` rend pour ce cas, de sorte qu'un composant branché en aval reçoive
      // quelque chose de lisible plutôt que rien.
      if (accords.length === 0) return { valeurs: [audio, texte], message: texte };
      const fr = langue === "fr";
      const resume = `${accords.length} ${fr ? "accords" : "chords"} · ${accords.map((a: any) => a.nomEn.split(" ").pop()).filter((v: string, i: number, arr: string[]) => arr.indexOf(v) === i).slice(0, 5).join(" → ")}`;
      // LE MESSAGE GARDE LE RÉSUMÉ, ET LUI SEUL. Il portait la liste entière, une ligne par accord
      // avec sa durée et sa confiance ; c'est ce que la sortie rend maintenant, et un message long
      // de cinquante lignes n'est pas un message.
      return { valeurs: [audio, texte], message: resume };
   },
 }),
  // LES QUATRE DESCRIPTEURS MEYDA SE DISENT AUTREMENT : « Meyda » est une marque, et « centroïde »,
  // « zcr » et « rolloff » manquent au lexique du moteur vocal. Ils naissent d'une fabrique, d'où
  // cette table plutôt qu'un champ sur chacun. Voir `core/types.ts`.
] as FicheAudio[]).map(avecDoc).map(avecNomDicte({
  "centroide-spectral": "centre du spectre",
  "rms-meyda": "niveau efficace",
  "zcr-meyda": "passages par zéro",
  "rolloff-spectral-meyda": "limite du spectre",
}, {
  // En anglais aussi : le modèle anglais n'a ni « meyda », ni « centroid », ni « zcr », ni
  // « rolloff ». Relevé le 2026-11-28, noms choisis par Fabien.
  "centroide-spectral": "spectrum center",
  "rms-meyda": "rms level",
  "zcr-meyda": "zero crossings",
  "rolloff-spectral-meyda": "spectral roll off",
}));
