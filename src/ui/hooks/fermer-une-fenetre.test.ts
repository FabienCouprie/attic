// @vitest-environment jsdom
// ui/hooks/fermer-une-fenetre.test.ts — Une fenêtre qui part seule ne perd plus son graphe sans un mot
// (D59-A), et la séance qui finit garde la reprise de chaque fenêtre (D60-A).
//
// MESURÉ DANS ELECTRON LE 2026-12-14, deux fenêtres ouvertes : la seconde, fermée par sa croix, perdait
// son graphe sans fichier sans une question, et rien ne le rendait ; Attic quitté n'en rouvrait qu'une.
//
// LES CROCHETS SONT RENDUS ENSEMBLE, comme dans App et comme `fermeture-vide-le-journal.test.ts` :
// `usePersistance` (la règle et le journal) et `useSauvegardeAutomatique` (qui répond à la fermeture). Le
// pont est un témoin qui tient un disque, retient la demande de fermeture et OUVRE DES FENÊTRES : les
// reprises sont donc écrites, comme dans Electron. Les questions passent par `confirm`, la boîte d'Attic
// n'étant pas montée.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { CLE_REPRISE } from "../reprise-des-fenetres";
import { CLE_ENCOURS, CLE_FICHIER } from "../fenetre";
import { useMetaComposants } from "./useMetaComposants";
import { usePersistance } from "./usePersistance";
import { useSauvegardeAutomatique } from "./useSauvegardeAutomatique";

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

const CHEMIN = "C:/p/projet.json";
const ENREGISTRE = "C:/p/enregistre.json";
const PROJET = JSON.stringify({ formatVersion: 1, edges: [], nodes: [
  { id: "son", type: "atelier", position: { x: 10, y: 0 }, data: { ficheId: "comment", parametres: {} } },
] });

let racine: Root | null = null;
let atelier: { setNodes: Dispatch<SetStateAction<Noeud[]>>; chemin: string | null; importer: (f?: File) => Promise<boolean> };
let disque: Map<string, string>;
let demandeDeFermeture: ((info?: { motif: string }) => Promise<void>) | null;
let pont: { pret: ReturnType<typeof vi.fn>; retenue: ReturnType<typeof vi.fn>; annulee: ReturnType<typeof vi.fn> };
let avecChemin: boolean;
let questions: string[];
let reponses: boolean[];
let ecritureRefusee: boolean;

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
      currentFilePath, sauvegardeAutoActive: true, sauvegarderAuto: p.sauvegarderAuto,
      viderLeJournal: p.viderLeJournal, laisserLaFenetre: p.laisserLaFenetre,
    });
    atelier = { setNodes, chemin: currentFilePath, importer: p.importer };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const ouvrir = () => act(async () => { await atelier.importer(new File([PROJET], "projet.json")); });
const deplacer = (x: number) => act(async () => {
  atelier.setNodes((ns) => ns.map((n) => (n.id === "son" ? { ...n, position: { x, y: 0 } } : n)));
});
/** La demande que le processus principal envoie, avec son motif, et la réponse de la page. */
const fermer = (motif?: string) => act(async () => { await demandeDeFermeture!(motif ? { motif } : undefined); });
/** Les reprises du stockage : identifiant et abscisse du nœud qu'elles portent. */
const reprises = () => Object.keys(localStorage).filter((k) => k.startsWith(CLE_REPRISE)).map((k) => {
  const { encours } = JSON.parse(localStorage.getItem(k)!) as { encours: string };
  return (JSON.parse(encours) as { nodes: Noeud[] }).nodes.find((n) => n.id === "son")?.position.x;
});

