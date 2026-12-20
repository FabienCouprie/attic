// Déclarations des modules repris de midigenai/web (MIT), pour le compilateur TypeScript.
import type { Partition } from "./midi.mjs";

/** La famille d'un programme General MIDI, « Bass » pour 33, et « Drums » pour une batterie. */
export function familyOf(programme: number, batterie: boolean): string;

/** Les jetons d'en-tête d'un morceau : ses instruments, ses attributs, et le tempo donné au modèle. */
export function headerForScore(partition: Partition, options?: { tempo?: number | null }): string[];
