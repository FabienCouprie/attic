// ui/hooks/useMetaComposants.ts — Méta-composants (§3.8) : grouper / dégrouper +
// navigation dans l'intérieur (double-clic, fil d'Ariane).
// Extrait d'App.tsx à l'identique (comportement inchangé). La logique pure (créer /
// aplatir / redériver / frontières) vit dans core/meta.ts (testée) ; ce hook ne fait
// que l'orchestrer avec l'état React (nœuds/arêtes/pile de navigation). Où le graphe de
// chaque niveau se range et se relit est dans ui/niveaux-de-meta.ts, que Ctrl+Z emploie aussi.
import { useCallback, useRef } from "react";
import type { Dispatch, SetStateAction, MutableRefObject } from "react";
import type { EnvoiDuCache } from "../moteur";
import type { Edge } from "@xyflow/react";
import { creerMeta, enregistrerMeta, trouverMeta, indexPort, renommerMeta, type NoeudG, type AreteG } from "../../core";

const trouverDef = (id: string) => registreUI().trouverDef(id);
import { idUnique } from "../ids";
import { useI18n } from "../../i18n";
import { registreUI } from "../registre-actif";
import { grapheMisDeCote } from "../graphe-mis-de-cote";
import { grapheDuNiveau, rangerLeNiveau, type GrapheDeNiveau } from "../niveaux-de-meta";
import { alerter } from "../boite-attic";

// Typage souple : le code d'origine castait déjà tout en `unknown`/`any` pour passer
// entre les nœuds React-Flow et les nœuds « purs » du cœur. On n'y touche pas.
type GrapheRacine = { nodes: any[]; edges: any[] } | null;

