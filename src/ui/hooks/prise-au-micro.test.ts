// @vitest-environment jsdom
// ui/hooks/prise-au-micro.test.ts — Une prise au micro survit au projet .json et à la séance reprise, et sa perte se dit.
//
// ═══ LE DÉFAUT, RELEVÉ PAR LA REVUE DU PROGRAMME ET MESURÉ LE 2026-12-12 ═══
// Une prise faite par « Enregistreur » ne vivait que dans la mémoire de la fenêtre. Enregistrée en
// .json puis rouverte, ou reprise au lancement suivant, elle avait disparu, et rien ne le disait : le
// nœud tombait en « Aucun enregistrement. » au Lancer. Mesuré dans l'application, avec un faux micro
// de Chromium : une prise de 55 358 octets, un .json de 903 octets qui n'en portait rien.
//
// CES CAS FONT LE CHEMIN ENTIER PAR LES CROCHETS DE L'APPLICATION : la prise posée par le geste de
// l'inspecteur (`useChargementMedias`), le projet écrit par « Enregistrer » et rouvert par « Importer »
// (`usePersistance`), la séance reprise au lancement suivant (`useEnCours`). Le pont est simulé, et
// chaque octet qu'il écrit est relu : une prise rendue doit être celle qu'on a faite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import type { Demarrage } from "../fenetre";
import { useChargementMedias } from "./useChargementMedias";
import { useEnCours } from "./useEnCours";
import { usePersistance } from "./usePersistance";

const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

const PROJET = "C:/p/projet.json";
const TRAVAIL = "D:\\travail";
const enregistreur = (): Noeud => ({ id: "r", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "enregistreur-audio", parametres: {} } });
/** Une prise telle que l'enregistreur du navigateur la rend : des octets reconnaissables, son type. */
const prise = (motif: number) => new Blob([new Uint8Array(64).fill(motif)], { type: "audio/webm;codecs=opus" });

interface Atelier {
  p: ReturnType<typeof usePersistance>;
  changerEnregistrement: (nid: string, blob: Blob) => void;
  noeuds: Noeud[];
}

let racine: Root | null = null;
let atelier: Atelier;
/** Le disque du pont : ce qu'il a écrit, par chemin. */
let disque: Map<string, Uint8Array | string>;
/** Les écritures que le pont refuse, par le début de leur chemin. */
let refuses: string[];
/** Une écriture tenue en suspens : le pont n'y répond qu'une fois relâchée. */
let suspendre: ((chemin: string) => Promise<void>) | null;
const alertes: string[] = [];
/** La réponse à la question d'une prise refusée (D49-A), et le chemin que le dialogue rend. */
let oui: boolean;
let choisi: string | null;
const dialogues: string[] = [];
const createObjectURL = URL.createObjectURL;
const revokeObjectURL = URL.revokeObjectURL;

async function monter(depart: { noeuds: Noeud[]; fichier: string | null; repertoire?: string }) {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>(depart.noeuds);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(depart.fichier);
    const moteur = useRef(creerMoteurDuCache());
    const ouvertureANoterRef = useRef(false);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes: setNodes as Dispatch<SetStateAction<any[]>>, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: depart.repertoire ?? TRAVAIL,
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    const { changerEnregistrement } = useChargementMedias({
      envoyer: moteur.current.envoyer, setNodes: setNodes as Dispatch<SetStateAction<any[]>>,
      reinitialiserNoeud: () => {}, repertoire: depart.repertoire ?? TRAVAIL,
    });
    atelier = { p, changerEnregistrement, noeuds: nodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
}

const demonter = async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
};

