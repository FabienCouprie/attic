// audio/midi-montage.ts — Joindre, boucler, filtrer, rendre.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { sf2Chargee } from "../plugins/soundfontGlobal";
import { traduire } from "../i18n";
import { analyserMidi } from "./midi";
import { notesTenuesParLesPedales } from "./midi-pedales";
import { notesParInstrument } from "./midi-programmes";
import { mixerCouche, mixerCoucheAsync, normaliserBufferAsync, rendreAvecSF2, rendreAvecSF2Async, type NoteAuRang } from "./midi-soundfont";
import { SouffleDeRendu, type RenduCoopératif } from "./souffle-de-rendu";
import { joindreMorceaux } from "./midi-jointure";
import { frequenceDeTravail } from "./frequence-de-travail";
import { frequenceDeNoteMidi } from "./commun";
import { ajouterBatterieSynthetisee, rangDemande, voieDuCanal } from "./midi-canal-percussion";
import { noterRang, noterSynthetiseur, presetDuRang } from "./sf2-repli";
import { separerPercussions } from "./sequence-percussion";
import { BusDeReverbe, type Salle } from "./reverbe-de-bus";
import { ecartDe, hauteurJouee, type Note } from "./note";
import { enveloppeDeNote } from "./enveloppe-de-note";
import { moletteBouge, tempsDePhase } from "./molette";
import type { StructureSF2 } from "./soundfont";

const octetsDe = async (fichier: File): Promise<Uint8Array> => new Uint8Array(await fichier.arrayBuffer());

/** Des morceaux mis l'un après l'autre, en un fichier d'une piste : le calcul est dans `midi-jointure.ts`. */
const enJointure = (morceaux: Uint8Array[], chevauchementSec: number): File =>
  new File([joindreMorceaux(morceaux, chevauchementSec) as BlobPart], "jointure.mid", { type: "audio/midi" });

/** Met deux fichiers MIDI l'un après l'autre, le second partant `chevauchementSec` secondes avant la fin
 * du premier, silence de fin compris. Chacun garde son tempo et ses réglages. */
export async function joindreMidi(
  fichier1: File,
  fichier2: File,
  chevauchementSec: number,
): Promise<File> {
  return enJointure([await octetsDe(fichier1), await octetsDe(fichier2)], chevauchementSec);
}

/** Répète un fichier MIDI un nombre de fois donné. Le fondu (en ms) est
 * interprété comme un chevauchement entre deux répétitions (0 = simple
 * concaténation). */
export async function bouclerMidi(
  fichier: File,
  repetitions: number,
  fonduMs: number,
): Promise<File> {
  const reps = Math.max(1, Math.round(repetitions));
  if (reps === 1) return fichier;
  const octets = await octetsDe(fichier);
  return enJointure(Array.from({ length: reps }, () => octets), fonduMs / 1000);
}

/** Filtre un fichier MIDI pour ne conserver que les canaux demandés.
 * Garde les méta-événements (tempo, signature) et les événements de canal
 * sélectionnés (note, programme, contrôleurs).
 *
 * LES INSTANTS SONT GARDÉS (décision de Fabien du 2026-12-04) : le délai d'un événement écarté passe
 * au suivant gardé. Sans ce report, tout ce qui suivait dans la piste avançait : sur un fichier de
 * format 0, deux canaux entrelacés dans une piste, le canal 1 rejouait sa seconde note à 0,50 s au lieu
 * de 1,00 s. LA FIN DE PISTE NE REPREND PAS CE DÉLAI : une piste vidée de ses notes finit où finit ce
 * qu'elle garde, comme avant, et un fichier à une piste par canal ressort identique à l'octet. */
export function filtrerCanauxMidi(bytes: Uint8Array, canaux: number[]): Uint8Array {
  const midi = parseMidi(bytes);
  const canauxSet = new Set(canaux);
  const tracks = midi.tracks.map((piste) => {
    const gardes: typeof piste = [];
    let report = 0;
    for (const evt of piste) {
      const deCanal = evt.type === "noteOn" || evt.type === "noteOff" || evt.type === "programChange" || evt.type === "controller";
      if (deCanal && !canauxSet.has(evt.channel)) {
        report += evt.deltaTime;
        continue;
      }
      gardes.push(report > 0 && evt.type !== "endOfTrack" ? { ...evt, deltaTime: evt.deltaTime + report } : evt);
      report = 0;
    }
    return gardes;
  });
  return new Uint8Array(writeMidi({ header: midi.header, tracks } as any));
}