export interface OptionsMeta {
  noeudsRef: MutableRefObject<any[]>;
  aretesRef: MutableRefObject<any[]>;
  pileRef: MutableRefObject<{ metaId: string; nom: string }[]>;
  grapheRacineRef: MutableRefObject<GrapheRacine>;
  envoyer: EnvoiDuCache;
  setNodes: Dispatch<SetStateAction<any[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setPile: Dispatch<SetStateAction<{ metaId: string; nom: string }[]>>;
  setSel: (n: any) => void;
  /** L'instantané que Ctrl+Z rendra : dégrouper en prend un. Grouper prend le sien dans `App.tsx`, avant les bulles. */
  pushHistorique: () => void;
}

export function useMetaComposants(o: OptionsMeta) {
  const { t } = useI18n();
  const compteurMeta = useRef(0);

  // ── Regrouper la sélection en un méta-composant ──
  const grouper = useCallback(() => {
    const selNodes = o.noeudsRef.current.filter((n) => (n as { selected?: boolean }).selected);
    if (selNodes.length < 2) { void alerter(t("meta.grouperSelection")); return; }
    const selection = new Set(selNodes.map((n) => n.id));
    const num = ++compteurMeta.current;
    const metaId = `meta-${Date.now().toString(36)}-${num}`;
    const metaNoeudId = idUnique(o.noeudsRef.current);
    let cpt = 0;
    const { meta, noeudMeta, nouvellesAretes } = creerMeta(
      metaId, metaNoeudId, `${t("meta.groupe")} ${num}`, selection,
      o.noeudsRef.current as unknown as NoeudG[],
      o.aretesRef.current as unknown as AreteG[],
      (fid) => trouverDef(fid),
      () => `e-meta-${Date.now()}-${cpt++}`,
    );
    enregistrerMeta(meta);
    const externes = o.noeudsRef.current.filter((n) => !selection.has(n.id));
    const noeudUI = { ...noeudMeta, data: { ...noeudMeta.data } };
    o.setNodes([...externes, noeudUI]);
    o.setEdges(nouvellesAretes as unknown as Edge[]);
    o.envoyer({ genre: "oublier", ids: "tout" });
    o.setSel(null);
  }, [o, t]);

  // ── Dégrouper le méta-composant sélectionné ──
  const degrouper = useCallback(() => {
    const cible = o.noeudsRef.current.find((n) => (n as { selected?: boolean }).selected && trouverMeta(n.data.ficheId as string));
    if (!cible) { void alerter(t("meta.degrouperSelection")); return; }
    // APRÈS LE REFUS, ET NON AVANT : un instantané pris pour rien ferait un Ctrl+Z sans effet, et
    // effacerait ce que Ctrl+Y aurait rendu.
    o.pushHistorique();
    const meta = trouverMeta(cible.data.ficheId as string)!;
    const prefixe = `${cible.id}::`;
    // Le sous-graphe est replacé sous le méta-nœud : on translate les positions
    // intérieures pour que leur barycentre coïncide avec la position actuelle du méta.
    const cx = meta.sousNoeuds.reduce((s, n) => s + (n.position?.x ?? 0), 0) / Math.max(1, meta.sousNoeuds.length);
    const cy = meta.sousNoeuds.reduce((s, n) => s + (n.position?.y ?? 0), 0) / Math.max(1, meta.sousNoeuds.length);
    const dx = (cible.position?.x ?? 0) - cx;
    const dy = (cible.position?.y ?? 0) - cy;
    const nouveaux = o.noeudsRef.current
      .filter((n) => n.id !== cible.id)
      .map((n) => ({ ...n, selected: false })) as unknown as NoeudG[];
    for (const sn of meta.sousNoeuds) {
      nouveaux.push({
        ...sn,
        id: prefixe + sn.id,
        type: "atelier",
        position: { x: (sn.position?.x ?? 0) + dx, y: (sn.position?.y ?? 0) + dy },
        selected: true,
        data: { ...sn.data },
      });
    }
    const nouvellesA = o.aretesRef.current.filter((e) => e.source !== cible.id && e.target !== cible.id).slice() as unknown as AreteG[];
    for (const e of o.aretesRef.current) {
      if (e.target === cible.id) { const m = meta.mapEntrees[indexPort(e.targetHandle)]; if (m?.noeudInterne) nouvellesA.push({ ...e, id: `${e.id}-dg`, target: prefixe + m.noeudInterne, targetHandle: `in:${m.portIndex}` } as AreteG); }
      if (e.source === cible.id) { const m = meta.mapSorties[indexPort(e.sourceHandle)]; if (m?.noeudInterne) nouvellesA.push({ ...e, id: `${e.id}-dg`, source: prefixe + m.noeudInterne, sourceHandle: `out:${m.portIndex}` } as AreteG); }
    }
    for (const se of meta.sousAretes) nouvellesA.push({ ...se, id: prefixe + se.id, source: prefixe + se.source, target: prefixe + se.target });
    o.setNodes(nouveaux as unknown as any[]);
    o.setEdges(nouvellesA as unknown as Edge[]);
    o.envoyer({ genre: "oublier", ids: "tout" });
    o.setSel(null);
  }, [o, t]);

  // ── Navigation : sauver le contexte courant (racine ou méta du sommet de pile) ──
  const sauvegarderContexteCourant = useCallback(() => {
    // PENDANT UN FILM, LE CONTEXTE EST LE GRAPHE QUE LE FILM A MIS DE CÔTÉ, et non son décor (D33-B) :
    // voir `ui/graphe-mis-de-cote.ts`.
    rangerLeNiveau(o.pileRef.current, grapheMisDeCote() ?? { nodes: o.noeudsRef.current, edges: o.aretesRef.current }, o.grapheRacineRef);
  }, [o]);

  // ── Montrer le graphe d'un niveau : l'intérieur d'un méta, ou l'atelier retrouvé ──
  const montrer = useCallback((graphe: GrapheDeNiveau | null) => {
    if (!graphe) return;
    o.setNodes(graphe.nodes);
    o.setEdges(graphe.edges);
    o.envoyer({ genre: "oublier", ids: "tout" });
    o.setSel(null);
  }, [o]);

  // PENDANT UN FILM DE L'APPLICATION, ON N'ENTRE DANS AUCUN OUTIL ET L'ON N'EN SORT PAS : il repose à sa fin le graphe de son
  // départ, qui s'écrirait dans l'outil ouvert entre-temps. Ctrl+Z attend de même : voir `ui/graphe-mis-de-cote.ts`.
  const ouvrirMeta = useCallback((metaId: string) => {
    const meta = trouverMeta(metaId);
    if (!meta || grapheMisDeCote()) return;
    sauvegarderContexteCourant();
    montrer(grapheDuNiveau([{ metaId }], o.grapheRacineRef));
    o.setPile((p) => [...p, { metaId, nom: meta.nom, nomEn: meta.nomEn }]);
  }, [sauvegarderContexteCourant, montrer, o]);

  // Remonte le fil d'Ariane à un niveau donné (-1 = racine).
  const remonterA = useCallback((niveauCible: number) => {
    if (grapheMisDeCote()) return;
    sauvegarderContexteCourant();
    const nouvellePile = o.pileRef.current.slice(0, niveauCible + 1);
    montrer(grapheDuNiveau(nouvellePile, o.grapheRacineRef));
    o.setPile(nouvellePile);
  }, [sauvegarderContexteCourant, montrer, o]);

  // ── Renommer un méta-composant sélectionné ──
  const renommer = useCallback(() => {
    const cible = o.noeudsRef.current.find((n) => (n as { selected?: boolean }).selected && trouverMeta(n.data.ficheId as string));
    if (!cible) {
      void alerter(t("meta.renommerSelection"));
      return;
    }
    const meta = trouverMeta(cible.data.ficheId as string);
    if (!meta) return;
    // Electron bloque window.prompt — utiliser un champ input caché
    const input = document.createElement("input");
    input.type = "text";
    input.value = meta.nom;
    input.style.cssText = "position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);padding:12px 20px;font-size:16px;border:2px solid #2a9d8f;border-radius:8px;background:#1a1a2e;color:#fff;z-index:99999;outline:none;width:300px;";
    input.placeholder = t("meta.nouveauNom");
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:99998;display:flex;align-items:center;justify-content:center;";
    overlay.appendChild(input);
    const valider = () => {
      const nom = input.value.trim();
      if (nom) {
        renommerMeta(meta.id, nom);
        o.setNodes((nds: any[]) => nds.map((n) => n.id === cible.id ? { ...n, data: { ...n.data, nom } } : n));
      }
      overlay.remove();
    };
    const annuler = () => {
      overlay.remove();
    };
    // Valider seulement si on clique sur l'overlay (pas sur l'input).
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) valider();
    });
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") valider();
      if (e.key === "Escape") annuler();
    });
    input.addEventListener("mousedown", (e) => e.stopPropagation());
    document.body.appendChild(overlay);
    // Focus différé pour être sûr que l'input est dans le DOM et au-dessus de tout.
    requestAnimationFrame(() => {
      input.focus();
      input.select();
    });
  }, [o, t]);

  return { grouper, degrouper, renommer, sauvegarderContexteCourant, ouvrirMeta, remonterA };
}
