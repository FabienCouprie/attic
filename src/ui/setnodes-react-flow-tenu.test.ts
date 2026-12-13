// @vitest-environment jsdom
// ui/setnodes-react-flow-tenu.test.ts — Une mise à jour passée au `setNodes` de React Flow, qui lève, se dit à sa place.
//
// LE DÉFAUT, MESURÉ dans l'application le 2026-12-13, sur la branche de D5-B, par une faute plantée
// dans la mise à jour du repli (−) d'un nœud : la frontière globale a remplacé l'écran entier, et après
// « Réessayer » le même geste a offert d'ouvrir l'application sans le graphe, qui n'y était pour rien.
// La cause, lue dans `@xyflow/react` : `useReactFlow().setNodes` range la mise à jour dans une file,
// vidée dans un effet de son `BatchProvider`, que le `ReactFlowProvider` d'`App.tsx` pose au-dessus
// d'`Atelier` et de toute frontière locale. Décision D24-A de Fabien du même jour : le nœud et les vues
// prennent ce `setNodes` tenu (`useSetNodesTenu`, `ui/gestes-noeud.ts`), et l'erreur se dit dans le
// composant qui a demandé la mise à jour.
//
// CE QUE CE FICHIER TIENT, en deux parties.
// 1. LE NŒUD ET UNE VUE, MONTÉS POUR DE BON, sous le vrai `ReactFlowProvider`, donc avec son vrai
//    `BatchProvider`, et sous la vraie `ErreurBoundary`. Le repli est le vrai bouton du nœud ; la faute
//    est une donnée du nœud qui lève quand la mise à jour la recopie.
// 2. LA GARDE : dans `src/`, aucun composant ne prend un écrivain du graphe nu de `useReactFlow()`.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";
import ts from "typescript";

import { ErreurBoundary } from "./ErreurBoundary";
import { useSetNodesTenu } from "./gestes-noeud";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { edgeTypes, nodeTypes } from "./reactflowTypes";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";
import { declarerVues, oublierVues, parId } from "./registre-vues";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
(globalThis as Record<string, unknown>).DOMMatrixReadOnly = class { m22 = 1; };

const RACINE = resolve(__dirname, "../..");