export async function rendreMidi(
  fichier: File,
  mode: "FM/Oscillateurs" | "SoundFont",
  volume: number,
  instrument?: number,
  banque?: number,
  salle?: Salle,
  sf2?: StructureSF2,
  cooperatif?: RenduCoopératif,
): Promise<AudioBuffer> {
  const bytes = new Uint8Array(await fichier.arrayBuffer());
  return rendreMidiDepuisBytes(bytes, mode, volume, instrument, banque, salle, sf2, cooperatif);
}


/**
 * Le rendu d'un fichier MIDI, au SoundFont ou à la FM.
 *
 * LA SALLE EST FACULTATIVE, et seul le point d'écoute MIDI la donne (`reverbe-de-bus.ts`). Sans elle,
 * ou quand aucun canal n'y envoie rien, le rendu suit son chemin d'avant au bit près : les onze
 * autres fiches qui rendent un MIDI par ici ne la reçoivent pas.
 *
 * LE SOUNDFONT JOUÉ EST LE GLOBAL, SAUF QUAND L'APPELANT EN DONNE UN. Le point d'écoute MIDI passe le
 * SoundFont chargé augmenté des presets qu'il reçoit sur son câble (`sf2-fusion.ts`), pour son rendu
 * seulement : le SoundFont global n'en sait rien, et les autres appelants jouent ce qu'ils jouaient.
 *
 * CHAQUE NOTE JOUE L'INSTRUMENT QUE SON CANAL A REÇU EN DERNIER AVANT ELLE, et un canal peut donc en
 * changer en route (`midi-programmes.ts`). Un instrument imposé par l'appelant vaut pour toutes les notes,
 * le canal dix excepté, qui ne suit qu'un kit (`midi-canal-percussion.ts`).
 *
 * UN RANG ABSENT DU SOUNDFONT JOUE SON REMPLAÇANT GENERAL MIDI (`sf2-repli.ts`), et chaque
 * remplacement est noté, canal par canal, au recueil du nœud qui tourne : le moteur le dit.
 *
 * SANS `cooperatif`, LE RENDU TIENT LE FIL DE LA PAGE D'UN SEUL TENANT, une minute sur un morceau de cinq
 * mille notes : un composant le passe par `plugins/rendu-cooperatif.ts`. Le son est le même, au bit près.
 */