/** Laisse passer les promesses jusqu'à ce que la condition tienne, ou cinquante tours. */
async function attendre(condition: () => boolean) {
  for (let i = 0; i < 50 && !condition(); i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

const donnees = () => atelier.noeuds.find((n) => n.id === "r")?.data ?? {};
const prises = () => [...disque.keys()].filter((c) => c.includes("prises"));
const octetsDe = async (b: unknown) => new Uint8Array(await (b as Blob).arrayBuffer());

/** Enregistrer une prise par le geste de l'inspecteur, et attendre qu'elle soit écrite. */
async function enregistrer(blob: Blob) {
  await act(async () => { atelier.changerEnregistrement("r", blob); });
  await attendre(() => donnees().enregistrementChemin !== undefined || alertes.length > 0);
}

/** Le lancement suivant : une fenêtre neuve, qui reprend la séance ou ouvre un fichier. */
async function relancer(encours: string | null) {
  await demonter();
  repris.demarrage = { origine: "lancement", encours, fichier: null, id: "seance-suivante" } satisfies Demarrage;
  await monter({ noeuds: [], fichier: null });
}

beforeEach(() => {
  disque = new Map();
  refuses = [];
  suspendre = null;
  alertes.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  let n = 0;
  URL.createObjectURL = (() => `blob:essai/${++n}`) as typeof URL.createObjectURL;
  URL.revokeObjectURL = () => {};
  oui = false;
  choisi = null;
  dialogues.length = 0;
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("confirm", (m: unknown) => { alertes.push(String(m)); return oui; });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `C:/p/${f.name}`,
    sauvegarderFichier: async () => null,
    sauvegarderBinaire: async (o: { defaultPath: string; buffer: ArrayBuffer }) => {
      dialogues.push(o.defaultPath);
      if (choisi) disque.set(choisi, new Uint8Array(o.buffer));
      return choisi;
    },
    obtenirRepertoireTravail: async () => "C:\\Users\\essai\\Documents\\Attic",
    ecrireFichier: async (chemin: string, contenu: Uint8Array | string) => {
      if (suspendre) await suspendre(chemin);
      if (refuses.some((r) => chemin.startsWith(r))) return null;
      disque.set(chemin, typeof contenu === "string" ? contenu : new Uint8Array(contenu));
      return chemin;
    },
    lireBinaire: async (chemin: string) => {
      const d = disque.get(chemin);
      return d instanceof Uint8Array ? { donnees: d, nom: chemin.split(/[\\/]/).pop() } : null;
    },
  });
});

afterEach(async () => {
  await demonter();
  vi.unstubAllGlobals();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  oublierServicesDomaine();
});

describe("une prise au micro est écrite dès l'arrêt", () => {
  it("SOUS LE DOSSIER DE TRAVAIL, TELLE QUELLE, et le nœud garde son chemin", async () => {
    await monter({ noeuds: [enregistreur()], fichier: PROJET });
    await enregistrer(prise(7));
    expect(prises()).toHaveLength(1);
    const chemin = prises()[0];
    expect(chemin).toMatch(/^D:\\travail\\prises\\prise-.+-r\.webm$/);
    expect(disque.get(chemin)).toEqual(new Uint8Array(64).fill(7));
    expect(donnees().enregistrementChemin).toBe(chemin);
    expect(alertes).toEqual([]);
  });

  it("SANS DOSSIER RÉGLÉ, sous celui que le pont donne", async () => {
    await monter({ noeuds: [enregistreur()], fichier: PROJET, repertoire: "" });
    await enregistrer(prise(7));
    expect(prises()).toHaveLength(1);
    expect(prises()[0].startsWith("C:\\Users\\essai\\Documents\\Attic\\prises\\")).toBe(true);
  });

  it("UNE ÉCRITURE REFUSÉE SE DIT TOUT DE SUITE, avec son chemin, et le nœud ne prétend à aucun", async () => {
    refuses.push(TRAVAIL);
    await monter({ noeuds: [enregistreur()], fichier: PROJET });
    await enregistrer(prise(7));
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain(`${TRAVAIL}\\prises\\prise-`);
    expect(alertes[0], "la question d'enregistrer ailleurs (D49-A)").toContain("ailleurs");
    expect(dialogues, "« non » n'ouvre aucun dialogue").toEqual([]);
    expect(donnees().enregistrementChemin).toBeUndefined();
    expect(donnees().enregistrementBlob, "la prise reste écoutable dans la séance").toBeInstanceOf(Blob);
  });

  it("D49-A : « OUI » OUVRE LE DIALOGUE, LE NŒUD REÇOIT LE CHEMIN CHOISI, ET LA SÉANCE REPRISE REND LA PRISE", async () => {
    refuses.push(TRAVAIL);
    oui = true;
    choisi = "E:\\ailleurs\\ma-prise.webm";
    await monter({ noeuds: [enregistreur()], fichier: null });
    await enregistrer(prise(7));
    await attendre(() => donnees().enregistrementChemin !== undefined);
    expect(dialogues).toHaveLength(1);
    expect(dialogues[0], "le dialogue propose le nom d'une prise").toMatch(/^prise-.+-r\.webm$/);
    expect(disque.get(choisi)).toEqual(new Uint8Array(64).fill(7));
    expect(donnees().enregistrementChemin).toBe(choisi);
    expect(atelier.p.memoriserEncours(), "l'en-cours ne s'est pas écrit").toBe(true);
    await relancer(localStorage.getItem("attic-encours"));
    await attendre(() => donnees().enregistrementBlob !== undefined);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual(new Uint8Array(64).fill(7));
  });

  it("UNE PRISE REFAITE AVANT QUE LA PREMIÈRE SOIT ÉCRITE NE REÇOIT PAS LE CHEMIN DE LA PREMIÈRE", async () => {
    // L'ÉCRITURE PREND DU TEMPS. Le chemin de la prise remplacée, posé sur la nouvelle, ferait relire
    // l'ancienne à l'ouverture, à la place de celle qu'on a gardée.
    let relacher = () => {};
    const premiere = new Promise<void>((r) => { relacher = r; });
    let vues = 0;
    suspendre = async () => { if (++vues === 1) await premiere; };
    await monter({ noeuds: [enregistreur()], fichier: PROJET });
    await act(async () => { atelier.changerEnregistrement("r", prise(1)); });
    await enregistrer(prise(2));
    const seconde = donnees().enregistrementChemin as string;
    expect(disque.get(seconde)).toEqual(new Uint8Array(64).fill(2));
    relacher();
    await attendre(() => prises().length === 2);
    await attendre(() => false);
    expect(prises(), "une prise remplacée reste sur le disque").toHaveLength(2);
    expect(donnees().enregistrementChemin).toBe(seconde);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual(new Uint8Array(64).fill(2));
  });
});

