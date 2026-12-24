// audio/midi.ts — Ce qu'un fichier MIDI contient, et comment on le lit.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage.

import { parseMidi } from "./lire-midi";
import { CONTROLEURS_DE_HAUTEUR, ecartAuTick, ecartsParCanal, moletteDeNote, type ReglageHauteur } from "./midi-pitch-bend";
import { instrumentAuTick, instrumentsParCanal, type ReglageInstrument } from "./midi-programmes";
import type { ChangementEcart } from "./note";

export interface NoteMidi {
  note: number;
  velocite: number;
  debut: number;
  fin: number;
  canal: number;
  /**
   * L'écart de hauteur, en demi-tons, que le pitch bend de son canal porte au départ de la note.
   * Absent quand il est nul ; la hauteur jouée à l'attaque est `note + ecart`. Voir `Note.ecart`.
   */
  ecart?: number;
  /** Les changements de cet écart après l'attaque, quand la molette bouge pendant la note. Voir `Note.molette`. */
  molette?: readonly ChangementEcart[];
  /**
   * L'instrument en vigueur à l'attaque de la note, quand son canal en change en route. Absent quand
   * c'est celui que `canauxInstrument` donne au canal, donc toujours absent d'un fichier à un seul
   * programme par canal. Voir `midi-programmes.ts`.
   */
  instrument?: InstrumentCanal;
}


export interface InstrumentCanal {
  programme: number;
  banque: number;
}

/**
 * Un changement du volume (CC 7), du panoramique (CC 10), de l'expression (CC 11), de la pédale de
 * maintien (CC 64), de la pédale tonale (CC 66), de l'envoi de réverbe (CC 91) ou une remise à zéro des
 * contrôleurs (CC 121) sur un canal, à son instant en secondes. Les rendus en tirent l'atténuation et la
 * place de chaque voix au fil du temps (voir `sf2-controleurs.ts`), la fin de son son (voir
 * `midi-pedales.ts`), et son envoi vers la salle (voir `reverbe-de-bus.ts`).
 */
export interface ChangementControleur {
  instant: number;
  controleur: number;
  valeur: number;
}

/**
 * Les contrôleurs que les rendus lisent : volume, panoramique, expression, les deux pédales
 * (`midi-pedales.ts`), envoi de réverbe (CC 91, `reverbe-de-bus.ts`), remise à zéro.
 */
const CONTROLEURS_DU_RENDU = new Set([7, 10, 11, 64, 66, 91, 121]);

/**
 * La banque d'un canal, de ses deux contrôleurs de sélection : CC 0 (`msb`) et CC 32 (`lsb`).
 *
 * UN CC0 DE 2 OU PLUS SE LIT COMME LE LIT FLUIDSYNTH PAR DÉFAUT, en mode « gs » : la banque est CC0,
 * et CC32, la « map » des cartes GS, est ignoré. Un SoundFont range ses banques de 0 à 127, et 128
 * pour les kits (SF2 2.04, §7.2), et ses variations sont celles du GS : FluidR3 range
 * « Detuned EP 1 » en 8.4. Lus sur 14 bits, une variation GS (CC0 = 8) devenait 1024, un en-tête
 * GM2 15488 (121) ou 15360 (120), un kit XG 16256 (127), et `sf2-repli.ts` jouait le kit 128.0 :
 * relevé le 2026-12-04, la 8.4 de FluidR3 et un fichier GM2 entier sonnaient en batterie, ce
 * qu'aucun des cinq modes de banque de FluidSynth 2.6.3 ne fait. Au canal dix, 120 et 127
 * deviennent le kit de leur programme (`midi-canal-percussion.ts`) ; 121, absent, joue le même
 * programme en banque 0.
 *
 * UN CC0 DE 0 OU 1 SE LIT TOUJOURS SUR 14 BITS, CC0 × 128 + CC32 : c'est tout ce qu'Attic écrivait
 * pour une banque inférieure à 256 jusqu'au 2026-12-05, et ce qu'il écrit encore pour les banques 0
 * et 1 et pour un kit hors du canal dix (`controlesDeBanque`, `midi-ecriture.ts`). Aucun fichier déjà
 * écrit ne change donc de lecture : ni le kit écrit CC0 = 1, CC32 = 0, ni la nappe écrite CC0 = 0,
 * CC32 = 64. Décision de Fabien du 2026-12-04, premier temps de la convention de banque ; le second,
 * l'écriture en CC0 seul, est dans `controlesDeBanque`.
 */
function banqueDesControleurs(msb: number, lsb: number): number {
  return msb >= 2 ? msb : msb * 128 + lsb;
}

// L'ordre des événements dans un tick vit dans `midi-ordre.ts`, un module SANS aucun import :
// le worker Magenta s'en sert, et il ne doit pas tirer `i18n.tsx` derrière lui. Réexporté ici pour
// que les sept écrivains MIDI qui l'employaient ne changent pas d'adresse.
export { comparerEvenementsMidi } from "./midi-ordre";

