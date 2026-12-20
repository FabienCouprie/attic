// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
export interface Piste {
  name: string;
  program: number;
  isDrum: boolean;
  notes: { time: number; duration: number; pitch: number; velocity: number }[];
  controls: { time: number; number: number; value: number }[];
  pitchBends: { time: number; value: number }[];
  pedals: { time: number; duration: number }[];
  lyrics: { time: number; text: string }[];
}

/** Un morceau, en tics : `tpq` tics par noire. */
export interface Partition {
  tpq: number;
  tracks: Piste[];
  tempos: { time: number; mspq: number }[];
  timeSignatures: { time: number; numerator: number; denominator: number }[];
  keySignatures: { time: number; key: number; tonality: number }[];
  markers: { time: number; text: string }[];
}

export function parseMidi(octets: Uint8Array): Partition;
export function writeMidi(partition: Partition): Uint8Array;
export function scoreEnd(partition: Partition): number;
export function noteCount(partition: Partition): number;
