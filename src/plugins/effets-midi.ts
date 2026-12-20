// plugins/effets-midi.ts — Effets qui transforment du MIDI.
//
// Les fiches sont rangees par nature du traitement, et non par famille : les quarante-trois
// effets declarent la meme, « Effets », ce qui ne decoupe rien. Les fabriques partagees vivent
// dans `effets-aides.ts`.


import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { avecDoc } from "./notices";
import { hasardDuNoeud } from "../core";
import { appliquerInstrumentMidi, joindreMidi, bouclerMidi, lireMidi, notesDuMidi } from "../audio";
import { RefusDeTour } from "../audio/boucle-midi-assemblage";
import { eclaircir, echoNotes, evenements, imposerRythme, palindrome, repeterEtTourner, type SensMotif } from "../audio/motifs-midi";
import { PARAMETRE_INSTRUMENT_SF2, PARAMETRE_SYNTHESE, decoderInstrumentSF2, normaliserModeSynthèse, sf2Chargee } from "./soundfontGlobal";
import { PARAMETRE_TONIQUE } from "../audio/cles";
import { TEMPERAMENTS, noteTemperee, tableEcarts, temperament } from "../audio/temperaments";
import { ecartDe } from "../audio/note";
import { ecrireDemiTons } from "./ecrire-demi-tons";
import { apprendre, engendrer, statistiques, tableEnTexte } from "../audio/markov";

import { canalDominant, rendreMotif, PARAMETRES_RENDU_MOTIF, SORTIES_MOTIF } from "./effets-aides";
import { LIBELLES_HERITES_VALEURS, VALEURS_NOTE, choixValeurs } from "../audio/valeurs-note";
import { LIBELLES_HERITES_OUI_NON, choixOuiNon, estOui } from "../core/oui-non";
// L'ARPÉGIATEUR A SA FICHE À PART, ce fichier étant au plafond de la norme de taille ; il reste
// rangé ici, à sa place dans le catalogue.
import { ARPEGIATEUR_MIDI } from "./arpegiateur-midi";
import { renduCooperatif } from "./rendu-cooperatif";

// LA GRILLE DU TRANSPOSEUR, sans sa sentinelle « Aucune » qui n'est pas une valeur de note : elle
// dit qu'il n'y a pas de grille. Son ordre d'origine d'abord, un projet enregistré s'y résolvant
// par la position, puis le reste de la table : la grille se compte en divisions du temps, où une
// fraction s'écrit aussi bien, la pointée comme la ronde.
const HISTORIQUE_QUANTIFICATION = ["1/4", "1/8", "1/16", "1/32", "1/8t", "1/16t"];
const VALEURS_QUANTIFICATION = [...HISTORIQUE_QUANTIFICATION, ...VALEURS_NOTE.map((v) => v.id).filter((id) => !HISTORIQUE_QUANTIFICATION.includes(id))];

