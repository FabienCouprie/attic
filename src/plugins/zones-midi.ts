// plugins/zones-midi.ts — Nœuds « Sélecteur multi-zones MIDI » et « Extraire zones MIDI (sélecteur) ».
//
// LE CALCUL EST DANS `audio/zones-midi.ts` et `audio/grille-mesures.ts`, purs et testés seuls ; ces
// fiches lisent les ports et les réglages, et traduisent les messages. Décisions D1 à D12 de Fabien
// du 2026-12-12 : deux nœuds, l'un où l'on trace les zones sur le rouleau du fichier, l'autre qui
// coupe dans le temps et seulement dans le temps, rappelle l'état au début de chaque passage, et rend
// les zones à leur nouvelle place, dans la forme de zones que lit tout le catalogue.

import { parseMidi } from "../audio/lire-midi";
import { fiche } from "./fiche";
import type { DesigneSelecteurMidi } from "./formes-des-canaux";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { rouleauDuMidi } from "../audio/grille-mesures";
import { zonesValides } from "../audio/zones";
import { extraireZonesMidi, type ExtraitMidi } from "../audio/zones-midi";
import { extraireZonesSequence } from "../audio/zones-sequence";
import { avecPlage, type NotesACheval, type OptionsZones, type PlacementZones } from "../audio/zones-passages";
import { estSequence } from "../audio/sequence";
import { rendreMidi } from "../audio";
import { estAnnulation } from "../core/annulation";
import { renduCooperatif } from "./rendu-cooperatif";
import { sf2Chargee } from "./soundfontGlobal";

const NOTES_A_CHEVAL: readonly NotesACheval[] = ["raccourcies", "entieres", "coupees", "contenues"];
/** Le volume du rendu, celui que le point d'écoute MIDI prend par défaut. */
const VOLUME_ECOUTE = 80;

