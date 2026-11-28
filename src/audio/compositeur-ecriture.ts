// audio/compositeur-ecriture.ts — Écrire le graphe que le compositeur bâtit sous la forme d'un graphe
// enregistré, celle des fichiers de `exemples/`.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28). Cette forme sert deux fois : un
// exemple bâti par la grille s'écrit par elle et se compare à elle, et le validateur des graphes
// (`validerGrapheEcrit`) la lit. La demande au moteur, qui pose le graphe sur le canevas, vient au
// lot 4, quand le canal `grapheACreer` saura porter réglages, ports et positions (lot 2).

import type { GrapheBati } from "./compositeur-graphe";

/** Un graphe enregistré, tel qu'un fichier de `exemples/` le porte. */
export interface GrapheProjet {
  nodes: {
    id: string; type: "atelier"; position: { x: number; y: number }; width?: number; height?: number;
    data: { ficheId: string; parametres: Record<string, number | string>; nom?: string; nomEn?: string };
  }[];
  edges: { id: string; source: string; target: string; sourceHandle: string; targetHandle: string; type: "arete-personnalisee" }[];
  metas: never[];
  viewport: { x: number; y: number; zoom: number };
}

/** Le graphe bâti, écrit comme un graphe enregistré. */
export function versProjet(g: GrapheBati): GrapheProjet {
  return {
    nodes: g.noeuds.map((n) => ({
      id: n.cle, type: "atelier" as const, position: n.position,
      ...(n.ficheId === "comment" ? { width: 760, height: 380 } : {}),
      data: { ficheId: n.ficheId, parametres: n.parametres, ...(n.nom ? { nom: n.nom } : {}), ...(n.nomEn ? { nomEn: n.nomEn } : {}) },
    })),
    edges: g.aretes.map((a) => ({
      id: `e-${a.de}-${a.vers}-${a.entree}`, source: a.de, target: a.vers,
      sourceHandle: `out:${a.sortie}`, targetHandle: `in:${a.entree}`, type: "arete-personnalisee" as const,
    })),
    metas: [],
    viewport: { x: 0, y: 0, zoom: 0.45 },
  };
}
