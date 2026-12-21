// plugins/clavier-banque.ts — Étaler un son sur les 88 touches, et le jouer.
//
// La logique est dans `audio/clavier-banque.ts`, testée ; ce fichier n'est que la prise.

import { fiche } from "./fiche";
import { parseMidi } from "../audio/lire-midi";
import type { FicheAudio } from "../audio/types-domaine";
import { langueCourante, traduire } from "../i18n";
import { degresParPeriode, type Accordage } from "../audio/accordage";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { analyserMidi } from "../audio/midi";
import { ecartTransforme } from "../audio/molette";
import { CANAL_BATTERIE } from "../audio/repartition-midi";
import { ecrireDemiTons } from "./ecrire-demi-tons";
import { hauteurMediane, suivreHauteur } from "../audio/hauteur";
import {
  NOTE_DO8, NOTE_LA0, appliquerPanoramique, choisirZone, ecartDeZone, planZones,
  rendreNotes, type Banque, type NoteJouee, type Zone,
  decouperEnTouches,
} from "../audio/clavier-banque";
import {
  preparerBanque, zoneDuLot,
  type MethodeBanque, type OptionsLotBanque, type PrepareBanque, type ZoneBrute,
} from "../audio/clavier-banque-lot";
import { parLot } from "./hors-lot";
import { choixOuiNon } from "../core/oui-non";
import { noteMidiDeFrequence } from "../audio/commun";

/** La note MIDI la plus proche d'une fréquence. */
const noteDepuisHertz = (hz: number): number =>
  Math.max(NOTE_LA0, Math.min(NOTE_DO8, Math.round(noteMidiDeFrequence(Math.max(1, hz)))));

