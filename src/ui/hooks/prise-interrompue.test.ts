// @vitest-environment jsdom
// ui/hooks/prise-interrompue.test.ts — Une prise interrompue par une mort ou une fermeture revient à son nœud (D21-C).
//
// ═══ LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13 ═══
// Avec un faux micro de Chromium : la page tuée pendant une prise, la fenêtre fermée pendant 6 s de
// prise, l'application quittée pendant 5 s, il ne restait pas un octet, et rien ne le disait.
//
// CES CAS FONT LE CHEMIN PAR LES CROCHETS DE L'APPLICATION : la prise ouverte par le geste
// (`useChargementMedias`), tenue par le registre (`ui/captures-en-cours.ts`), arrêtée par la
// fermeture (`useSauvegardeAutomatique`), et rendue par la séance reprise (`useEnCours`). Le pont est
// simulé, et chaque octet qu'il écrit est relu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { demarrage, type Demarrage } from "../fenetre";
import { arreterLesCaptures, commencerCaptureSon } from "../captures-en-cours";
import { prisesNotees } from "../prises-notees";
import { useChargementMedias } from "./useChargementMedias";
import { useEnCours } from "./useEnCours";
import { usePersistance } from "./usePersistance";
import { useSauvegardeAutomatique } from "./useSauvegardeAutomatique";

// LE DÉPART EST SIMULÉ, MAIS PAS L'IDENTIFIANT DE LA FENÊTRE : `ui/fenetre.ts` signe l'en-cours par
// son propre `demarrage`, que ce remplacement n'atteint pas. Dans l'application, la note d'une prise et
// la signature de l'en-cours viennent du même identifiant ; ici aussi.
const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return {
    ...reel,
    demarrage: () => {
      const d = repris.demarrage as Demarrage | null;
      return d ? { ...d, id: reel.demarrage().id } : reel.demarrage();
    },
  };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const enregistreur = (): Noeud => ({ id: "r", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "enregistreur-audio", parametres: {} } });
const TRAVAIL = "D:\\travail";
const PROJET = "C:/p/projet.json";

class FauxEnregistreur {
  static dernier: FauxEnregistreur | null = null;
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() { FauxEnregistreur.dernier = this; }
  start() { this.state = "recording"; }
  rendre(...v: number[]) { this.ondataavailable?.({ data: new Blob([new Uint8Array(v)]) }); }
  stop() {
    this.state = "inactive";
    setTimeout(() => { this.rendre(9); this.onstop?.(); }, 0);
  }
}

let racine: Root | null = null;
let atelier: { noeuds: Noeud[]; prise: ReturnType<typeof useChargementMedias>; memoriser: () => boolean };
let disque: Map<string, Uint8Array | string>;
let ordre: string[];
let fermer: (() => Promise<void>) | null;
let prete: boolean;
const alertes: string[] = [];
const createObjectURL = URL.createObjectURL;
const revokeObjectURL = URL.revokeObjectURL;

async function monter(fichier: string | null, noeuds: Noeud[]) {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(noeuds);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(fichier);
    const moteur = useRef(creerMoteurDuCache());
    const ouvertureANoterRef = useRef(false);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes: setNodes as Dispatch<SetStateAction<any[]>>, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: TRAVAIL,
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    useSauvegardeAutomatique({ currentFilePath, sauvegardeAutoActive: true, sauvegarderAuto: p.sauvegarderAuto });
    const prise = useChargementMedias({
      envoyer: moteur.current.envoyer, setNodes: setNodes as Dispatch<SetStateAction<any[]>>,
      reinitialiserNoeud: () => {}, repertoire: TRAVAIL,
    });
    atelier = { noeuds: nodes, prise, memoriser: () => p.memoriserEncours() };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const demonter = async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
};

