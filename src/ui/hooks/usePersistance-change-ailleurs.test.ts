// @vitest-environment jsdom
// ui/hooks/usePersistance-change-ailleurs.test.ts — Un projet changé hors de cette fenêtre ne s'écrase
// pas, et un projet ouvert ailleurs ne s'ouvre pas une seconde fois (D20, décidé le 2026-12-13).
//
// ═══ MESURÉ DANS L'APPLICATION LA NUIT DU 2026-12-13 ═══
//
// Deux fenêtres ouvertes sur un même projet s'effaçaient l'une l'autre à chaque sauvegarde
// automatique, et un changement fait au fichier par un autre programme disparaissait au premier geste
// dans Attic. La sauvegarde comparait le graphe à ce que sa fenêtre avait écrit, jamais au disque.
//
// LE CROCHET EST RENDU, comme dans `usePersistance-ouverture.test.ts`, dont ce banc reprend la forme.
// Le pont est un témoin qui tient un disque : `ecrireFichier` y écrit, `lireTexte` le relit, et un
// cas y écrit lui-même ce que ferait une autre fenêtre ou un autre programme.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import type { Demarrage } from "../fenetre";
import { empreinteTexte } from "../fichier-change-ailleurs";
import { useEnCours } from "./useEnCours";
import { usePersistance } from "./usePersistance";

const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

const CHEMIN = "C:/p/projet.json";
const noeud = (x: number): Noeud => ({ id: "a", type: "atelier", position: { x, y: 0 }, data: { ficheId: "comment", parametres: {} } });
const projet = (x: number) => JSON.stringify({ formatVersion: 1, nodes: [noeud(x)], edges: [] });
const xSurLeDisque = () => (JSON.parse(disque.get(CHEMIN) ?? "{}") as { nodes?: Noeud[] }).nodes?.[0]?.position.x;

let racine: Root | null = null;
let atelier: { p: ReturnType<typeof usePersistance>; setNodes: Dispatch<SetStateAction<Noeud[]>>; fichier: string | null; noeuds: Noeud[] };
let disque: Map<string, string>;
let ecrits: number;
let ailleurs: Set<string>;
let notes: (string | null)[];
const alertes: string[] = [];

async function monter(depart: { noeuds: Noeud[]; fichier: string | null }) {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart.noeuds);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(depart.fichier);
    const moteur = useRef(creerMoteurDuCache());
    const ouvertureANoterRef = useRef(false);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    atelier = { p, setNodes, fichier: currentFilePath, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const demonter = async () => { await act(async () => { racine?.unmount(); }); racine = null; };
const ouvrir = () => act(async () => { await atelier.p.importer(new File([disque.get(CHEMIN)!], "projet.json")); });
const deplacer = (x: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))); });
const battre = async () => { let d: unknown; await act(async () => { d = await atelier.p.sauvegarderAuto(); }); return d; };
/** Ce qu'une autre fenêtre, ou un autre programme, écrit dans le fichier. */
const ecrireAilleurs = (x: number) => { disque.set(CHEMIN, projet(x)); };

beforeEach(() => {
  disque = new Map([[CHEMIN, projet(10)]]);
  ecrits = 0;
  ailleurs = new Set();
  notes = [];
  alertes.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string) => { ecrits += 1; disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async (chemin: string) => ailleurs.has(chemin),
    noterFichierCourant: (chemin: string | null) => { notes.push(chemin); },
  });
});

