// @vitest-environment jsdom
// ui/hooks/usePersistance-ouverture-pendant-un-rendu.test.ts — Un projet qui s'ouvre pendant qu'un autre
// rendu se termine n'est pas réécrit non plus.
//
// ═══ LE DÉFAUT, TROUVÉ PAR LA PASSE HEBDOMADAIRE DU 2026-12-21 ═══
//
// `tests-e2e/ouverture-sans-reecriture.spec.ts` est tombée deux fois sur le runner de GitHub, et chaque
// fois sur la PREMIÈRE ouverture après le lancement : le fichier ouvert était réécrit sans que personne
// y ait touché. L'effet qui note ce que le fichier porte se déclenchait au premier effet venu, drapeau
// levé, sans savoir si son rendu portait le graphe ouvert.
//
// L'ORDRE QUI LE FAISAIT TOMBER. React pose un rendu, puis passe ses effets dans une tâche suivante. Une
// réponse du disque arrivée pendant que ce rendu se calculait passe entre les deux : l'ouverture reprend,
// pose le graphe et lève le drapeau, puis les effets du rendu d'AVANT le consomment et notent l'ancien
// canevas. Le battement voyait ensuite une différence, et réécrivait le fichier. Au lancement les rendus
// sont longs et nombreux, et c'est là que la fenêtre s'ouvre.
//
// LE VRAI ORDONNANCEUR DE REACT, SANS `act`, qui passe les effets avec le rendu et cacherait cet ordre :
// c'est pourquoi `usePersistance-ouverture.test.ts`, qui en use, restait vert. CHAQUE CAS VÉRIFIE QUE
// L'ORDRE A EU LIEU (`effetsDAvant`), sans quoi il serait vert pour n'avoir rien éprouvé.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, useEffect, useLayoutEffect, useRef, useState } from "react";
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

// LA RELECTURE DES FICHIERS DU GRAPHE EST LA DERNIÈRE ATTENTE AVANT QU'IL SE POSE, à l'ouverture comme à la
// reprise de la séance. Le cas décide quand le disque répond ; ce qu'il rend est le vrai.
const disque = vi.hoisted(() => ({ demande: false, repondre: () => {} }));
vi.mock("../rechargerFichiers", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../rechargerFichiers")>();
  return {
    ...reel,
    rechargerFichiersPersistes: async (...args: Parameters<typeof reel.rechargerFichiersPersistes>) => {
      const relus = await reel.rechargerFichiersPersistes(...args);
      await new Promise<void>((r) => { disque.repondre = r; disque.demande = true; });
      return relus;
    },
  };
});

const environnement = globalThis as Record<string, unknown>;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const noeud = (x: number): Noeud => ({ id: "a", type: "atelier", position: { x, y: 0 }, data: { ficheId: "comment", parametres: {} } });
const OUVERT = "C:/p/projet.json";
const projet = JSON.stringify({ formatVersion: 1, nodes: [noeud(10)], edges: [], viewport: { x: 0, y: 0, zoom: 1 } });

interface Atelier {
  p: ReturnType<typeof usePersistance>;
  /** Un rendu étranger à l'ouverture, comme le lancement en fait. Le disque répond pendant qu'il se pose. */
  rendreEtRepondre: () => void;
  deplacer: (x: number) => void;
}

let racine: Root | null = null;
let atelier: Atelier | null = null;
/** Les nœuds du dernier rendu dont les effets sont passés : le battement lit ce que ces effets ont posé. */
let passes: Noeud[];
let ecrits: { chemin: string; x: number }[];
/** Les effets passés drapeau levé, d'un rendu qui portait encore l'ancien canevas : la fenêtre du défaut. */
let effetsDAvant: number;

/** Laisse passer les tâches de React jusqu'à ce que la condition tienne. */
async function jusqua(quoi: string, condition: () => boolean) {
  for (let i = 0; i < 500 && !condition(); i++) await new Promise((r) => setTimeout(r, 1));
  expect(condition(), quoi).toBe(true);
}

