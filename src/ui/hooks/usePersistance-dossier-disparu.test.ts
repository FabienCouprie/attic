// @vitest-environment jsdom
// ui/hooks/usePersistance-dossier-disparu.test.ts — Le dossier d'un projet qui disparaît pendant la
// séance n'est pas recréé, et son absence se dit (D26-A et D27-A, décidées par Fabien le 2026-12-13).
//
// ═══ MESURÉ LE 2026-12-13 SUR UNE INSTANCE JETABLE ═══
//
// Le dossier d'un projet supprimé pendant la séance revenait au battement suivant de la sauvegarde
// automatique, avec le seul projet. Déplacé, il était recréé à l'ancienne place, et la copie déplacée
// ne recevait plus rien. Remplacé par un fichier, l'écriture échouait avec trois causes fausses.
//
// LE CROCHET EST RENDU, comme dans `usePersistance-change-ailleurs.test.ts`, dont ce banc reprend la
// forme. Le pont est un témoin qui tient un disque et ses dossiers : `ecrireFichier` crée un dossier
// manquant, sauf quand on lui demande de ne pas le faire, comme le pont d'Electron.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Edge } from "@xyflow/react";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import type { Demarrage } from "../fenetre";
import { dossierDe } from "../dossier-du-projet";
import { useEnCours } from "./useEnCours";
import { usePersistance } from "./usePersistance";

const repris = vi.hoisted(() => ({ demarrage: null as unknown }));
vi.mock("../fenetre", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../fenetre")>();
  return { ...reel, demarrage: () => (repris.demarrage as Demarrage | null) ?? reel.demarrage() };
});

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

type Noeud = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };

const DOSSIER = "C:/p";
const CHEMIN = `${DOSSIER}/projet.json`;
const noeud = (x: number): Noeud => ({ id: "a", type: "atelier", position: { x, y: 0 }, data: { ficheId: "comment", parametres: {} } });
const projet = (x: number) => JSON.stringify({ formatVersion: 1, nodes: [noeud(x)], edges: [] });
const xSurLeDisque = () => (JSON.parse(disque.get(CHEMIN) ?? "{}") as { nodes?: Noeud[] }).nodes?.[0]?.position.x;
const xDeLEnCours = () => (JSON.parse(localStorage.getItem("attic-encours") ?? "{}") as { nodes?: Noeud[] }).nodes?.[0]?.position.x;

let racine: Root | null = null;
let atelier: { p: ReturnType<typeof usePersistance>; setNodes: Dispatch<SetStateAction<Noeud[]>> };
let disque: Map<string, string>;
/** Les dossiers présents, et ceux qu'un fichier a remplacés. */
let dossiers: Set<string>;
let fichiersALaPlace: Set<string>;
/** Un refus qui n'a rien à voir avec le dossier : un disque plein, un fichier verrouillé. */
let refusAutre: boolean;
/** Ce que la page avait dans l'en-cours à l'instant de chaque alerte. */
let alertes: { message: string; xEnCours: number | undefined }[];