afterEach(async () => {
  await demonter();
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("un projet changé hors de cette fenêtre ne s'écrase pas (D20-A)", () => {
  it("LA SAUVEGARDE AUTOMATIQUE ÉCRIT TANT QUE LE DISQUE PORTE CE QU'ELLE CONNAÎT, et suit ses propres écritures", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    await deplacer(20);
    expect(await battre()).toBe("a-ecrire");
    // SA PROPRE ÉCRITURE NE LUI EST PAS ÉTRANGÈRE : le battement suivant écrit encore.
    await deplacer(30);
    expect(await battre()).toBe("a-ecrire");
    expect(xSurLeDisque()).toBe(30);
    expect(atelier.p.conflit).toBeNull();
  });

  it("ELLE N'ÉCRASE PAS CE QU'UN AUTRE A ÉCRIT : rien ne s'écrit, et l'avis paraît", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    ecrireAilleurs(99);
    await deplacer(20);
    expect(await battre()).toBe("change-ailleurs");
    expect(ecrits, "le fichier changé ailleurs a été écrasé").toBe(0);
    expect(xSurLeDisque()).toBe(99);
    expect(atelier.p.conflit).toBe(CHEMIN);
    // LE GRAPHE DE LA FENÊTRE VA DANS L'EN-COURS, faute d'aller dans le fichier : à la fermeture, rien
    // d'autre ne l'écrirait. Et sans la marque d'un fichier à jour.
    const encours = JSON.parse(localStorage.getItem("attic-encours") ?? "{}");
    expect(encours.nodes?.[0]?.position?.x, "le dernier geste n'est pas dans l'en-cours").toBe(20);
    expect(encours.fichierAJour, "l'en-cours se dit à jour d'un fichier qui ne le porte pas").toBeFalsy();
    // ET ELLE S'EN TIENT LÀ, même si le disque revient à ce qu'elle connaissait : on a vu un autre
    // écrire, et c'est à la personne de choisir.
    ecrireAilleurs(10);
    await deplacer(25);
    expect(await battre()).toBe("change-ailleurs");
    expect(ecrits).toBe(0);
  });

  it("CTRL+S NON PLUS : il montre l'avis au lieu d'écrire", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    ecrireAilleurs(99);
    await deplacer(20);
    await act(async () => { await atelier.p.sauvegarder(); });
    expect(ecrits).toBe(0);
    expect(atelier.p.conflit).toBe(CHEMIN);
  });

  it("« GARDER CETTE FENÊTRE » REMPLACE LE FICHIER, et la sauvegarde reprend", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    ecrireAilleurs(99);
    await deplacer(20);
    expect(await battre()).toBe("change-ailleurs");
    await act(async () => { await atelier.p.ecraserLeFichier(); });
    expect(xSurLeDisque()).toBe(20);
    expect(atelier.p.conflit).toBeNull();
    await deplacer(40);
    expect(await battre()).toBe("a-ecrire");
    expect(xSurLeDisque()).toBe(40);
  });

  it("« RECHARGER LE FICHIER » ROUVRE CE QUE LE DISQUE PORTE, sans rien écrire", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    ecrireAilleurs(99);
    await deplacer(20);
    expect(await battre()).toBe("change-ailleurs");
    // MÊME QUAND UNE AUTRE FENÊTRE TIENT CE FICHIER : c'est celle-ci qu'on recharge.
    ailleurs.add(CHEMIN);
    await act(async () => { await atelier.p.rechargerLeFichier(); });
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([99]);
    expect(atelier.p.conflit).toBeNull();
    expect(await battre()).toBe("inchange");
    expect(ecrits).toBe(0);
  });

  it("LA SÉANCE REPRISE GARDE L'EMPREINTE DE SON FICHIER : un changement fait pendant qu'Attic était fermé ne s'écrase pas", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    await deplacer(20);
    expect(await battre()).toBe("a-ecrire");
    const encours = localStorage.getItem("attic-encours");
    expect(JSON.parse(encours ?? "{}").empreinteDisque, "l'en-cours n'emporte pas l'empreinte").toBe(empreinteTexte(disque.get(CHEMIN)!));
    await demonter();
    ecrireAilleurs(77);
    repris.demarrage = { origine: "lancement", encours, fichier: CHEMIN, id: "seance-suivante" } satisfies Demarrage;
    await monter({ noeuds: [], fichier: CHEMIN });
    for (let i = 0; i < 50 && atelier.noeuds.length === 0; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(atelier.noeuds.length, "la séance n'a pas été reprise : le cas ne prouverait rien").toBeGreaterThan(0);
    await deplacer(30);
    expect(await battre()).toBe("change-ailleurs");
    expect(xSurLeDisque()).toBe(77);
  });
});

describe("un projet ouvert dans une autre fenêtre ne s'ouvre pas une seconde fois (D20-B)", () => {
  it("LE PRINCIPAL RAMÈNE L'AUTRE FENÊTRE, et celle-ci garde son projet", async () => {
    await monter({ noeuds: [noeud(5)], fichier: "C:/p/autre.json" });
    ailleurs.add(CHEMIN);
    await ouvrir();
    expect(atelier.fichier).toBe("C:/p/autre.json");
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([5]);
  });

  it("UN PRINCIPAL QUI NE RÉPOND PAS N'EMPÊCHE PAS D'OUVRIR", async () => {
    (globalThis as unknown as { api: Record<string, unknown> }).api.ramenerFenetreDuFichier =
      async () => { throw new Error("No handler registered for 'fenetre:ramener-fichier'"); };
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    expect(atelier.fichier).toBe(CHEMIN);
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([10]);
  });

  it("ET CHAQUE FENÊTRE DIT AU PRINCIPAL LE FICHIER QU'ELLE TIENT", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir();
    expect(notes.at(-1)).toBe(CHEMIN);
  });
});
