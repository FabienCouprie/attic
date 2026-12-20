// audio/zones-separees.ts — Une touche n'appartient qu'à une zone.
//
// LES RACINES SEULES NE LE GARANTISSENT PAS. `racinesInstrument` ramène la dernière racine d'un
// instrument à « Note haute » : elle est alors plus près de l'avant-dernière que ne le veut la grille, et
// deux zones bornées à leur racine ± la largeur se recouvraient. Relevé le 2026-12-20 sur toutes les
// bornes de 21 à 108 et les largeurs de 1 à 12 : 35 469 des 39 436 réglages à plusieurs zones, les
// réglages d'origine exceptés. Attic prenait la première des deux, et le dernier rendu pouvait ne servir
// à aucune touche ; le SFZ exporté écrivait les deux régions, qu'un échantillonneur fait sonner ensemble.
import type { PlanZone } from "./clavier-banque";

/**
 * Coupe deux zones voisines qui se recouvrent au milieu de leurs racines, sur place.
 *
 * La touche à égale distance reste à la racine la plus grave. Les zones viennent dans l'ordre des
 * racines. Deux zones disjointes gardent leurs bornes : un trou laissé par un rendu manquant reste un
 * trou.
 */
export function separerZones(zones: readonly PlanZone[]): void {
  for (let i = 1; i < zones.length; i++) {
    const grave = zones[i - 1], aigue = zones[i];
    if (aigue.basse > grave.haute) continue;
    grave.haute = Math.floor((grave.racine + aigue.racine) / 2);
    aigue.basse = grave.haute + 1;
  }
}
