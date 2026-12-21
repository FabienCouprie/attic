// audio/apprentissage/parts.ts — Les trois parts d'un corpus, dans l'ordre où l'écran les montre.
//
// À PART DE `partage.ts` : une vue qui l'importerait emporterait le calcul du partage dans le morceau de
// l'interface.

import type { Part } from "./partage";

export const PARTS = ["apprentissage", "validation", "test"] as const satisfies readonly Part[];