export const fiches: FicheAudio[] = ([
  fiche({
    id: "banque-clavier", nom: "Étaler sur le clavier", nomEn: "Spread Across Keyboard",
    univers: "Traitement", famille: "Effets",
    resume: "Fait d'un son une banque d'échantillons jouable sur les 88 touches, par zones.",
    resumeEn: "Turns one sound into a sample bank playable across the 88 keys, in zones.",
    entrees: [
      { nom: "Audio", type: "audio" },
      { nom: "Accordage", nomEn: "Tuning", type: "accordage", requis: false },
    ],
    sorties: [
      { nom: "Banque", nomEn: "Bank", type: "banque" },
      { nom: "Aperçu", nomEn: "Preview", type: "audio" },
    ],
    parametres: [
      // L'UNITÉ EST UN RÉGLAGE ET NON UN LIBELLÉ, DEMANDÉ PAR FABIEN. « Largeur de zone » se compte
      // en demi-tons ou en degrés selon ce choix, et une unité attachée au nombre dirait faux dans
      // l'un des deux cas. Portée par le choix, elle ne peut mentir : aucune n'est collée au
      // curseur, et elle se lit une ligne au-dessus.
      //
      // ET « DEMI-TONS » EST LE DÉFAUT, ce qui rend le changement additif : un graphe enregistré
      // avant ce réglage garde exactement le sens qu'il avait.
      { nom: "Compter en", nomEn: "Count in", type: "choix",
        options: ["demi-tons", "degrés de l'accordage"], optionsEn: ["semitones", "degrees of the tuning"],
        optionIds: ["demi-tons", "degres"], defaut: "demi-tons", defautEn: "semitones",
        doc: "L'unité dans laquelle « Largeur de zone » se compte, et ce que joue une touche. En demi-tons, chaque touche joue un demi-ton et les zones sont larges. En degrés, chaque touche joue un degré de l'accordage reçu sur l'entrée « Accordage », et chaque touche reçoit sa propre région avec son désaccord ; les 88 touches couvrent alors 88 degrés, soit moins d'octaves dès que l'accordage en compte plus de douze par période. Sans accordage branché, le choix « degrés de l'accordage » n'a rien à quoi se rapporter et le composant le dit.",
        docEn: "The unit in which « Zone width » counts, and what a key plays. In semitones, each key plays a semitone and zones are wide. In degrees, each key plays a degree of the tuning received on the « Tuning » input, and each key gets its own region with its own detune; the 88 keys then cover 88 degrees, hence fewer octaves as soon as the tuning counts more than twelve per period. With no tuning connected, « degrees of the tuning » has nothing to refer to and the node says so." },
      { nom: "Note d'origine", nomEn: "Source note", type: "choix",
        options: ["Automatique", "Manuelle"], optionsEn: ["Automatic", "Manual"],
        optionIds: ["auto", "manuel"], defaut: "Automatique", defautEn: "Automatic",
        doc: "En automatique, la hauteur du son est mesurée par le suiveur de hauteur, inutile de la déclarer, et elle sera juste. C'est aussi elle qui ancre la grille des zones, de sorte qu'une zone au moins joue le son sans aucune transposition.",
        docEn: "In automatic mode the sound's pitch is measured by the pitch follower, no need to declare it, and it will be right. It is also what anchors the zone grid, so that at least one zone plays the sound with no transposition at all." },
      { nom: "Note manuelle", nomEn: "Manual note", type: "curseur", plage: [21, 108], pas: 1, defaut: 60,
        doc: "Note MIDI correspondant à la hauteur du son (60 = do central). Ne sert que quand « Note d'origine » vaut « Manuelle », ou en automatique quand la hauteur du son ne se mesure pas : utile pour un son non harmonique.",
        docEn: "MIDI note matching the sound's pitch (60 = middle C). Only used when « Source note » is « Manual », or in automatic mode when the sound's pitch cannot be measured: useful for an inharmonic sound." },
      { nom: "Largeur de zone", nomEn: "Zone width", type: "curseur", plage: [1, 6], pas: 1, defaut: 2,
        doc: "De combien une zone est rééchantillonnée, au plus, de part et d'autre de sa racine, dans l'unité que « Compter en » donne. C'est LE réglage de qualité : la pratique des bibliothèques d'échantillons ne dépasse pas deux ou trois demi-tons, la « règle de la tierce mineure ». À ±2, il faut dix-huit ou dix-neuf échantillons pour 88 touches et la durée d'une note ne varie que de 12 % à l'intérieur d'une zone ; à ±6, un échantillon par octave, et l'on entend le découpage.",
        docEn: "By how much a zone is resampled at most, either side of its root, in the unit given by « Count in ». This is the quality setting: sample-library practice does not exceed two or three semitones, the « minor third rule ». At ±2, eighteen or nineteen samples cover the 88 keys and a note's duration varies by only 12 % within a zone; at ±6, one sample per octave, and the seams are audible." },
      { nom: "Transposition", nomEn: "Transposition", type: "choix",
        options: ["Durée constante", "Magnétophone", "Attaque préservée"],
        optionsEn: ["Constant duration", "Tape", "Attack preserved"],
        optionIds: ["duree", "bande", "attaque"], defaut: "Durée constante", defautEn: "Constant duration",
        doc: "Comment chaque zone est fabriquée. Durée constante : vocodeur de phase, la hauteur change, la durée reste, ce qu'il faut pour des intervalles allant jusqu'à quatre octaves. Magnétophone : rééchantillonnage, comme une bande qu'on accélère, la durée suit la hauteur, ce qui est l'effet « écureuil » qu'on cherche justement à éviter, mais qui est parfois voulu. Attaque préservée : le son est d'abord séparé en sinus, transitoires et bruit, seuls les deux premiers sont transposés, et les transitoires sont remis tels quels, l'attaque ne s'étale pas et ne se met pas à claquer.",
        docEn: "How each zone is built. Constant duration: phase vocoder, pitch changes, duration stays, which is what intervals of up to four octaves require. Tape: resampling, like speeding up a tape, duration follows pitch, the « chipmunk » effect one usually wants to avoid, though sometimes it is the point. Attack preserved: the sound is first split into sines, transients and noise, only the first two are transposed, and the transients are put back untouched, the attack neither smears nor turns into a click." },
      { nom: "Note basse", nomEn: "Lowest key", type: "curseur", plage: [21, 108], pas: 1, defaut: 21,
        doc: "Première touche couverte. 21 = La0, la plus grave d'un piano de 88 touches.",
        docEn: "First key covered. 21 = A0, the lowest of an 88-key piano." },
      { nom: "Note haute", nomEn: "Highest key", type: "curseur", plage: [21, 108], pas: 1, defaut: 108,
        doc: "Dernière touche couverte. 108 = Do8, la plus aiguë.",
        docEn: "Last key covered. 108 = C8, the highest." },
      { nom: "Suivi de touche", nomEn: "Key tracking", type: "curseur", plage: [0, 100], pas: 1, defaut: 50, unite: "%",
        doc: "De combien la note raccourcit vers l'aigu. À 100 %, la durée est divisée par deux à chaque octave montée, ce qui est l'ordre de grandeur d'un piano, une corde grave tient vingt secondes, une aiguë moins d'une. À 0 %, toutes les touches durent autant, ce qui sonne comme un échantillonneur et non comme un instrument.",
        docEn: "By how much a note shortens toward the treble. At 100 %, duration halves with every octave up, which is a piano's order of magnitude, a bass string rings for twenty seconds, a treble one for less than one. At 0 %, every key lasts as long, which sounds like a sampler rather than an instrument." },
      // LE DÉFAUT EST « NON », décidé par Fabien : « laisser le son se finir jusqu'au bout et ne pas
      // redémarrer ». Un son étalé sur le clavier est un son ENTIER, avec son début, sa matière et
      // sa fin ; le relire en boucle tant que la touche est tenue le fait recommencer, ce qui n'a
      // de sens que pour une matière tenue. Le maintien reste à portée d'un clic pour qui le veut.
      { nom: "Boucle de maintien", nomEn: "Sustain loop", type: "choix",
        ...choixOuiNon(),
        defaut: "Non", defautEn: "No",
        doc: "Pose dans chaque zone une boucle relue tant que la touche est tenue. À « Non », une touche tenue joue l'échantillon jusqu'à sa fin, puis se tait : le son garde son début, sa matière et sa fin. À « Oui », il se maintient tant que la touche est enfoncée ; le raccord est fondu, faute de quoi chaque tour laisserait un clic, l'onde ne revenant pas à la même phase.",
        docEn: "Places in each zone a loop replayed while the key is held. At « No », a held key plays the sample through to its end, then falls silent: the sound keeps its beginning, its substance and its end. At « Yes », it holds as long as the key is down; the join is crossfaded, failing which each turn would leave a click, the wave not returning to the same phase." },
      { nom: "Début de boucle", nomEn: "Loop start", type: "curseur", plage: [5, 90], pas: 1, defaut: 50, unite: "%",
        doc: "Où la boucle commence dans l'échantillon. Après l'attaque, donc : une boucle qui l'engloberait la répéterait à chaque tour. Sans effet quand « Boucle de maintien » vaut « Non ».",
        docEn: "Where the loop starts within the sample. After the attack, then: a loop enclosing it would repeat it on every turn. No effect when « Sustain loop » is « No »." },
      { nom: "Longueur de boucle", nomEn: "Loop length", type: "curseur", plage: [0.05, 30], pas: 0.05, defaut: 2, unite: "s",
        doc: "Longueur de la boucle de maintien, comptée depuis son début. Elle se donne en secondes et non en part de l'échantillon : une boucle de maintien est courte par nature, et un son de trente secondes bouclé sur la moitié de sa durée s'entend recommencer au lieu de tenir. La fin reste bornée à quatre-vingt-quinze pour cent de l'échantillon, au-delà desquels la boucle mordrait sur l'extinction. Sans effet quand « Boucle de maintien » vaut « Non ».",
        docEn: "Length of the sustain loop, counted from its start. It is given in seconds rather than as a share of the sample: a sustain loop is short by nature, and a thirty second sound looped over half its length is heard starting again instead of holding. The end stays bounded to ninety-five percent of the sample, beyond which the loop would bite into the decay. No effect when « Sustain loop » is « No »." },
    ],
    async executer(ctx) {
      const entree = entreeAudio(ctx, 0, { sorties: 2 });
      if (sansEntree(entree)) return entree;
      const auto = ctx.paramTexte("Note d'origine", "auto") !== "manuel";
      const sr = entree.sampleRate;
      let racine = Math.round(ctx.paramNombre("Note manuelle", 60));
      let mesuree = 0;
      if (auto) {
        const suivi = suivreHauteur(entree.getChannelData(0), sr, { cadence: 100 });
        mesuree = hauteurMediane(suivi);
        if (mesuree > 0) racine = noteDepuisHertz(mesuree);
      }
      const largeur = Math.round(ctx.paramNombre("Largeur de zone", 2));
      // EN DEGRÉS SANS ACCORDAGE, LE COMPOSANT REFUSE AU LIEU DE RETOMBER EN DEMI-TONS. Un repli
      // silencieux ramènerait le piège que le réglage explicite existe pour fermer : le même
      // « Largeur de zone » voudrait dire deux choses selon ce qui est branché, sans rien à l'écran.
      const enDegres = ctx.paramTexte("Compter en", "demi-tons") === "degres";
      const accordage = ctx.entree(1) as Accordage | null;
      if (enDegres && (!accordage || !Array.isArray(accordage.degres) || accordage.degres.length === 0)) {
        return {
          valeurs: [null, null], erreur: true,
          message: langueCourante() === "en"
            ? "« Count in » is set to degrees, and no tuning is connected to the « Tuning » input."
            : "« Compter en » demande des degrés, et aucun accordage n'est branché sur l'entrée « Accordage ».",
        };
      }
      const accorde = enDegres ? accordage! : undefined;
      const tonique = accorde ? Math.round(accorde.reference) : 0;
      const noteBasse = Math.round(ctx.paramNombre("Note basse", NOTE_LA0));
      const noteHaute = Math.max(noteBasse + 1, Math.round(ctx.paramNombre("Note haute", NOTE_DO8)));
      const methode = ctx.paramTexte("Transposition", "duree");

      // LE CALCUL SORT DU FIL DE L'INTERFACE, ET IL SE RÉPARTIT. Mesuré avant : 14 390
      // millisecondes sur trois secondes de son, sans qu'un seul message passe, le plus long gel de
      // tout le catalogue. Ce composant ne découpe pas son travail par canal mais par RACINE, et le
      // socle par canal n'y voyait donc qu'une tâche ; `parLot` en voit dix-neuf, indépendantes, et
      // les fait tourner de front. La préparation — la décomposition que demande « attaque
      // préservée » — a lieu une fois par ouvrier et non une fois par zone.
      const reglages: OptionsLotBanque = {
        voies: Array.from({ length: entree.numberOfChannels }, (_, c) => entree.getChannelData(c)),
        frequence: sr,
        methode: (methode === "bande" || methode === "attaque" ? methode : "duree") as MethodeBanque,
        racineSource: racine, noteBasse, noteHaute, largeur,
        suiviTouche: ctx.paramNombre("Suivi de touche", 50) / 100,
        boucle: ctx.paramTexte("Boucle de maintien", "oui") !== "non",
        boucleDebut: ctx.paramNombre("Début de boucle", 50) / 100,
        boucleLongueur: ctx.paramNombre("Longueur de boucle", 2),
        // L'ACCORDAGE VOYAGE, ET NON LA HAUTEUR QU'IL DICTE. Ces deux lignes portaient un plan
        // construit ici, avec sa `hauteur` par zone ; mais `preparerBanque` REFAIT le plan de
        // l'autre côté, et seul le nombre de zones franchit la frontière. La hauteur était donc
        // calculée puis jetée, et chaque échantillon sonnait à la hauteur tempérée de sa racine :
        // jusqu'à cent trente cents d'écart, mesurés au haut-parleur.
        ...(accorde ? { accordage: accorde, toniqueTouche: tonique } : {}),
      };
      const nbZones = planZones(noteBasse, noteHaute, largeur, racine).length;
      const brutes = await parLot<OptionsLotBanque, PrepareBanque, ZoneBrute>(nbZones, reglages, {
        signal: ctx.signal,
        creerWorker: () => new Worker(new URL("../workers/banque-worker.ts", import.meta.url), { type: "module" }),
        preparer: preparerBanque,
        calcul: zoneDuLot,
        surProgres: (faits, total) => ctx.onProgress?.(traduire("msg.banque.zone", String(faits), String(total))),
      });
      const banque: Banque = {
        // LE DÉCOUPAGE EN TOUCHES EST LE MÊME CODE QUE CELUI DU CHEMIN EN FIL, `decouperEnTouches` :
        // le calcul se répartit sur des ouvriers, pas la règle qui le découpe. Sans accordage, la
        // fonction rend la zone telle quelle et rien ne change.
        zones: brutes.flatMap((z) => {
          const audio = new AudioBuffer({
            numberOfChannels: z.voies.length, length: Math.max(1, z.voies[0].length), sampleRate: sr,
          });
          for (let c = 0; c < z.voies.length; c++) audio.copyToChannel(new Float32Array(z.voies[c]), c);
          // `hauteur` SUIT JUSQU'À LA ZONE, comme sur le chemin en fil : c'est elle qui permettra
          // à un clavier d'écrire sur sa touche la hauteur qu'elle fait entendre, et non le nom du
          // demi-ton tempéré qu'elle occupe. Absente sans accordage, et rien ne change.
          const large = { racine: z.racine, basse: z.basse, haute: z.haute, audio,
            ...(z.hauteur !== undefined ? { hauteur: z.hauteur } : {}),
            ...(z.boucle ? { boucle: z.boucle } : {}) };
          return decouperEnTouches(large, accorde, tonique);
        }),
        racineSource: racine, largeur, noteBasse, noteHaute,
        // LA BANQUE DIT QU'ELLE EST ACCORDÉE, ET CE CHEMIN L'AVAIT OUBLIÉ. Le composant assemble sa
        // banque LUI-MÊME après le passage par les ouvriers : `construireBanque` n'est pas appelée
        // ici, et la déclaration posée là-bas n'arrivait donc jamais jusqu'au clavier isomorphe,
        // qui adressait alors la banque par la hauteur et doublait l'écart. C'est la seconde fois
        // que les deux chemins de construction de ce composant divergent.
        ...(accorde ? { accordee: { tonique, degres: degresParPeriode(accorde) } } : {}),      };

      // L'aperçu : la racine de chaque zone, l'une après l'autre. De quoi ENTENDRE la banque sans
      // brancher un clavier, et voir si une zone sonne autrement que ses voisines.
      const apercu = rendreNotes(
        banque.zones.map((z, i) => ({ note: z.racine, velocite: 100, debut: i * 0.3, fin: i * 0.3 + 0.28 })),
        banque, { volume: 0.8, relachement: 0.02 },
      );
      return {
        valeurs: [banque, apercu],
        // L'UNITÉ SUIT LE RÉGLAGE, et elle était écrite en dur dans le message : « demi-tons » y
        // paraissait même quand on comptait en degrés. Vu dans l'application, pas en test.
        message: traduire("msg.banque.faite",
          String(banque.zones.length), String(largeur),
          traduire(enDegres ? "msg.banque.unite.degres" : "msg.banque.unite.demiTons"),
          String(racine), mesuree > 0 ? mesuree.toFixed(1) : "—"),
      };
    },
  }),
  fiche({
    id: "sampler-multizones", nom: "Sampler multi-zones", nomEn: "Multi-Zone Sampler",
    univers: "Traitement", famille: "Effets",
    resume: "Joue un MIDI avec une banque de clavier : chaque note prend la zone la plus proche.",
    resumeEn: "Plays MIDI with a keyboard bank: each note takes its nearest zone.",
    entrees: [
      { nom: "MIDI", type: "midi" },
      { nom: "Banque", nomEn: "Bank", type: "banque" },
    ],
    sorties: [{ nom: "Audio", type: "audio", sousType: "stereo" }, { nom: "MIDI", type: "midi" }],
    parametres: [
      { nom: "Volume", nomEn: "Volume", type: "curseur", plage: [0, 100], pas: 1, defaut: 80, unite: "%",
        doc: "Niveau de sortie. La vélocité de chaque note le module.",
        docEn: "Output level. Each note's velocity scales it." },
      { nom: "Relâchement", nomEn: "Release", type: "curseur", plage: [1, 2000], pas: 1, defaut: 50, unite: "ms",
        doc: "Temps d'extinction après le relâchement de la touche. Court, les notes se coupent net ; long, elles se superposent.",
        docEn: "Fade-out time after the key is released. Short, notes cut off; long, they overlap." },
      { nom: "Fondu de boucle", nomEn: "Loop crossfade", type: "curseur", plage: [1, 200], pas: 1, defaut: 20, unite: "ms",
        doc: "Durée du fondu au raccord de la boucle de maintien. Trop court, on entend un clic à chaque tour ; trop long, la boucle se met à respirer.",
        docEn: "Length of the crossfade at the sustain loop's join. Too short, a click is heard on every turn; too long, the loop starts to breathe." },
      { nom: "Panoramique", nomEn: "Pan", type: "curseur", plage: [-100, 100], pas: 1, defaut: 0, unite: "%",
        doc: "Place la partie dans l'espace stéréo : −100 tout à gauche, 0 au centre, +100 tout à droite. C'est ce qui permet d'écarter quatre instruments les uns des autres sans ajouter quatre composants de spatialisation, le mélangeur, lui, n'a aucun réglage par piste. La loi est en cosinus : un son déplacé garde le même niveau perçu en passant par le centre, là où un panoramique linéaire y perd trois décibels.",
        docEn: "Places the part in the stereo field: −100 hard left, 0 centre, +100 hard right. This is what lets four instruments be spread apart without adding four spatialization nodes. The law is a cosine one: a moved sound keeps the same perceived level when passing through the centre, where a linear pan would lose three decibels." },
      { nom: "Transposition", nomEn: "Transpose", type: "curseur", plage: [-24, 24], pas: 0.01, defaut: 0,
        unite: " demi-tons", uniteEn: " semitones",
        doc: "Décale les notes reçues avant de les jouer, en demi-tons, au centième. Utile pour une basse écrite une octave trop haut, ou pour caler une banque dont la racine n'est pas celle qu'on croyait. La partie entière, arrondie au plus proche, change la touche, donc la zone qui joue ; le reste désaccorde le son de la zone, sans en changer. Sur un kit, la partie entière change d'instrument et non de hauteur, décaler de deux fait jouer la caisse claire à la place de la grosse caisse, ce qui est rarement voulu. Les notes du canal 10, celui des percussions, ne sont ni transposées ni désaccordées.",
        docEn: "Shifts incoming notes before playing them, in semitones, to the hundredth. Useful for a bass written an octave too high, or to align a bank whose root was not the expected one. The whole part, rounded to the nearest, changes the key, hence the zone that plays; the rest detunes the zone's sound, without changing zone. On a kit the whole part changes instrument rather than pitch, shifting by two plays the snare instead of the kick, which is rarely the intent. Notes on channel 10, the percussion one, are neither transposed nor detuned." },
      { nom: "Note basse", nomEn: "Lowest key", type: "curseur", plage: [0, 127], pas: 1, defaut: 0,
        doc: "Première note jouée par cette banque. Les notes en dessous sont ignorées, et le message les compte. Avec « Note haute », cela partage un même MIDI entre deux banques (une basse sous le do3, un piano au-dessus) sans toucher au fichier.",
        docEn: "First note this bank plays. Notes below are ignored, and the message counts them. Together with « Highest key », this splits one MIDI file between two banks (a bass below C3, a piano above) without touching the file." },
      { nom: "Note haute", nomEn: "Highest key", type: "curseur", plage: [0, 127], pas: 1, defaut: 127,
        doc: "Dernière note jouée par cette banque. Les notes au-dessus sont ignorées.",
        docEn: "Last note this bank plays. Notes above are ignored." },
    ],
    async executer(ctx) {
      const midiFile = ctx.entree(0);
      const banque = ctx.entree(1) as Banque | null;
      if (!(midiFile instanceof File)) return { valeurs: [null, null], message: traduire("msg.branchez_un_source_midi") };
      if (!banque || !Array.isArray(banque.zones) || banque.zones.length === 0) {
        return { valeurs: [null, midiFile], message: traduire("msg.banque.absente") };
      }
      const bytes = new Uint8Array(await midiFile.arrayBuffer());
      const { notes } = analyserMidi(parseMidi(bytes));
      if (!notes.length) return { valeurs: [null, midiFile], message: traduire("msg.aucune_note_dans_le_midi") };

      // La plage de touches D'ABORD, sur les notes ÉCRITES : c'est ce qu'on lit sur la partition, et
      // c'est donc ce qu'on veut borner. La transposition vient ensuite, et peut faire sortir une
      // note de l'étendue de la banque — la zone la plus proche s'en chargera.
      const basse = Math.round(ctx.paramNombre("Note basse", 0));
      const haute = Math.max(basse, Math.round(ctx.paramNombre("Note haute", 127)));
      // AU CENTIÈME depuis le 2026-12-05 : la partie entière choisit la touche, donc la zone ; le reste
      // s'ajoute à l'écart du pitch bend, qui désaccorde la zone sans en changer. Le canal 10 n'est ni
      // transposé ni désaccordé : un numéro de note y nomme un instrument.
      const transposition = Math.round(ctx.paramNombre("Transposition", 0) * 100) / 100;
      const entier = Math.round(transposition);
      const fraction = Math.round((transposition - entier) * 1e6) / 1e6;
      let ignorees = 0;
      const jouees: NoteJouee[] = [];
      for (const n of notes) {
        if (n.note < basse || n.note > haute) { ignorees++; continue; }
        const frappe = n.canal === CANAL_BATTERIE;
        jouees.push({
          note: frappe ? n.note : Math.max(0, Math.min(127, n.note + entier)),
          velocite: n.velocite ?? 100, debut: n.debut, fin: n.fin,
          // L'écart du pitch bend et sa molette suivent la note jusqu'au rendu : voir `Note.ecart`.
          ...ecartTransforme(n, (e) => e + (frappe ? 0 : fraction)),
        });
      }
      if (jouees.length === 0) {
        return {
          valeurs: [null, midiFile],
          message: traduire("msg.banque.horsPlage", String(notes.length), String(basse), String(haute)),
        };
      }
      let audio = rendreNotes(jouees, banque, {
        volume: ctx.paramNombre("Volume", 80) / 100,
        relachement: ctx.paramNombre("Relâchement", 50) / 1000,
        fonduBoucle: ctx.paramNombre("Fondu de boucle", 20) / 1000,
      });
      const panoramique = ctx.paramNombre("Panoramique", 0) / 100;
      if (panoramique !== 0) audio = appliquerPanoramique(audio, panoramique);
      // L'écart maximal dit si la banque couvre bien ce qu'on lui demande de jouer : une note hors
      // du clavier de la banque serait jouée par la zone la plus proche, donc transposée davantage.
      // Dans un KIT il n'y a pas de repli : une note sans son ne sonne pas, et c'est ce qu'on compte.
      let ecartMax = 0;
      let muettes = 0;
      // Les couches TOUCHÉES : c'est ce qui dit si un arrangement exploite une bibliothèque à
      // nuances ou n'en réveille qu'une seule — un MIDI dont toutes les vélocités valent 100 ne
      // jouera jamais que la couche du milieu, et mieux vaut le voir que le deviner.
      const couchesVues = new Set<Zone>();
      for (const n of jouees) {
        const zone = choisirZone(banque, n.note, n.velocite);
        if (!zone) { muettes++; continue; }
        couchesVues.add(zone);
        ecartMax = Math.max(ecartMax, Math.abs(ecartDeZone(banque, n.note)));
      }
      const morceaux = [traduire("msg.banque.jouee", String(jouees.length), String(banque.zones.length), String(ecartMax))];
      if (ignorees) morceaux.push(traduire("msg.banque.ignorees", String(ignorees)));
      if (muettes) morceaux.push(traduire("msg.banque.muettes", String(muettes)));
      if (transposition) {
        const ecrit = Number.isInteger(transposition) ? String(transposition) : ecrireDemiTons(transposition);
        morceaux.push(traduire("msg.banque.transposee", (transposition > 0 ? "+" : "") + ecrit));
      }
      if ((banque.couches ?? 1) > 1) {
        const distinctes = new Set([...couchesVues].map((z) => `${z.velBasse ?? 0}:${z.velHaute ?? 127}`)).size;
        morceaux.push(traduire("msg.banque.couchesJouees", String(distinctes), String(banque.couches)));
      }
      return { valeurs: [audio, midiFile], message: morceaux.join(" · ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);

// Réexport pour le nœud d'export SFZ, qui vient ensuite.
export { planZones };
