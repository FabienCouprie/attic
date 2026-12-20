// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
import type { Generator, Tirage } from "./generator.mjs";
import type { Partition } from "./midi.mjs";
import type { Tokeniseur } from "./tokenizer.mjs";

export interface Accompagnement {
  bars: number;
  /** Le rang des pistes du passage que le modèle a lues. */
  conditionTracks: number[];
  /** Les jetons de la réponse, comptés depuis la première mesure retenue. */
  ids: number[][];
}

export interface Insertion {
  /** Le rang de la première mesure réécrite, compté depuis zéro. */
  start: number;
  bars: number;
  /** Les jetons de la réponse, comptés depuis cette mesure. */
  ids: number[][];
}

export class Midigen {
  constructor(gen: Generator);
  gen: Generator;
  tokenizer: Tokeniseur;
  /** `track` : les rangs des pistes que le modèle lit ; sans lui, la plus fournie. */
  accompany(midiBytes: Uint8Array, options?: Tirage & { bars?: number; instrument?: string | null; track?: number[] }): Promise<Accompagnement>;
  infill(midiBytes: Uint8Array, options: Tirage & { start: number; bars?: number }): Promise<Insertion>;
}

/** Les premières mesures d'un morceau, comptées depuis sa première note. */
export function prepareWindow(midiBytes: Uint8Array, bars: number): { window: Partition; bars: number; available: number };

/** Ce que l'insertion relit autour des mesures à réécrire, et leurs tics dans le morceau ; `start` compte depuis zéro. */
export function planInfill(midiBytes: Uint8Array, start: number, bars: number): { window(): Partition; spanTicks: [number, number]; score: Partition };

/** Le tic de chaque barre de mesure, de zéro à la fin de la dernière mesure. */
export function barEdges(partition: Partition): number[];

/** Les mesures entre deux tics, ramenées au tic zéro. Une note qui finit au bord ou après n'y est pas. */
export function window(partition: Partition, debut: number, fin: number): Partition;

/** Les pistes données, seules, avec les mesures du morceau. */
export function subscore(partition: Partition, pistes: readonly number[]): Partition;
