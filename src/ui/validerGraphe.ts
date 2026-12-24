// ui/validerGraphe.ts — Sanitise un graphe restauré/importé pour éviter les
// arêtes cassées (source/cible manquants, handle inexistant après une évolution
// des fiches). React Flow lève l'erreur #008 quand une arête pointe vers un
// handle qui n'est pas rendu.

import type { Connection, Edge } from "@xyflow/react";
import { estFrontiere } from "../core";
import { registreUI } from "./registre-actif";

const trouverDef = (ficheId: string) => registreUI().trouverDef(ficheId);

function indexHandle(handle: string | null | undefined): number | null {
  if (!handle) return null;
  const m = handle.match(/^[^:]+:(\d+)$/);
  if (!m) return null;
  return parseInt(m[1], 10);
}

export function validerArete(source: any, target: any, edge: Edge | Connection): boolean {
  if (!source || !target || !edge.sourceHandle || !edge.targetHandle) return false;
  const sourceFicheId = source.data?.ficheId;
  const targetFicheId = target.data?.ficheId;
  if (sourceFicheId === "comment" || targetFicheId === "comment") return false;
  if (estFrontiere(sourceFicheId) || estFrontiere(targetFicheId)) return true;
  const defS = trouverDef(sourceFicheId);
  const defT = trouverDef(targetFicheId);
  if (!defS || !defT) return false;
  const si = indexHandle(edge.sourceHandle);
  const ti = indexHandle(edge.targetHandle);
  if (si === null || ti === null) return false;
  const portS = defS.sorties[si];
  const portT = defT.entrees[ti];
  const typeS = portS?.type;
  const typeT = portT?.type;
  if (!typeS || !typeT || portS?.ferme || portT?.ferme) return false;
  // LES SOUS-TYPES SONT PASSÉS ICI, ET NULLE PART AILLEURS. Poser une arête est un geste : on peut
  // le refuser sans rien détruire. La validation d'un graphe à l'exécution, elle, appelle la même
  // fonction SANS eux, et accepte donc ce qu'elle a toujours accepté : un graphe enregistré avant
  // cette règle garde ses câbles, et `filtrerAretesInvalides` ne lui en retire aucun.
  return registreUI().fluxCompatibles(typeS, typeT, portS?.sousType, portT?.sousType);
}

/**
 * Les arêtes qui mènent encore quelque part. `rejetees`, s'il est donné, reçoit les autres.
 *
 * LE COLLECTEUR EST OPTIONNEL PARCE QUE LE CHEMIN DE DÉCISION DOIT RESTER UNIQUE. Une seconde
 * fonction qui recalculerait la liste des rejets finirait par divergir de celle qui filtre, et le
 * rapport dirait alors autre chose que ce qui s'est produit. Un `console.warn` n'était pas lu — sous
 * Windows la console du processus principal d'Electron n'apparaît même pas.
 */
export function filtrerAretesInvalides(nodes: any[], edges: Edge[], collecteur?: string[]): Edge[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const valides: Edge[] = [];
  const rejetees: string[] = [];
  for (const e of edges) {
    const source = nodeMap.get(e.source);
    const target = nodeMap.get(e.target);
    if (!source || !target) {
      rejetees.push(e.id);
      continue;
    }
    if (!e.sourceHandle || !e.targetHandle) {
      rejetees.push(e.id);
      continue;
    }
    const sourceFrontiere = estFrontiere(source.data?.ficheId as string);
    const targetFrontiere = estFrontiere(target.data?.ficheId as string);

    if (!sourceFrontiere) {
      const def = trouverDef(source.data?.ficheId as string);
      const idx = indexHandle(e.sourceHandle);
      if (!def || idx === null || idx < 0 || idx >= def.sorties.length) {
        rejetees.push(e.id);
        continue;
      }
      // LE CÂBLE D'UN PORT QUE L'OUTIL A FERMÉ part sans se dire perdu : la personne a retiré ce port (`core/meta.ts`).
      if (def.sorties[idx].ferme) continue;
    }

    if (!targetFrontiere) {
      const def = trouverDef(target.data?.ficheId as string);
      const idx = indexHandle(e.targetHandle);
      if (!def || idx === null || idx < 0 || idx >= def.entrees.length) {
        rejetees.push(e.id);
        continue;
      }
      if (def.entrees[idx].ferme) continue;
    }

    valides.push(e);
  }
  if (rejetees.length) {
    console.warn(`[attic] ${rejetees.length} arête(s) cassée(s) ignorée(s) à la restauration : ${rejetees.join(", ")}`);
    collecteur?.push(...rejetees);
  }
  return valides;
}