async function attendre(condition: () => boolean) {
  for (let i = 0; i < 80 && !condition(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const donnees = () => atelier.noeuds.find((n) => n.id === "r")?.data ?? {};

/**
 * La note rendue reste, signée de la fenêtre qui l'a reprise, tant que son en-cours ne porte pas la
 * prise (D34-A) : une seconde mort ici la rendrait encore. L'en-cours écrit, elle s'efface.
 */
async function laNoteAttendLEnCours() {
  expect(prisesNotees().map((n) => n.reprisePar), "la note reste après la reprise").toEqual([demarrage().id]);
  await act(async () => { atelier.memoriser(); });
  expect(prisesNotees(), "l'en-cours porte la prise : la note s'efface").toEqual([]);
}
const prises = () => [...disque.keys()].filter((c) => c.includes("prises"));
const octetsDe = async (b: unknown) => [...new Uint8Array(await (b as Blob).arrayBuffer())];

/** Une prise commencée sur `r` par le geste de l'inspecteur, et deux secondes écrites au fil. */
async function commencerEtEcrireDeuxSecondes() {
  const piste = { stop() {} };
  await act(async () => {
    commencerCaptureSon({
      id: "r", sorte: "micro", flux: { getTracks: () => [piste] } as unknown as MediaStream,
      ecrivain: atelier.prise.ouvrirUnePrise("r", "micro", null),
      livrer: (blob, ecrite) => atelier.prise.changerEnregistrement("r", blob, ecrite),
      Enregistreur: FauxEnregistreur as unknown as typeof MediaRecorder,
    });
  });
  FauxEnregistreur.dernier!.rendre(1, 2);
  FauxEnregistreur.dernier!.rendre(3);
  await attendre(() => prises().length === 1 && (disque.get(prises()[0]) as Uint8Array).length === 3);
}

beforeEach(() => {
  disque = new Map();
  ordre = [];
  fermer = null;
  prete = false;
  alertes.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  let n = 0;
  URL.createObjectURL = (() => `blob:essai/${++n}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = () => {};
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    obtenirRepertoireTravail: async () => "C:\\Users\\essai\\Documents\\Attic",
    ecrireFichier: async (chemin: string, contenu: Uint8Array | string) => {
      ordre.push(`ecrire ${chemin.split(/[\\/]/).pop()}`);
      disque.set(chemin, typeof contenu === "string" ? contenu : new Uint8Array(contenu));
      return chemin;
    },
    ajouterAuFichier: async (chemin: string, d: Uint8Array) => {
      const avant = disque.get(chemin);
      if (!(avant instanceof Uint8Array)) return null;
      ordre.push(`ajouter ${d.length}`);
      disque.set(chemin, new Uint8Array([...avant, ...d]));
      return chemin;
    },
    lireTexte: async (chemin: string) => { const d = disque.get(chemin); return typeof d === "string" ? d : null; },
    lireBinaire: async (chemin: string) => {
      const d = disque.get(chemin);
      return d instanceof Uint8Array ? { donnees: d, nom: chemin.split(/[\\/]/).pop() } : null;
    },
    fermetureDemandeSauvegarde: (cb: () => Promise<void>) => { fermer = cb; },
    fermeturePrete: () => { prete = true; },
  });
});

afterEach(async () => {
  await demonter();
  await arreterLesCaptures(50);
  vi.unstubAllGlobals();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  oublierServicesDomaine();
});

describe("une prise interrompue par la mort de la page", () => {
  it("LA PAGE RECHARGÉE LA REND À SON NŒUD, JUSQU'À SA DERNIÈRE SECONDE ÉCRITE, ET LE DIT", async () => {
    await monter(null, [enregistreur()]);
    await commencerEtEcrireDeuxSecondes();
    const chemin = prises()[0];
    expect(chemin.startsWith(`${TRAVAIL}\\prises\\prise-`)).toBe(true);
    expect(prisesNotees().map((n) => n.chemin)).toEqual([chemin]);
    // La page meurt : aucun arrêt, rien de rendu. L'en-cours est celui d'avant la prise, signé d'elle.
    const encours = JSON.stringify({ nodes: [enregistreur()], edges: [], fenetre: demarrage().id, date: new Date().toISOString() });
    await demonter();
    repris.demarrage = { origine: "rechargement", encours, fichier: null, id: "seance" } satisfies Demarrage;
    await monter(null, []);
    await attendre(() => donnees().enregistrementBlob !== undefined);
    expect(donnees().enregistrementChemin).toBe(chemin);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual([1, 2, 3]);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain(chemin);
    await laNoteAttendLEnCours();
  });

  it("LA PRISE D'UNE AUTRE FENÊTRE NE VIENT PAS SUR CE GRAPHE", async () => {
    await monter(null, [enregistreur()]);
    await commencerEtEcrireDeuxSecondes();
    const encours = JSON.stringify({ nodes: [enregistreur()], edges: [], fenetre: "autre", date: new Date().toISOString() });
    await demonter();
    repris.demarrage = { origine: "rechargement", encours, fichier: null, id: "autre" } satisfies Demarrage;
    await monter(null, []);
    await attendre(() => atelier.noeuds.length === 1);
    await attendre(() => false);
    expect(donnees().enregistrementChemin).toBeUndefined();
    expect(alertes).toEqual([]);
  });
});

describe("une prise interrompue par la fermeture", () => {
  it("LA FERMETURE L'ARRÊTE ET L'ÉCRIT AVANT LE PROJET, et la séance reprise la rend sans un mot", async () => {
    disque.set(PROJET, "{}");
    await monter(PROJET, [enregistreur()]);
    await commencerEtEcrireDeuxSecondes();
    const chemin = prises()[0];
    expect(fermer).not.toBeNull();
    await act(async () => { await fermer!(); });
    expect(prete).toBe(true);
    expect([...(disque.get(chemin) as Uint8Array)], "la dernière seconde, rendue à l'arrêt").toEqual([1, 2, 3, 9]);
    expect(ordre.indexOf("ajouter 1"), "la prise finit de s'écrire avant le projet").toBeLessThan(ordre.indexOf("ecrire projet.json"));
    const encours = localStorage.getItem("attic-encours");
    expect(encours).not.toBeNull();
    await demonter();
    repris.demarrage = { origine: "lancement", encours, fichier: PROJET, id: "seance-suivante" } satisfies Demarrage;
    await monter(null, []);
    await attendre(() => donnees().enregistrementBlob !== undefined);
    expect(donnees().enregistrementChemin).toBe(chemin);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual([1, 2, 3, 9]);
    expect(alertes).toEqual([]);
    await laNoteAttendLEnCours();
  });
});
