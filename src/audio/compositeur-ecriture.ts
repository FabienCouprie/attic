// audio/compositeur-ecriture.ts — Écrire le graphe que le compositeur bâtit sous la forme d'un graphe
// enregistré, celle des fichiers de `exemples/`.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28). Cette forme sert deux fois : un
// exemple bâti par la grille s'écrit par elle et se compare à elle, et le validateur des graphes
// (`validerGrapheEcrit`) la lit.
//
// LA DEMANDE AU MOTEUR (lot 4) porte le même graphe au canevas, par le canal `grapheACreer` du lot 2 :
// réglages, ports et positions, celles-ci comptées depuis le nœud qui demande. SA SIGNATURE EST
// L'EMPREINTE DU GRAPHE DEMANDÉ : la même phrase sous la même grille redonne la même signature, et la
// pose la saute ; une lecture nouvelle en donne une autre, et se pose à côté de la précédente.

import type { GrapheACreer } from "../core/types";
import type { GrapheBati } from "./compositeur-graphe";
import { empreinteCorpus } from "./corpus-fichier";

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

/** Le bloc bâti se pose à droite du compositeur, la note à sa hauteur. */
export const A_DROITE_DU_DEMANDEUR = { x: 320, y: -40 };

/** Le graphe bâti, demandé au moteur pour être posé sur le canevas. */
export function versDemande(g: GrapheBati): GrapheACreer {
  const rang = new Map(g.noeuds.map((n, i) => [n.cle, i]));
  const nodes = g.noeuds.map((n) => ({
    ficheId: n.ficheId, label: n.cle, parametres: n.parametres,
    position: { x: n.position.x + A_DROITE_DU_DEMANDEUR.x, y: n.position.y + A_DROITE_DU_DEMANDEUR.y },
    ...(n.nom ? { nom: n.nom } : {}), ...(n.nomEn ? { nomEn: n.nomEn } : {}),
  }));
  const edges = g.aretes.map((a) => ({ source: rang.get(a.de)!, target: rang.get(a.vers)!, sortie: a.sortie, entree: a.entree }));
  // LES REPRISES (lot 5) : le câble qui nourrit l'entrée « Son k » du compositeur est recopié vers la
  // banque de la voix que ce son joue, si bien que le graphe posé reste entier sans le compositeur.
  const reprises = g.reprises.map((r) => ({ entreeDuDemandeur: r.entreeDuDemandeur, target: rang.get(r.vers)!, entree: r.entree }));
  return { nodes, edges, ...(reprises.length > 0 ? { reprises } : {}), signature: `grille-${empreinteCorpus(JSON.stringify({ nodes, edges }))}` };
}
