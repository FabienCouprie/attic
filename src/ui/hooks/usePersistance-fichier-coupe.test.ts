// @vitest-environment jsdom
// ui/hooks/usePersistance-fichier-coupe.test.ts — Un fichier de projet coupé sur le disque (D66-A et D67-A,
// décidées par Fabien le 2026-12-14).
//
// ═══ MESURÉ DANS ELECTRON LE 2026-12-14 ═══
//
// Relancé sur un P1.json coupé, Attic montrait le graphe de la séance sans un mot, et sans geste rien ne
// réécrivait le fichier ; après un geste, l'avis de D20-A disait le fichier changé ailleurs. Ouvrir un
// fichier coupé disait « ce n'est pas un workflow Attic ».
//
// LE CROCHET EST RENDU, comme dans `usePersistance-change-ailleurs.test.ts`, dont ce banc reprend la forme :
// le pont tient un disque, que `ecrireFichier` écrit et `lireTexte` relit, et qu'un cas coupe lui-même.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import type { Demarrage } from "../fenetre";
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
const projet = (x: number) => JSON.stringify({ formatVersion: 1, nodes: [noeud(x)], edges: [] }, null, 2);
const xSurLeDisque = () => (JSON.parse(disque.get(CHEMIN) ?? "{}") as { nodes?: Noeud[] }).nodes?.[0]?.position.x;
/** Le fichier coupé à la moitié, comme une écriture qui n'est pas allée au bout. */
const couper = () => { const t = disque.get(CHEMIN)!; disque.set(CHEMIN, t.slice(0, Math.floor(t.length / 2))); };

let racine: Root | null = null;
let atelier: { p: ReturnType<typeof usePersistance>; setNodes: Dispatch<SetStateAction<Noeud[]>>; noeuds: Noeud[] };
let disque: Map<string, string>;
const alertes: string[] = [];

async function monter(depart: { fichier: string | null }) {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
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
    atelier = { p, setNodes, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const demonter = async () => { await act(async () => { racine?.unmount(); }); racine = null; };
const ouvrir = () => act(async () => { await atelier.p.importer(new File([disque.get(CHEMIN)!], "projet.json")); });
const deplacer = (x: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))); });
const battre = async (active = true) => { let d: unknown; await act(async () => { d = await atelier.p.sauvegarderAuto(active); }); return d; };

/** Une séance sur le projet, enregistrée à x = 20, puis Attic quitté et relancé sur elle. */
async function relancerSurLaSeance(avant?: () => void) {
  await monter({ fichier: null });
  await ouvrir();
  await deplacer(20);
  expect(await battre()).toBe("a-ecrire");
  const encours = localStorage.getItem("attic-encours");
  await demonter();
  avant?.();
  repris.demarrage = { origine: "lancement", encours, fichier: CHEMIN, id: "seance-suivante" } satisfies Demarrage;
  await monter({ fichier: CHEMIN });
  for (let i = 0; i < 50 && atelier.noeuds.length === 0; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(atelier.noeuds.map((n) => n.position.x), "la séance n'a pas été reprise : le cas ne prouverait rien").toEqual([20]);
  alertes.length = 0;
}

beforeEach(() => {
  disque = new Map([[CHEMIN, projet(10)]]);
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
    ecrireFichier: async (chemin: string, json: string) => { disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
  });
});

afterEach(async () => {
  await demonter();
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("le fichier que la séance reprend, coupé sur le disque, se réécrit depuis elle (D66-A)", () => {
  it("AU PREMIER BATTEMENT, SANS GESTE NI QUESTION : le fichier porte de nouveau la séance, et l'avis le dit une fois", async () => {
    await relancerSurLaSeance(couper);
    expect(await battre()).toBe("a-ecrire");
    expect(xSurLeDisque()).toBe(20);
    expect(atelier.p.conflit, "un fichier coupé n'est pas changé ailleurs").toBeNull();
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("coupé ou abîmé");
    expect(await battre()).toBe("inchange");
    expect(alertes).toHaveLength(1);
  });

  it("LA SAUVEGARDE AUTOMATIQUE COUPÉE : l'avis dit tout de suite que Ctrl+S le réécrit, et Ctrl+S le réécrit", async () => {
    await relancerSurLaSeance(couper);
    expect(await battre(false)).toBe("desactivee");
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("Ctrl+S");
    await act(async () => { await atelier.p.sauvegarder(); });
    expect(xSurLeDisque()).toBe(20);
    expect(atelier.p.conflit).toBeNull();
    expect(alertes, "l'avis ne se redit pas après Ctrl+S").toHaveLength(1);
  });

  it("UN FICHIER REPRIS INTACT ne se réécrit pas, et rien ne se dit", async () => {
    await relancerSurLaSeance();
    expect(await battre()).toBe("inchange");
    expect(alertes).toEqual([]);
  });

  it("UN FICHIER COUPÉ PENDANT LA SÉANCE garde l'avis de D20-A : seul le fichier repris au lancement se réécrit", async () => {
    await relancerSurLaSeance();
    expect(await battre()).toBe("inchange");
    couper();
    await deplacer(30);
    expect(await battre()).toBe("change-ailleurs");
    expect(disque.get(CHEMIN)?.length).toBeLessThan(projet(30).length);
  });
});

describe("ouvrir un fichier coupé le dit coupé, et où (D67-A)", () => {
  it("L'ALERTE DIT LA LIGNE ET LE NOMBRE DE CARACTÈRES, et le projet ouvert reste", async () => {
    await monter({ fichier: null });
    await ouvrir();
    couper();
    const coupe = disque.get(CHEMIN)!;
    await ouvrir();
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("Fichier coupé");
    expect(alertes[0]).toContain(`ligne ${coupe.split("\n").length}`);
    expect(alertes[0]).toContain(`après ${coupe.length} caractères`);
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([10]);
  });

  it("UN FICHIER ABÎMÉ AILLEURS QU'À SA FIN garde l'alerte d'un fichier invalide", async () => {
    await monter({ fichier: null });
    disque.set(CHEMIN, "{ \"formatVersion\": 1, \"nodes\": [] } et la suite");
    await ouvrir();
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("Fichier invalide");
  });
});