export async function rendreMidiDepuisBytes(
  bytes: Uint8Array,
  mode: "FM/Oscillateurs" | "SoundFont",
  volume: number,
  instrument?: number,
  banque?: number,
  salle?: Salle,
  sf2?: StructureSF2,
  cooperatif?: RenduCoopératif,
): Promise<AudioBuffer> {
  const midi = parseMidi(bytes);
  const lu = analyserMidi(midi);
  const { canauxInstrument, controleurs } = lu;

  if (lu.notes.length === 0) {
    const ctx = new OfflineAudioContext(2, Math.ceil(0.5 * frequenceDeTravail()), frequenceDeTravail());
    return ctx.startRendering();
  }

  // LES PÉDALES TIENNENT LE SON D'UNE NOTE AU-DELÀ DE SA TOUCHE (`midi-pedales.ts`) : chaque note rendue finit
  // au relâchement de la pédale qui la tient. Un fichier sans pédale rend les notes lues, au bit près.
  const notes = notesTenuesParLesPedales(lu.notes, controleurs, lu.finDuFichier);
  const dureeTotale = notes === lu.notes ? lu.dureeTotale : notes.reduce((m, n) => Math.max(m, n.fin), 0);
  const sr = frequenceDeTravail();
  // SANS PLANCHER D'UNE DEMI-SECONDE : un fichier plus court voyait son tampon allongé de silence
  // final jusqu'à 0,5 s. Un tampon AudioBuffer ne peut pas être vide : une durée nulle reçoit un
  // seul échantillon, et rien de plus.
  const duree = dureeTotale > 0 ? dureeTotale : 1 / sr;
  const vol = Math.max(0, Math.min(1, volume / 100));
  const salleOuverte = salle ? new BusDeReverbe(salle, sr, controleurs) : null;
  const bus = salleOuverte?.ouvert(notes.map((n) => n.canal)) ? salleOuverte : null;
  const souffle = new SouffleDeRendu(cooperatif);

  if (mode === "SoundFont") {
    const sf2Global = sf2 ?? sf2Chargee();
    if (!sf2Global) {
      throw new Error(traduire("msg.sf2.non.charge"));
    }
    console.log(`[attic] rendreMidiDepuisBytes utilise SF2 ${sf2 ? "reçu" : "global"} : ${sf2Global.nom} (${sf2Global.presets.length} presets, ${sf2Global.instruments.length} instruments, ${sf2Global.echantillons.length} échantillons)`);
    // Le mélange part de la durée du fichier et s'allonge de la queue la plus longue : `mixerCouche`.
    let master = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(duree * sr), sampleRate: sr });
      const canaux = [...new Set(notes.map((n) => n.canal))].sort((a, b) => a - b);
      // Les frappes du canal dix, quand le SoundFont n'a aucun kit : voir `midi-canal-percussion.ts`.
      const auSynthetiseur: typeof lu.notes = [];
      let notesVues = 0;
      for (const canal of canaux) {
        const nc = notes.filter((n) => n.canal === canal);
        if (!nc.length) continue;
        const baseNotes = notesVues;
        notesVues += nc.length;
        const coopCanal: RenduCoopératif | undefined = cooperatif && cooperatif.progres
          ? {
            ...cooperatif,
            progres: (fait, total) => cooperatif.progres?.(
              baseNotes + (total > 0 ? Math.round((fait / total) * nc.length) : nc.length),
              notes.length,
            ),
          }
          : cooperatif;
        const instCanal = canauxInstrument.get(canal) ?? { programme: 0, banque: 0 };
        const impose = { programme: instrument, banque };
        // CHAQUE NOTE JOUE L'INSTRUMENT EN VIGUEUR À SON ATTAQUE (`midi-programmes.ts`) : un canal qui en
        // change en route résout la voie de chacun, et rend toutes ses notes en une seule couche.
        const an: NoteAuRang[] = [];
        for (const { instrument: duFichier, notes: siennes } of notesParInstrument(nc, instCanal)) {
          const voie = voieDuCanal(sf2Global.presets, canal, duFichier, impose);
          const demande = rangDemande(canal, duFichier, impose);
          if (voie.voie === "synthetiseur") {
            console.log(`[attic] rendreMidiDepuisBytes canal ${canal} -> aucun kit en banque 128 -> synthétiseur de percussions (${siennes.length} notes)`);
            noterSynthetiseur(demande, canal);
            auSynthetiseur.push(...siennes);
            continue;
          }
          const { programme: prog, banque: bq } = voie;
          // Le rang demandé résolu par la règle du moteur : au canal dix, elle choisit le kit que
          // `voieDuCanal` a choisi ; ailleurs, le preset que `chercherZonesInstrument` jouera. Noté ici,
          // avec son canal, avant que `rendreAvecSF2` ne le note sans lui.
          const { preset } = presetDuRang(sf2Global.presets, demande.programme, demande.banque);
          noterRang(sf2Global.presets, demande, canal);
          const nomInst = preset ? sf2Global.instruments[preset.zones[0]?.instrumentIdx ?? 0]?.nom ?? "?" : "?";
          console.log(`[attic] rendreMidiDepuisBytes canal ${canal} -> programme ${prog} banque=${bq} -> preset "${preset?.nom ?? "?"}" -> instrument SF2 "${nomInst}" (${siennes.length} notes)`);
          const rang = { programme: prog, banque: bq };
          // L'écart du pitch bend suit la note jusqu'au rendu : voir `Note.ecart`.
          for (const n of siennes) an.push({ note: n.note, velocite: n.velocite, debut: n.debut, fin: n.fin, ...ecartDe(n), rang });
        }
        if (an.length === 0) continue;
        // Le volume, le panoramique et l'expression du canal suivent ses voix : voir `sf2-controleurs.ts`.
        // Chaque note porte son rang : le programme et la banque de l'appel n'en servent aucune.
        const couche = coopCanal
          ? await rendreAvecSF2Async(sf2Global, an, volume, 0, 0, controleurs.get(canal) ?? [], coopCanal, souffle)
          : rendreAvecSF2(sf2Global, an, volume, 0, 0, controleurs.get(canal) ?? []);
        bus?.ajouter(canal, couche.getChannelData(0), couche.getChannelData(1));
        master = await mixerCoucheAsync(master, couche, souffle);
      }
      master = await ajouterBatterie(master, auSynthetiseur, volume, bus);
      if (bus) master = await bus.retourner(master, cooperatif, souffle);
      await normaliserBufferAsync(master, souffle);
      return master;
    }


  // FM mode : écriture directe dans le buffer, sans nœuds Web Audio
  const length = Math.ceil(duree * sr);
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: sr });
  const gauche = buffer.getChannelData(0);
  const droite = buffer.getChannelData(1);

  // LE CANAL DIX N'EST PAS UNE HAUTEUR : ses frappes vont au synthétiseur de percussions, et les
  // autres canaux à la FM. Voir `midi-canal-percussion.ts`.
  const { frappes, hauteurs } = separerPercussions(notes);
  for (const [rang, n] of hauteurs.entries()) {
    await ecrireNoteFm(n, sr, vol, gauche, droite, souffle);
    cooperatif?.progres?.(rang + 1, hauteurs.length);
  }

  // LA SALLE REÇOIT LES CANAUX QUI Y ENVOIENT, rejoués chacun à part : le son sec reste écrit tel
  // qu'avant, note par note, dans le même ordre.
  if (bus) {
    const partG = new Float32Array(length), partD = new Float32Array(length);
    for (const canal of new Set(hauteurs.map((n) => n.canal ?? 0))) {
      if (!bus.envoie(canal)) continue;
      partG.fill(0);
      partD.fill(0);
      for (const n of hauteurs) if ((n.canal ?? 0) === canal) await ecrireNoteFm(n, sr, vol, partG, partD, souffle);
      bus.ajouter(canal, partG, partD);
    }
  }

  const rendu = await ajouterBatterie(buffer, frappes, volume, bus);
  return bus ? await bus.retourner(rendu, cooperatif, souffle) : rendu;
}

