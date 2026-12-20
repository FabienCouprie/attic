// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
import type { Tokeniseur } from "./tokenizer.mjs";

/** Une génération demandée : sa consigne en jetons, et des réglages que seule `decodeLoop` lit. */
export interface Demande { prompt: number[] }

export type DecodeurMidigenai = (
  spec: Demande,
  options?: { onToken?: (jeton: number, rang: number) => void; signal?: AbortSignal },
) => Promise<number[]>;

/** Les réglages d'un tirage. `seed` nul : le module tire sa graine. */
export interface Tirage {
  temperature?: number;
  topK?: number;
  seed?: number | null;
  signal?: AbortSignal;
  onToken?: (jeton: number, rang: number) => void;
}

export class Generator {
  constructor(tokenizer: Tokeniseur, decode: DecodeurMidigenai, options?: { maxSeqLen?: number });
  /** Les jetons que le modèle lit, réponse comprise. */
  maxSeqLen: number;
  barId: number;
  eosId: number;
  headerIdsFor(noms: string[]): number[];
  /** Les jetons qui suivent `corps`. Une consigne trop longue y est coupée PAR LA FIN. */
  continueIds(corps: readonly number[], options?: Tirage & { header?: number[]; maxNewTokens?: number; minNewTokens?: number }): Promise<number[]>;
  /** Les jetons d'une partie jouée avec la consigne. `banIds` : ceux que la réponse n'écrira pas. */
  accompany(consigne: readonly number[], mesures: number, options: Tirage & { header?: number[]; banIds: number[] }): Promise<number[]>;
}

/** Les jetons réservés à la réponse d'un accompagnement. */
export function accompanimentBudget(jetonsDeLaConsigne: number, mesures: number): number;