/** Ce que `midi-file` lit d'un fichier : les pistes et leurs événements, avant toute analyse. */
export async function midiDuFichier(fichier: Blob): Promise<ReturnType<typeof parseMidi>> {
  return parseMidi(new Uint8Array(await fichier.arrayBuffer()));
}

/**
 * Un fichier MIDI lu en notes, durée totale et instruments par canal.
 *
 * C'EST LE CHEMIN DE LECTURE, ET IL ÉTAIT ÉCRIT VINGT-DEUX FOIS À LA MAIN (relevé du 2026-10-31,
 * lot 4 de la revue) : `analyserMidi(parseMidi(new Uint8Array(await fichier.arrayBuffer())))`,
 * dans quatorze composants, deux vues et deux modules du domaine, dont cinq fonctions `notesDuMidi`
 * au corps identique. Une lecture qui change — un en-tête à tolérer, une erreur à nommer — ne doit
 * avoir qu'un endroit où changer.
 */
export async function lireMidi(fichier: Blob): Promise<ReturnType<typeof analyserMidi>> {
  return analyserMidi(await midiDuFichier(fichier));
}

/**
 * Les notes d'un MIDI d'entrée, ou `null` si rien n'est branché.
 *
 * Les composants qui lisent un MIDI facultatif partagent cette lecture, donc la même tolérance : ce
 * qui n'est pas un fichier rend `null`, et c'est au composant de dire qu'il n'a rien reçu.
 */
export async function notesDuMidi(fichier: unknown): Promise<NoteMidi[] | null> {
  if (!(fichier instanceof File)) return null;
  return (await lireMidi(fichier)).notes;
}

