// @vitest-environment jsdom
// ui/hooks/supprimer-un-outil.test.ts — Un outil employé là où on ne le voit pas reste au catalogue, et
// Ctrl+Z qui rend ses nœuds le rend avec eux.
//
// ═══ LE DÉFAUT, TROUVÉ PAR LA REVUE DU 2026-12-24 ═══
//
// Supprimer un outil du catalogue ne retirait que ses exemplaires du canevas affiché. Ouvrir l'outil A,
// supprimer B depuis la palette, revenir à l'atelier : le nœud B y était encore, câblé, sous un identifiant
// brut, sans un port, et ne s'exécutait plus. De même quand B était rangé dans un autre outil, que le
// démarrage suivant ne restaurait alors plus. Rien ne l'annonçait. La règle existait pour les AUTRES
// fenêtres, qui font refuser la suppression (décision du 2026-10-29) ; celle-ci ne se la posait pas.
//
// ET CTRL+Z RENDAIT LES NŒUDS SANS L'OUTIL, orphelins de la même façon.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas, trouverMeta } from "../../core";
import { creerMoteurDuCache } from "../moteur";
import { configurerRegistreUI } from "../registre-actif";
import { useFenetresPartagees } from "./useFenetresPartagees";
import { useHistorique } from "./useHistorique";
import { useMetaComposants } from "./useMetaComposants";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const noeud = (id: string, ficheId = "gain"): Noeud =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });
const inscrire = (id: string, nom: string, ...sous: Noeud[]) => enregistrerMeta({
  id, nom, entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: sous as never, sousAretes: [],
});

let racine: Root | null = null;
let atelier: {
  h: ReturnType<typeof useHistorique>; m: ReturnType<typeof useMetaComposants>;
  supprimer: (id: string) => Promise<void>; noeuds: Noeud[]; pile: { metaId: string }[];
};
const dits: string[] = [];
const questions: string[] = [];

async function monter(depart: Noeud[]) {
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [pile, setPile] = useState<{ metaId: string; nom: string }[]>([]);
    const pileRef = useRef(pile);
    pileRef.current = pile;
    const noeudsRef = useRef<Noeud[]>(nodes);
    const aretesRef = useRef<Edge[]>(edges);
    useEffect(() => { noeudsRef.current = nodes; aretesRef.current = edges; }, [nodes, edges]);
    const grapheRacineRef = useRef<{ nodes: Noeud[]; edges: Edge[] } | null>(null);
    const moteur = useRef(creerMoteurDuCache());
    const h = useHistorique({
      noeudsRef, aretesRef, grapheRacineRef, envoyer: moteur.current.envoyer, remettreAZero: () => {},
      setNodes, setEdges, setPile, setSel: () => {}, setCurrentFilePath: () => {}, pile, currentFilePath: null, nodes,
    });
    const m = useMetaComposants({
      noeudsRef, aretesRef, pileRef, grapheRacineRef, envoyer: moteur.current.envoyer,
      setNodes, setEdges, setPile, setSel: () => {}, pushHistorique: h.pushHistorique,
    });
    const { supprimerMetaDuCatalogue } = useFenetresPartagees({
      noeudsRef, grapheRacineRef, pileRef, setNodes, setPluginsVersion: () => {}, pushHistorique: h.pushHistorique,
      supprimerNoeud: (ids) => setNodes((ns) => ns.filter((n) => !ids.includes(n.id))), t: (cle) => MOTS[cle] ?? cle, lang: "fr",
    });
    atelier = { h, m, supprimer: supprimerMetaDuCatalogue, noeuds: nodes, pile };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

/** Les textes que le cas lit : la question, le refus, et chacun des endroits qu'il nomme. */
const MOTS: Record<string, string> = {
  "meta.confirmSupprimerCatalogue": "supprimer {nom} ?",
  "meta.employeIci": "{nom} reste : {lieux}",
  "meta.lieuOuvert": "ouvert",
  "meta.lieuAtelier": "atelier",
  "meta.lieuOutil": "outil {outil}",
};

const faire = (geste: () => unknown) => act(async () => { await geste(); });
const ids = () => atelier.noeuds.map((n) => n.id);

beforeEach(() => {
  dits.length = 0;
  questions.length = 0;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  inscrire("meta-a", "Outil A", noeud("dedans"));
  inscrire("meta-b", "Outil B", noeud("coeur"));
  vi.stubGlobal("alert", (m: unknown) => { dits.push(String(m)); });
  vi.stubGlobal("confirm", (m: unknown) => { questions.push(String(m)); return true; });
  // AUCUNE AUTRE FENÊTRE : la question qu'on leur pose, et ses 300 ms d'attente, ont leurs propres cas.
  vi.stubGlobal("BroadcastChannel", undefined);
});
afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  vi.unstubAllGlobals();
  for (const m of tousLesMetas()) supprimerMeta(m.id);
});

