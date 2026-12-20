// plugins/generateurs.ts — Harmonie et melodie.
//
// Les fiches sont rangees par nature de ce qu'elles engendrent, et non par famille : elles
// declarent presque toutes la meme, ce qui ne decoupe rien.


import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { genererMelodieAleatoire, genererAccords, analyserMidi, rendreAvecSF2Async, mixerCoucheAsync, notesVersFichierMidi, rendreSequence, appliquerInstrumentMidi, GAMMES_ACCORDS, GAMMES_MELODIE_FR, GAMMES_MELODIE_EN, GAMMES_MELODIE_IDS } from "../audio";
import { parseMidi } from "../audio/lire-midi";
import { sf2Chargee, normaliserModeSynthèse, PARAMETRE_SYNTHESE, PARAMETRE_INSTRUMENT_SF2, decoderInstrumentSF2 } from "./soundfontGlobal";
import { avecDoc } from "./notices";
import { hasardDuNoeud } from "../core";
import { SIGNATURES } from "../audio/signatures";

/**
 * Convertit une note texte (ex. C4, c#5, Bb3, A4, C4\n) en fréquence.
 * Accepte les altérations #/♯ et b/♭, ignore la casse et les espaces blancs.
 * Retourne null si la note est invalide.
 */
import { GENRES_ACCORDS, GAMMES_ACCORDS_IDS } from "./generateurs-aides";
import { LIBELLES_HERITES_GAMMES } from "../audio/gammes";
import { PARAMETRE_CLE } from "../audio/cles";
import { frequenceDeTravail } from "../audio/frequence-de-travail";
import { renduCooperatif } from "./rendu-cooperatif";
import { enPart, SouffleDeRendu } from "../audio/souffle-de-rendu";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "generateur-accords", nom: "Générateur d'accords", nomEn: "Chord Generator", univers: "Entrées", famille: "Génération",
    resume: "Génère une progression d'accords.",
    resumeEn: "Generates a chord progression.",
    noticeEn: "Produces a sequence of chords based on the key, scale and genre. Each chord is voiced across 3 octaves with arpeggiation.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { ...PARAMETRE_CLE },
      // LES LIBELLÉS VIENNENT DE LA TABLE, comme les identifiants. Ils étaient écrits à la main et
      // en comptaient neuf quand la table en portait onze : le blues et la chromatique existaient
      // dans le moteur et ne se choisissaient nulle part. Relevé par le contrat de réglages.
      // LES LIBELLÉS ANGLAIS RESTENT CEUX D'ORIGINE, et ne viennent pas de la table : un projet
      // enregistré avant garde le libellé dans son fichier, et `valeurCanoniqueChoix` le retrouve
      // par comparaison exacte. Remplacer « minor » par le « Natural minor » de la table rendait
      // illisible tout projet qui avait choisi cette gamme. Un test de rétrocompatibilité le tient.
      { nom: "Gamme", nomEn: "Scale", type: "choix",
        // LES LIBELLÉS ANGLAIS VIENNENT DE LA TABLE EUX AUSSI : onze étaient écrits en clair face à
        // une liste française qui en dérivait, et les gammes ajoutées y seraient restées invisibles.
        options: GAMMES_ACCORDS.map((g) => g.fr),
        optionsEn: GAMMES_ACCORDS.map((g) => g.en),
        optionIds: GAMMES_ACCORDS_IDS, defaut: "Majeur", defautEn: "Major",
        optionsHeritees: LIBELLES_HERITES_GAMMES,
        doc: "Gamme employée pour construire les accords. Les sept modes, les trois mineures, les deux pentatoniques, le vocabulaire du jazz avec le blues, l'altérée, les deux dominantes et la bebop, les symétriques avec la gamme par tons, les deux diminuées et l'augmentée, les gammes à seconde augmentée et les deux pentatoniques japonaises, et la chromatique. La bebop dominante y bâtit les accords du mixolydien : sa septième majeure est une note de passage, qu'aucun accord ne prend. Chaque accord se bâtit un degré sur deux dans la gamme : sa fondamentale, le troisième degré au-dessus et le cinquième. Sur une gamme qui n'a pas sept degrés, ce ne sont pas toujours des triades usuelles : do, mi, la sur la pentatonique majeure, do, ré, mi sur la chromatique.",
        docEn: "Scale used to build the chords. The seven modes, the three minors, the two pentatonics, the jazz vocabulary with blues, altered, the two dominants and bebop, the symmetric ones with whole tone, the two diminished and augmented, the augmented-second scales and the two Japanese pentatonics, and chromatic. The bebop dominant builds the mixolydian's chords here: its major seventh is a passing note, which no chord takes. Each chord is built one degree out of two within the scale: its root, the third degree above and the fifth. On a scale without seven degrees, these are not always the usual triads: C, E, A on the major pentatonic, C, D, E on the chromatic." },
      { nom: "Genre", nomEn: "Genre", type: "choix", options: GENRES_ACCORDS.fr, optionsEn: GENRES_ACCORDS.en, optionIds: GENRES_ACCORDS.ids, defaut: "pop",
        doc: "Style déterminant la progression d'accords. « Personnalisé » ouvre la saisie d'une progression ci-dessous.",
        docEn: "Style determines the chord progression. Settings: « Custom » to enter your own progression below.", defautEn: "pop" },
      { nom: "Progression", nomEn: "Progression", type: "texte", defaut: "I-IV-V-I",
        doc: "Progression personnalisée en chiffres romains. I=tonique, IV=sous-dominante, V=dominante. Ex : I-IV-V-I, ii-V7-I, I-V-vi-IV. Utilisée seulement si « Genre » vaut « personnalisé ». Chaque chiffre désigne un degré, et la gamme donne la qualité de son accord ; un 7 ajoute la septième de la gamme. Un chiffre altéré (bVII, #IV) sort de la gamme et n'est pas joué, comme un chiffre non lu ; le message les nomme.",
        docEn: "Custom progression in Roman numerals. I=tonic, IV=subdominant, V=dominant. Ex: I-IV-V-I, ii-V7-I, I-V-vi-IV. Used only when « Genre » is « Custom ». Each numeral designates a degree, and the scale gives the quality of its chord; a 7 adds the scale's seventh. An altered numeral (bVII, #IV) lies outside the scale and is not played, like an unread numeral; the message names them.", defautEn: "I-IV-V-I" },
      { nom: "Tempo", nomEn: "Tempo", plage: [40,240], defaut: 120, unite: "BPM" },
      { nom: "Durée par accord", nomEn: "Chord duration", plage: [1,8], pas: 1, defaut: 2, unite: "temps", uniteEn: "beats", docEn: "Duration per chord in beats." },
      { nom: "Nombre d'accords", nomEn: "Chord count", plage: [2,32], pas: 1, defaut: 8, docEn: "Total number of chords." },
      { nom: "Extension", nomEn: "Extension", type: "choix", options: ["Aucune","7e","6e"], optionsEn: ["None","7th","6th"], optionIds: ["aucune","septieme","sixte"], defaut: "Aucune", defautEn: "None",
        doc: "Ajoute une 7e ou une 6e diatonique (selon la gamme choisie) à chaque accord.", docEn: "Adds a diatonic 7th or 6th (per the chosen scale) to each chord." },
      { nom: "Volume", nomEn: "Volume", plage: [0,100], defaut: 80, unite: "%" },
    ],
    async executer(ctx) {
      const cle = ctx.paramTexte("Clé","C"), gamme = ctx.paramTexte("Gamme","majeur");
      const genre = ctx.paramTexte("Genre","pop"), prog = ctx.paramTexte("Progression","I-IV-V-I");
      const tempo = ctx.paramNombre("Tempo",120), dAcc = ctx.paramNombre("Durée par accord",2);
      const nb = ctx.paramNombre("Nombre d'accords",8), vol = ctx.paramNombre("Volume",80);
      const extension = ctx.paramTexte("Extension", "aucune") as "aucune" | "septieme" | "sixte";
      // En anglais, la description dit la gamme et le genre par les libellés du menu ; en français,
      // par leurs identifiants, comme elle l'a toujours fait.
      const anglais = langueCourante() === "en";
      const libelles = {
        gamme: anglais ? (GAMMES_ACCORDS.find((g) => g.id === gamme)?.en ?? gamme) : gamme,
        genre: anglais ? (GENRES_ACCORDS.en[GENRES_ACCORDS.ids.indexOf(genre)] ?? genre) : genre,
      };
      const { midiBytes, description } = genererAccords(cle, gamme, genre, prog, tempo, dAcc, nb, extension, libelles);
      const sf2 = sf2Chargee();
      if (sf2) {
        const { notes, canauxInstrument } = analyserMidi(parseMidi(midiBytes));
        const sr = frequenceDeTravail(), dTot = notes.reduce((m:number,n:any)=>Math.max(m,n.fin),0)+1;
        // Le mélange s'allonge si la queue des enveloppes passe la seconde réservée : `mixerCoucheAsync`.
        let master = new AudioBuffer({numberOfChannels:2,length:Math.ceil(dTot*sr),sampleRate:sr});
        const cooperatif = renduCooperatif(ctx), souffle = new SouffleDeRendu(cooperatif);
        for (const canal of [0,1]) {
          const nc = notes.filter((n:any)=>n.canal===canal);
          if (!nc.length) continue;
          const avant = notes.filter((n) => n.canal < canal).length;
          const instCanal = canauxInstrument.get(canal)??{programme:0,banque:0};
          const idx = instCanal.programme < sf2.instruments.length ? instCanal.programme : undefined;
          const an = nc.map((n:any)=>({note:n.note,velocite:n.velocite,debut:n.debut,fin:n.fin}));
          const couche = await rendreAvecSF2Async(sf2, an, vol, idx ?? 0, instCanal.banque, [], enPart(cooperatif, avant, nc.length, notes.length), souffle);
          master = await mixerCoucheAsync(master, couche, souffle);
        }
        return { valeurs:[master], message:traduire("msg.var_0_soundfont", description) };
      }
      const { rendreMidiDepuisBytes } = await import("../audio");
      return { valeurs:[await rendreMidiDepuisBytes(midiBytes,"FM/Oscillateurs",vol,undefined,undefined,undefined,undefined,renduCooperatif(ctx))], message:traduire("msg.var_0_fm", description) };
    },
  }),
  fiche({
    id: "melodie-aleatoire", nom: "Mélodie aléatoire", nomEn: "Random Melody", univers: "Entrées", famille: "Génération",
    resume: "Génère une mélodie aléatoire.",
    resumeEn: "Generates a random melody.",
    entrees: [], sorties: [{ nom: "Audio", type: "audio" }, { nom: "MIDI", type: "midi" }],
    parametres: [
      { ...PARAMETRE_CLE },
      { nom:"Gamme", nomEn:"Scale", type:"choix", options: GAMMES_MELODIE_FR, optionsEn: GAMMES_MELODIE_EN, optionIds: GAMMES_MELODIE_IDS, defaut:"Majeur", defautEn: "Major" },
      { nom:"Signature temporelle", nomEn:"Time signature", type:"choix", options:[...SIGNATURES], optionsEn: [...SIGNATURES], defaut:"4/4", defautEn: "4/4" },
      { nom:"Tempo", nomEn:"Tempo", plage:[40,240], defaut:100, unite:"BPM" },
      { nom:"Mesures", nomEn:"Bars", plage:[1,32], pas:1, defaut:4 },
      { nom:"Volume", nomEn:"Volume", plage:[0,100], defaut:80, unite:"%" },
      { nom:"Graine", graine: true, nomEn:"Seed", plage:[0,999999], pas:1, defaut:0,
        doc:"Graine de la mélodie. 0 = tirée au sort à chaque exécution, et affichée dans le message pour pouvoir être recopiée ici. Toute autre valeur rejoue exactement la même mélodie.",
        docEn:"Seed for the melody. 0 = drawn at random on every run, and shown in the message so it can be copied back here. Any other value replays the exact same melody." },
      { ...PARAMETRE_SYNTHESE,        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM. FM = synthèse locale. SoundFont = échantillons.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM. FM = local synthesis. SoundFont = samples." },
      PARAMETRE_INSTRUMENT_SF2,
    ],
    async executer(ctx) {
      console.log("[attic] Mélodie aléatoire : exécution démarrée");
      const tempo = ctx.paramNombre("Tempo",100);
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const { audio, notes } = await genererMelodieAleatoire(ctx.paramTexte("Clé","Do"),ctx.paramTexte("Gamme","Majeur"),ctx.paramTexte("Signature temporelle","4/4"),tempo,ctx.paramNombre("Mesures",4),aleatoire);
      const midiFile = notesVersFichierMidi(notes, tempo);
      const volume = ctx.paramNombre("Volume",80);
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const { programme: instrument, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", 0));
      const useSf2 = mode === "SoundFont" || (mode === "Automatique" && sf2Chargee());
      console.log(`[attic] Mélodie aléatoire : mode=${mode}, useSf2=${useSf2}, sf2Chargee=${!!sf2Chargee()}, instrument=${instrument}, banque=${banque}, notes=${notes.length}`);
      // Le volume s'appliquait au seul rendu SoundFont : en FM — le rendu par défaut sans banque
      // chargée — le réglage ne faisait rien. Il s'applique désormais aux deux.
      const audioFinal = useSf2
        ? await rendreSequence(notes, "SoundFont", volume, renduCooperatif(ctx), instrument, banque)
        : audio;
      if (!useSf2 && audioFinal) {
        const g = Math.max(0, Math.min(1, volume / 100));
        for (let c = 0; c < audioFinal.numberOfChannels; c++) {
          const d = audioFinal.getChannelData(c);
          for (let i = 0; i < d.length; i++) d[i] *= g;
        }
      }
      const midiFinal = await appliquerInstrumentMidi(midiFile, ctx.paramNombre("Instrument", 0));
      console.log(`[attic] Mélodie aléatoire : audioFinal durée=${audioFinal?.duration ?? 0}`);
      // La graine est AFFICHÉE et pas seulement utilisée : avec le réglage par
      // défaut (0 = tirée au sort), c'est le seul moyen de retrouver une
      // mélodie qu'on voudrait garder.
      return { valeurs: [audioFinal, midiFinal], message: traduire("msg.var_0_graine_var_1", `${notes.length} notes`, graine) };
    },
  }),
] as FicheAudio[]).map(avecDoc);
