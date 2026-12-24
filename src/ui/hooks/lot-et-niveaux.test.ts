// @vitest-environment jsdom
// ui/hooks/lot-et-niveaux.test.ts — Un lot continue sur le graphe d'où il est parti, quel que soit le niveau de
// méta-composant que le canevas montre.
//
// ═══ LE DÉFAUT, TROUVÉ PAR LA REVUE DU 2026-12-24 ═══
//
// Un seul canevas montre l'atelier et l'intérieur des outils, et chaque passe d'un lot relit le graphe : ouvrir
// un outil par double-clic pendant un lot de trente fichiers faisait exécuter l'intérieur de cet outil à toutes
// les passes restantes, sans un mot. En sens inverse, un lot lancé dans un outil continuait sur l'atelier dès
// qu'on en sortait.
//
// LE PONT, LE MOTEUR ET LA NAVIGATION SONT LES VRAIS, avec un vrai état React, comme dans `App.tsx`. Le lot est par
// nombre : il ne demande aucun dossier.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas, type PluginDef } from "../../core";
import { lotCourant } from "../../plugins/lotGlobal";
import { configurerRegistreUI, type RegistreUI } from "../registre-actif";
import { useExecutionGraphe, useMoteur } from "./useExecutionGraphe";
import { useMetaComposants } from "./useMetaComposants";

type Noeud = { id: string; type: string; selected?: boolean; position: { x: number; y: number }; data: Record<string, unknown> };
type Niveau = { metaId: string; nom: string; nomEn?: string };

const OUTIL = "meta-outil";
const noeud = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): Noeud =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Un lot de trois pièces, et le témoin qu'il rejoue. */
const lot = (temoin: string): Noeud[] => [noeud(`lot-${temoin}`, "boucle-collection-nombre-debut", { Pièces: 3 }), noeud(temoin, "essai:temoin")];
const cable = (temoin: string): Edge => ({ id: `c-${temoin}`, source: `lot-${temoin}`, target: temoin, sourceHandle: "out:0", targetHandle: "in:0" });

/** Ce que chaque témoin a calculé, avec le rang de sa passe ; et le geste joué pendant un de ses calculs. */
let calculs: string[];
let geste: (id: string, rang: number) => void;

const temoin: PluginDef<unknown, null> = {
  id: "essai:temoin", nom: "Témoin", univers: "Essai", famille: "Essai", resume: "Dit qu'il a tourné", notice: "Essai.",
  entrees: [{ nom: "Rang", type: "texte", requis: false }], sorties: [{ nom: "Rang", type: "texte" }], parametres: [],
  executer: async (ctx) => {
    const rang = lotCourant()?.index ?? -1;
    calculs.push(`${ctx.noeud.id}@${rang}`);
    geste(ctx.noeud.id, rang);
    return { valeurs: [String(rang)] };
  },
};

let racine: Root | null = null;
let atelier: { m: ReturnType<typeof useMetaComposants>; lancer: () => Promise<void>; noeuds: Noeud[] };

function monter(depart: Noeud[], aretes: Edge[]) {
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart);
    const [edges, setEdges] = useState<Edge[]>(aretes);
    const [pile, setPile] = useState<Niveau[]>([]);
    const [, setEnExecution] = useState(false);
    const pileRef = useRef(pile);
    pileRef.current = pile;
    const noeudsRef = useRef<Noeud[]>(nodes);
    const aretesRef = useRef<Edge[]>(edges);
    useEffect(() => { noeudsRef.current = nodes; aretesRef.current = edges; }, [nodes, edges]);
    const grapheRacineRef = useRef<{ nodes: Noeud[]; edges: Edge[] } | null>(null);
    const pont = useMoteur({
      noeudsRef, aretesRef, enExecRef: useRef(false), setEnExecution, audioCtxRef: useRef({ state: "running" } as AudioContext),
      pileMetaRef: pileRef, grapheRacineRef, setNodes,
    });
    const { lancer } = useExecutionGraphe({ pont, repertoire: "" });
    const m = useMetaComposants({
      noeudsRef, aretesRef, pileRef, grapheRacineRef, envoyer: pont.envoyer, setNodes, setEdges, setPile, setSel: () => {}, pushHistorique: () => {},
    });
    atelier = { m, lancer: () => lancer(), noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  flushSync(() => racine!.render(createElement(Temoin)));
}
/** Un geste de la personne : React rend et passe ses effets avant de rendre la main, comme pour un clic. */
const faire = (f: () => void) => flushSync(f);

