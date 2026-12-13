// ui/graphe-mis-de-cote.ts — Le graphe qu'on écrit pendant que le canevas en montre un autre.
//
// LE FILM DE L'APPLICATION JOUE SUR LE VRAI CANEVAS (`ui/demo/useRealisateurDemo.tsx`) : il cache les
// nœuds, retire le sien, efface les résultats et déplace la vue, puis rend le graphe à la fin. Ce
// décor était pris pour le projet. MESURÉ dans Electron le 2026-12-13, sur un film qui se déroulait
// sans encombre : la sauvegarde automatique passée 33 s après le départ écrivait le fichier sans le
// nœud du film, l'en-cours de même, et fermer l'application pendant le tournage aussi ; à la relance,
// le nœud était perdu.
//
// TANT QU'UN GRAPHE EST MIS DE CÔTÉ ICI, C'EST LUI QU'ON ÉCRIT (décision D33-B de Fabien, du
// 2026-12-13) : le contexte courant (`sauvegarderContexteCourant` de `hooks/useMetaComposants.ts`)
// et le projet (`buildExportData` de `hooks/usePersistance.ts`) le lisent à la place du canevas, vue
// comprise. Tout ce qui écrit le projet ou l'en-cours passe par eux : Ctrl+S, la sauvegarde
// automatique, la fermeture, le journal de séance et l'export.
//
// Un seul film tourne à la fois dans une fenêtre, et chaque fenêtre a sa page : une seule place suffit.
import type { Edge } from "@xyflow/react";

import type { NoeudAtelier } from "./rechargerFichiers";

export interface GrapheMisDeCote {
  nodes: NoeudAtelier[];
  edges: Edge[];
  /** La vue de React Flow au moment où le graphe a été mis de côté. */
  vue: unknown;
}

let deCote: GrapheMisDeCote | null = null;

/** Le graphe à écrire tant que le canevas montre autre chose. */
export function mettreDeCote(graphe: GrapheMisDeCote): void {
  deCote = graphe;
}

/** Le graphe mis de côté, ou `null` quand le canevas montre le graphe lui-même. */
export function grapheMisDeCote(): GrapheMisDeCote | null {
  return deCote;
}

/** Le canevas a repris son graphe : c'est de nouveau lui qu'on écrit. */
export function reprendreLeGraphe(): void {
  deCote = null;
}
