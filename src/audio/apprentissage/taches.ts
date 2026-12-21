// audio/apprentissage/taches.ts — Ce qu'un ouvrier fait d'un modèle : une pièce par tâche, ou une perte.
//
// LE MÊME CALCUL DANS LE FIL ET DANS L'OUVRIER (`workers/composer-modele-worker.ts`) : chaque tâche porte
// sa graine, et la répartition des tâches entre ouvriers ne change donc rien à ce qui est composé.

import { graineDuTour } from "../../core/hasard";
import type { PieceDuCorpus } from "../corpus";
import type { ModeleQuiSait } from "./modele";
import { composerUnePiece, perteSur, type ModelePret, type PieceComposee, type ReglagesDeComposition } from "./usage";

export interface TachesDuModele {
  modele: ModeleQuiSait;
  /** Une pièce à composer par tâche. */
  aComposer: ReglagesDeComposition[];
  /** Les pièces dont on mesure la perte, par paquets : une tâche par paquet, après les compositions. */
  aMesurer: PieceDuCorpus[][];
}

export type FruitDeTache = { composee: PieceComposee } | { perte: number; pieces: number };

export const nombreDeTaches = (o: TachesDuModele): number => o.aComposer.length + o.aMesurer.length;

export function executerTache(tache: number, o: TachesDuModele, pret: ModelePret): FruitDeTache {
  if (tache < o.aComposer.length) return { composee: composerUnePiece(o.modele, pret, o.aComposer[tache]) };
  const paquet = o.aMesurer[tache - o.aComposer.length];
  return { perte: perteSur(o.modele, pret, paquet), pieces: paquet.length };
}

/** Les tâches d'une épreuve : une composition par demande, sans rien imposer, et la perte de quelques pièces. */
export function tachesDEpreuve(
  modele: ModeleQuiSait, phrases: readonly string[], test: readonly PieceDuCorpus[], { fantaisie, graine }: { fantaisie: number; graine: number },
): TachesDuModele {
  const mesurees = Math.min(24, test.length), pieces = Array.from({ length: mesurees }, (_, i) => test[Math.floor((i * test.length) / mesurees)]);
  return {
    modele,
    aComposer: phrases.map((phrase, i) => ({ phrase, fiche: {}, mesures: 0, fantaisie, graine: graineDuTour(graine, i + 1), idee: { graine: graineDuTour(graine, i + 1) } })),
    aMesurer: Array.from({ length: Math.ceil(mesurees / 6) }, (_, i) => pieces.slice(i * 6, (i + 1) * 6)),
  };
}

/** La perte moyenne de tous les paquets, chacun pesé par ses pièces. */
export function perteMoyenne(fruits: readonly FruitDeTache[]): number {
  let s = 0, n = 0;
  for (const f of fruits) if ("perte" in f && Number.isFinite(f.perte)) { s += f.perte * f.pieces; n += f.pieces; }
  return n ? s / n : NaN;
}
