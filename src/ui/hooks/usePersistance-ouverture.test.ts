// @vitest-environment jsdom
// ui/hooks/usePersistance-ouverture.test.ts — Ouvrir un projet ne le fait pas réécrire par la sauvegarde
// automatique, et un fichier refusé ne devient pas le fichier courant.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE DU DÉPÔT LE 2026-12-06 ═══
//
// La sauvegarde automatique compare ce qu'elle écrirait à ce qu'elle a écrit en dernier, et l'import
// ne lui disait rien de ce qu'il ouvrait. Au premier battement, ou à la fermeture, elle réécrivait
// donc le fichier qu'on venait d'ouvrir. Mesuré dans l'application : un projet de format 99 revenait
// au format 1, sans le champ que cette version ne lit pas. Et le fichier courant était posé AVANT
// l'analyse : un fichier illisible recevait le projet resté à l'écran.
//
// ET LA SÉANCE REPRISE AU LANCEMENT SUIVANT FAISAIT DE MÊME, trente secondes après : l'en-cours
// revenait avec son fichier, sans rien dire de ce que ce fichier portait. Il le dit désormais.
//
// LE CROCHET EST RENDU, et non sa règle seule : `ui/sauvegarde-auto.test.ts` tient la décision, et
// c'est le fil entre l'import, le rendu qui porte le graphe ouvert et le battement que celui-ci tient.
// Le pont est un témoin qui note chaque écriture ; `sauvegarderAuto` est ce que le battement et la
// fermeture appellent. `tests-e2e/ouverture-sans-reecriture.spec.ts` le refait dans l'application.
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

// CE QUE LA FENÊTRE REPREND EN S'OUVRANT EST POSÉ PAR CHAQUE CAS : `demarrage()` ne lit le stockage
// qu'une fois par page, et une séance qui en suit une autre ne s'éprouverait pas sans cela. Le reste
// du module est le vrai, l'écriture de l'en-cours comprise.
const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; width?: number; height?: number; data: Record<string, unknown> };
type Vue = { x: number; y: number; zoom: number };

const noeud = (x: number): Noeud => ({ id: "a", type: "atelier", position: { x, y: 0 }, data: { ficheId: "comment", parametres: {} } });
const projet = (x: number, vue?: Vue) => JSON.stringify({ formatVersion: 1, nodes: [noeud(x)], edges: [], viewport: vue });
const fichier = (nom: string, texte: string) => new File([texte], nom, { type: "application/json" });

/** L'atelier réduit à ce que la persistance lit, et le pont réduit à ce qu'elle écrit. */
interface Atelier {
  p: ReturnType<typeof usePersistance>;
  setNodes: Dispatch<SetStateAction<Noeud[]>>;
  fichierCourant: string | null;
  noeuds: Noeud[];
}

let racine: Root | null = null;
let atelier: Atelier;
let ecrits: { chemin: string; x: number }[];
let vue: Vue;

async function monter(depart: { noeuds: Noeud[]; fichier: string | null }) {
  const rfInstance = { getViewport: () => vue, setViewport: (v: Vue) => { vue = v; } };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart.noeuds);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(depart.fichier);
    const moteur = useRef(creerMoteurDuCache());
    // LE DRAPEAU ET SES DEUX CROCHETS, branchés comme dans `App.tsx` : la reprise d'abord.
    const ouvertureANoterRef = useRef(false);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    atelier = { p, setNodes, fichierCourant: currentFilePath, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const ouvrir = (f: File) => act(async () => { await atelier.p.importer(f); });
const deplacer = (x: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))); });
/** Ce qu'`AtelierNode.tsx` fait de lui-même : la taille que le rendu mesure, recopiée sur le nœud. */
const mesurer = (width: number, height: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, width, height }))); });
/** Ce que le battement et la fermeture appellent. */
const battre = () => atelier.p.sauvegarderAuto();

const demonter = async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
};
/** L'en-cours partagé, tel que le lancement suivant le relira. */
const enCoursEcrit = () => localStorage.getItem("attic-encours");
const marque = () => "fichierAJour" in (JSON.parse(enCoursEcrit() ?? "{}") as object);
/** Ce que le journal de session fait une seconde et demie après chaque changement, et à la fermeture. */
const memoriser = () => { expect(atelier.p.memoriserEncours(), "l'en-cours ne s'est pas écrit").toBe(true); };

/**
 * Le lancement suivant : une fenêtre qui reprend cet en-cours et ce fichier, comme `lireDemarrage` les
 * lui rend. LA REPRISE EST ASYNCHRONE, elle relit les fichiers des nœuds avant de poser le graphe.
 */