export const fiches = ([
  fiche({
    id: "selecteur-multi-zones-midi", nom: "Sélecteur multi-zones MIDI", nomEn: "Multi-Zone MIDI Selector",
    univers: "Traitement", famille: "Montage",
    resume: "Trace des zones sur le rouleau d'un fichier MIDI, et les transmet en liste avec le fichier tel quel.",
    resumeEn: "Draws zones on the roll of a MIDI file, and passes them as a list with the file unchanged.",
    notice: "Ce composant montre le fichier MIDI reçu sur un rouleau, où se tracent des zones. Le fichier "
      + "sort tel quel sur la sortie « MIDI » ; les zones sortent en liste, en secondes, sur la sortie "
      + "« Zones » ; la sortie « Durée » donne la longueur du fichier.\n\n"
      + "Le rouleau paraît au lancement : le temps en abscisse, les hauteurs en ordonnée, l'aigu en haut, "
      + "une couleur par canal. Les barres de mesure et les temps viennent des signatures et des tempos du "
      + "fichier ; les numéros de mesure sont écrits sous le dessin.\n\n"
      + "Un glissé sur le rouleau trace une sélection ; un glissé à l'intérieur de la sélection la déplace. "
      + "« Ajouter la zone » la range dans la liste, triée par début ; la croix d'une zone la retire. Chaque "
      + "zone est dite en mesures et temps, « 3.1 → 5.1 » ; son survol donne ses secondes.\n\n"
      + "L'aimant ramène les bords d'une sélection au temps le plus proche, à la barre la plus proche, ou "
      + "nulle part (« Libre »). Un temps est l'unité du dénominateur de la signature : la noire à 4/4, la "
      + "croche à 6/8. La fin du fichier est toujours un point d'aimant.\n\n"
      + "La molette zoome autour du pointeur ; la molette horizontale, la molette avec Maj et la barre "
      + "sous le dessin font défiler.\n\n"
      + "Case « Hauteurs » cochée, un glissé trace un rectangle : la zone borne aussi les hauteurs, de la "
      + "rangée de départ à celle d'arrivée, bornes comprises, et le glisser d'un rectangle le déplace dans "
      + "le temps et dans les hauteurs. La zone listée dit alors sa plage, « 3.1 → 5.1 · C4–E4 ». Case "
      + "décochée, la zone prend toutes les hauteurs. Seuls les composants MIDI lisent cette plage : un "
      + "composant audio qui reçoit ces zones n'en lit que le temps.\n\n"
      + "Le dessin porte trois mille notes au plus dans la fenêtre ; au-delà, les notes sont prises dans "
      + "l'ordre du temps, et le pied dit combien n'ont pas été dessinées.\n\n"
      + "Les zones sont en secondes et le restent. Si le tempo du fichier reçu change, une zone garde ses "
      + "secondes, et son libellé en mesures et temps change avec la grille.\n\n"
      + "Changer les zones remet à zéro les composants en aval ; le rouleau reste affiché.\n\n"
      + "Chaque lancement rend aussi le fichier en son, au SoundFont chargé, à défaut en synthèse FM, avec "
      + "les instruments du fichier. Ce son sort sur la sortie « Audio » et s'écoute dans la vue : le bouton "
      + "de lecture joue le fichier, une tête de lecture rouge le suit sur le rouleau et ramène la vue quand "
      + "elle en sort, et un clic sans glisser sur le rouleau la place à cet instant. L'écoute s'ouvre au "
      + "niveau d'écoute des composants, sous la pleine échelle.\n\n"
      + "Le message donne le nombre de notes, la durée, le nombre de mesures et le nombre de zones.",
    noticeEn: "This component shows the received MIDI file on a roll, where zones are drawn. The file leaves "
      + "unchanged through the « MIDI » output; the zones leave as a list, in seconds, through the « Zones » "
      + "output; the « Duration » output gives the length of the file.\n\n"
      + "The roll appears after a run: time on the horizontal axis, pitches on the vertical one, high pitches "
      + "at the top, one colour per channel. Bar lines and beats come from the time signatures and tempos of "
      + "the file; bar numbers are written under the drawing.\n\n"
      + "Dragging on the roll draws a selection; dragging inside the selection moves it. « Add zone » stores it "
      + "in the list, sorted by start; the cross of a zone removes it. Each zone is given in bars and beats, "
      + "« 3.1 → 5.1 »; hovering it gives its seconds.\n\n"
      + "The snap brings the edges of a selection to the nearest beat, to the nearest bar line, or nowhere "
      + "(« Free »). A beat is the unit of the denominator of the time signature: the quarter note in 4/4, the "
      + "eighth note in 6/8. The end of the file is always a snap point.\n\n"
      + "The wheel zooms around the pointer; the horizontal wheel, the wheel with Shift and the bar under the "
      + "drawing scroll.\n\n"
      + "With the « Pitches » box ticked, a drag draws a rectangle: the zone also bounds the pitches, from the "
      + "row where it starts to the row where it ends, bounds included, and dragging a rectangle moves it in "
      + "time and in pitch. The listed zone then gives its range, « 3.1 → 5.1 · C4–E4 ». With the box "
      + "unticked, the zone takes every pitch. Only MIDI components read this range: an audio component that "
      + "receives these zones reads only their time.\n\n"
      + "The drawing holds three thousand notes at most in view; beyond that, notes are taken in time order, "
      + "and the foot says how many were not drawn.\n\n"
      + "Zones are in seconds and stay so. If the tempo of the received file changes, a zone keeps its "
      + "seconds, and its label in bars and beats changes with the grid.\n\n"
      + "Changing the zones resets the downstream components; the roll stays displayed.\n\n"
      + "Each run also renders the file as sound, with the loaded SoundFont, or else in FM synthesis, with the "
      + "instruments of the file. This sound leaves through the « Audio » output and is heard in the view: the "
      + "play button plays the file, a red playhead follows it on the roll and brings the view back when it "
      + "leaves it, and a click without dragging on the roll places it at that instant. Listening opens at the "
      + "listening level of components, below full scale.\n\n"
      + "The message gives the number of notes, the duration, the number of bars and the number of zones.",
    entrees: [{ nom: "MIDI", nomEn: "MIDI", type: "midi" }],
    // LE SON EST LA QUATRIÈME SORTIE (D11 B, lot 4) : un graphe enregistré avant lui garde ses câbles.
    sorties: [
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
      { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" },
      { nom: "Durée", nomEn: "Duration", type: "controle", sousType: "duree" },
      { nom: "Audio", nomEn: "Audio", type: "audio" },
    ],
    parametres: [],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      if (!(fichier instanceof File)) return { valeurs: [null, null, null, null], message: traduire("msg.aucun_fichier_midi_en_entr_e") };
      let lu;
      try {
        lu = rouleauDuMidi(parseMidi(new Uint8Array(await fichier.arrayBuffer())));
      } catch (e) {
        return { valeurs: [null, null, null, null], message: traduire("msg.extraireZonesMidi.illisible", e instanceof Error ? e.message : String(e)) };
      }
      // L'ÉCOUTE DANS LA VUE (D11 B) : le son est rendu à chaque lancement, puisque la vue le joue sans
      // câble. Un rendu qui échoue ne fait pas échouer le nœud : le rouleau et les zones restent justes.
      let son: AudioBuffer | null = null;
      try {
        son = await rendreMidi(fichier, sf2Chargee() ? "SoundFont" : "FM/Oscillateurs", VOLUME_ECOUTE,
          undefined, undefined, undefined, undefined, renduCooperatif(ctx));
      } catch (e) {
        if (estAnnulation(e)) throw e;
        console.warn("[attic] Sélecteur multi-zones MIDI : rendu du son impossible", e);
      }
      // LES ZONES SONT LUES SUR LE NŒUD, où la vue les écrit par le geste commun des zones, et rendues
      // en copie : la valeur d'une sortie part au cache et aux workers, détachée de l'instantané.
      const zones = zonesValides((ctx.noeud.data as { zonesSelectionnees?: unknown }).zonesSelectionnees)
        .map((z) => avecPlage(z, z.debut, z.duree));
      // La vue lit le rouleau par le canal déclaré : c'est une désignation de l'ENTRÉE, que changer
      // les zones ne périme pas.
      const designe: DesigneSelecteurMidi = { sequence: lu.sequence, grille: lu.grille };
      const duree = lu.grille.duree;
      return {
        valeurs: [fichier, zones, { debut: 0, duree }, son],
        designe,
        message: traduire("msg.selecteurZonesMidi.resultat", lu.sequence.notes.length, duree.toFixed(2), lu.grille.mesures.length, zones.length),
      };
    },
  }),
  fiche({
    id: "extraire-zones-midi", nom: "Extraire zones MIDI (sélecteur)", nomEn: "Extract MIDI Zones (Selector)",
    univers: "Traitement", famille: "Montage",
    resume: "Garde d'un fichier MIDI ou d'une séquence les passages désignés par des zones, bout à bout ou à leur place.",
    resumeEn: "Keeps from a MIDI file or a sequence the passages that zones designate, end to end or in place.",
    notice: "Ce composant garde d'un fichier MIDI les passages que désignent des zones. Les zones arrivent "
      + "sur l'entrée « Zones », en secondes ; la carte des tempos du fichier les place dans le fichier.\n\n"
      + "Toutes les pistes et tous les canaux sont gardés : la coupe se fait dans le temps, et dans les "
      + "hauteurs sous une zone qui les borne, comme dit plus bas. Le "
      + "format du fichier, son nombre de pistes et sa division restent ceux du fichier reçu.\n\n"
      + "Au début de chaque passage, ce qui est en vigueur à cet instant est réémis : tempo, mesure, "
      + "tonalité, banque et programme, dernière valeur de chaque contrôleur, pitch bend, pression, "
      + "paramètres RPN et NRPN, nom de la piste. Ce qui tombe dans le passage y reste à son instant ; ce "
      + "qui le suit est écarté. Une pédale de maintien enfoncée à la fin d'un passage y est relâchée. Un "
      + "réglage touché par un passage précédent, et que le suivant ne reçoit pas, reprend sa valeur par "
      + "défaut. Les messages système exclusifs d'avant un passage ne sont pas réémis.\n\n"
      + "« Mode » garde les zones reçues, ou à l'inverse ce qui est entre elles jusqu'à la fin du fichier.\n\n"
      + "Une zone qui borne les hauteurs, tracée en rectangle sur le sélecteur, ne garde que les notes de sa "
      + "plage, lue sur le numéro de note ; ce qui n'est pas une note suit le temps du passage. Deux zones qui "
      + "se recouvrent « À leur place » forment un passage où chacune prend ses hauteurs. En mode inverse, une "
      + "telle zone n'ôte pas son temps : elle ôte les notes de sa plage qui y attaquent, et le reste sonne.\n\n"
      + "« Notes à cheval » décide du sort d'une note qui franchit un bord. « Raccourcies » : la note "
      + "appartient au passage de son attaque, et sa fin est coupée au bord. « Entières » : même "
      + "appartenance, et la note garde sa longueur, quitte à déborder sur la suite. « Coupées aux bords » : "
      + "tout ce qui sonne dans le passage, une note commencée avant lui étant rattaquée à son début. "
      + "« Contenues » : seulement les notes entièrement dans le passage.\n\n"
      + "« Placement » met les passages « Bout à bout », dans l'ordre où les zones arrivent, le premier "
      + "commençant à zéro ; une zone répétée, ou qui en recouvre une autre, répète le passage. « À leur "
      + "place », chaque passage garde son instant et le silence reste entre eux ; deux zones qui se "
      + "recouvrent y sont réunies.\n\n"
      + "« Zone » vaut 0 pour garder toutes les zones, ou le rang d'une seule, compté à partir de un parmi "
      + "celles que donne le mode.\n\n"
      + "L'entrée « Séquence » reçoit des notes au lieu d'un fichier, ou en plus de lui ; la sortie "
      + "« Séquence » en rend les passages, par les mêmes règles. Les hauteurs hors du demi-ton, le canal, la "
      + "voix et l'écart de chaque note sont gardés. La durée de l'extrait est celle de ses passages, silence "
      + "de fin compris, et en mode inverse la séquence va jusqu'à sa durée voulue. L'écriture mesurée de la "
      + "séquence, que la coupe rendrait fausse, n'est pas gardée.\n\n"
      + "La sortie « MIDI » rend le fichier. La sortie « Zones » rend la place de chaque passage dans ce "
      + "fichier, en secondes, ou dans la séquence quand aucun fichier n'est reçu.",
    noticeEn: "This component keeps from a MIDI file the passages that zones designate. The zones arrive on "
      + "the « Zones » input, in seconds; the file's tempo map places them in the file.\n\n"
      + "Every track and every channel is kept: the cut is made in time, and in pitch under a zone that "
      + "bounds the pitches, as said below. The file's format, its "
      + "number of tracks and its division stay those of the received file.\n\n"
      + "At the start of each passage, what is in force at that instant is sent again: tempo, time "
      + "signature, key signature, bank and program, last value of each controller, pitch bend, pressure, "
      + "RPN and NRPN parameters, track name. What falls inside the passage stays at its instant; what "
      + "follows it is dropped. A sustain pedal held down at the end of a passage is released there. A "
      + "setting touched by an earlier passage, and that the next one does not receive, goes back to its "
      + "default value. System exclusive messages from before a passage are not sent again.\n\n"
      + "« Mode » keeps the received zones, or conversely what lies between them up to the end of the file.\n\n"
      + "A zone that bounds the pitches, drawn as a rectangle on the selector, keeps only the notes of its "
      + "range, read on the note number; what is not a note follows the time of the passage. Two zones that "
      + "overlap « In place » form one passage where each takes its own pitches. In inverse mode, such a zone "
      + "does not remove its time: it removes the notes of its range that start in it, and the rest sounds.\n\n"
      + "« Straddling notes » decides the fate of a note that crosses an edge. « Shortened »: the note "
      + "belongs to the passage of its attack, and its end is cut at the edge. « Whole »: same membership, "
      + "and the note keeps its length, even if it overflows into what follows. « Cut at the edges »: "
      + "everything that sounds in the passage, a note begun before it being struck again at its start. "
      + "« Contained »: only the notes entirely inside the passage.\n\n"
      + "« Placement » puts the passages « End to end », in the order the zones arrive, the first one "
      + "starting at zero; a repeated zone, or one that overlaps another, repeats the passage. « In "
      + "place », each passage keeps its instant and the silence stays between them; two overlapping "
      + "zones are joined there.\n\n"
      + "« Zone » is 0 to keep every zone, or the rank of a single one, counted from one among those the "
      + "mode gives.\n\n"
      + "The « Sequence » input receives notes instead of a file, or as well as one; the « Sequence » output "
      + "renders their passages, by the same rules. Pitches off the semitone, and the channel, voice and "
      + "bend offset of each note are kept. The duration of the extract is that of its passages, final "
      + "silence included, and in inverse mode the sequence runs up to its intended duration. The measured "
      + "writing of the sequence, which the cut would make wrong, is not kept.\n\n"
      + "The « MIDI » output renders the file. The « Zones » output renders the place of each passage in "
      + "that file, in seconds, or in the sequence when no file is received.",
    // LA SÉQUENCE EST LE TROISIÈME PORT, de chaque côté (D10, lot 4) : un graphe enregistré avant elle
    // garde ses câbles aux rangs 0 et 1. Le fichier n'est plus requis, puisqu'une séquence suffit.
    entrees: [
      { nom: "MIDI", nomEn: "MIDI", type: "midi", requis: false },
      { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" },
      { nom: "Séquence", nomEn: "Sequence", type: "sequence", requis: false },
    ],
    sorties: [
      { nom: "MIDI", nomEn: "MIDI", type: "midi" },
      { nom: "Zones", nomEn: "Zones", type: "controle", sousType: "zones" },
      { nom: "Séquence", nomEn: "Sequence", type: "sequence" },
    ],
    parametres: [
      { nom: "Mode", nomEn: "Mode", type: "choix",
        options: ["Zones sélectionnées", "Zones non sélectionnées"], optionsEn: ["Selected zones", "Unselected zones"],
        optionIds: ["selected", "unselected"], defaut: "Zones sélectionnées", defautEn: "Selected zones",
        doc: "Garde les zones reçues, ou à l'inverse ce qui est entre elles, jusqu'à la fin du fichier.",
        docEn: "Keeps the received zones, or conversely what lies between them, up to the end of the file." },
      { nom: "Notes à cheval", nomEn: "Straddling notes", type: "choix",
        options: ["Raccourcies", "Entières", "Coupées aux bords", "Contenues"],
        optionsEn: ["Shortened", "Whole", "Cut at the edges", "Contained"],
        optionIds: [...NOTES_A_CHEVAL], defaut: "Raccourcies", defautEn: "Shortened",
        doc: "Le sort d'une note qui franchit un bord. « Raccourcies » et « Entières » la rangent au passage de son attaque, coupée au bord ou entière. « Coupées aux bords » prend tout ce qui sonne dans le passage. « Contenues » ne prend que les notes entièrement dedans.",
        docEn: "The fate of a note that crosses an edge. « Shortened » and « Whole » put it in the passage of its attack, cut at the edge or whole. « Cut at the edges » takes everything that sounds in the passage. « Contained » takes only the notes entirely inside." },
      { nom: "Placement", nomEn: "Placement", type: "choix",
        options: ["Bout à bout", "À leur place"], optionsEn: ["End to end", "In place"],
        optionIds: ["bout-a-bout", "a-leur-place"], defaut: "Bout à bout", defautEn: "End to end",
        doc: "« Bout à bout » enchaîne les passages dans l'ordre des zones, à partir de zéro. « À leur place » garde l'instant de chacun et le silence entre eux.",
        docEn: "« End to end » chains the passages in the order of the zones, from zero. « In place » keeps each one's instant and the silence between them." },
      { nom: "Zone", nomEn: "Zone", type: "nombre", plage: [0, 64], pas: 1, defaut: 0,
        doc: "0 garde toutes les zones ; un nombre garde la zone de ce rang seule, compté à partir de un parmi celles que donne le mode.",
        docEn: "0 keeps every zone; a number keeps the zone of that rank alone, counted from one among those the mode gives." },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0);
      const seq = ctx.entree(2);
      const aFichier = fichier instanceof File, aSequence = estSequence(seq);
      if (!aFichier && !aSequence) return { valeurs: [null, null, null], message: traduire("msg.extraireZonesMidi.niMidiNiSequence") };
      const zones = zonesValides(ctx.entree(1));
      if (zones.length === 0) return { valeurs: [null, null, null], message: traduire("msg.aucune_zone_re_ue_branchez_le_s_lecteur_multi_zones") };
      const notesACheval = ctx.paramTexte("Notes à cheval", "raccourcies") as NotesACheval;
      const options: OptionsZones = {
        mode: ctx.paramTexte("Mode", "selected") === "unselected" ? "unselected" : "selected",
        notesACheval: NOTES_A_CHEVAL.includes(notesACheval) ? notesACheval : "raccourcies",
        placement: (ctx.paramTexte("Placement", "bout-a-bout") === "a-leur-place" ? "a-leur-place" : "bout-a-bout") as PlacementZones,
        zone: Math.max(0, Math.round(ctx.paramNombre("Zone", 0))),
      };
      let r: ExtraitMidi | null = null;
      if (aFichier) {
        try {
          r = extraireZonesMidi(new Uint8Array(await fichier.arrayBuffer()), zones, options);
        } catch (e) {
          return { valeurs: [null, null, null], message: traduire("msg.extraireZonesMidi.illisible", e instanceof Error ? e.message : String(e)) };
        }
      }
      const rs = aSequence ? extraireZonesSequence(seq, zones, options) : null;
      // UN ÉCHEC DE L'UN EST L'ÉCHEC DU NŒUD : les deux lisent les mêmes zones par la même règle, et
      // rendre l'un sans l'autre laisserait croire que le second n'était pas branché.
      const echec = [r, rs].find((x) => x && !x.ok);
      if (echec && !echec.ok) {
        return {
          valeurs: [null, null, null],
          message: echec.raison === "zone-absente"
            ? traduire("msg.extraireZonesMidi.zoneAbsente", options.zone, echec.nombre)
            : traduire("msg.aucune_zone_extraite"),
        };
      }
      const midi = r?.ok ? new File([r.octets as BlobPart], `${(fichier as File).name.replace(/\.midi?$/i, "")}-zones.mid`, { type: "audio/midi" }) : null;
      const sequence = rs?.ok ? rs.sequence : null;
      // LA SORTIE « ZONES » EST CELLE DU FICHIER quand il y en a un : c'est elle que lisent les nœuds en
      // aval d'un rendu audio de ce fichier.
      const ref = r?.ok ? r : rs?.ok ? rs : null;
      const messages = [
        r?.ok ? traduire("msg.extraireZonesMidi.resultat", r.zones.length, r.notes, r.duree.toFixed(2)) : null,
        rs?.ok ? traduire("msg.extraireZonesMidi.resultatSequence", rs.zones.length, rs.notes, rs.duree.toFixed(2)) : null,
      ].filter((m): m is string => m !== null);
      return { valeurs: [midi, ref?.ok ? ref.zones : null, sequence], message: messages.join(" ; ") };
    },
  }),
] as FicheAudio[]).map(avecDoc);
