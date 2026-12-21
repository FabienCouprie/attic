// audio/soundhelix-mesure.ts — La mesure et le tempo d'un morceau de SoundHelix dans un fichier MIDI :
// écrits, puis relus, que le temps soit une noire ou une noire pointée.
//
// LE CHANTIER COMPTE EN TEMPS, LE FICHIER EN NOIRES. Un morceau a tant de temps par mesure, tant de tics
// par temps, et un tempo en temps par minute. Le fichier MIDI, lui, a une résolution et un tempo par
// noire, et une signature. Les deux se confondent quand le temps est une noire. En 6/8 et en 12/8 le
// temps est une noire pointée : le fichier s'annonçait en 2/4 et en 4/4, au bon rythme mais sous une
// mesure fausse, relevé par Fabien le 2026-12-21 et corrigé ici.
//
// LE TEMPS SE RELIT DANS LE CHAMP « METRONOME » de la signature, le nombre d'horloges MIDI d'un
// battement, à vingt-quatre par noire : trente-six disent la noire pointée. Un fichier en 6/8 venu
// d'ailleurs, qui y laisse vingt-quatre, garde la lecture qu'il avait, un temps par noire.

import type { MidiEvent } from "midi-file";

/** Les horloges MIDI d'une noire, l'unité du champ « metronome ». */
const HORLOGES_PAR_NOIRE = 24;

/** Ce que vaut un temps ternaire, une noire pointée. */
const NOIRES_PAR_TEMPS_TERNAIRE = 1.5;

export interface MesureDuMorceau {
  ticsParTemps: number;
  /** En temps par minute. */
  tempo: number;
  tempsParMesure: number;
  /** Vrai quand le temps est une noire pointée ; absent, il est une noire. */
  ternaire?: boolean;
}

/** Les noires d'un temps. */
const noiresParTemps = (ternaire: boolean | undefined): number => (ternaire ? NOIRES_PAR_TEMPS_TERNAIRE : 1);

/**
 * Les tics d'une noire : la résolution du fichier. Un temps ternaire se coupe en trois, et sa grille est
 * un multiple de trois (`grilleDuTemps`), si bien que le nombre rendu est entier.
 */
export const ticsParNoire = (m: Pick<MesureDuMorceau, "ticsParTemps" | "ternaire">): number =>
  Math.round(m.ticsParTemps / noiresParTemps(m.ternaire));

/** La grille d'un temps : celle demandée, triplée quand un temps ternaire n'y trouve pas ses trois parts. */
export const grilleDuTemps = (ticsParTemps: number, ternaire: boolean): number =>
  (ternaire && ticsParTemps % 3 !== 0 ? ticsParTemps * 3 : ticsParTemps);

/** Le tempo et la signature qui ouvrent le fichier. */
export function enteteDeMesure(m: MesureDuMorceau): MidiEvent[] {
  const noires = noiresParTemps(m.ternaire);
  return [
    { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: Math.round(60_000_000 / (m.tempo * noires)) },
    { deltaTime: 0, meta: true, type: "timeSignature", numerator: m.ternaire ? 3 * m.tempsParMesure : m.tempsParMesure,
      denominator: m.ternaire ? 8 : 4, metronome: HORLOGES_PAR_NOIRE * noires, thirtyseconds: 8 },
  ];
}

/** Une signature telle que le fichier l'écrit. */
export interface SignatureLue { numerator: number; denominator: number; metronome?: number }

/** La mesure d'un fichier relu, depuis sa résolution, son tempo en noires par minute et sa signature. */
export function mesureLue(ppq: number, noiresParMinute: number, s: SignatureLue | null): Required<MesureDuMorceau> {
  const ternaire = s !== null && s.denominator === 8 && s.numerator > 3 && s.numerator % 3 === 0
    && s.metronome === HORLOGES_PAR_NOIRE * NOIRES_PAR_TEMPS_TERNAIRE && ppq % 2 === 0;
  if (!ternaire) return { ticsParTemps: ppq, tempo: noiresParMinute, tempsParMesure: s?.numerator ?? 4, ternaire };
  return { ticsParTemps: ppq * NOIRES_PAR_TEMPS_TERNAIRE, tempo: noiresParMinute / NOIRES_PAR_TEMPS_TERNAIRE,
    tempsParMesure: s.numerator / 3, ternaire };
}