/**
 * Une note en FM, ajoutée aux deux voies : deux sinus, le modulateur à l'octave, une enveloppe ADSR.
 * Chaque échantillon se calcule de son seul rang dans la note : la couper en tranches n'y change rien.
 */
async function ecrireNoteFm(
  n: Note, sr: number, vol: number, gauche: Float32Array, droite: Float32Array, souffle: SouffleDeRendu,
): Promise<void> {
  const dureeNote = n.fin - n.debut;
  if (dureeNote <= 0.001) return;
  const freq = frequenceDeNoteMidi(hauteurJouee(n));
  const gain = (n.velocite / 127) * vol * 0.4;
  const ratio = 2;
  const idxMod = 3;
  const debutEch = Math.floor(n.debut * sr);
  const finEch = Math.min(debutEch + Math.ceil(dureeNote * sr), gauche.length);
  const enveloppe = enveloppeDeNote(dureeNote, { a: 0.005, d: 0.08, sVal: 0.7, r: 0.04 });
  // LA MOLETTE FAIT AVANCER LA PHASE au rapport de chaque bloc (`molette.ts`) ; sans elle, le temps de phase est `t`.
  const phase = moletteBouge(n) ? tempsDePhase(n, sr, finEch - debutEch, debutEch, n.debut) : null;

  await souffle.parTranches(finEch - debutEch, (de, a) => {
    for (let i = debutEch + de; i < debutEch + a; i++) {
      const t = (i - debutEch) / sr;
      const tp = phase ? phase[i - debutEch] / sr : t;
      const mod = idxMod * Math.sin(2 * Math.PI * freq * ratio * tp);
      const echantillon = Math.sin(2 * Math.PI * freq * tp + mod);
      const val = echantillon * gain * enveloppe(t);
      gauche[i] += val;
      droite[i] += val;
    }
  });
}

/**
 * Les frappes du synthétiseur de percussions, ajoutées au mélange, et leur part dans la salle.
 *
 * Sans salle ouverte sur leurs canaux, elles s'ajoutent au mélange comme avant. Sinon elles sont
 * rendues à part, sur la longueur du mélange, puis ajoutées : la même somme, au bit près, et une
 * part que la salle reçoit. Des frappes sur plusieurs canaux sont rejouées canal par canal pour la
 * salle seule, chacun à son envoi.
 */
async function ajouterBatterie(
  cible: AudioBuffer, frappes: readonly Note[], volume: number, bus: BusDeReverbe | null,
): Promise<AudioBuffer> {
  const canaux = new Set(frappes.map((n) => n.canal ?? 0));
  if (!bus || !bus.ouvert(canaux)) {
    await ajouterBatterieSynthetisee(cible, frappes, volume);
    return cible;
  }
  const seule = new AudioBuffer({ numberOfChannels: 2, length: cible.length, sampleRate: cible.sampleRate });
  await ajouterBatterieSynthetisee(seule, frappes, volume);
  if (canaux.size === 1) {
    bus.ajouter([...canaux][0], seule.getChannelData(0), seule.getChannelData(1));
  } else {
    for (const canal of canaux) {
      if (!bus.envoie(canal)) continue;
      const part = new AudioBuffer({ numberOfChannels: 2, length: cible.length, sampleRate: cible.sampleRate });
      await ajouterBatterieSynthetisee(part, frappes.filter((n) => (n.canal ?? 0) === canal), volume);
      bus.ajouter(canal, part.getChannelData(0), part.getChannelData(1));
    }
  }
  return mixerCouche(cible, seule);
}