async function reprendre(encours: string | null, f: string | null) {
  await demonter();
  repris.demarrage = { origine: "lancement", encours, fichier: f, id: "seance-suivante" } satisfies Demarrage;
  await monter({ noeuds: [], fichier: f });
  for (let i = 0; i < 50 && atelier.noeuds.length === 0; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(atelier.noeuds.length, "la séance n'a pas été reprise : le cas ne prouverait rien").toBeGreaterThan(0);
}

const alertes: string[] = [];

beforeEach(() => {
  ecrits = [];
  alertes.length = 0;
  vue = { x: 0, y: 0, zoom: 1 };
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    // Présent, il fait passer « Enregistrer » par le pont ; aucun cas n'ouvre son dialogue.
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string) => {
      ecrits.push({ chemin, x: (JSON.parse(json) as { nodes: Noeud[] }).nodes[0]?.position.x });
      return true;
    },
  });
});

afterEach(async () => {
  await demonter();
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("ouvrir un projet ne le fait pas réécrire", () => {
  it("LE PROJET OUVERT N'EST PAS À ÉCRIRE : ni au premier battement, ni aux suivants", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10, { x: 40, y: 80, zoom: 0.75 })));
    expect(atelier.fichierCourant).toBe("C:/p/projet.json");
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([10]);
    expect(await battre()).toBe("inchange");
    expect(await battre()).toBe("inchange");
    expect(ecrits).toEqual([]);
  });

  it("MÊME APRÈS QU'UN AUTRE PROJET A ÉTÉ ÉCRIT : ce qui fait foi est ce qu'on vient d'ouvrir", async () => {
    // LE CAS LE PLUS COURANT DU DÉFAUT : le dernier contenu écrit était celui du projet d'avant.
    await monter({ noeuds: [noeud(1)], fichier: "C:/p/un.json" });
    expect(await battre()).toBe("a-ecrire");
    await ouvrir(fichier("deux.json", projet(2)));
    expect(await battre()).toBe("inchange");
    expect(ecrits).toEqual([{ chemin: "C:/p/un.json", x: 1 }]);
  });

  it("UN FICHIER SANS VUE EST CADRÉ APRÈS SON OUVERTURE, et ce cadrage ne le fait pas écrire", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("sans-vue.json", projet(10)));
    // LE CADRAGE VIENT APRÈS LE RENDU DU GRAPHE, comme dans l'application : soixante millisecondes,
    // puis une animation. La vue du premier battement n'est donc celle d'aucun fichier.
    vue = { x: -4, y: 300.75, zoom: 0.5 };
    expect(await battre()).toBe("inchange");
    expect(ecrits).toEqual([]);
  });

  it("UN NŒUD QUE SON RENDU MESURE APRÈS L'OUVERTURE NE FAIT PAS ÉCRIRE, et une taille changée ensuite s'écrit", async () => {
    // MESURÉ DANS L'APPLICATION le 2026-12-06 : un nœud ouvert sans taille recevait 316 × 101 moins
    // de 200 ms après l'ouverture, et c'est ce qui faisait encore réécrire le fichier une fois
    // l'ouverture notée.
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10)));
    await mesurer(316, 101);
    expect(await battre()).toBe("inchange");
    expect(ecrits).toEqual([]);
    await mesurer(316, 180);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: "C:/p/projet.json", x: 10 }]);
  });
});

describe("et la sauvegarde automatique écrit dès qu'on y touche", () => {
  it("UN NŒUD DÉPLACÉ AVANT LE PREMIER BATTEMENT S'ÉCRIT À CE BATTEMENT", async () => {
    // CE QUI FAIT FOI SE RELÈVE À L'OUVERTURE, et non au premier battement : relevé là, il avalerait
    // ce qu'on a fait dans les trente premières secondes.
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10)));
    await deplacer(60);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: "C:/p/projet.json", x: 60 }]);
    expect(await battre()).toBe("inchange");
  });

  it("UN PROJET ENREGISTRÉ À LA MAIN N'EST PAS RÉÉCRIT AU BATTEMENT SUIVANT, comme avant", async () => {
    await monter({ noeuds: [noeud(1)], fichier: "C:/p/un.json" });
    await act(async () => { await atelier.p.sauvegarder(); });
    expect(ecrits).toEqual([{ chemin: "C:/p/un.json", x: 1 }]);
    expect(marque(), "le projet vient d'être enregistré, et son en-cours ne dit pas que son fichier le porte").toBe(true);
    expect(await battre()).toBe("inchange");
    await deplacer(5);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits.map((e) => e.x)).toEqual([1, 5]);
  });

  it("UN DIALOGUE D'ENREGISTREMENT FERMÉ N'A RIEN ÉCRIT : ce qui attendait s'écrit encore au battement", async () => {
    // LE CONTENU ÉTAIT TENU POUR ÉCRIT dès que le dialogue se refermait, et la sauvegarde automatique
    // n'écrivait plus ce qui attendait. La marque de l'en-cours aurait porté ce faux jusqu'au
    // lancement suivant, où plus rien ne l'aurait écrit.
    await monter({ noeuds: [noeud(1)], fichier: "C:/p/un.json" });
    expect(await battre()).toBe("a-ecrire");
    await deplacer(5);
    await act(async () => { await atelier.p.exporter(); });
    expect(atelier.fichierCourant, "un dialogue fermé a changé le fichier courant").toBe("C:/p/un.json");
    expect(marque(), "rien n'a été écrit, et l'en-cours dit que son fichier le porte").toBe(false);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits.map((e) => e.x)).toEqual([1, 5]);
  });

  it("UNE VUE DÉPLACÉE APRÈS LE PREMIER BATTEMENT S'ÉCRIT, comme avant", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10, { x: 40, y: 80, zoom: 0.75 })));
    expect(await battre()).toBe("inchange");
    vue = { x: 500, y: 80, zoom: 0.75 };
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: "C:/p/projet.json", x: 10 }]);
    expect(await battre()).toBe("inchange");
  });
});

