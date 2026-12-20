// @vitest-environment jsdom
// ui/hooks/reprise-ratee.test.ts — Une séance abîmée se reprend sans ce qui l'est, et une reprise qui échoue
// ne laisse pas un canevas vide rattaché au projet.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré dans Electron 43 le 2026-12-20 : un câble sans port faisait
// lever la reprise ; le canevas s'ouvrait vide sous le titre du projet, seule la console le disait, et le
// premier nœud posé remplaçait les huit du fichier 27 s plus tard. CES CAS FONT LE CHEMIN PAR `useEnCours`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { registre } from "../../audio/adaptateur";
import "../../plugins/catalogue-pret";
import { configurerRegistreUI, type RegistreUI } from "../registre-actif";
import type { Demarrage } from "../fenetre";
import { direLaRepriseRatee } from "../reprise-ratee";
import { useEnCours } from "./useEnCours";

const s = vi.hoisted(() => ({ demarrage: null as unknown, dits: [] as string[], questions: [] as string[], reponse: false, relecture: null as Error | null }));
vi.mock("../fenetre", async (original) => ({ ...await original<typeof import("../fenetre")>(), demarrage: () => s.demarrage }));
vi.mock("../boite-attic", () => ({
  alerter: async (m: string) => { s.dits.push(m); },
  demander: async (m: string) => { s.questions.push(m); return s.reponse; },
}));
vi.mock("../rechargerFichiers", async (original) => ({
  ...await original<typeof import("../rechargerFichiers")>(),
  rechargerFichiersPersistes: async (n: unknown) => { if (s.relecture) throw s.relecture; return n; },
}));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const PROJET = "C:/projets/choral.json";
const noeud = (id: string, ficheId: string) => ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });
const cable = (id: unknown, sourceHandle: unknown = "out:0") => ({ id, source: "n1", target: "n2", sourceHandle, targetHandle: "in:0" });
const SEANCE = { nodes: [noeud("n1", "entree-audio"), noeud("n2", "sortie-audio")], edges: [cable("e1")] };

let racine: Root | null = null;
let noeuds: { id: string }[], aretes: { id: string }[], detachements: number;

async function reprendre(encours: string) {
  s.demarrage = { origine: "lancement", encours, fichier: PROJET, id: "f1" } satisfies Demarrage;
  noeuds = []; aretes = []; detachements = 0;
  const Temoin = () => {
    const [n, setNodes] = useState<any[]>([]);
    const [a, setEdges] = useState<any[]>([]);
    noeuds = n; aretes = a;
    useEnCours({ pluginsVersion: 0, rfInstance: null, setNodes, setEdges, ouvertureANoterRef: useRef(false), detacherLeFichier: () => { detachements++; } });
    return null;
  };
  racine = createRoot(document.createElement("div"));
  await act(async () => { racine!.render(createElement(Temoin)); });
  await act(async () => { await new Promise((f) => setTimeout(f, 0)); });
}

beforeEach(() => {
  s.dits.length = 0; s.questions.length = 0; s.reponse = false; s.relecture = null;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(registre as unknown as RegistreUI);
});
afterEach(async () => { await act(async () => { racine?.unmount(); }); racine = null; vi.restoreAllMocks(); });

describe("une séance abîmée", () => {
  it("UN CÂBLE SANS PORT NE VIDE PLUS LE CANEVAS : il est écarté, nommé, et le fichier reste rattaché", async () => {
    await reprendre(JSON.stringify({ ...SEANCE, edges: [cable("e1"), cable("e2", null)] }));
    expect(noeuds.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(aretes.map((a) => a.id)).toEqual(["e1"]);
    expect(s.dits).toHaveLength(1);
    expect(s.dits[0]).toContain("• e2");
    expect(detachements, "le projet a repris : il garde son fichier").toBe(0);
  });

  it("un nœud nul n'emporte plus les autres, et une séance saine ne dit rien", async () => {
    await reprendre(JSON.stringify({ ...SEANCE, nodes: [null, ...SEANCE.nodes] }));
    expect(noeuds.map((n) => n.id)).toEqual(["n1", "n2"]);
    expect(s.dits[0]).toContain("• n° 1");
    s.dits.length = 0;
    await act(async () => { racine?.unmount(); });
    await reprendre(JSON.stringify(SEANCE));
    expect(noeuds).toHaveLength(2);
    expect([...s.dits, ...s.questions]).toEqual([]);
  });
});

describe("une reprise qui échoue", () => {
  it.each<[string, string, Error | null]>([
    ["sa relecture lève", JSON.stringify(SEANCE), new Error("panne de relecture")],
    ["l'en-cours est coupé", JSON.stringify(SEANCE).slice(0, -9), null],
    ["l'en-cours n'est pas un projet", "{\"autre\":1}", null],
  ])("LE CANEVAS VIDE EST DÉTACHÉ DU PROJET, et la question le nomme : %s", async (_cas, encours, panne) => {
    s.relecture = panne;
    await reprendre(encours);
    expect(noeuds).toEqual([]);
    expect(detachements).toBe(1);
    expect(s.questions).toHaveLength(1);
    expect(s.questions[0]).toContain(PROJET);
    if (panne) expect(s.questions[0]).toContain(panne.message);
  });

  it("LE FICHIER EST DÉTACHÉ AVANT LA QUESTION, et le graphe n'est mis de côté qu'au oui", async () => {
    for (const oui of [true, false]) {
      const ordre: string[] = [];
      await direLaRepriseRatee(new Error("x"), {
        fichier: null, detacher: () => ordre.push("detache"),
        demander: async () => { ordre.push("question"); return oui; },
        mettreDeCote: async () => { ordre.push("mis de côté"); return { issue: "mis-de-cote", ou: null }; },
      });
      expect(ordre).toEqual(oui ? ["detache", "question", "mis de côté"] : ["detache", "question"]);
    }
  });
});
