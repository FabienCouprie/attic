// @vitest-environment jsdom
// ui/hooks/fermeture-vide-le-journal.test.ts — À la fermeture, l'en-cours que le journal de séance tient
// en attente s'écrit, même quand la sauvegarde n'écrit rien (D38-A, décision de Fabien du 2026-12-13).
//
// ═══ MESURÉ DANS ELECTRON LE 2026-12-13, AVANT LA CORRECTION ═══
//
// Le processus principal ferme la fenêtre par `destroy()` : ni `pagehide` ni `beforeunload` ne partent,
// et le journal, qui n'écrit qu'après 1,5 s de calme, ne se vidait jamais. La page ne faisait que la
// sauvegarde automatique, qui n'écrit l'en-cours qu'avec le fichier. Un nœud déplacé 0,4 s avant de
// fermer un graphe sans fichier était perdu à la relance ; un projet ouvert 0,5 s avant, la relance
// rendait le précédent.
//
// LES CROCHETS SONT RENDUS ENSEMBLE, comme dans App : `useMetaComposants`, `usePersistance` (qui porte
// le journal) et `useSauvegardeAutomatique` (qui répond à la fermeture). Le pont est un témoin qui tient
// un disque et retient la demande de fermeture, comme le preload la transmet.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { useMetaComposants } from "./useMetaComposants";
import { usePersistance } from "./usePersistance";
import { useSauvegardeAutomatique } from "./useSauvegardeAutomatique";

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

const CHEMIN = "C:/p/projet.json";
const PROJET = JSON.stringify({ formatVersion: 1, edges: [], nodes: [
  { id: "son", type: "atelier", position: { x: 10, y: 0 }, data: { ficheId: "comment", parametres: {} } },
] });

let racine: Root | null = null;
let atelier: { setNodes: Dispatch<SetStateAction<Noeud[]>>; noeuds: Noeud[]; chemin: string | null; importer: (f?: File) => Promise<boolean> };
let disque: Map<string, string>;
let ecrits: number;
let demandeDeFermeture: (() => Promise<void>) | null;
let pret: ReturnType<typeof vi.fn>;
let avecChemin: boolean;
let basculeActive: boolean;

