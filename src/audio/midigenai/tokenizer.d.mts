// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
import type { Partition } from "./midi.mjs";

export interface Tokeniseur {
  vocab: Map<string, number>;
  vocabSize: number;
  encode(score: Partition): number[];
  /** La partition que disent les jetons, à la résolution du modèle : une piste par instrument. */
  decode(ids: number[]): Partition;
}

export function loadTokenizer(params: unknown): Tokeniseur;