beforeEach(() => {
  const registre = creerRegistre<unknown, null>();
  registre.enregistrerTypeFlux({ id: "texte", couleur: "#FF6600", libelle: "Texte" });
  registre.enregistrer(temoin);
  // LE PLAN DU LOT NE LIT QUE L'IDENTIFIANT ET LES RÉGLAGES DU DÉBUT : une fiche d'essai suffit à le mener.
  registre.enregistrer({
    ...temoin, id: "boucle-collection-nombre-debut", nom: "Début", entrees: [], parametres: [],
    executer: async () => ({ valeurs: [String(lotCourant()?.index)] }),
  });
  configurerRegistreUI(registre as unknown as RegistreUI);
  configurerRegistreMeta(registre as never);
  calculs = [];
  geste = () => {};
  enregistrerMeta({
    id: OUTIL, nom: "Outil", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: lot("dedans") as never, sousAretes: [cable("dedans")] as never,
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  flushSync(() => racine?.unmount());
  racine = null;
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  vi.restoreAllMocks();
});

describe("un lot reste au niveau d'où il est parti", () => {
  it("OUVRIR UN OUTIL PENDANT LE LOT : les passes restantes exécutent encore l'atelier", async () => {
    monter(lot("dehors"), [cable("dehors")]);
    geste = (_id, rang) => { if (rang === 0) faire(() => atelier.m.ouvrirMeta(OUTIL)); };
    await atelier.lancer();
    expect(atelier.noeuds.map((n) => n.id), "le canevas montre l'intérieur de l'outil").toContain("dedans");
    expect(calculs, "le lot a continué dans l'outil qu'on regardait").toEqual(["dehors@0", "dehors@1", "dehors@2"]);
  });

  it("SORTIR DE L'OUTIL PENDANT UN LOT LANCÉ DEDANS : les passes restantes exécutent encore l'outil", async () => {
    monter(lot("dehors"), [cable("dehors")]);
    faire(() => atelier.m.ouvrirMeta(OUTIL));
    geste = (_id, rang) => { if (rang === 1) faire(() => atelier.m.remonterA(-1)); };
    await atelier.lancer();
    expect(atelier.noeuds.map((n) => n.id)).toContain("dehors");
    expect(calculs).toEqual(["dedans@0", "dedans@1", "dedans@2"]);
  });

  it("L'OUTIL OÙ LE LOT TOURNE QUITTE LE CATALOGUE : le lot s'arrête", async () => {
    monter(lot("dehors"), [cable("dehors")]);
    faire(() => atelier.m.ouvrirMeta(OUTIL));
    geste = (_id, rang) => { if (rang === 0) { faire(() => atelier.m.remonterA(-1)); supprimerMeta(OUTIL); } };
    await atelier.lancer();
    expect(calculs).toEqual(["dedans@0"]);
  });

  it("LE RUN D'APRÈS PART DU NIVEAU QU'ON REGARDE, et non de celui du lot d'avant", async () => {
    monter(lot("dehors"), [cable("dehors")]);
    geste = (_id, rang) => { if (rang === 2 && calculs.length === 3) faire(() => atelier.m.ouvrirMeta(OUTIL)); };
    await atelier.lancer();
    await atelier.lancer();
    expect(calculs.slice(3)).toEqual(["dedans@0", "dedans@1", "dedans@2"]);
  });
});
