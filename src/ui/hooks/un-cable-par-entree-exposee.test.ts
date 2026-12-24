// @vitest-environment jsdom
// ui/hooks/un-cable-par-entree-exposee.test.ts — Une entrée exposée d'un outil ne mène qu'à un port : le câble neuf remplace
// l'ancien, à l'écran.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ (seconde revue du 2026-12-24). L'entrée exposée acceptait deux câbles, et l'outil n'en
// garde qu'un par port : le second disparaissait en sortant de l'outil, sans un mot, et ce qu'il nourrissait se taisait.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Connection, Edge } from "@xyflow/react";
import { creerRegistre, fichesDuCoeur, ID_ENTREE_FRONTIERE, ID_SORTIE_FRONTIERE, typesFluxDuCoeur } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { useConnexions } from "./useConnexions";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const noeud = (id: string, ficheId: string) => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });
let racine: Root | null = null;
let relier: (source: string, target: string, entree?: number) => Promise<void>;
let cables: () => string[];

beforeEach(async () => {
  const r = creerRegistre<unknown, unknown>();
  for (const type of [{ id: "audio", couleur: "#fff", libelle: "Audio" }, ...typesFluxDuCoeur()]) r.enregistrerTypeFlux(type);
  for (const f of fichesDuCoeur<unknown, unknown>()) r.enregistrer(f);
  const port = (nom: string) => ({ nom, type: "audio" });
  r.enregistrer({ id: "effet", nom: "Effet", univers: "u", famille: "f", resume: "r", parametres: [], entrees: [port("A"), port("B")],
    sorties: [port("S")], executer: async () => ({ valeurs: [null] }) } as never);
  configurerRegistreUI(r);
  let connecter: ReturnType<typeof useConnexions>["onConnect"];
  let vus: Edge[] = [];
  const Temoin = () => {
    const noeudsRef = useRef([noeud("ex", ID_ENTREE_FRONTIERE), noeud("so", ID_SORTIE_FRONTIERE), noeud("a", "effet"), noeud("b", "effet"), noeud("c", "effet")]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const aretesRef = useRef(edges);
    aretesRef.current = edges;
    vus = edges;
    connecter = useConnexions({ noeudsRef, aretesRef, setEdges, pushHistorique: () => {}, lang: "fr" }).onConnect;
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
  relier = (source, target, entree = 0) => act(async () => {
    connecter({ source, target, sourceHandle: "out:0", targetHandle: `in:${entree}` } as Connection);
  });
  cables = () => vus.map((e) => `${e.source}>${e.target}:${e.targetHandle}`);
});
afterEach(async () => { await act(async () => { racine?.unmount(); }); racine = null; });

describe("une entrée exposée", () => {
  it("N'A QU'UN CÂBLE : le neuf remplace l'ancien", async () => {
    await relier("ex", "a");
    await relier("ex", "b");
    expect(cables()).toEqual(["ex>b:in:0"]);
  });

  it("COMME UNE SORTIE EXPOSÉE, qui le faisait déjà", async () => {
    await relier("a", "so");
    await relier("b", "so");
    expect(cables()).toEqual(["b>so:in:0"]);
  });

  it("ET UN COMPOSANT ORDINAIRE NOURRIT TOUJOURS PLUSIEURS NŒUDS", async () => {
    await relier("a", "b");
    await relier("a", "c");
    await relier("ex", "a", 1);
    expect(cables()).toEqual(["a>b:in:0", "a>c:in:0", "ex>a:in:1"]);
  });
});