async function monter() {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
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
    useSauvegardeAutomatique({
      currentFilePath, sauvegardeAutoActive: basculeActive, sauvegarderAuto: p.sauvegarderAuto, viderLeJournal: p.viderLeJournal,
    });
    atelier = { setNodes, noeuds: nodes, chemin: currentFilePath, importer: p.importer };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const ouvrir = () => act(async () => { await atelier.importer(new File([PROJET], "projet.json")); });
const deplacer = (x: number) => act(async () => {
  atelier.setNodes((ns) => ns.map((n) => (n.id === "son" ? { ...n, position: { x, y: 0 } } : n)));
});
/** La demande que le processus principal envoie à la fermeture, et la réponse de la page. */
const fermer = () => act(async () => { await demandeDeFermeture!(); });
const dansLEnCours = () => {
  const brut = localStorage.getItem("attic-encours");
  if (!brut) return null;
  const e = JSON.parse(brut) as { nodes?: Noeud[] };
  return { ids: e.nodes?.map((n) => n.id), xSon: e.nodes?.find((n) => n.id === "son")?.position.x };
};

beforeEach(() => {
  disque = new Map([[CHEMIN, PROJET]]);
  ecrits = 0;
  demandeDeFermeture = null;
  pret = vi.fn();
  avecChemin = true;
  basculeActive = true;
  localStorage.clear();
  sessionStorage.clear();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", () => {});
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => (avecChemin ? `C:/p/${f.name}` : null),
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string) => { ecrits += 1; disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
    fermetureDemandeSauvegarde: (f: () => Promise<void>) => { demandeDeFermeture = f; return () => { demandeDeFermeture = null; }; },
    fermeturePrete: pret,
  });
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("à la fermeture, l'en-cours que le journal tient en attente s'écrit (D38-A)", () => {
  it("UN GRAPHE SANS FICHIER : le nœud déplacé juste avant de fermer est dans l'en-cours", async () => {
    avecChemin = false;
    await monter();
    await ouvrir();
    expect(atelier.chemin).toBeNull();
    await deplacer(444);
    // TÉMOIN : le journal attend encore son 1,5 s de calme, et rien n'est écrit.
    expect(dansLEnCours(), "le journal avait déjà écrit : le cas ne mesurerait pas la fermeture").toBeNull();
    await fermer();
    expect(dansLEnCours(), "avant la correction, le déplacement était perdu à la relance").toEqual({ ids: ["son"], xSon: 444 });
    expect(pret).toHaveBeenCalledTimes(1);
  });

  it("ET LA COPIE DU STOCKAGE PREND CE DERNIER ÉTAT AVANT QUE LA FENÊTRE NE PARTE (D79-A)", async () => {
    avecChemin = false;
    const ordre: string[] = [];
    pret.mockImplementation(() => { ordre.push("prête"); });
    (globalThis as unknown as { api: Record<string, unknown> }).api.stockageCopier = async (texte: string) => {
      const encours = JSON.parse(JSON.parse(texte).entrees["attic-encours"]) as { nodes: Noeud[] };
      await new Promise((r) => setTimeout(r, 20));
      ordre.push(`copie x=${encours.nodes[0].position.x}`);
      return true;
    };
    await monter();
    await ouvrir();
    await deplacer(444);
    await fermer();
    expect(ordre).toEqual(["copie x=444", "prête"]);
  });

  it("UN PROJET FERMÉ JUSTE APRÈS SON OUVERTURE : l'en-cours est le sien, et son fichier n'est pas réécrit", async () => {
    await monter();
    await ouvrir();
    expect(atelier.chemin).toBe(CHEMIN);
    expect(dansLEnCours()).toBeNull();
    await fermer();
    expect(dansLEnCours(), "avant la correction, la relance rendait le projet d'avant").toEqual({ ids: ["son"], xSon: 10 });
    expect(ecrits, "rien n'avait changé : le fichier n'avait pas à être réécrit").toBe(0);
    expect(pret).toHaveBeenCalledTimes(1);
  });

  it("LA SAUVEGARDE AUTOMATIQUE COUPÉE : le fichier n'est pas écrit, mais l'en-cours garde le geste", async () => {
    basculeActive = false;
    await monter();
    await ouvrir();
    await deplacer(555);
    await fermer();
    expect(ecrits).toBe(0);
    expect(dansLEnCours()).toEqual({ ids: ["son"], xSon: 555 });
  });

  it("UN PROJET À FICHIER CHANGÉ s'écrit comme avant : le fichier et l'en-cours portent le geste", async () => {
    await monter();
    await ouvrir();
    await deplacer(666);
    await fermer();
    expect(ecrits).toBe(1);
    expect((JSON.parse(disque.get(CHEMIN)!) as { nodes: Noeud[] }).nodes[0].position.x).toBe(666);
    expect(dansLEnCours()).toEqual({ ids: ["son"], xSon: 666 });
  });

  it("UNE SAUVEGARDE QUI ÉCHOUE n'empêche ni l'en-cours ni la réponse au processus principal", async () => {
    const erreurs = vi.spyOn(console, "error").mockImplementation(() => {});
    (globalThis as unknown as { api: { ecrireFichier: unknown } }).api.ecrireFichier = async () => { throw new Error("DISQUE_PLEIN"); };
    await monter();
    await ouvrir();
    await deplacer(777);
    await fermer();
    expect(dansLEnCours()).toEqual({ ids: ["son"], xSon: 777 });
    expect(pret).toHaveBeenCalledTimes(1);
    erreurs.mockRestore();
  });
});
