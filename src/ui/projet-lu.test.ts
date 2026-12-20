// ui/projet-lu.test.ts — Un JSON étranger n'est pas un projet, et un projet abîmé rend tout ce qu'il peut.
//
// LES DÉFAUTS QUE CE FICHIER TIENT FERMÉS, mesurés dans Electron 43 le 2026-12-20 : un `package.json` ouvert
// par erreur devenait le fichier courant, puis la sauvegarde automatique le réécrivait ; un seul câble sans
// port vidait le canevas de la séance reprise ; un seul nœud nul faisait refuser tout le projet.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { projetLu } from "./projet-lu";

const noeud = (id: string, plus: Record<string, unknown> = {}) =>
  ({ id, type: "atelier", position: { x: 1, y: 2 }, data: { ficheId: "echo", parametres: { Mix: 3 } }, ...plus });
const cable = (id: unknown, plus: Record<string, unknown> = {}) =>
  ({ id, source: "a", target: "b", sourceHandle: "out:0", targetHandle: "in:0", ...plus });

describe("ce qui n'est pas un projet d'Attic", () => {
  it.each<[string, unknown]>([
    ["un package.json", { name: "x", version: "1.0.0", dependencies: {} }],
    ["un tableau", [1, 2, 3]], ["un nombre", 42], ["nul", null], ["un texte", "nodes"], ["un objet vide", {}],
    ["le flux d'un autre logiciel", { nodes: [{ id: "a", type: "webhook", position: [250, 300], parameters: {} }], connections: {} }],
    ["un flux étranger vide", { nodes: [], connections: {} }],
    ["des nœuds qui ne sont pas une liste", { nodes: { a: 1 }, edges: [] }],
    ["des « metas » étrangers", { metas: [{ name: "description" }] }],
  ])("%s", (_nom, json) => {
    expect(projetLu(json)).toBeNull();
  });
});

describe("ce qui en est un", () => {
  const dossier = join(__dirname, "..", "..", "exemples");
  const exemples = readdirSync(dossier).filter((f) => f.endsWith(".json"));

  it("CHAQUE EXEMPLE LIVRÉ EN SORT INCHANGÉ : ses nœuds et ses câbles sont les objets mêmes du fichier", () => {
    expect(exemples.length, "aucun exemple lu : le cas ne prouverait rien").toBeGreaterThan(20);
    for (const f of exemples) {
      const json = JSON.parse(readFileSync(join(dossier, f), "utf8"));
      const lu = projetLu(json);
      expect(lu, f).not.toBeNull();
      expect(lu!.ecartes, f).toEqual({ noeuds: [], aretes: [] });
      expect(lu!.nodes.length, f).toBe(json.nodes.length);
      expect(lu!.nodes.every((n, i) => n === json.nodes[i]), f).toBe(true);
      expect(lu!.edges.length, f).toBe(json.edges.length);
      expect(lu!.edges.every((e, i) => e === json.edges[i]), f).toBe(true);
      expect(lu!.metas, f).toEqual(json.metas ?? []);
      expect(lu!.viewport, f).toEqual(json.viewport ?? null);
    }
  });

  it("un projet vide, et un projet qui n'a plus que ses outils", () => {
    expect(projetLu({ nodes: [], edges: [] })).toMatchObject({ nodes: [], edges: [] });
    expect(projetLu({ metas: [{ id: "m", sousNoeuds: [] }] })?.metas).toHaveLength(1);
  });
});

describe("un projet abîmé", () => {
  it("UN NŒUD SANS IDENTIFIANT OU SANS COMPOSANT EST ÉCARTÉ ET NOMMÉ, et les autres restent", () => {
    const lu = projetLu({
      nodes: [noeud("a"), null, noeud("c", { data: null }), noeud("d", { data: { ficheId: 1e308 } }), { data: { ficheId: "echo" } }, noeud("f")],
      edges: [],
    })!;
    expect(lu.nodes.map((n) => n.id)).toEqual(["a", "f"]);
    expect(lu.ecartes.noeuds).toEqual(["n° 2", "c", "d", "n° 5 (echo)"]);
  });

  it("UN CÂBLE À QUI MANQUE UN BOUT EST ÉCARTÉ ET NOMMÉ, et les autres restent", () => {
    const edges = [cable("e1"), cable("e2", { sourceHandle: null }), cable("e3", { targetHandle: 1 }), cable("e4", { source: undefined }), null, cable("e6")];
    const lu = projetLu({ nodes: [noeud("a"), noeud("b")], edges })!;
    expect(lu.edges.map((e) => e.id)).toEqual(["e1", "e6"]);
    expect(lu.ecartes.aretes).toEqual(["e2", "e3", "e4", "n° 5"]);
  });

  it("un câble sans identifiant en reçoit un, chacun le sien", () => {
    const lu = projetLu({ nodes: [noeud("a"), noeud("b")], edges: [cable(undefined), cable([null]), cable("e3")] })!;
    expect(lu.edges.map((e) => e.id)).toEqual(["arete-relue-1", "arete-relue-2", "e3"]);
    expect(lu.edges[0]).toMatchObject({ source: "a", target: "b", sourceHandle: "out:0", targetHandle: "in:0" });
  });

  it("une position, une taille ou des réglages illisibles se réparent, et le reste du nœud est gardé", () => {
    const lu = projetLu({ nodes: [noeud("a", { position: [null], width: "x", height: 90, data: { ficheId: "echo", parametres: "x", bulle: "b" } })], edges: 3 })!;
    expect(lu.nodes[0]).toMatchObject({ id: "a", position: { x: 0, y: 0 }, width: undefined, height: 90, data: { ficheId: "echo", parametres: {}, bulle: "b" } });
    expect(lu.edges).toEqual([]);
  });

  it("une vue ou des outils illisibles sont ignorés", () => {
    for (const viewport of ["", null, { x: 1, y: 2 }, { x: 0, y: 0, zoom: 0 }, { x: 0, y: {}, zoom: 1 }]) {
      expect(projetLu({ nodes: [noeud("a")], edges: [], viewport, metas: 1e308 })).toMatchObject({ viewport: null, metas: [] });
    }
  });
});