/** Ce qu'un fichier refusé par l'assemblage devient à l'écran, nommé par son entrée ; toute autre erreur se propage. */
function direLeMidiRefuse(e: unknown, entree: (rang: number) => string) {
  if (!(e instanceof RefusDeTour)) throw e;
  const nom = entree(e.rang), en = langueCourante() === "en";
  const message = e.raison === "illisible"
    ? (en ? `The file on « ${nom} » cannot be read.` : `Le fichier reçu sur « ${nom} » ne se lit pas.`)
    : (en ? `The file on « ${nom} » counts its time in SMPTE frames, which is not read.` : `Le fichier reçu sur « ${nom} » compte son temps en images SMPTE, qui ne se lisent pas.`);
  return { valeurs: [null], erreur: true, message };
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "motif-imposer-rythme", nom: "Imposer un rythme", nomEn: "Impose Rhythm",
    univers: "Traitement", famille: "Effets",
    resume: "Plaque la grille rythmique d'un MIDI sur les hauteurs d'un autre.",
    resumeEn: "Applies one MIDI file's rhythmic grid to another's pitches.",
    entrees: [
      { nom: "Hauteurs", nomEn: "Pitches", type: "midi" },
      { nom: "Rythme", nomEn: "Rhythm", type: "midi" },
    ],
    sorties: SORTIES_MOTIF,
    parametres: PARAMETRES_RENDU_MOTIF,
    async executer(ctx) {
      const hauteurs = await notesDuMidi(ctx.entree(0));
      const grille = await notesDuMidi(ctx.entree(1));
      if (!hauteurs || !grille) return { valeurs: [null, null], message: traduire("msg.motif.deuxMidi") };
      const sortie = imposerRythme(hauteurs, grille);
      if (sortie.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_note") };
      const [audio, midi] = await rendreMotif(ctx, sortie, canalDominant(hauteurs));
      return {
        valeurs: [audio, midi],
        // On annonce des ÉVÉNEMENTS et non des notes : ce qui tourne en boucle, ce sont
        // les accords, et ce qui commande la longueur, ce sont les frappes.
        message: traduire("msg.motif.imposer", sortie.length, evenements(grille).length, evenements(hauteurs).length),
      };
    },
  }),
  fiche({
    id: "motif-echo-notes", nom: "Écho de notes", nomEn: "Note Echo",
    univers: "Traitement", famille: "Effets",
    resume: "Superpose des copies décalées d'un motif, de vélocité décroissante.",
    resumeEn: "Layers time-shifted copies of a pattern, with decreasing velocity.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: SORTIES_MOTIF,
    parametres: [
      { nom: "Répétitions", nomEn: "Repeats", type: "nombre", plage: [0, 16], pas: 1, defaut: 3,
        doc: "Nombre de copies ajoutées après chaque note. Les copies qui descendraient sous la vélocité 1 ne sont pas écrites.",
        docEn: "Number of copies added after each note. Copies that would fall below velocity 1 are not written." },
      { nom: "Décalage", nomEn: "Offset", type: "nombre", plage: [0.01, 4], pas: 0.01, defaut: 0.25, unite: "s",
        doc: "Écart entre deux copies successives.", docEn: "Gap between two successive copies." },
      { nom: "Atténuation", nomEn: "Feedback", type: "nombre", plage: [0, 100], pas: 1, defaut: 60, unite: "%",
        doc: "Part de la vélocité que chaque copie garde de la précédente. 100 % = copies aussi fortes que l'original.",
        docEn: "Share of the velocity each copy keeps from the previous one. 100 % = copies as loud as the original." },
      { nom: "Transposition", nomEn: "Transpose", type: "nombre", plage: [-12, 12], pas: 1, defaut: 0, unite: " ½-ton", uniteEn: "st",
        doc: "Transposition cumulée à chaque copie : +7 fait monter l'écho de quinte en quinte. Une copie qui sortirait du clavier MIDI arrête la série.",
        docEn: "Transposition accumulated at each copy: +7 sends the echo up fifth by fifth. A copy that would leave the MIDI range ends the series." },
      ...PARAMETRES_RENDU_MOTIF,
    ],
    async executer(ctx) {
      const notes = await notesDuMidi(ctx.entree(0));
      if (!notes) return { valeurs: [null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      if (notes.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_note") };
      const sortie = echoNotes(notes, {
        repetitions: ctx.paramNombre("Répétitions", 3),
        decalage: ctx.paramNombre("Décalage", 0.25),
        attenuation: ctx.paramNombre("Atténuation", 60) / 100,
        transposition: ctx.paramNombre("Transposition", 0),
      });
      const [audio, midi] = await rendreMotif(ctx, sortie, canalDominant(notes));
      return {
        valeurs: [audio, midi],
        message: traduire("msg.motif.echo", notes.length, sortie.length - notes.length),
      };
    },
  }),
  fiche({
    id: "motif-eclaircir", nom: "Éclaircir", nomEn: "Thin Out",
    univers: "Traitement", famille: "Effets",
    resume: "Retire une part des notes au hasard, de façon reproductible.",
    resumeEn: "Removes a share of the notes at random, reproducibly.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: SORTIES_MOTIF,
    parametres: [
      { nom: "Proportion", nomEn: "Amount", type: "nombre", plage: [0, 100], pas: 1, defaut: 30, unite: "%",
        doc: "Part des événements retirés. Le tirage se fait par événement et non par note : un accord part entier ou reste entier.",
        docEn: "Share of events removed. The draw is per event, not per note: a chord leaves whole or stays whole." },
      { nom: "Garder les temps", nomEn: "Keep beats", type: "choix",
        ...choixOuiNon("non"),
        defaut: "Oui", defautEn: "Yes",
        doc: "Épargne les événements qui tombent sur un temps. Une trame éclaircie entièrement au hasard perd sa pulsation ; on veut souvent l'alléger sans la dissoudre.",
        docEn: "Spares the events that land on a beat. A texture thinned purely at random loses its pulse; one often wants to lighten it without dissolving it." },
      { nom: "Durée d'un temps", nomEn: "Beat length", type: "nombre", plage: [0.05, 4], pas: 0.05, defaut: 0.5, unite: "s",
        doc: "Ce qui compte pour un temps, en secondes. À 120 BPM, la noire fait 0,5 s. Ne sert que lorsque « Garder les temps » vaut « Oui ».",
        docEn: "What counts as a beat, in seconds. At 120 BPM, a quarter note is 0.5 s. Used only when « Keep beats » is « Yes »." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "nombre", plage: [0, 999999], pas: 1, defaut: 0,
        doc: "0 = tirée au sort à chaque exécution, et affichée dans le message. Toute autre valeur rejoue exactement le même éclaircissement. Elle fixe aussi le bruit de la caisse claire et du clap quand les notes sont des percussions.",
        docEn: "0 = drawn at random on every run, and shown in the message. Any other value replays the exact same thinning. It also fixes the noise of the snare and clap when the notes are drums." },
      ...PARAMETRES_RENDU_MOTIF,
    ],
    async executer(ctx) {
      const notes = await notesDuMidi(ctx.entree(0));
      if (!notes) return { valeurs: [null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      if (notes.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_note") };
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const sortie = eclaircir(notes, ctx.paramNombre("Proportion", 30) / 100, aleatoire, {
        preserverPremierTemps: ctx.paramTexte("Garder les temps", "oui") === "oui",
        dureeTemps: ctx.paramNombre("Durée d'un temps", 0.5),
      });
      if (sortie.length === 0) return { valeurs: [null, null], message: traduire("msg.motif.toutRetire") };
      const [audio, midi] = await rendreMotif(ctx, sortie, canalDominant(notes), graine);
      return {
        valeurs: [audio, midi],
        message: traduire("msg.motif.eclaircir", notes.length - sortie.length, notes.length, graine),
      };
    },
  }),
  fiche({
    id: "motif-retrograde", nomDicte: "motif à l'envers", nomDicteEn: "backwards motif", nom: "Rétrograde et palindrome", nomEn: "Retrograde and Palindrome",
    univers: "Traitement", famille: "Effets",
    resume: "Joue un motif à l'envers, ou en aller-retour.",
    resumeEn: "Plays a pattern backwards, or there and back.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: SORTIES_MOTIF,
    parametres: [
      { nom: "Sens", nomEn: "Direction", type: "choix",
        options: ["Rétrograde", "Aller-retour", "Retour-aller"],
        optionsEn: ["Retrograde", "There and back", "Back and there"],
        optionIds: ["retrograde", "aller-retour", "retour-aller"],
        defaut: "Aller-retour", defautEn: "There and back",
        doc: "« Rétrograde » ne rend que le motif à l'envers. « Aller-retour » met le motif puis son rétrograde à la suite, ce qui donne un palindrome. « Retour-aller » commence par le rétrograde, ce qui fait entendre le motif d'origine comme une résolution.",
        docEn: "« Retrograde » outputs the reversed pattern only. « There and back » puts the pattern then its retrograde one after the other, giving a palindrome. « Back and there » starts with the retrograde, which makes the original pattern sound like a resolution." },
      { nom: "Rejouer la charnière", nomEn: "Repeat the hinge", type: "choix",
        ...choixOuiNon("non"),
        defaut: "Non", defautEn: "No",
        doc: "Sort de l'événement du retournement. Do-ré-mi suivi de son rétrograde donne do-ré-mi-mi-ré-do, où le mi est joué deux fois ; le palindrome qu'on écrit en musique est do-ré-mi-ré-do, avec un seul mi au sommet. La répétition marque le retournement, son absence le rend fluide. Sans effet en mode « Rétrograde ». Seul « Sens » à « Aller-retour » ou à « Retour-aller » a une charnière.",
        docEn: "What becomes of the turning event. C-D-E followed by its retrograde gives C-D-E-E-D-C, where the E is played twice; the palindrome one writes in music is C-D-E-D-C, with a single E at the top. Repeating marks the turn, dropping it makes it flow. No effect in « Retrograde » mode. Only « Direction » at « There and back » or « Back and there » has a hinge." },
      ...PARAMETRES_RENDU_MOTIF,
    ],
    async executer(ctx) {
      const notes = await notesDuMidi(ctx.entree(0));
      if (!notes) return { valeurs: [null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      if (notes.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_note") };
      const sens = ctx.paramTexte("Sens", "aller-retour") as SensMotif;
      const pivot = ctx.paramTexte("Rejouer la charnière", "non") === "oui";
      const sortie = palindrome(notes, sens, pivot);
      const [audio, midi] = await rendreMotif(ctx, sortie, canalDominant(notes));
      return {
        valeurs: [audio, midi],
        message: traduire("msg.motif.retrograde", evenements(sortie).length, evenements(notes).length),
      };
    },
  }),
  fiche({
    id: "motif-repeter-tourner", nom: "Répéter et tourner", nomEn: "Ply and Rotate",
    univers: "Traitement", famille: "Effets",
    resume: "Répète chaque note dans sa propre durée, et décale les hauteurs sur la grille.",
    resumeEn: "Repeats each note within its own duration, and shifts the pitches along the grid.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: SORTIES_MOTIF,
    parametres: [
      { nom: "Répétitions", nomEn: "Repeats", type: "nombre", plage: [1, 16], pas: 1, defaut: 2,
        doc: "Nombre de fois que chaque événement est joué à l'intérieur de sa durée d'origine. La grille ne se déplace pas : elle se remplit. 1 = aucune répétition.",
        docEn: "How many times each event is played inside its original duration. The grid does not move: it fills up. 1 = no repetition." },
      { nom: "Rotation", nomEn: "Rotation", type: "nombre", plage: [-32, 32], pas: 1, defaut: 0,
        doc: "Décale la suite des hauteurs sur la grille rythmique, sans toucher aux départs : le rythme reste, la mélodie glisse. La rotation s'applique après les répétitions, donc sur le motif densifié.",
        docEn: "Shifts the pitch sequence along the rhythmic grid without touching the onsets: the rhythm stays, the melody slides. The rotation applies after the repeats, hence on the densified pattern." },
      ...PARAMETRES_RENDU_MOTIF,
    ],
    async executer(ctx) {
      const notes = await notesDuMidi(ctx.entree(0));
      if (!notes) return { valeurs: [null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      if (notes.length === 0) return { valeurs: [null, null], message: traduire("msg.aucune_note") };
      const repetitions = ctx.paramNombre("Répétitions", 2);
      const rotation = ctx.paramNombre("Rotation", 0);
      const sortie = repeterEtTourner(notes, repetitions, rotation);
      const [audio, midi] = await rendreMotif(ctx, sortie, canalDominant(notes));
      return {
        valeurs: [audio, midi],
        message: traduire("msg.motif.repeter", sortie.length, repetitions, rotation),
      };
    },
  }),
  fiche({
    id: "markov-midi", nom: "Chaîne de Markov", nomEn: "Markov Chain",
    univers: "Traitement", famille: "Effets",
    resume: "Apprend les enchaînements de notes d'un MIDI et en engendre de nouveaux, avec la table de transitions en clair.",
    resumeEn: "Learns a MIDI file's note transitions and generates new ones, with the transition table in plain sight.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
      { nom: "Table", nomEn: "Table", type: "texte" },
    ],
    parametres: [
      { nom: "Ordre", nomEn: "Order", type: "nombre", plage: [1, 4], pas: 1, defaut: 2,
        doc: "Nombre de notes regardées en arrière. À 1, le morceau ressort dans sa tonalité mais sans phrase ; à 2 ou 3, ses tournures réapparaissent ; au-delà, la chaîne n'a plus le choix et recopie la source. La sortie texte indique la part de contextes sans choix, qui mesure ce sur-apprentissage.",
        docEn: "How many notes are looked back on. At 1, the piece comes out in its key but without phrasing; at 2 or 3, its turns of phrase reappear; beyond that, the chain has no choice left and copies the source. The text output gives the share of contexts with no choice, which measures that overfitting." },
      { nom: "Notes", nomEn: "Notes", type: "nombre", plage: [4, 2000], pas: 1, defaut: 64,
        doc: "Nombre de notes engendrées.", docEn: "Number of notes generated." },
      { nom: "Tempo", nomEn: "Tempo", type: "nombre", plage: [40, 300], pas: 1, defaut: 120, unite: "BPM",
        doc: "Vitesse du MIDI produit. Les durées de la source ne sont pas apprises : le composant n'imite que les hauteurs, et les joue en croches.",
        docEn: "Speed of the produced MIDI. The source's durations are not learned: the node imitates pitches only, and plays them as eighth notes." },
      { nom: "Graine", graine: true, nomEn: "Seed", type: "nombre", plage: [0, 999999], pas: 1, defaut: 0,
        doc: "0 = tirée au sort à chaque exécution, et affichée dans le message. Toute autre valeur rejoue exactement la même suite.",
        docEn: "0 = drawn at random on every run, and shown in the message. Any other value replays the exact same sequence." },
      { ...PARAMETRE_SYNTHESE,
        doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM.",
        docEn: "Auto = SoundFont if an SF2 file is loaded, else FM." },
      PARAMETRE_INSTRUMENT_SF2,
      { nom: "Volume", nomEn: "Volume", type: "nombre", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Volume du rendu audio.", docEn: "Output volume." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      // LES REFUS SONT DES ERREURS : ils partaient sans le drapeau. Revue des notations en texte, 2026-11-22.
      if (!(fichier instanceof File)) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      const { notes } = await lireMidi(fichier);
      if (notes.length === 0) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.aucune_note") };
      const ordre = ctx.paramNombre("Ordre", 2);
      const table = apprendre(
        notes.map((n: any) => ({ note: n.note, velocite: n.velocite ?? 90, debut: n.debut, fin: n.fin })),
        ordre,
      );
      if (table.size === 0) return { valeurs: [null, null, null], erreur: true, message: traduire("msg.markov.tropCourt") };
      const { graine, aleatoire } = hasardDuNoeud(ctx.paramNombre("Graine", 0));
      const hauteurs = engendrer(table, ordre, ctx.paramNombre("Notes", 64), aleatoire);
      const tempo = ctx.paramNombre("Tempo", 120);
      const pas = (60 / tempo) / 2;
      const engendrees = hauteurs.map((note, i) => ({ note, velocite: 90, debut: i * pas, fin: i * pas + pas * 0.9 }));
      const stats = statistiques(table);
      // UNE TABLE COUPÉE LE DIT : vingt contextes s'écrivaient sur trente-neuf, sous un en-tête qui en
      // annonçait trente-neuf. Revue des notations en texte, 2026-11-22.
      const LIGNES = 20;
      const rapport = [
        traduire("msg.markov.stats", stats.contextes, stats.transitions, Math.round(stats.partSansChoix * 100)),
        "",
        ...(table.size > LIGNES ? [traduire("msg.markov.extrait_var_0_var_1", LIGNES, table.size)] : []),
        tableEnTexte(table, LIGNES),
      ].join("\n");
      // La chaîne n'apprend que des hauteurs : elle ne reprend donc jamais le canal de
      // la source, et sa sortie est mélodique même apprise sur une piste de batterie.
      const [audio, midi] = await rendreMotif(ctx, engendrees, 0);
      return {
        valeurs: [audio, midi, rapport],
        message: traduire("msg.markov.resultat", engendrees.length, stats.contextes, graine),
      };
    },
  }),
  fiche({
    id: "temperament", nom: "Tempérament", nomEn: "Temperament",
    univers: "Traitement", famille: "Effets",
    resume: "Rejoue un MIDI dans un tempérament historique ou en intonation juste, au lieu du tempérament égal.",
    resumeEn: "Replays a MIDI file in a historical temperament or just intonation, instead of equal temperament.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    // UNE TROISIÈME SORTIE, APRÈS LES DEUX AUTRES : les arêtes enregistrées visent les ports zéro
    // et un, qui ne bougent pas. Le nœud calculait déjà des hauteurs fractionnaires et les jetait
    // après les avoir rendues en son : aucune ne sortait, donc rien ne pouvait être enchaîné ni
    // gravé. Elles sortent maintenant sur le flux qui sait les porter, et la même intonation juste
    // peut aller vers une partition, vers un autre traitement, ou vers les deux.
    sorties: [
      { nom: "Audio", type: "audio" },
      { nom: "Écarts", nomEn: "Deviations", type: "texte" },
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
    ],
    parametres: [
      { nom: "Tempérament", nomEn: "Temperament", type: "choix",
        options: TEMPERAMENTS.map((t) => t.fr),
        optionsEn: TEMPERAMENTS.map((t) => t.en),
        optionIds: TEMPERAMENTS.map((t) => t.id),
        defaut: "Intonation juste", defautEn: "Just intonation",
        doc: "L'accord employé. « Égal » est celui de tous les autres composants ; les autres donnent à chaque tonalité une couleur propre.",
        docEn: "The tuning used. « Equal » is the one every other node uses; the others give each key its own colour." },
      { ...PARAMETRE_TONIQUE,
        doc: "La note sur laquelle le tempérament est accordé. C'est elle qui sonne pure ; les tonalités éloignées s'écartent d'autant plus. Sans effet quand « Tempérament » vaut « Égal », dont les douze demi-tons sont identiques.",
        docEn: "The note the temperament is tuned on. It is the one that sounds pure; distant keys drift the further away. No effect when « Temperament » is « Equal », whose twelve semitones are identical." },
      { ...PARAMETRE_SYNTHESE, doc: "Automatique = SoundFont si un fichier SF2 est chargé, sinon FM.", docEn: "Auto = SoundFont if an SF2 file is loaded, else FM." },
      PARAMETRE_INSTRUMENT_SF2,
      { nom: "Volume", nomEn: "Volume", type: "nombre", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Volume du rendu.", docEn: "Output volume." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: [null, null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      const { rendreSequence } = await import("../audio");
      const { notes } = await lireMidi(fichier);
      if (notes.length === 0) return { valeurs: [null, null, null], message: traduire("msg.aucune_note") };
      const temp = temperament(ctx.paramTexte("Tempérament", "juste"));
      const tonique = parseInt(ctx.paramTexte("Tonique", "0"), 10) || 0;
      // Les hauteurs deviennent FRACTIONNAIRES : c'est l'écart qui s'entend. Les deux
      // rendus d'Attic l'acceptent, puisqu'ils en tirent une fréquence ou un rapport de
      // lecture d'échantillon.
      // L'écart du pitch bend lu s'ajoute à la hauteur tempérée de sa touche (`Note.ecart`).
      const temperees = notes.map((n) => ({
        note: noteTemperee(n.note, tonique, temp),
        velocite: n.velocite ?? 90,
        debut: n.debut,
        fin: n.fin,
        ...ecartDe(n),
      }));
      const mode = normaliserModeSynthèse(ctx.paramTexte("Synthèse", "Automatique"));
      const modeRendu: "FM/Oscillateurs" | "SoundFont" = mode === "SoundFont" || (mode === "Automatique" && sf2Chargee()) ? "SoundFont" : "FM/Oscillateurs";
      const { programme, banque } = decoderInstrumentSF2(ctx.paramNombre("Instrument", 0));
      const buffer = await rendreSequence(temperees, modeRendu, ctx.paramNombre("Volume", 80), renduCooperatif(ctx), programme, banque);
      const nom = langueCourante() === "en" ? temp.en : temp.fr;
      const explication = langueCourante() === "en" ? temp.noteEn : temp.noteFr;
      const horsTempere = temperees.filter((n) => !Number.isInteger(n.note)).length;
      return {
        valeurs: [
          buffer,
          [nom, tableEcarts(temp), "", explication].join("\n"),
          { notes: temperees, titre: nom },
        ],
        message: `${nom} · ${notes.length} notes · ${horsTempere} ${langueCourante() === "en" ? "off the keyboard" : "hors du clavier"}`,
      };
    },
  }),
  fiche({
    id: "transposeur-quantiseur-midi", nomDicte: "transposition et calage", nomDicteEn: "transpose and snap", nom: "Transposeur/Quantiseur MIDI", nomEn: "MIDI Transposer/Quantizer",
    univers: "Traitement", famille: "Effets",
    resume: "Transpose et/ou quantifie un fichier MIDI.",
    resumeEn: "Transposes and/or quantizes a MIDI file.",
    entrees: [{ nom: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Transposition", nomEn: "Transpose", plage: [-24, 24], pas: 0.01, defaut: 0, unite: " ½-ton", uniteEn: "st",
        doc: "Transposition en demi-tons, au centième (−24 à +24). 0 = aucune transposition. La partie entière, arrondie au plus proche, déplace les notes ; le reste, d'au plus un demi-ton, s'écrit par le pitch bend de chaque canal : 2,38 donne deux demi-tons sur les notes et 0,38 sur la molette. Un canal sans pitch bend reçoit une étendue de deux demi-tons ; un canal qui en porte déjà voit son étendue élargie d'un demi-ton, et ses bends gardés. Le canal 10, celui des percussions, n'est ni transposé ni désaccordé.",
        docEn: "Transposition in semitones, to the hundredth (−24 to +24). 0 = no transposition. The whole part, rounded to the nearest, moves the notes; the rest, at most a semitone, is written through each channel's pitch bend: 2.38 gives two semitones on the notes and 0.38 on the wheel. A channel without pitch bend receives a range of two semitones; a channel that already carries some has its range widened by a semitone, and its bends kept. Channel 10, the percussion one, is neither transposed nor detuned." },
      // LA SENTINELLE RESTE À CE COMPOSANT, les valeurs viennent de la table. « Aucune » n'est pas
      // une valeur de note : elle dit qu'il n'y a pas de grille, et les instants restent ceux du jeu.
      { nom: "Quantisation", nomEn: "Quantization", type: "choix",
        options: ["Aucune", ...choixValeurs(VALEURS_QUANTIFICATION).options],
        optionsEn: ["None", ...choixValeurs(VALEURS_QUANTIFICATION).optionsEn],
        optionIds: ["none", ...choixValeurs(VALEURS_QUANTIFICATION).optionIds],
        optionsHeritees: LIBELLES_HERITES_VALEURS,
        defaut: "1/16",
        doc: "Grille de quantification des départs de notes. Aligner les notes sur la grille rythmique choisie.",
        docEn: "Quantization grid for note onsets. Snaps notes to the chosen rhythmic grid.", defautEn: "1/16" },
      { nom: "Quantifier fins", nomEn: "Quantize ends", type: "choix",
        ...choixOuiNon("non"), optionsHeritees: LIBELLES_HERITES_OUI_NON,
        defaut: "Non",
        doc: "Si « Oui », les fins de notes sont aussi alignées sur la grille (peut raccourcir/allonger les notes). Sans effet quand « Quantisation » vaut « Aucune ».",
        docEn: "If « Yes », note ends are also snapped to the grid (may shorten/lengthen notes). No effect when « Quantization » is « None ».", defautEn: "No" },
      PARAMETRE_INSTRUMENT_SF2,
    ],
    async executer(ctx) {
      const { transposerEtQuantifier } = await import("../audio");
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: [null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      // AU CENTIÈME depuis le 2026-12-05 : la valeur était arrondie au demi-ton, et 2,38 jouait 2.
      const demiTons = Math.round(ctx.paramNombre("Transposition", 0) * 100) / 100;
      const grille = ctx.paramTexte("Quantisation", "1/16");
      const quantifierFin = estOui(ctx.paramTexte("Quantifier fins", "non"));
      const { fichier: transpose, bilan } = await transposerEtQuantifier(fichier, demiTons, grille, quantifierFin);
      const nouvFichier = await appliquerInstrumentMidi(transpose, ctx.paramNombre("Instrument", 0));
      const msgs: string[] = [];
      const en = langueCourante() === "en";
      if (demiTons !== 0) {
        const ecrit = Number.isInteger(demiTons) ? String(demiTons) : ecrireDemiTons(demiTons);
        msgs.push(traduire("msg.transposition_var_0_var_1", `${demiTons > 0 ? "+" : ""}${ecrit}`, Math.abs(demiTons) > 1 ? "s" : ""));
      }
      const d = bilan.desaccord;
      if (d && d.canaux.length > 0) {
        const fraction = demiTons - Math.round(demiTons);
        const canaux = d.canaux.map((c) => c + 1).join(", ");
        const signe = fraction > 0 ? "+" : "", plusieurs = d.canaux.length > 1;
        msgs.push(en
          ? `${signe}${fraction.toFixed(2)} st through the pitch bend of channel${plusieurs ? "s" : ""} ${canaux}`
          : `${signe}${fraction.toFixed(2)} ½-ton par le pitch bend ${plusieurs ? "des canaux" : "du canal"} ${canaux}`);
        if (d.elargis.length > 0) {
          const elargis = d.elargis.map((c) => c + 1).join(", ");
          msgs.push(en ? `range widened by a semitone on ${elargis}` : `étendue élargie d'un demi-ton sur ${elargis}`);
        }
      }
      if (bilan.percussions > 0) msgs.push(en ? `${bilan.percussions} channel 10 notes left in place` : `${bilan.percussions} notes du canal 10 laissées en place`);
      if (bilan.bornees > 0) msgs.push(en ? `${bilan.bornees} pitches brought within 0 to 127` : `${bilan.bornees} hauteurs ramenées entre 0 et 127`);
      if (grille !== "none") msgs.push(traduire("msg.quantification_var_0_var_1", grille, quantifierFin ? " +fins" : ""));
      return { valeurs: [nouvFichier], message: msgs.length > 0 ? msgs.join(" · ") : traduire("msg.aucune_modification") };
   },
  }),
  ARPEGIATEUR_MIDI,
  fiche({
    id: "jointure-midi", nom: "Jointure MIDI", nomEn: "MIDI Join",
    univers: "Traitement", famille: "Montage",
    resume: "Place deux fichiers MIDI l'un après l'autre avec un chevauchement.",
    resumeEn: "Places two MIDI files one after another with an overlap.",
    entrees: [{ nom: "MIDI 1", nomEn: "MIDI 1", type: "midi" }, { nom: "MIDI 2", nomEn: "MIDI 2", type: "midi" }],
    sorties: [{ nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Chevauchement", nomEn: "Overlap", plage: [0, 600], pas: 0.1, defaut: 0, unite: "s",
        doc: "Durée pendant laquelle le deuxième MIDI démarre avant la fin du premier, silence de fin compris. 0 = l'un après l'autre, sans superposition. Un chevauchement plus long que le premier fichier est ramené à sa durée, les deux partant alors ensemble : seul le second se déplace, et il ne peut pas reculer avant le début.",
        docEn: "Duration for which the second MIDI starts before the first ends, closing silence included. 0 = one after the other, without superimposing. An overlap longer than the first file is brought back to its duration, the two then starting together: only the second one moves, and it cannot go back before the start." },
    ],
    async executer(ctx) {
      const fichier1 = ctx.entree(0);
      const fichier2 = ctx.entree(1);
      if (!(fichier1 instanceof File) || !(fichier2 instanceof File)) {
        return { valeurs: [null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      }
      const chevauchement = ctx.paramNombre("Chevauchement", 0);
      try {
        const nouvFichier = await joindreMidi(fichier1, fichier2, chevauchement);
        const { notes, dureeTotale } = await lireMidi(nouvFichier);
        return { valeurs: [nouvFichier], message: traduire("msg.jointure_midi_var_0_notes_var_1_s", notes.length, dureeTotale.toFixed(2)) };
      } catch (e) {
        return direLeMidiRefuse(e, (rang) => `MIDI ${rang + 1}`);
      }
    },
  }),
  fiche({
    id: "boucle-midi", nom: "Boucle MIDI", nomEn: "MIDI Loop",
    univers: "Traitement", famille: "Montage",
    resume: "Répète un fichier MIDI un nombre de fois donné.",
    resumeEn: "Repeats a MIDI file a given number of times.",
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    sorties: [{ nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Répétitions", nomEn: "Repeats", plage: [1, 32], pas: 1, defaut: 4,
        doc: "Nombre de fois où le fichier MIDI est rejoué à la suite.",
        docEn: "Number of times the MIDI file is replayed in a row." },
      { nom: "Fondu", nomEn: "Fade", plage: [0, 1000], pas: 1, defaut: 0, unite: "ms",
        doc: "Chevauchement entre deux répétitions, compté depuis la fin du fichier, silence de fin compris. 0 = pas de chevauchement (raccord sec).",
        docEn: "Overlap between two repetitions, counted from the end of the file, closing silence included. 0 = no overlap (hard join)." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: [null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      const repetitions = Math.round(ctx.paramNombre("Répétitions", 4));
      const fondu = ctx.paramNombre("Fondu", 0);
      try {
        const nouvFichier = await bouclerMidi(fichier, repetitions, fondu);
        const { notes, dureeTotale } = await lireMidi(nouvFichier);
        return { valeurs: [nouvFichier], message: traduire("msg.boucle_midi_var_0_repetitions_var_1_notes_var_2_s", repetitions, notes.length, dureeTotale.toFixed(2)) };
      } catch (e) {
        return direLeMidiRefuse(e, () => "MIDI");
      }
    },
  }),
  fiche({
    id: "aligneur-piste", nomDicte: "alignement de piste", nomDicteEn: "track alignment", nom: "Aligneur de piste", nomEn: "Track Aligner",
    univers: "Traitement", famille: "Montage",
    // AUCUN LECTEUR ICI. L'aperçu joue la PREMIÈRE sortie audio, et celle-ci est « Référence »,
    // c'est-à-dire l'entrée rendue telle quelle : le lecteur proposait d'écouter ce qu'on venait de
    // brancher, et non le travail du nœud. Ses deux sorties sont des pairs, la référence et la piste
    // mise à sa longueur, et aucune ne représente à elle seule ce qu'il produit.
    sansApercuAudio: true,
    resume: "Ajuste une piste à la longueur d'une référence (silence ou fade).",
    resumeEn: "Aligns a track to a reference length (silence or fade).",
    entrees: [{ nom: "Référence", nomEn: "Reference", type: "audio" }, { nom: "Piste", nomEn: "Track", type: "audio" }],
    sorties: [{ nom: "Référence", nomEn: "Reference", type: "audio" }, { nom: "Piste alignée", nomEn: "Aligned track", type: "audio" }],
    parametres: [
      { nom: "Position", nomEn: "Position", type: "choix",
        options: ["Avant", "Après"], optionsEn: ["Before", "After"], optionIds: ["before", "after"],
        defaut: "Après",
        doc: "Où ajuster la différence. Si la piste est trop courte : ajoute du silence au début (« Avant ») ou à la fin (« Après »). Si trop longue : fade d'ouverture (« Avant », garde le début) ou fade de fermeture (« Après », garde la fin).",
        docEn: "Where to adjust the difference. If the track is too short: adds silence at the start (« Before ») or end (« After »). If too long: fade in (« Before », keeps the start) or fade out (« After », keeps the end).", defautEn: "After" },
    ],
    async executer(ctx) {
      const ref = ctx.entree(0);
      const piste = ctx.entree(1);
      if (!(ref instanceof AudioBuffer)) return { valeurs: [null, null], message: traduire("msg.branchez_une_r_f_rence_entr_e_1") };
      if (!(piste instanceof AudioBuffer)) return { valeurs: [ref, null], message: traduire("msg.branchez_une_piste_aligner_entr_e_2") };
      const { alignerPiste } = await import("../audio");
      const position = ctx.paramTexte("Position", "after");
      const [refOut, pisteOut] = alignerPiste(ref, piste, position === "before" ? "avant" : "apres");
      const diff = piste.length - ref.length;
      let msg: string;
      const avant = position === "before";
      if (diff < 0) msg = traduire(avant ? "msg.aligneur.courte_debut" : "msg.aligneur.courte_fin", (-diff / ref.sampleRate).toFixed(2));
      else if (diff > 0) msg = traduire(avant ? "msg.aligneur.longue_debut" : "msg.aligneur.longue_fin", (diff / ref.sampleRate).toFixed(2));
      else msg = traduire("msg.aligneur.meme_longueur");
      return { valeurs: [refOut, pisteOut], message: msg };
   },
 }),
] as FicheAudio[]).map(avecDoc);