async function monter() {
  const rfInstance = { getViewport: () => ({ x: 0, y: 0, zoom: 1 }), setViewport: () => {} };
  const Temoin = () => {
    const [nodes, setNodes] = useState<Noeud[]>([]);
    const [edges, setEdges] = useState<Edge[]>([]);
    const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
    const moteur = useRef(creerMoteurDuCache());
    const ouvertureANoterRef = useRef(false);
    useEnCours({ pluginsVersion: 0, rfInstance, setNodes, setEdges, ouvertureANoterRef });
    const p = usePersistance({
      nodes, edges, setNodes, setEdges, rfInstance, repertoire: "",
      sauvegarderContexteCourant: () => {}, grapheRacineRef: useRef(null), setPile: () => {}, vueAPoserRef: useRef(null),
      reinitialiserNoeud: () => {}, supprimerNoeud: () => {}, lancerRef: useRef(null), envoyer: moteur.current.envoyer,
      currentFilePath, setCurrentFilePath, ouvertureANoterRef,
    });
    atelier = { p, setNodes };
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
  await act(async () => { await atelier.p.importer(new File([disque.get(CHEMIN)!], "projet.json")); });
}

const deplacer = (x: number) => act(async () => { atelier.setNodes((ns) => ns.map((n) => ({ ...n, position: { x, y: 0 } }))); });
const battre = async () => { let d: unknown; await act(async () => { d = await atelier.p.sauvegarderAuto(); }); return d; };
/** Ce que fait l'explorateur : le dossier et ce qu'il contient s'en vont. */
const supprimerLeDossier = () => { dossiers.delete(DOSSIER); disque.delete(CHEMIN); };

beforeEach(() => {
  disque = new Map([[CHEMIN, projet(10)]]);
  dossiers = new Set([DOSSIER]);
  fichiersALaPlace = new Set();
  refusAutre = false;
  alertes = [];
  localStorage.clear();
  sessionStorage.clear();
  repris.demarrage = { origine: "lancement", encours: null, fichier: null, id: "seance" } satisfies Demarrage;
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
  vi.stubGlobal("alert", (m: unknown) => { alertes.push({ message: String(m), xEnCours: xDeLEnCours() }); });
  vi.stubGlobal("api", {
    cheminFichier: (f: File) => `${DOSSIER}/${f.name}`,
    sauvegarderFichier: async () => null,
    ecrireFichier: async (chemin: string, json: string, o?: { sansCreerDossier?: unknown }) => {
      const d = dossierDe(chemin);
      if (refusAutre || fichiersALaPlace.has(d)) return null;
      if (!dossiers.has(d)) {
        if (o?.sansCreerDossier === true) return null;
        dossiers.add(d);
      }
      disque.set(chemin, json);
      return chemin;
    },
    natureDuChemin: async (c: string) => (dossiers.has(c) ? "dossier" : fichiersALaPlace.has(c) ? "fichier" : "absent"),
    lireTexte: async (chemin: string) => disque.get(chemin) ?? null,
    ramenerFenetreDuFichier: async () => false,
    noterFichierCourant: () => {},
  });
});

afterEach(async () => {
  await act(async () => { racine?.unmount(); });
  racine = null;
  vi.unstubAllGlobals();
  oublierServicesDomaine();
});

describe("le dossier d'un projet qui disparaît pendant la séance (D26-A, D27-A)", () => {
  it("LA SAUVEGARDE AUTOMATIQUE NE LE RECRÉE PAS : elle n'écrit rien, et le dit une fois, avec sa vraie cause", async () => {
    await monter();
    supprimerLeDossier();
    await deplacer(20);
    expect(await battre()).toBe("echec");
    expect(dossiers.has(DOSSIER), "le dossier a été recréé").toBe(false);
    expect(disque.has(CHEMIN)).toBe(false);
    expect(alertes.map((a) => a.message)).toEqual([
      "La sauvegarde automatique n'a pas écrit « C:/p/projet.json » : son dossier, « C:/p », n'existe plus : il a été déplacé, "
      + "renommé ou supprimé, ou son disque n'est plus branché. Attic ne le recrée pas. Elle réessaiera toutes les 30 secondes, "
      + "et l'écrira dès que ce dossier sera de retour. Ctrl+S ouvrira le dialogue d'enregistrement pour choisir un autre emplacement.",
    ]);
    // UNE FOIS : le battement suivant échoue encore, en silence.
    await deplacer(25);
    expect(await battre()).toBe("echec");
    expect(alertes).toHaveLength(1);
  });

  it("LE TRAVAIL VA DANS L'EN-COURS, AVANT L'ALERTE, et sans la marque d'un fichier à jour", async () => {
    await monter();
    supprimerLeDossier();
    await deplacer(20);
    localStorage.removeItem("attic-encours");
    await battre();
    expect(alertes[0]?.xEnCours, "à l'alerte, le dernier geste n'était pas dans l'en-cours").toBe(20);
    const encours = JSON.parse(localStorage.getItem("attic-encours") ?? "{}");
    expect(encours.fichierAJour, "l'en-cours se dit à jour d'un fichier qui n'existe plus").toBeFalsy();
    // Et chaque battement qui échoue l'y remet, l'alerte passée.
    await deplacer(30);
    await battre();
    expect(xDeLEnCours()).toBe(30);
  });

  it("LE DOSSIER REVENU, LE BATTEMENT SUIVANT ÉCRIT le travail de la fenêtre", async () => {
    await monter();
    supprimerLeDossier();
    await deplacer(20);
    expect(await battre()).toBe("echec");
    dossiers.add(DOSSIER);
    expect(await battre()).toBe("a-ecrire");
    expect(xSurLeDisque()).toBe(20);
  });

  it("UN FICHIER À LA PLACE DU DOSSIER SE DIT AUSSI", async () => {
    await monter();
    supprimerLeDossier();
    fichiersALaPlace.add(DOSSIER);
    await deplacer(20);
    expect(await battre()).toBe("echec");
    expect(alertes[0]?.message).toContain("son dossier, « C:/p », n'en est plus un : un fichier porte maintenant ce nom.");
    expect(alertes[0]?.message).not.toContain("disque plein");
  });

  it("UN DOSSIER PRÉSENT QUI REFUSE GARDE LE MESSAGE GÉNÉRAL, dont les trois causes restent les bonnes", async () => {
    await monter();
    refusAutre = true;
    await deplacer(20);
    expect(await battre()).toBe("echec");
    expect(alertes[0]?.message).toContain("(disque plein, fichier verrouillé, ou dossier non autorisé)");
    expect(alertes[0]?.xEnCours).toBe(20);
  });

  it("« GARDER CETTE FENÊTRE » NE RECRÉE PAS LE DOSSIER NON PLUS, et dit pourquoi", async () => {
    await monter();
    supprimerLeDossier();
    await deplacer(20);
    await act(async () => { await atelier.p.ecraserLeFichier(); });
    expect(dossiers.has(DOSSIER), "le dossier a été recréé").toBe(false);
    expect(alertes.map((a) => a.message)).toEqual([
      "« C:/p/projet.json » n'a pas été remplacé : son dossier, « C:/p », n'existe plus : il a été déplacé, renommé ou supprimé, "
      + "ou son disque n'est plus branché. Attic ne le recrée pas. « Enregistrer sous… » permet d'écrire ce projet ailleurs.",
    ]);
  });
});
