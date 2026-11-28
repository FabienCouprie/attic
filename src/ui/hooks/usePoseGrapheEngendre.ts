// ui/hooks/usePoseGrapheEngendre.ts — Poser sur le canevas le graphe qu'un composant a demandé.
//
// Sorti d'`App.tsx` le 2026-11-01, à l'identique : même plan, mêmes positions, mêmes avertissements.
// Le calcul du plan et des places vit dans `ui/graphe-engendre.ts`, qui porte aussi son histoire ;
// ce crochet ne fait qu'en construire les objets et appeler les deux poseurs.
//
// LE PLAN SE CALCULE HORS DES POSEURS, et les deux updaters qui suivent ne font qu'ajouter. Créer
// les arêtes DANS l'updater de `setNodes` les posait deux fois sous `StrictMode`, qui appelle un
// updater deux fois pour débusquer exactement cet effet de bord.
//
// TROIS DÉFAUTS DE LA POSE, réparés le 2026-11-28 pour un composant qui bâtit un graphe réglé :
//   - ELLE N'ÉTAIT PAS DANS L'HISTORIQUE, et Ctrl+Z ne la retirait pas. Un seul instantané la précède
//     désormais, et une seule annulation retire tout ce qu'elle a posé ;
//   - UN SECOND LANCER REPOSAIT LE MÊME GRAPHE, ses identifiants venant de l'horloge. Une demande
//     signée a des identifiants déterministes, et la pose est sautée quand un nœud du même
//     demandeur et de la même signature est déjà sur le canevas. Le contrôle est refait DANS LES DEUX
//     UPDATERS : deux poses demandées avant que `noeudsRef` ne se relise voient toutes deux un
//     canevas sans le graphe, et seul l'état que l'updater reçoit dit que la première est passée ;
//   - LES RÉGLAGES, LES PORTS ET LA PLACE ÉTAIENT CEUX PAR DÉFAUT, quoi que la demande dise.
//
// LES GESTIONNAIRES DE NŒUD SONT LUS PAR LEUR RÉFÉRENCE au moment de la pose, et non à la
// construction du crochet : `App.tsx` les définit après l'avoir appelé.
import { useMemo } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { Edge } from "@xyflow/react";

import type { EngendrePar } from "../../core/types";
import type { Langue } from "../../i18n";
import { premierLienCompatible } from "../dictee/pose-dictee";
import { planDeGrapheEngendre, posePlacee, type FicheAPoser, type SpecGrapheEngendre } from "../graphe-engendre";
import { couleurArete, portsDeFiche, trouverDef } from "../ports-canevas";
import { registreUI } from "../registre-actif";
import { tailleDefaut } from "../tailles-noeuds";