describe("et elle revient avec le projet", () => {
  it("LE .JSON LA PORTE PAR SON CHEMIN, ET LE ROUVRIR LA REND, octet pour octet", async () => {
    await monter({ noeuds: [enregistreur()], fichier: PROJET });
    await enregistrer(prise(7));
    await act(async () => { await atelier.p.sauvegarder(); });
    const json = disque.get(PROJET) as string;
    expect(json, "le projet n'a pas été écrit").toBeTypeOf("string");
    const ecrit = (JSON.parse(json) as { nodes: Noeud[] }).nodes[0].data;
    expect(ecrit.enregistrementChemin).toBe(prises()[0]);

    await relancer(null);
    await act(async () => { await atelier.p.importer(new File([json], "projet.json", { type: "application/json" })); });
    await attendre(() => donnees().enregistrementBlob !== undefined);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual(new Uint8Array(64).fill(7));
    expect((donnees().enregistrementBlob as Blob).type).toBe("audio/webm");
    expect(donnees().enregistrementUrl).toMatch(/^blob:essai\//);
    expect(alertes.filter((a) => a.includes("prises")), "rien n'est perdu, rien ne se dit").toEqual([]);
  });

  it("LA SÉANCE REPRISE AU LANCEMENT SUIVANT LA REND AUSSI", async () => {
    await monter({ noeuds: [enregistreur()], fichier: null });
    await enregistrer(prise(7));
    expect(atelier.p.memoriserEncours(), "l'en-cours ne s'est pas écrit").toBe(true);
    await relancer(localStorage.getItem("attic-encours"));
    await attendre(() => donnees().enregistrementBlob !== undefined);
    expect(await octetsDe(donnees().enregistrementBlob)).toEqual(new Uint8Array(64).fill(7));
    expect(alertes).toEqual([]);
  });
});

describe("et sa perte se dit", () => {
  it("UNE PRISE INTROUVABLE À L'OUVERTURE D'UN PROJET SE DIT, avec son nœud et son chemin", async () => {
    await monter({ noeuds: [enregistreur()], fichier: PROJET });
    await enregistrer(prise(7));
    await act(async () => { await atelier.p.sauvegarder(); });
    const json = disque.get(PROJET) as string;
    const chemin = prises()[0];
    disque.delete(chemin);

    await relancer(null);
    await act(async () => { await atelier.p.importer(new File([json], "projet.json", { type: "application/json" })); });
    const dit = alertes.filter((a) => a.includes(chemin));
    expect(dit, "la prise perdue ne se dit pas").toHaveLength(1);
    expect(dit[0]).toContain("r (enregistreur-audio)");
    expect(donnees().enregistrementBlob).toBeUndefined();
    expect(donnees().enregistrementChemin, "le chemin reste : replacer le fichier et rouvrir la rend").toBe(chemin);
  });

  it("ET À LA REPRISE DE LA SÉANCE", async () => {
    await monter({ noeuds: [enregistreur()], fichier: null });
    await enregistrer(prise(7));
    atelier.p.memoriserEncours();
    const chemin = prises()[0];
    disque.delete(chemin);
    await relancer(localStorage.getItem("attic-encours"));
    await attendre(() => alertes.length > 0);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain(chemin);
    expect(alertes[0]).toContain("r (enregistreur-audio)");
  });
});