async function monter(fichierCourant: string | null) {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(fichierCourant);
    const [rendu, setRendu] = useState(0);
    const moteur = useRef(creerMoteurDuCache());
    const ouvertureANoterRef = useRef(false);
    // AVANT `usePersistance`, dont l'effet baisse le drapeau.
    useLayoutEffect(() => { if (rendu > 0) disque.repondre(); }, [rendu]);
    useEffect(() => { if (ouvertureANoterRef.current && nodes.length === 0) effetsDAvant++; });
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    useEffect(() => { passes = nodes; });
    atelier = {
      p,
      rendreEtRepondre: () => setRendu((n) => n + 1),
      deplacer: (x) => setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))),
    };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  racine.render(createElement(Temoin));
}

/** Le disque a été demandé ; un rendu étranger se pose, et la réponse passe avant ses effets. */
async function repondrePendantUnRendu() {
  await jusqua("le disque n'a pas été demandé : le cas ne prouverait rien", () => disque.demande);
  atelier!.rendreEtRepondre();
  await jusqua("le graphe ne s'est pas posé", () => passes.length === 1);
  expect(effetsDAvant, "aucun effet d'avant n'a vu le drapeau : le cas n'a pas éprouvé la course").toBeGreaterThan(0);
}

beforeEach(() => {
  environnement.IS_REACT_ACT_ENVIRONMENT = false;
  ecrits = [];
  effetsDAvant = 0;
  passes = [];
  atelier = null;
  disque.demande = false;
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string) => {
      ecrits.push({ chemin, x: (JSON.parse(json) as { nodes: Noeud[] }).nodes[0]?.position.x });
      return true;
    },
  });
});

afterEach(async () => {
  racine?.unmount();
  racine = null;
  await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

/** Le battement n'écrit rien, puis écrit ce qu'on change : il n'est pas coupé. */
async function rienPuisLeGeste() {
  expect(await atelier!.p.sauvegarderAuto(), "le fichier ouvert a été réécrit sans qu'on y touche").toBe("inchange");
  expect(await atelier!.p.sauvegarderAuto()).toBe("inchange");
  expect(ecrits).toEqual([]);
  atelier!.deplacer(60);
  await jusqua("le nœud n'a pas bougé", () => passes[0].position.x === 60);
  expect(await atelier!.p.sauvegarderAuto()).toBe("a-ecrire");
  expect(ecrits).toEqual([{ chemin: OUVERT, x: 60 }]);
}

describe("ce que le fichier porte se note au rendu qui montre le graphe ouvert, jamais à un rendu d'avant", () => {
  it("LE DISQUE RÉPOND ENTRE UN RENDU ET SES EFFETS : le projet ouvert n'est pas réécrit", async () => {
    await monter(null);
    await jusqua("l'atelier ne s'est pas monté", () => !!atelier?.p);
    const ouverture = atelier!.p.importer(new File([projet], "projet.json", { type: "application/json" }));
    await repondrePendantUnRendu();
    expect(await ouverture).toBe(true);
    await rienPuisLeGeste();
  });

  it("ET LA SÉANCE REPRISE DE MÊME : son fichier, qui la porte déjà, n'est pas réécrit", async () => {
    // L'EN-COURS EST CELUI QU'ATTIC ÉCRIT, marque comprise : une première séance ouvre le projet et le retient.
    await monter(null);
    await jusqua("l'atelier ne s'est pas monté", () => !!atelier?.p);
    const ouverture = atelier!.p.importer(new File([projet], "projet.json", { type: "application/json" }));
    await jusqua("le disque n'a pas été demandé", () => disque.demande);
    disque.repondre();
    await ouverture;
    await jusqua("le graphe ne s'est pas posé", () => passes.length === 1);
    expect(atelier!.p.memoriserEncours(), "l'en-cours ne s'est pas écrit").toBe(true);
    const encours = localStorage.getItem("attic-encours");
    expect(encours, "l'en-cours ne dit pas que son fichier le porte : le cas ne prouverait rien").toContain("fichierAJour");
    racine!.unmount();

    disque.demande = false;
    effetsDAvant = 0;
    passes = [];
    repris.demarrage = { origine: "lancement", encours, fichier: OUVERT, id: "seance-suivante" } satisfies Demarrage;
    await monter(OUVERT);
    await repondrePendantUnRendu();
    await rienPuisLeGeste();
  });
});