export function analyserMidi(midi: ReturnType<typeof parseMidi>): {
  notes: NoteMidi[];
  dureeTotale: number;
  /** Par canal, le dernier instrument lu. Une note qui en joue un autre porte le sien : `NoteMidi.instrument`. */
  canauxInstrument: Map<number, InstrumentCanal>;
  /** Par canal, ses changements de volume, d'expression et ses remises à zéro, dans l'ordre du temps. */
  controleurs: Map<number, ChangementControleur[]>;
  /**
   * L'instant du dernier événement du fichier, fin de piste comprise, en secondes : une pédale que le
   * fichier ne relève pas s'y relève (`midi-pedales.ts`). `dureeTotale`, elle, finit avec la dernière note.
   */
  finDuFichier: number;
} {
  const tpm = midi.header.ticksPerBeat ?? 480;
  const controlesEnTicks: { tick: number; canal: number; controleur: number; valeur: number }[] = [];
  const reglagesHauteur: ReglageHauteur[] = [];
  const reglagesInstrument: ReglageInstrument[] = [];
  const changementsTempo: { tick: number; tempo: number }[] = [{ tick: 0, tempo: 500000 }];
  const canauxInstrument = new Map<number, InstrumentCanal>();
  const bankMsb = new Map<number, number>();
  const bankLsb = new Map<number, number>();
  for (let c = 0; c < 16; c++) {
    canauxInstrument.set(c, { programme: 0, banque: 0 });
    bankMsb.set(c, 0);
    bankLsb.set(c, 0);
  }

  let tickFinal = 0;
  for (const piste of midi.tracks) {
    let tick = 0;
    for (const evt of piste) {
      tick += evt.deltaTime;
      tickFinal = Math.max(tickFinal, tick);
      if (evt.type === "setTempo") changementsTempo.push({ tick, tempo: evt.microsecondsPerBeat });
      if (evt.type === "pitchBend") reglagesHauteur.push({ tick, canal: evt.channel, valeur: evt.value });
      if (evt.type === "controller" && CONTROLEURS_DE_HAUTEUR.has(evt.controllerType)) {
        reglagesHauteur.push({ tick, canal: evt.channel, controleur: evt.controllerType, valeur: evt.value });
      }
      if (evt.type === "programChange") {
        const inst = canauxInstrument.get(evt.channel) ?? { programme: 0, banque: 0 };
        canauxInstrument.set(evt.channel, { ...inst, programme: evt.programNumber });
        reglagesInstrument.push({ tick, canal: evt.channel, genre: "programme", valeur: evt.programNumber });
      }
      if (evt.type === "controller") {
        const canal = evt.channel;
        if (CONTROLEURS_DU_RENDU.has(evt.controllerType)) {
          controlesEnTicks.push({ tick, canal, controleur: evt.controllerType, valeur: evt.value });
        }
        if (evt.controllerType === 0) {
          bankMsb.set(canal, evt.value);
          reglagesInstrument.push({ tick, canal, genre: "msb", valeur: evt.value });
          const inst = canauxInstrument.get(canal) ?? { programme: 0, banque: 0 };
          canauxInstrument.set(canal, { ...inst, banque: banqueDesControleurs(bankMsb.get(canal) ?? 0, bankLsb.get(canal) ?? 0) });
        } else if (evt.controllerType === 32) {
          bankLsb.set(canal, evt.value);
          reglagesInstrument.push({ tick, canal, genre: "lsb", valeur: evt.value });
          const inst = canauxInstrument.get(canal) ?? { programme: 0, banque: 0 };
          canauxInstrument.set(canal, { ...inst, banque: banqueDesControleurs(bankMsb.get(canal) ?? 0, bankLsb.get(canal) ?? 0) });
        }
      }
    }
  }
  changementsTempo.sort((a, b) => a.tick - b.tick);

  function tickEnSecondes(tick: number): number {
    let sec = 0;
    for (let i = 0; i < changementsTempo.length - 1; i++) {
      const c = changementsTempo[i];
      const p = changementsTempo[i + 1];
      if (tick <= p.tick) return sec + ((tick - c.tick) / tpm) * (c.tempo / 1_000_000);
      sec += ((p.tick - c.tick) / tpm) * (c.tempo / 1_000_000);
    }
    const dernier = changementsTempo[changementsTempo.length - 1];
    return sec + ((tick - dernier.tick) / tpm) * (dernier.tempo / 1_000_000);
  }

  const notes: NoteMidi[] = [];
  let dureeMax = 0;
  // L'ÉCART DU PITCH BEND, AU DÉPART DE CHAQUE NOTE : voir `midi-pitch-bend.ts`. Le numéro de note
  // reste la touche ; un fichier sans bend rend les notes d'avant, sans le champ.
  const ecarts = ecartsParCanal(reglagesHauteur);
  // L'INSTRUMENT DE CHAQUE NOTE, À SON ATTAQUE, quand son canal en change : voir `midi-programmes.ts`.
  const instruments = instrumentsParCanal(reglagesInstrument, banqueDesControleurs);
  const instrumentDe = (canal: number, tick: number): { instrument?: InstrumentCanal } => {
    const liste = instruments.get(canal);
    if (!liste) return {};
    const instrument = instrumentAuTick(liste, tick), duCanal = canauxInstrument.get(canal);
    return instrument.programme === duCanal?.programme && instrument.banque === duCanal.banque ? {} : { instrument };
  };

  // UNE NOTE SE FERME AVEC SA MOLETTE, les changements de l'écart de son canal entre son attaque et une
  // seconde après sa fin (`moletteDeNote`). Sans changement, la note est celle d'avant, sans le champ.
  const fermer = (actif: { note: Omit<NoteMidi, "fin">; tick: number }, tickFin: number): void => {
    const t = tickEnSecondes(tickFin);
    const molette = moletteDeNote(ecarts.get(actif.note.canal), actif.tick, tickFin, tickEnSecondes);
    notes.push({ ...actif.note, fin: t, ...(molette ? { molette } : {}) });
    if (t > dureeMax) dureeMax = t;
  };

  for (const piste of midi.tracks) {
    let tick = 0;
    const actifs = new Map<string, { note: Omit<NoteMidi, "fin">; tick: number }>();

    for (const evt of piste) {
      tick += evt.deltaTime;
      if (evt.type === "noteOn" && evt.velocity > 0) {
        const t = tickEnSecondes(tick);
        const cle = `${evt.channel}-${evt.noteNumber}`;
        const existant = actifs.get(cle);
        if (existant) fermer(existant, tick);
        const ecart = ecartAuTick(ecarts.get(evt.channel), tick);
        actifs.set(cle, { tick, note: { note: evt.noteNumber, debut: t, velocite: evt.velocity, canal: evt.channel, ...(ecart !== 0 ? { ecart } : {}), ...instrumentDe(evt.channel, tick) } });
      }
      if (evt.type === "noteOff" || (evt.type === "noteOn" && evt.velocity === 0)) {
        const cle = `${evt.channel}-${evt.noteNumber}`;
        const actif = actifs.get(cle);
        if (actif) {
          actifs.delete(cle);
          fermer(actif, tick);
        }
      }
      if (evt.type === "endOfTrack") {
        for (const [, actif] of actifs) fermer(actif, tick);
        actifs.clear();
      }
    }
  }

  // Le tri est stable : deux changements du même tick gardent l'ordre de leur piste.
  const controleurs = new Map<number, ChangementControleur[]>();
  for (const c of [...controlesEnTicks].sort((a, b) => a.tick - b.tick)) {
    const liste = controleurs.get(c.canal) ?? [];
    liste.push({ instant: tickEnSecondes(c.tick), controleur: c.controleur, valeur: c.valeur });
    controleurs.set(c.canal, liste);
  }

  return { notes, dureeTotale: dureeMax, canauxInstrument, controleurs, finDuFichier: tickEnSecondes(tickFinal) };
}


