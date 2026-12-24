// @vitest-environment jsdom
// ui/hooks/outil-pendant-un-film.test.ts — Pendant un film de l'application, on n'entre dans aucun outil et l'on n'en sort pas.
//
// LE DÉFAUT QUE CE CAS TIENT FERMÉ (seconde revue du 2026-12-24). Le film joue sur le vrai canevas, et repose à sa fin le graphe
// de son départ. Un outil ouvert entre-temps le recevait à sa place : l'atelier s'écrivait dans la définition de l'outil, au
// battement suivant ou en en sortant, et ce que l'outil contenait était perdu. Ctrl+Z et l'ouverture d'un projet attendaient
// déjà la fin du film.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas, type MetaComposant } from "../../core";
import { mettreDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { configurerRegistreUI } from "../registre-actif";
import { useMetaComposants } from "./useMetaComposants";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const noeud = (id: string, ficheId: string) => ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });
let racine: Root | null = null;
let atelier: { m: ReturnType<typeof useMetaComposants>; noeuds: { id: string }[]; pile: { metaId: string }[] };

beforeEach(async () => {
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  enregistrerMeta({ id: "outil", nom: "Outil", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: [noeud("dedans", "effet")], sousAretes: [] } as unknown as MetaComposant);
  const Temoin = () => {
    const [nodes, setNodes] = useState([noeud("o", "outil"), noeud("x", "effet")]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [pile, setPile] = useState<{ metaId: string; nom: string }[]>([]);
    const noeudsRef = useRef(nodes), aretesRef = useRef(edges), pileRef = useRef(pile);
    Object.assign(noeudsRef, { current: nodes }); Object.assign(aretesRef, { current: edges }); Object.assign(pileRef, { current: pile });
    const m = useMetaComposants({ noeudsRef, aretesRef, pileRef, grapheRacineRef: useRef(null), envoyer: (() => undefined) as never,
      setNodes: setNodes as never, setEdges, setPile, setSel: () => {}, pushHistorique: () => {} });
    atelier = { m, noeuds: nodes, pile };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
});
afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  reprendreLeGraphe();
  for (const m of tousLesMetas()) supprimerMeta(m.id);
});

const montre = () => [atelier.noeuds.map((n) => n.id), atelier.pile.map((n) => n.metaId)];
const filmer = () => mettreDeCote({ nodes: atelier.noeuds as never, edges: [], vue: null });

describe("pendant un film de l'application", () => {
  it("AUCUN OUTIL NE S'OUVRE NI NE SE QUITTE, et tout reprend une fois le film fini", async () => {
    filmer();
    await act(async () => { atelier.m.ouvrirMeta("outil"); });
    expect(montre()).toEqual([["o", "x"], []]);

    reprendreLeGraphe();
    await act(async () => { atelier.m.ouvrirMeta("outil"); });
    expect(montre()).toEqual([["dedans"], ["outil"]]);

    filmer();
    await act(async () => { atelier.m.remonterA(-1); });
    expect(montre()).toEqual([["dedans"], ["outil"]]);
    reprendreLeGraphe();
    await act(async () => { atelier.m.remonterA(-1); });
    expect(montre()).toEqual([["o", "x"], []]);
  });
});
