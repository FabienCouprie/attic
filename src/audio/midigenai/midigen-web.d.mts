// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
import type { Demande } from "./generator.mjs";

export function decodeLoop(
  step: (ids: number[]) => Promise<Float32Array>,
  spec: Demande,
  options?: { onToken?: (jeton: number, rang: number) => void; signal?: AbortSignal },
): Promise<number[]>;
