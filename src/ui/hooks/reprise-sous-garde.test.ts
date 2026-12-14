// @vitest-environment jsdom
// ui/hooks/reprise-sous-garde.test.ts — La séance qui tue la page en relisant ses fichiers se rouvre sans eux (D23-B).
//
// Mesuré dans Electron 43 le 2026-12-13 : une séance qui nommait un WAV de 2,07 Go faisait planter la
// page à chaque reprise, « Recharger » et relance comprises. CES CAS FONT LE CHEMIN PAR `useEnCours`,
// la reprise de l'application : la séance est posée comme `demarrage()` la rend, et le pont est
// simulé. Une mort de la page est une relecture qui ne revient jamais ; la marque est ce qui lui survit.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre, enregistrerMeta, supprimerMeta, tousLesMetas, type MetaComposant } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import type { Demarrage } from "../fenetre";
import { CLE_OUVERTURE } from "../ouverture-gardee";
import { oublierLesSautes, poserLesFichiersRevenus } from "../fichiers-revenus";
import { useEnCours } from "./useEnCours";

const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
const GROS = "C:/sons/six-1h.wav";
const VOIX = "C:/sons/voix.wav";
const AUDIO = { id: "a1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "entree-audio", parametres: { Chemin: GROS } } };
/** Un outil dont le sous-nœud nomme un fichier : `relireLesOutils` le relit aussi à la reprise. */
const SALLE = {
  id: "meta-salle", nom: "Salle", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousAretes: [],
  sousNoeuds: [{ id: "ea", data: { ficheId: "entree-audio", parametres: { Chemin: VOIX } } }],
} as unknown as MetaComposant;
let seance: string;
/** Les outils tels que le stockage les rend à chaque chargement : sans fichier, comme une page neuve. */
let outils: MetaComposant[];

let racine: Root | null = null;
let noeuds: Noeud[];
let lectures: string[];
/** Ce que fait la relecture : rendre le fichier, ou ne jamais revenir, comme une page morte. */
let relecture: "rend" | "meurt";
const alertes: string[] = [];
const createObjectURL = URL.createObjectURL;

/** Un chargement de la page, qui reprend la séance ; `id` : la fenêtre qui la reprend. */
async function charger(id = "fenetre") {
  await act(async () => { racine?.unmount(); });
  repris.demarrage = { origine: "rechargement", encours: seance, fichier: null, id } satisfies Demarrage;
  noeuds = [];
  for (const m of outils) enregistrerMeta(m);
  const Temoin = () => {
    const [n, setNodes] = useState<Noeud[]>([]);
    const [, setEdges] = useState<Edge[]>([]);
    noeuds = n;
    useEnCours({ pluginsVersion: 0, rfInstance: null, setNodes: setNodes as never, setEdges, ouvertureANoterRef: useRef(false) });
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
  for (let i = 0; i < 20; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

beforeEach(() => {
  localStorage.clear();
  oublierLesSautes();
  lectures = [];
  alertes.length = 0;
  relecture = "rend";
  seance = JSON.stringify({ formatVersion: 1, edges: [], nodes: [AUDIO] });
  outils = [];
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  for (const m of tousLesMetas()) supprimerMeta(m.id);
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  URL.createObjectURL = () => "blob:son";
  vi.stubGlobal("alert", (m: unknown) => { alertes.push(String(m)); });
  vi.stubGlobal("api", {
    lireFichierAudio: (chemin: string) => {
      lectures.push(chemin);
      return relecture === "meurt" ? new Promise(() => {}) : Promise.resolve({ url: "", donnees: new Uint8Array(4), nom: "six-1h.wav" });
    },
  });
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  URL.createObjectURL = createObjectURL;
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("useEnCours : la relecture des fichiers est gardée", () => {
  it("UNE REPRISE ORDINAIRE relit le fichier, et ne laisse aucune marque derrière elle", async () => {
    await charger();
    expect(lectures).toEqual([GROS]);
    expect(noeuds[0]?.data.audioFichier, "le nœud a reçu son fichier").toBeInstanceOf(File);
    expect(localStorage.getItem(CLE_OUVERTURE)).toBeNull();
    expect(alertes).toEqual([]);
  });

  it("LA MARQUE EST POSÉE PENDANT LA RELECTURE : c'est elle que la page morte laisse", async () => {
    relecture = "meurt";
    await charger();
    expect(lectures).toEqual([GROS]);
    expect(noeuds, "la page « morte » n'a rien posé").toEqual([]);
    expect(localStorage.getItem(CLE_OUVERTURE)).toBe(JSON.stringify({ morts: 0 }));
  });

  it("DEUX MORTS DE SUITE, PUIS LA SÉANCE SE ROUVRE SANS RELIRE SON FICHIER, et dit lequel elle a sauté", async () => {
    relecture = "meurt";
    await charger();
    await charger();
    expect(lectures).toEqual([GROS, GROS]);
    relecture = "rend";
    await charger();
    expect(lectures, "la troisième ouverture ne relit rien").toEqual([GROS, GROS]);
    expect(noeuds.map((n) => n.id), "le graphe est là").toEqual(["a1"]);
    expect(noeuds[0].data.audioFichier).toBeUndefined();
    expect((noeuds[0].data.parametres as Record<string, unknown>).Chemin, "le nœud garde le chemin").toBe(GROS);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("Attic s'est arrêté 2 fois de suite en rouvrant cette séance");
    expect(alertes[0]).toContain(`a1 (entree-audio) · ${GROS}`);
    expect(alertes[0], "pas dit introuvable : il n'a pas été cherché").not.toContain("introuvable");
    expect(localStorage.getItem(CLE_OUVERTURE)).toBeNull();
  });

  it("CE QUE LE SECOURS A SAUTÉ, AUCUNE PASSE NE LE RELIT (D52-A) : sa lecture a tué la page", async () => {
    relecture = "meurt";
    await charger();
    await charger();
    relecture = "rend";
    await charger();
    expect(lectures).toEqual([GROS, GROS]);
    const setNodes = vi.fn();
    expect(await poserLesFichiersRevenus({ current: noeuds }, setNodes)).toBe(0);
    expect(lectures, "la passe a relu le fichier qui tuait la page").toEqual([GROS, GROS]);
    expect(setNodes).not.toHaveBeenCalled();
  });

  it("APRÈS LE SECOURS, l'ouverture suivante relit de nouveau", async () => {
    relecture = "meurt";
    await charger();
    await charger();
    relecture = "rend";
    await charger();
    await charger();
    expect(lectures).toEqual([GROS, GROS, GROS]);
    expect(noeuds[0]?.data.audioFichier).toBeInstanceOf(File);
  });

  it("LES FICHIERS DES OUTILS : relus à une reprise ordinaire, sautés au secours et nommés par leur outil", async () => {
    outils = [SALLE];
    seance = JSON.stringify({ formatVersion: 1, edges: [], nodes: [AUDIO, { id: "o1", type: "atelier", position: { x: 0, y: 200 }, data: { ficheId: "meta-salle", parametres: {} } }] });
    await charger();
    expect(lectures, "la reprise ordinaire relit le fichier de l'outil").toEqual([GROS, VOIX]);
    relecture = "meurt";
    await charger();
    await charger();
    relecture = "rend";
    lectures = [];
    await charger();
    expect(lectures, "le secours ne relit rien, l'outil compris").toEqual([]);
    expect(alertes[0]).toContain(`a1 (entree-audio) · ${GROS}`);
    expect(alertes[0]).toContain(`Salle › ea (entree-audio) · ${VOIX}`);
    expect(alertes[0].split(VOIX).length - 1, "dit une fois, par son outil, et non une seconde par le nœud qui l'emploie").toBe(1);
  });

  it("UNE RELECTURE QUI LÈVE n'est pas une mort : la marque est ôtée", async () => {
    vi.stubGlobal("api", { lireFichierAudio: () => { throw new Error("pont absent"); } });
    await charger();
    expect(localStorage.getItem(CLE_OUVERTURE)).toBeNull();
  });
});

describe("D63-A : dans Electron, une marque par fenêtre", () => {
  // MESURÉ LE 2026-12-14, la relance rouvrant chaque fenêtre (D60-A) : la mort de la fenêtre rouverte
  // était comptée par la première, qui l'ôtait en finissant ; la fautive repartait de zéro, et la
  // première, innocente, finissait par se rouvrir sans ses fichiers.
  it("LA ROUVERTE QUI MEURT DEUX FOIS se rouvre seule sans son fichier ; la première, entre ses morts, relit sans rien dire", async () => {
    (globalThis as unknown as { api: Record<string, unknown> }).api.nouvelleFenetre = () => {};
    for (const tour of [1, 2]) {
      relecture = "meurt";
      await charger("rouverte");
      relecture = "rend";
      await charger("premiere");
      expect(alertes, `tour ${tour} : la première a pris la mort de l'autre pour la sienne`).toEqual([]);
      expect(noeuds[0].data.audioFichier, `tour ${tour} : la première relit son fichier`).toBeDefined();
    }
    await charger("rouverte");
    expect(lectures, "la troisième ouverture de la rouverte ne relit rien").toEqual([GROS, GROS, GROS, GROS]);
    expect(alertes).toHaveLength(1);
    expect(alertes[0]).toContain("Attic s'est arrêté 2 fois de suite en rouvrant cette séance");
    expect(localStorage.getItem(CLE_OUVERTURE), "la marque unique d'avant n'est plus posée").toBeNull();
  });
});
