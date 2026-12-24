// ui/niveaux-de-meta.ts — Le graphe de chaque niveau de méta-composant : où il se range quand on le
// quitte, et ce que le canevas montre quand on y arrive.
//
// UN SEUL CANEVAS MONTRE TOUR À TOUR L'ATELIER ET L'INTÉRIEUR DE CHAQUE OUTIL OUVERT. Le graphe de
// l'atelier se met de côté dans `grapheRacineRef` ; celui d'un outil vit dans sa définition, au
// catalogue. La pile de navigation dit lequel est à l'écran, et rien d'autre ne le dit : ranger le
// canevas sous une pile qui n'est pas la sienne écrit un graphe à la place d'un autre.
//
// SORTI DE `hooks/useMetaComposants.ts` LE 2026-12-24, parce que Ctrl+Z en a besoin aussi : il change de
// niveau quand l'action qu'il défait vient d'un autre. Deux copies de ces règles auraient fini par
// diverger, et c'est de leur absence dans l'historique que naissait le défaut : voir `rejoindre` dans
// `hooks/useHistorique.ts`.
import type { Edge } from "@xyflow/react";

import {
  enregistrerMeta, frontieresPourEdition, indexPort, redériverMeta, trouverMeta, type AreteG, type NoeudG, type PortsExposes,
} from "../core";
import { registreUI } from "./registre-actif";

/** Un cran du fil d'Ariane : le méta ouvert, et le nom qu'on y lit. */
export interface NiveauDeMeta { metaId: string; nom: string; nomEn?: string }

/** Le graphe que le canevas montre à un niveau. */
export interface GrapheDeNiveau { nodes: any[]; edges: Edge[] }

type GrapheRacineRef = { current: GrapheDeNiveau | null };

/**
 * Ce que chaque outil ouvert exposait en s'ouvrant. LES RANGS SE COMPTENT DEPUIS LÀ, et non depuis le rangement d'avant : le
 * canevas se range à chaque battement, et un port ajouté puis retiré dans la même visite, que rien ne nomme encore au
 * dehors, laisserait sinon un port fermé derrière lui.
 */
const exposesALOuverture = new Map<string, PortsExposes>();

/** Deux piles de navigation désignent-elles le même niveau ? Un outil renommé reste le même. */
export const memeNiveau = (a: readonly { metaId: string }[], b: readonly { metaId: string }[]): boolean =>
  a.length === b.length && a.every((n, i) => n.metaId === b[i].metaId);

/** Les câbles que le canevas peut montrer : ceux d'un port que l'outil a fermé partent avec lui. */
function sansPortsFermes(nodes: readonly any[], edges: readonly Edge[]): Edge[] {
  const fiches = new Map(nodes.map((n) => [n.id, String(n.data?.ficheId ?? "")]));
  const ferme = (id: string, cote: "entrees" | "sorties", poignee?: string | null) =>
    trouverMeta(fiches.get(id) ?? "")?.[cote][indexPort(poignee, 0)]?.ferme === true;
  return edges.filter((e) => !ferme(e.source, "sorties", e.sourceHandle) && !ferme(e.target, "entrees", e.targetHandle));
}

/** Range le graphe que le canevas montre là où ce niveau vit : l'atelier, ou la définition de l'outil ouvert. */
export function rangerLeNiveau(pile: readonly { metaId: string }[], graphe: GrapheDeNiveau, racine: GrapheRacineRef): void {
  if (pile.length === 0) {
    racine.current = { nodes: graphe.nodes.map((n) => ({ ...n })), edges: graphe.edges.map((e) => ({ ...e })) };
    return;
  }
  const meta = trouverMeta(pile[pile.length - 1].metaId);
  if (!meta) return;
  // Re-dérive les ports exposés depuis les nœuds-frontière de l'intérieur édité.
  const r = redériverMeta(
    graphe.nodes as unknown as NoeudG[], graphe.edges as unknown as AreteG[], (fid) => registreUI().trouverDef(fid),
    exposesALOuverture.get(meta.id) ?? meta,
  );
  meta.entrees = r.entrees;
  meta.sorties = r.sorties;
  meta.mapEntrees = r.mapEntrees;
  meta.mapSorties = r.mapSorties;
  meta.sousNoeuds = r.sousNoeuds;
  meta.sousAretes = r.sousAretes;
  enregistrerMeta(meta);
}

/**
 * Le graphe d'un niveau tel que le canevas le montre en y arrivant, ou `null` si l'on ne peut plus s'y
 * rendre : un outil de cette pile a quitté le catalogue, ou l'atelier n'a jamais été mis de côté.
 */
export function grapheDuNiveau(pile: readonly { metaId: string }[], racine: GrapheRacineRef): GrapheDeNiveau | null {
  if (pile.length === 0) {
    const g = racine.current;
    if (!g) return null;
    // LES PORTS D'UN MÉTA ONT PU CHANGER PENDANT QU'ON ÉTAIT DEDANS, et le graphe restauré est
    // l'INSTANTANÉ pris avant d'y entrer : ses objets sont les mêmes, donc rien ne dit au nœud
    // de se redessiner, et il garde les ports d'avant. Relevé par Fabien : une sortie ajoutée à
    // l'intérieur n'apparaissait pas sur le méta, et il fallait relancer l'application pour la
    // voir. La fiche, elle, était juste depuis le début. Les nœuds de méta repartent donc avec
    // une donnée neuve, ce qui suffit à les faire relire leur fiche.
    return { nodes: g.nodes.map((n) => (trouverMeta(n.data?.ficheId) ? { ...n, data: { ...n.data } } : n)), edges: sansPortsFermes(g.nodes, g.edges) };
  }
  if (pile.some((n) => !trouverMeta(n.metaId))) return null;
  const meta = trouverMeta(pile[pile.length - 1].metaId)!;
  // Nœuds réels + nœuds-frontière (ports exposés matérialisés pour l'édition).
  exposesALOuverture.set(meta.id, { entrees: meta.entrees, sorties: meta.sorties, mapEntrees: meta.mapEntrees, mapSorties: meta.mapSorties });
  const fr = frontieresPourEdition(meta);
  return {
    nodes: [...meta.sousNoeuds, ...fr.noeuds]
      .map((sn) => ({ ...sn, type: "atelier", position: sn.position ?? { x: 0, y: 0 }, data: { ...sn.data } })),
    edges: sansPortsFermes(meta.sousNoeuds, [...meta.sousAretes, ...fr.aretes].map((a) => ({ ...a })) as unknown as Edge[]),
  };
}