beforeEach(() => {
  disque = new Map([[CHEMIN, PROJET]]);
  demandeDeFermeture = null;
  pont = { pret: vi.fn(), retenue: vi.fn(), annulee: vi.fn() };
  avecChemin = false;
  questions = [];
  reponses = [];
  ecritureRefusee = false;
  localStorage.clear();
  sessionStorage.clear();
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", () => {});
  vi.stubGlobal("confirm", (m: string) => {
    questions.push(m);
    if (pont.retenue.mock.calls.length === 0) questions.push("SANS RETENUE");
    return reponses.shift() ?? false;
  });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => (avecChemin ? `C:/p/${f.name}` : null),
    sauvegarderFichier: async ({ data }: { data: string }) => { disque.set(ENREGISTRE, data); return ENREGISTRE; },
    ecrireFichier: async (chemin: string, json: string) => { if (ecritureRefusee) return false; disque.set(chemin, json); return true; },
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
    nouvelleFenetre: async () => {},
    fermetureDemandeSauvegarde: (f: (info?: { motif: string }) => Promise<void>) => {
      demandeDeFermeture = f;
      return () => { demandeDeFermeture = null; };
    },
    fermeturePrete: pont.pret, fermetureRetenue: pont.retenue, fermetureAnnulee: pont.annulee,
  });
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("une fenêtre qui part seule, d'autres restant ouvertes (D59-A)", () => {
  it("UN GRAPHE SANS FICHIER : les deux questions, le délai retenu avant ; « Annuler » aux deux garde la fenêtre", async () => {
    await monter();
    await ouvrir();
    await deplacer(444);
    reponses = [false, false];
    await fermer("fenetre");
    expect(questions).toHaveLength(2);
    expect(questions.join("\n"), "le délai du principal doit cesser avant la première question").not.toContain("SANS RETENUE");
    expect(questions[0]).toContain("fermer cette fenêtre le perdrait");
    expect(questions[1]).toContain("Fermer sans l'enregistrer");
    expect(pont.annulee).toHaveBeenCalledTimes(1);
    expect(pont.pret).not.toHaveBeenCalled();
  });

  it("« FERMER SANS L'ENREGISTRER » : la fenêtre part, et sa reprise avec elle", async () => {
    await monter();
    await ouvrir();
    await deplacer(444);
    await fermer("seance");
    expect(reprises(), "témoin : la fermeture de séance écrit la reprise").toEqual([444]);
    // Le témoin garde la page montée : la même fenêtre sert aux deux fermetures, et part seule ensuite.
    await deplacer(555);
    reponses = [false, true];
    await fermer("fenetre");
    expect(pont.pret).toHaveBeenCalledTimes(2);
    expect(reprises(), "la relance ne doit pas rouvrir une fenêtre qu'on a fermée").toEqual([]);
  });

  it("« L'ENREGISTRER D'ABORD » : le dialogue, puis la fenêtre part sans autre question", async () => {
    await monter();
    await ouvrir();
    await deplacer(444);
    reponses = [true];
    await fermer("fenetre");
    expect(questions).toHaveLength(1);
    expect((JSON.parse(disque.get(ENREGISTRE)!) as { nodes: Noeud[] }).nodes[0].position.x).toBe(444);
    expect(pont.pret).toHaveBeenCalledTimes(1);
  });

  it("UN PROJET À FICHIER : le geste s'y écrit, sans question ; une écriture refusée demande en nommant le fichier", async () => {
    avecChemin = true;
    await monter();
    await ouvrir();
    await deplacer(666);
    await fermer("fenetre");
    expect(questions).toEqual([]);
    expect((JSON.parse(disque.get(CHEMIN)!) as { nodes: Noeud[] }).nodes[0].position.x).toBe(666);
    expect(pont.pret).toHaveBeenCalledTimes(1);

    ecritureRefusee = true;
    await deplacer(777);
    reponses = [false];
    await fermer("fenetre");
    expect(questions).toHaveLength(1);
    expect(questions[0]).toContain(CHEMIN);
    expect(pont.annulee).toHaveBeenCalledTimes(1);
  });
});

describe("la fenêtre partie seule ne laisse pas l'en-cours partagé à son nom (D64-A)", () => {
  // MESURÉ DANS ELECTRON LE 2026-12-14 : la seule fenêtre restée, neuve et jamais touchée, la relance
  // reprenait cet en-cours : le graphe fermé « sans l'enregistrer », ou le projet de la fenêtre partie.
  it.each([["sans fichier, « Fermer sans l'enregistrer »", false], ["avec son fichier, sans question", true]])(
    "%s : l'en-cours partagé part avec elle ; la séance qui finit le garde",
    async (_cas, fichier) => {
      avecChemin = fichier;
      await monter();
      await ouvrir();
      await deplacer(321);
      await fermer("seance");
      expect(JSON.parse(localStorage.getItem(CLE_ENCOURS)!).nodes[0].position.x, "témoin : la séance le garde").toBe(321);
      await deplacer(654);
      reponses = [false, true];
      await fermer("fenetre");
      expect(pont.pret).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem(CLE_ENCOURS)).toBeNull();
      expect(localStorage.getItem(CLE_FICHIER)).toBeNull();
      expect(reprises()).toEqual([]);
    },
  );
});

describe("la séance qui finit (D60-A)", () => {
  it.each([["seance"], [undefined]])("MOTIF %s : aucune question, et la reprise garde le dernier geste", async (motif) => {
    await monter();
    await ouvrir();
    await deplacer(888);
    await fermer(motif);
    expect(questions).toEqual([]);
    expect(reprises()).toEqual([888]);
    expect(pont.pret).toHaveBeenCalledTimes(1);
  });
});
