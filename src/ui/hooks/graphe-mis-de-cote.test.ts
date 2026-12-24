// @vitest-environment jsdom
// ui/hooks/graphe-mis-de-cote.test.ts — Pendant un film, on écrit le graphe que le film a mis de côté,
// et non son décor (D33-B, décision de Fabien du 2026-12-13).
//
// ═══ MESURÉ DANS ELECTRON LE 2026-12-13, AVANT LA CORRECTION ═══
//
// Un film qui se déroulait sans encombre, dix secondes par nœud : la sauvegarde automatique passée
// 33 s après le départ écrivait le projet sans le nœud du film, l'en-cours de même, et fermer
// l'application pendant le tournage aussi. À la relance, le nœud était perdu.
//
// LES DEUX CROCHETS SONT RENDUS ENSEMBLE, comme dans App : le contexte courant de
// `useMetaComposants`, et `usePersistance` qui l'appelle avant chaque écriture. Le pont est un témoin
// qui tient un disque, sur la forme de `usePersistance-change-ailleurs.test.ts`. Le décor est posé
// à la main : un nœud retiré, l'autre caché et déplacé, comme le film le fait.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { mettreDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { useMetaComposants } from "./useMetaComposants";
import { usePersistance } from "./usePersistance";

type Noeud = { id: string; type: string; position: { x: number; y: number }; hidden?: boolean; data: Record<string, unknown> };

const CHEMIN = "C:/p/projet.json";
const DEPART: Noeud[] = [
  { id: "son", type: "atelier", position: { x: 10, y: 0 }, data: { ficheId: "comment", parametres: {} } },
  { id: "film", type: "atelier", position: { x: 600, y: 0 }, data: { ficheId: "film-application", parametres: {} } },
];
const VUE_DU_CANEVAS = { x: 0, y: 0, zoom: 1 };
const VUE_MISE_DE_COTE = { x: 7, y: 8, zoom: 1.5 };

let racine: Root | null = null;
let atelier: { p: ReturnType<typeof usePersistance>; setNodes: Dispatch<SetStateAction<Noeud[]>>; noeuds: Noeud[] };
let disque: Map<string, string>;
let ecrits: number;

async function monter() {
  const rfInstance = { getViewport: () => VUE_DU_CANEVAS, setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
    const noeudsRef = useRef<Noeud[]>(nodes);
    noeudsRef.current = nodes;
    const aretesRef = useRef<Edge[]>(edges);
    aretesRef.current = edges;
    const grapheRacineRef = useRef(null);
    const moteur = useRef(creerMoteurDuCache());
    const { sauvegarderContexteCourant } = useMetaComposants({
      noeudsRef, aretesRef, pileRef: useRef([]), grapheRacineRef, envoyer: moteur.current.envoyer,
      setNodes: setNodes as never, setEdges, setPile: () => {}, setSel: () => {}, pushHistorique: () => {},
    });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant, grapheRacineRef, setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef: useRef(false),
    });
    atelier = { p, setNodes, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const ouvrir = () => act(async () => { await atelier.p.importer(new File([disque.get(CHEMIN)!], "projet.json")); });
const battre = () => act(async () => { await atelier.p.sauvegarderAuto(); });
const sauvegarder = () => act(async () => { await atelier.p.sauvegarder(); });
/** Ce que porte le fichier : ses nœuds, leurs positions, et la vue. */
const surLeDisque = () => {
  const p = JSON.parse(disque.get(CHEMIN) ?? "{}") as { nodes?: Noeud[]; viewport?: unknown };
  return { ids: p.nodes?.map((n) => n.id), xSon: p.nodes?.find((n) => n.id === "son")?.position.x, vue: p.viewport };
};
const dansLEnCours = () => {
  const e = JSON.parse(localStorage.getItem("attic-encours") ?? "{}") as { nodes?: Noeud[]; viewport?: unknown };
  return { ids: e.nodes?.map((n) => n.id), vue: e.viewport };
};
/** Le décor du film : son nœud retiré, l'autre caché et déplacé. */
const poserLeDecor = () => act(async () => {
  atelier.setNodes((ns) => ns.filter((n) => n.id !== "film").map((n) => ({ ...n, hidden: true, position: { x: 999, y: 0 } })));
});

beforeEach(() => {
  disque = new Map([[CHEMIN, JSON.stringify({ formatVersion: 1, nodes: DEPART, edges: [] })]]);
  ecrits = 0;
  localStorage.clear();
  sessionStorage.clear();
  reprendreLeGraphe();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", () => {});
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string) => { ecrits += 1; disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
  });
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  reprendreLeGraphe();
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("pendant un film, on écrit le graphe mis de côté, et non le décor (D33-B)", () => {
  it("LA SAUVEGARDE AUTOMATIQUE, CTRL+S ET L'EN-COURS gardent le nœud du film et la vue ; le décor ne s'écrit qu'une fois le graphe repris", async () => {
    await monter();
    await ouvrir();
    expect(atelier.noeuds.map((n) => n.id)).toEqual(["son", "film"]);

    mettreDeCote({ nodes: atelier.noeuds as never, edges: [], vue: VUE_MISE_DE_COTE });
    await poserLeDecor();
    expect(atelier.noeuds.map((n) => n.id)).toEqual(["son"]);

    // Avant la correction, ce battement écrivait le décor : un nœud au lieu de deux.
    await battre();
    expect(surLeDisque().ids).toEqual(["son", "film"]);
    expect(surLeDisque().xSon).toBe(10);
    await sauvegarder();
    expect(surLeDisque()).toEqual({ ids: ["son", "film"], xSon: 10, vue: VUE_MISE_DE_COTE });
    expect(atelier.p.memoriserEncours()).toBe(true);
    expect(dansLEnCours()).toEqual({ ids: ["son", "film"], vue: VUE_MISE_DE_COTE });

    // LE MÊME BANC ÉCRIT LE DÉCOR dès que le graphe est repris : le cas ci-dessus mesure bien quelque chose.
    reprendreLeGraphe();
    const avant = ecrits;
    await battre();
    expect(ecrits).toBe(avant + 1);
    expect(surLeDisque()).toEqual({ ids: ["son"], xSon: 999, vue: VUE_DU_CANEVAS });
  });
});