const fiche = (id: string, nom: string) => ({
  id, nom, univers: "Traitement", famille: "Essai", parametres: [],
  entrees: [{ nom: "Entrée", type: "essai" }], sorties: [{ nom: "Sortie", type: "essai" }],
});
const FICHES = new Map([["sonde-simple", fiche("sonde-simple", "Sonde simple")], ["sonde-ecrivante", fiche("sonde-ecrivante", "Sonde écrivante")]]);
const REGISTRE = {
  trouverDef: (id: string) => FICHES.get(id),
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

/** Ce que dit une frontière tombée sur un geste (D25-A), et la ligne d'une mise à jour qui a levé. */
const GESTE = "Ce geste n'a pas pu se faire.";
const NON_APPLIQUEE = "Le changement qui a échoué n'a pas été appliqué.";

const faute = { copie: false, vue: false };

/** Une vue qui écrit le graphe par le `setNodes` tenu, comme un clavier qui garde sa séquence. */
function VueEcrivante() {
  const setNodes = useSetNodesTenu();
  const ecrire = () => setNodes((nds) => {
    if (faute.vue) throw new Error("la mise à jour de la vue a levé");
    return nds;
  });
  return createElement("button", { className: "vue-ecrit", onClick: ecrire }, "écrire");
}

const noeud = (id: string, ficheId: string, y: number) => ({
  id, type: "atelier", position: { x: 0, y }, width: 260, height: 120, data: { ficheId, parametres: {} } as Record<string, unknown>,
});
/** Un nœud dont les données lèvent quand on les recopie, tant que `faute.copie` : le repli les recopie. */
const PIEGE = noeud("n1", "sonde-simple", 0);
Object.defineProperty(PIEGE.data, "piege", {
  enumerable: true,
  get: () => { if (faute.copie) throw new Error("la mise à jour du repli a levé"); return 0; },
});

describe("ce que lève une mise à jour passée au `setNodes` de React Flow", () => {
  let hote: HTMLElement;
  let racine: Root;
  const dites: unknown[][] = [];
  const fenetre: unknown[] = [];
  const ecouterFenetre = (e: ErrorEvent) => { fenetre.push(e.error); e.preventDefault(); };
  const tenues = (lieu: string) => dites.filter((a) => a[0] === `${MARQUE_FRONTIERE} ${lieu}`).map((a) => (a[1] as Error).message);
  const global = () => [...hote.querySelectorAll("h2")].some((h) => h.textContent === "Erreur");
  const noeudDom = (id: string) => hote.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  const repli = () => noeudDom("n1").querySelector<HTMLButtonElement>(".attic-node-btn-collapse")!;

  beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });
    window.addEventListener("error", ecouterFenetre);
    configurerRegistreUI(REGISTRE);
    oublierVues();
    declarerVues([{ correspond: parId("sonde-ecrivante"), vue: VueEcrivante, position: "avant" }]);
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    // `defaultNodes` : React Flow tient lui-même le graphe, et ce que son `setNodes` écrit s'applique.
    await act(async () => {
      racine.render(createElement(ErreurBoundary, null,
        createElement("div", { style: { width: 800, height: 600 } },
          createElement(ReactFlowProvider, null,
            createElement(ReactFlow, { defaultNodes: [PIEGE, noeud("n2", "sonde-ecrivante", 200)], defaultEdges: [], nodeTypes, edgeTypes })))));
    });
    await act(async () => {});
  });

  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
    window.removeEventListener("error", ecouterFenetre);
    vi.restoreAllMocks();
    oublierVues();
  });

  beforeEach(() => { dites.length = 0; fenetre.length = 0; });

  it("UN REPLI DONT LA MISE À JOUR LÈVE SE DIT DANS SON NŒUD, et ni à la fenêtre ni sur l'écran entier", async () => {
    expect(repli().textContent, "le nœud est monté déplié : sinon rien n'est éprouvé").toBe("−");
    faute.copie = true;
    await act(async () => { repli().click(); });
    faute.copie = false;
    expect(fenetre).toEqual([]);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(noeudDom("n1").querySelector(".attic-frontiere-noeud pre")?.textContent).toBe("la mise à jour du repli a levé");
    expect(noeudDom("n1").querySelector(".attic-frontiere-noeud strong")?.textContent, "le titre dit le geste, et non l'affichage").toBe(GESTE);
    expect(noeudDom("n1").textContent, "le repli qui a levé n'a pas été appliqué, et le nœud le dit").toContain(NON_APPLIQUEE);
    expect(tenues(GESTE), "dite une fois").toEqual(["la mise à jour du repli a levé"]);
    expect(noeudDom("n2").querySelector(".attic-node-nom")?.textContent, "l'autre nœud reste").toBe("Sonde écrivante");
  });

  it("« REVENIR » RELÈVE LE NŒUD TOUJOURS DÉPLIÉ, et le repli suivant s'applique", async () => {
    await act(async () => { [...noeudDom("n1").querySelectorAll("button")].find((b) => b.textContent === "Revenir")!.click(); });
    expect(repli().textContent, "la mise à jour qui a levé n'a rien écrit").toBe("−");
    await act(async () => { repli().click(); });
    expect(repli().textContent).toBe("+");
  });

  it("UNE VUE DONT LA MISE À JOUR LÈVE LA DIT À SA PLACE, et le nœud garde son en-tête", async () => {
    faute.vue = true;
    await act(async () => { noeudDom("n2").querySelector<HTMLButtonElement>(".vue-ecrit")!.click(); });
    faute.vue = false;
    expect(fenetre).toEqual([]);
    expect(global()).toBe(false);
    expect(noeudDom("n2").querySelector(".attic-frontiere-vue pre")?.textContent).toBe("la mise à jour de la vue a levé");
    expect(noeudDom("n2").querySelector(".attic-node-nom")?.textContent).toBe("Sonde écrivante");
    expect(noeudDom("n2").querySelector(".attic-frontiere-vue strong")?.textContent).toBe(GESTE);
    expect(noeudDom("n2").querySelector(".attic-frontiere-vue")?.textContent).toContain(NON_APPLIQUEE);
    expect(tenues(GESTE)).toEqual(["la mise à jour de la vue a levé"]);
  });
});