describe("supprimer un outil du catalogue", () => {
  it("SES EXEMPLAIRES DU CANEVAS AFFICHÉ PARTENT AVEC LUI, la personne l'ayant accepté", async () => {
    await monter([noeud("x"), noeud("b", "meta-b")]);
    await faire(() => atelier.supprimer("meta-b"));
    expect(questions).toEqual(["supprimer Outil B ?"]);
    expect([ids(), trouverMeta("meta-b"), dits]).toEqual([["x"], undefined, []]);
  });

  it("CTRL+Z REND LES NŒUDS ET L'OUTIL : aucun ne reparaît orphelin", async () => {
    await monter([noeud("x"), noeud("b", "meta-b")]);
    await faire(() => atelier.supprimer("meta-b"));
    await faire(() => atelier.h.undo());
    expect(ids()).toEqual(["x", "b"]);
    expect(trouverMeta("meta-b")?.sousNoeuds.map((n) => n.id), "l'outil n'est pas revenu avec son nœud").toEqual(["coeur"]);
    // Et Ctrl+Y retire de nouveau le nœud.
    await faire(() => atelier.h.redo());
    expect(ids()).toEqual(["x"]);
  });

  it("EMPLOYÉ DANS L'ATELIER, PENDANT QU'ON EST DANS UN AUTRE OUTIL : il reste, et le refus dit où", async () => {
    await monter([noeud("a", "meta-a"), noeud("b", "meta-b")]);
    await faire(() => atelier.m.ouvrirMeta("meta-a"));
    await faire(() => atelier.supprimer("meta-b"));
    expect(trouverMeta("meta-b"), "l'atelier gardait un nœud sans outil").toBeDefined();
    expect(dits).toEqual(["Outil B reste : atelier"]);
    expect(questions, "on n'a pas à demander ce qu'on va refuser").toEqual([]);
    await faire(() => atelier.m.remonterA(-1));
    expect(ids()).toEqual(["a", "b"]);
  });

  it("RANGÉ DANS UN AUTRE OUTIL DU CATALOGUE : il reste, et le refus nomme cet outil", async () => {
    inscrire("meta-c", "Outil C", noeud("fond", "meta-b"));
    await monter([noeud("x"), noeud("b", "meta-b")]);
    await faire(() => atelier.supprimer("meta-b"));
    expect(trouverMeta("meta-b")).toBeDefined();
    expect(dits).toEqual(["Outil B reste : outil Outil C"]);
    expect(ids()).toEqual(["x", "b"]);
  });

  it("OUVERT, OU DANS LA PILE : il reste, son intérieur étant à l'écran ou derrière lui", async () => {
    await monter([noeud("a", "meta-a")]);
    await faire(() => atelier.m.ouvrirMeta("meta-a"));
    await faire(() => atelier.supprimer("meta-a"));
    expect(trouverMeta("meta-a")).toBeDefined();
    expect(dits).toEqual(["Outil A reste : ouvert, atelier"]);
  });

  it("SUR LE CANEVAS DE L'OUTIL OUVERT : cet outil-là ne compte pas, son contenu est ce qu'on voit", async () => {
    // La définition de C, au catalogue, porte encore B : c'est le canevas qui la réécrira en sortant.
    inscrire("meta-c", "Outil C", noeud("fond", "meta-b"), noeud("autre"));
    await monter([noeud("c", "meta-c")]);
    await faire(() => atelier.m.ouvrirMeta("meta-c"));
    await faire(() => atelier.supprimer("meta-b"));
    expect([ids(), trouverMeta("meta-b"), dits]).toEqual([["autre"], undefined, []]);
    await faire(() => atelier.m.remonterA(-1));
    expect(trouverMeta("meta-c")?.sousNoeuds.map((n) => n.id)).toEqual(["autre"]);
  });
});
