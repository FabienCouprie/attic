// ui/hooks/import-fichier-etranger.test.ts — Un JSON qui n'est pas d'Attic ne devient pas le fichier courant.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré dans Electron 43 le 2026-12-20 : « Importer un projet » sur un
// `package.json` vidait le canevas et prenait ce fichier pour fichier courant, sans un mot ; un nœud posé, et
// la sauvegarde automatique le réécrivait 24 s plus tard. Un projet d'Attic abîmé, lui, s'ouvre, et dit ce
// qu'il n'a pas pu reprendre : un seul nœud nul le faisait refuser par un message du moteur.
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { registre } from "../../audio/adaptateur";
import "../../plugins/catalogue-pret";
import { configurerRegistreUI, type RegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const dits: string[] = [];
vi.mock("../boite-attic", () => ({ alerter: async (m: string) => { dits.push(m); }, demander: async () => true }));

const noeud = (id: string, ficheId: string) => ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } });

function temoins() {
  return {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    avantDeRemplacer: vi.fn(), laisserLeGraphe: vi.fn(async () => true),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: creerMoteurDuCache().envoyer, lancerRef: { current: vi.fn() },
  };
}
const ouvrir = (o: ReturnType<typeof temoins>, contenu: unknown) =>
  importerProjet(o as unknown as OptionsImportProjet, (c) => c, new File([JSON.stringify(contenu)], "package.json"));

beforeEach(() => {
  dits.length = 0;
  vi.stubGlobal("window", { api: { cheminFichier: () => "C:/projets/package.json" } });
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(registre as unknown as RegistreUI);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("ouvrir un JSON qui n'est pas un projet d'Attic", () => {
  it.each<[string, unknown]>([
    ["un package.json", { name: "x", version: "1.0.0" }], ["un tableau", [1, 2]], ["nul", null],
    ["le flux d'un autre logiciel", { nodes: [{ id: "a", type: "webhook", position: [1, 2] }], connections: {} }],
  ])("%s EST REFUSÉ AVANT QUE RIEN NE CHANGE, et le refus le dit", async (_nom, contenu) => {
    const o = temoins();
    expect(await ouvrir(o, contenu)).toBe(false);
    expect(dits).toEqual(["persistance.importEtranger"]);
    for (const f of ["setCurrentFilePath", "setNodes", "setEdges", "setPile", "avantDeRemplacer", "laisserLeGraphe"] as const) {
      expect(o[f], f).not.toHaveBeenCalled();
    }
  });
});

describe("ouvrir un projet d'Attic abîmé", () => {
  it("IL S'OUVRE SANS SON NŒUD ILLISIBLE, et le rapport nomme ce qui manque", async () => {
    const o = temoins();
    const ouvert = await ouvrir(o, {
      nodes: [noeud("n1", "entree-audio"), null, noeud("n3", "sortie-audio")],
      edges: [
        { id: "e1", source: "n1", target: "n3", sourceHandle: "out:0", targetHandle: "in:0" },
        { id: "e2", source: "n1", target: "n3", sourceHandle: null, targetHandle: "in:0" },
      ],
    });
    expect(ouvert).toBe(true);
    expect((o.setNodes.mock.calls[0][0] as { id: string }[]).map((n) => n.id)).toEqual(["n1", "n3"]);
    expect((o.setEdges.mock.calls[0][0] as { id: string }[]).map((e) => e.id)).toEqual(["e1"]);
    expect(o.setCurrentFilePath).toHaveBeenCalledWith("C:/projets/package.json");
    expect(dits).toHaveLength(1);
    expect(dits[0]).toContain("chargement.noeudsAbimes\n  • n° 2");
    expect(dits[0]).toContain("chargement.aretesRejetees\n  • e2");
  });
});