// ── 2. La garde ──

/** Ce qui, pris de `useReactFlow()`, exécute une mise à jour dans la file du `BatchProvider`. */
const ECRIVAINS = new Set(["setNodes", "setEdges", "updateNode", "updateNodeData", "updateEdge", "updateEdgeData"]);
/** Le seul endroit qui le prend nu, pour le tenir. */
const PERMIS = "src/ui/gestes-noeud.ts";

/** Les écrivains pris nus de `useReactFlow()` dans un texte : déstructurés, ou lus sur son résultat. */
function ecrivainsNus(texte: string): string[] {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const estAppel = (n: ts.Node | undefined): boolean => !!n && ts.isCallExpression(n) && n.expression.getText() === "useReactFlow";
  const instances = new Set<string>();
  const trouves: string[] = [];
  const visiter = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && estAppel(n.initializer)) {
      if (ts.isIdentifier(n.name)) instances.add(n.name.text);
      else if (ts.isObjectBindingPattern(n.name)) {
        for (const e of n.name.elements) {
          const nom = (e.propertyName ?? e.name).getText();
          if (ECRIVAINS.has(nom)) trouves.push(`${nom} déstructuré`);
        }
      }
    }
    if (ts.isPropertyAccessExpression(n) && ECRIVAINS.has(n.name.text)
      && (estAppel(n.expression) || (ts.isIdentifier(n.expression) && instances.has(n.expression.text)))) {
      trouves.push(`${n.getText()} lu`);
    }
    ts.forEachChild(n, visiter);
  };
  visiter(source);
  return trouves;
}

function sources(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return sources(chemin);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [chemin] : [];
  });
}

describe("la garde", () => {
  const lus = sources(resolve(RACINE, "src"))
    .map((chemin) => ({ fichier: relative(RACINE, chemin).replace(/\\/g, "/"), texte: readFileSync(chemin, "utf8") }))
    .filter(({ texte }) => texte.includes("useReactFlow"));

  it("AUCUN COMPOSANT NE PREND UN ÉCRIVAIN DU GRAPHE NU DE `useReactFlow()` : il prend `useSetNodesTenu`", () => {
    expect(lus.map((l) => l.fichier), "la lecture ne trouve plus le crochet tenu : sinon rien n'est éprouvé").toContain(PERMIS);
    expect(ecrivainsNus(readFileSync(resolve(RACINE, PERMIS), "utf8")), "le crochet lui-même est vu").toEqual(["setNodes déstructuré"]);
    const fautifs = lus.filter((l) => l.fichier !== PERMIS)
      .flatMap((l) => ecrivainsNus(l.texte).map((t) => `${l.fichier} : ${t}`));
    expect(fautifs, "une mise à jour qui lève dans la file de React Flow fait tomber l'écran entier : prendre `useSetNodesTenu`").toEqual([]);
  });

  it("LA LECTURE VOIT LES TROIS FORMES qu'un écrivain nu peut prendre", () => {
    expect(ecrivainsNus("const { setNodes } = useReactFlow();")).toEqual(["setNodes déstructuré"]);
    expect(ecrivainsNus("const { updateNodeData: maj } = useReactFlow();")).toEqual(["updateNodeData déstructuré"]);
    expect(ecrivainsNus("const rf = useReactFlow(); rf.setEdges([]);")).toEqual(["rf.setEdges lu"]);
    expect(ecrivainsNus("useReactFlow().setNodes([]);")).toEqual(["useReactFlow().setNodes lu"]);
    expect(ecrivainsNus("const { getEdges, deleteElements } = useReactFlow();")).toEqual([]);
  });
});