describe("la séance reprise au lancement suivant n'écrit pas le fichier qui la porte déjà", () => {
  // MESURÉ DANS L'APPLICATION le 2026-12-06, une fois l'ouverture corrigée : un projet de format 99,
  // ouvert puis refermé sans y toucher, revenait au format 1 trente secondes après le lancement
  // suivant. L'en-cours revenait avec son fichier, et rien ne disait que ce fichier le portait déjà.
  const OUVERT = "C:/p/projet.json";

  it("L'EN-COURS DIT QUAND SON FICHIER LE PORTE DÉJÀ, et cesse de le dire dès qu'on y touche", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10)));
    memoriser();
    expect(marque(), "le projet qu'on vient d'ouvrir est sur le disque, et son en-cours ne le dit pas").toBe(true);
    expect(localStorage.getItem("attic-current-file-path")).toBe(OUVERT);
    await deplacer(60);
    memoriser();
    expect(marque(), "un nœud a bougé, le fichier ne le porte pas, et l'en-cours dit le contraire").toBe(false);
    expect(await battre()).toBe("a-ecrire");
    expect(marque(), "le battement vient d'écrire, et son en-cours ne le dit pas").toBe(true);
  });

  it("D'UNE SÉANCE À LA SUIVANTE : le projet ouvert la veille sans y toucher n'est pas écrit au premier battement", async () => {
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10, { x: 40, y: 80, zoom: 0.75 })));
    memoriser();
    await reprendre(enCoursEcrit(), OUVERT);
    expect(atelier.fichierCourant).toBe(OUVERT);
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([10]);
    expect(await battre()).toBe("inchange");
    expect(await battre()).toBe("inchange");
    expect(ecrits).toEqual([]);
    // ET ELLE N'EST PAS COUPÉE : ce qu'on change dans la séance reprise s'écrit.
    await deplacer(60);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: OUVERT, x: 60 }]);
  });

  it("UNE SÉANCE REPRISE AVEC DU TRAVAIL QUE SON FICHIER N'A PAS S'ÉCRIT AU PREMIER BATTEMENT, comme avant", async () => {
    // C'EST LA REPRISE APRÈS UN PLANTAGE : le journal de session a gardé ce que le battement n'avait
    // pas encore écrit, et le premier battement de la séance suivante le porte au fichier.
    await monter({ noeuds: [], fichier: null });
    await ouvrir(fichier("projet.json", projet(10)));
    await deplacer(60);
    memoriser();
    await reprendre(enCoursEcrit(), OUVERT);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: OUVERT, x: 60 }]);
  });

  it("UN EN-COURS D'UNE VERSION ANTÉRIEURE, SANS MARQUE, S'ÉCRIT AU PREMIER BATTEMENT, comme avant", async () => {
    await reprendre(JSON.stringify({ nodes: [noeud(3)], edges: [] }), OUVERT);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits).toEqual([{ chemin: OUVERT, x: 3 }]);
  });
});

describe("un fichier refusé ne devient pas le fichier courant", () => {
  it("UN JSON ILLISIBLE : le projet ouvert garde son fichier, et c'est là qu'il s'écrit", async () => {
    await monter({ noeuds: [noeud(1)], fichier: "C:/p/un.json" });
    await ouvrir(fichier("casse.json", "{pas du json"));
    expect(alertes.length, "le fichier illisible n'a pas été dit").toBe(1);
    expect(atelier.fichierCourant, "le fichier illisible est devenu le fichier courant").toBe("C:/p/un.json");
    expect(atelier.noeuds.map((n) => n.position.x)).toEqual([1]);
    await deplacer(7);
    expect(await battre()).toBe("a-ecrire");
    expect(ecrits, "le projet resté à l'écran s'est écrit dans le fichier refusé").toEqual([{ chemin: "C:/p/un.json", x: 7 }]);
  });
});