export interface OptionsPoseGrapheEngendre {
  noeudsRef: MutableRefObject<any[]>;
  aretesRef: MutableRefObject<Edge[]>;
  setNodes: Dispatch<SetStateAction<any[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  /** Un instantané de l'historique, pris une fois avant la pose. */
  pushHistorique: () => void;
  lang: Langue;
}

/** Deux ports s'accordent-ils, par leurs types, comme la souris en décide. */
const accordes = (a: { type: string; sousType?: string }, b: { type: string; sousType?: string }) =>
  registreUI().fluxCompatibles(a.type, b.type, a.sousType, b.sousType);

/** Ce que la pose lit d'une fiche, sur le registre actif. */
const ficheAPoser = (ficheId: string): FicheAPoser | undefined => {
  const def = trouverDef(ficheId);
  return def ? { parametres: def.parametres, taille: tailleDefaut(def) } : undefined;
};

/** Ce nœud-ci a-t-il été posé par ce demandeur, sous cette signature ? */
const posePar = (n: any, qui: EngendrePar) =>
  n?.data?.engendrePar?.demandeur === qui.demandeur && n.data.engendrePar.signature === qui.signature;

/** La pose, hors de React : `usePoseGrapheEngendre` la mémorise, un essai l'appelle telle quelle. */
export function creerPoseGrapheEngendre(o: OptionsPoseGrapheEngendre) {
  const { noeudsRef, aretesRef, setNodes, setEdges, pushHistorique, lang } = o;
  return (nodeId: string, spec: SpecGrapheEngendre) => {
    const engendrePar: EngendrePar | undefined = spec.signature !== undefined
      ? { demandeur: nodeId, signature: spec.signature } : undefined;
    const dejaPose = (nds: readonly any[]) => !!engendrePar && nds.some((n) => posePar(n, engendrePar));
    if (dejaPose(noeudsRef.current)) return;

    const demandeur = noeudsRef.current.find((n) => n.id === nodeId);
    const base = { x: demandeur?.position?.x ?? 200, y: demandeur?.position?.y ?? 200 };
    const plan = planDeGrapheEngendre(spec, noeudsRef.current, `${nodeId}-${Date.now()}`,
      (s, c) => premierLienCompatible(portsDeFiche(s), portsDeFiche(c), accordes),
      {
        id: nodeId, aretes: aretesRef.current,
        portsCompatibles: (s, i, c, j) => {
          const sortie = portsDeFiche(s)?.sorties[i], entree = portsDeFiche(c)?.entrees[j];
          return !!sortie && !!entree && accordes(sortie, entree);
        },
      });
    for (const c of plan.cycles) {
      console.warn(`[attic] Prompt → graphe : arête ${c.source} → ${c.target} écartée, elle refermerait un cycle.`);
    }
    // LE MÊME SORT QU'UN CYCLE, ET POUR LA MÊME RAISON : un modèle de langue peut demander un
    // lien que les ports refusent. L'arête est écartée plutôt que posée en rouge, et le nom des
    // deux composants est dit — le reste du graphe reste utilisable.
    for (const x of plan.incompatibles) {
      const ports = x.sortie !== undefined || x.entree !== undefined ? ` (out:${x.sortie} → in:${x.entree})` : "";
      console.warn(`[attic] Prompt → graphe : arête écartée, « ${spec.nodes[x.source]?.ficheId} » `
        + `et « ${spec.nodes[x.target]?.ficheId} » n'ont aucun couple de ports qui s'accorde${ports}.`);
    }
    for (const r of plan.reprisesNonResolues) {
      console.warn(`[attic] Graphe engendré : reprise de in:${r.entreeDuDemandeur} vers le nœud ${r.target} non faite (${r.raison}).`);
    }
    const pose = posePlacee(spec, base, noeudsRef.current, ficheAPoser, lang);
    for (const x of pose.ecartes) {
      console.warn(`[attic] Graphe engendré : réglage « ${x.cle} » de « ${x.ficheId} » écarté (${x.raison}).`);
    }
    const nouveauxNodes = spec.nodes.map((s, i) => {
      const { position, width, height, parametres } = pose.noeuds[i];
      return {
        id: plan.ids[i], type: "atelier" as const, position, width, height,
        data: {
          ficheId: s.ficheId, parametres,
          ...(s.nom !== undefined ? { nom: s.nom } : {}), ...(s.nomEn !== undefined ? { nomEn: s.nomEn } : {}),
          ...(engendrePar ? { engendrePar } : {}),
        },
      };
    });
    // LA COULEUR SE LIT SUR LA SOURCE, et celle d'une reprise est un nœud déjà sur le canevas.
    const sources = [...noeudsRef.current, ...nouveauxNodes];
    const nouveauxEdges: Edge[] = plan.aretes.map(({ sortie, entree, ...a }) => ({
      ...a,
      sourceHandle: `out:${sortie}`,
      targetHandle: `in:${entree}`,
      type: "arete-personnalisee" as const,
      style: { stroke: couleurArete(sources, a.source, `out:${sortie}`), strokeWidth: 2.5 },
    }));
    const idsAretes = new Set(nouveauxEdges.map((e) => e.id));
    pushHistorique();
    setNodes((nds) => (dejaPose(nds) ? nds : [...nds, ...nouveauxNodes]));
    // LES IDENTIFIANTS D'UNE DEMANDE SIGNÉE SONT DÉTERMINISTES : une arête déjà là dit la pose passée.
    setEdges((eds) => (engendrePar && eds.some((e) => idsAretes.has(e.id)) ? eds : [...eds, ...nouveauxEdges]));
  };
}

export function usePoseGrapheEngendre({ noeudsRef, aretesRef, setNodes, setEdges, pushHistorique, lang }: OptionsPoseGrapheEngendre) {
  return useMemo(() => creerPoseGrapheEngendre({ noeudsRef, aretesRef, setNodes, setEdges, pushHistorique, lang }),
    [noeudsRef, aretesRef, setNodes, setEdges, pushHistorique, lang]);
}
