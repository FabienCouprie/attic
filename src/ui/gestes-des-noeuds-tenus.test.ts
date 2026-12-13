// @vitest-environment jsdom
// ui/gestes-des-noeuds-tenus.test.ts — Ce que lève un geste de nœud se dit à sa place, et non sur l'écran entier.
//
// LE DÉFAUT, MESURÉ dans l'application le 2026-12-13 sur l'exemple « gammes au clavier », par deux
// fautes plantées : ↺ dont le gestionnaire lève n'allait qu'à la console, en « Uncaught », sans un
// mot à l'écran ; × dont la mise à jour de `setNodes` lève, exécutée dans le rendu d'`Atelier`,
// remplaçait l'écran entier par la frontière globale, et le même geste refait après « Réessayer »
// proposait d'ouvrir l'application sans le graphe, qui n'y était pour rien. Décision D5-B de Fabien
// du même jour : le gestionnaire se dit dans le nœud ou la vue qui l'a appelé, la mise à jour à la
// place du canevas, et elle laisse l'état d'avant elle.
//
// CE QUE CE FICHIER TIENT, en trois parties qui ne regardent pas la même chose.
// 1. LE NŒUD ET SA VUE, MONTÉS POUR DE BON : un vrai `ReactFlow`, les vraies tables de
//    `reactflowTypes.ts`, le vrai fournisseur des gestes, sous la vraie `ErreurBoundary`. Deux nœuds,
//    dont l'un porte une vue qui appelle un geste.
// 2. LE RELAIS DU CANEVAS : un atelier réduit, qui tient son état comme `Atelier` et le change par
//    `useMiseAJourTenue`, sa frontière du canevas posée plus bas avec `RelaisDeChute`.
// 3. LA FORME D'`App.tsx`, sur l'arbre syntaxique : monter l'atelier demanderait le moteur, le pont et
//    la persistance. Ses trois `set` sont tenus, aucun crochet ne reçoit le `set` nu, et le relais est
//    posé sous la frontière du canevas.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement, Fragment, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";
import ts from "typescript";

import { ErreurBoundary } from "./ErreurBoundary";
import { FrontiereLocale } from "./FrontiereLocale";
import { FournisseurDeGestes, gestesDelegues, useGestes, type GestesNoeud } from "./gestes-noeud";
import { RelaisDeChute, useMiseAJourTenue, useRelais } from "./gestes-tenus";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { edgeTypes, nodeTypes } from "./reactflowTypes";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";
import { declarerVues, oublierVues, parId } from "./registre-vues";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
(globalThis as Record<string, unknown>).DOMMatrixReadOnly = class { m22 = 1; };

const RACINE = resolve(__dirname, "../..");

/** Ce que la console et la fenêtre reçoivent : les frontières y disent ce qu'elles tiennent. */
const dites: unknown[][] = [];
const fenetre: unknown[] = [];
const ecouterFenetre = (e: ErrorEvent) => { fenetre.push(e.error); e.preventDefault(); };
const tenues = (lieu: string) => dites.filter((a) => a[0] === `${MARQUE_FRONTIERE} ${lieu}`).map((a) => (a[1] as Error).message);
/** Ce que dit une frontière tombée sur un geste (D25-A), et la ligne d'une mise à jour qui a levé. */
const GESTE = "Ce geste n'a pas pu se faire.";
const NON_APPLIQUEE = "Le changement qui a échoué n'a pas été appliqué.";

let hote: HTMLElement;
let racine: Root;
const global = () => [...hote.querySelectorAll("h2")].some((h) => h.textContent === "Erreur");
const bouton = (dans: ParentNode, texte: string) => [...dans.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === texte)!;

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });
  window.addEventListener("error", ecouterFenetre);
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
});

afterAll(() => {
  act(() => racine.unmount());
  hote.remove();
  window.removeEventListener("error", ecouterFenetre);
  vi.restoreAllMocks();
  oublierVues();
});

beforeEach(() => { dites.length = 0; fenetre.length = 0; });

// ── 1. Le nœud et sa vue ──

const fiche = (id: string, nom: string) => ({
  id, nom, univers: "Traitement", famille: "Essai", parametres: [],
  entrees: [{ nom: "Entrée", type: "essai" }], sorties: [{ nom: "Sortie", type: "essai" }],
});
const FICHES = new Map([["sonde-simple", fiche("sonde-simple", "Sonde simple")], ["sonde-a-vue", fiche("sonde-a-vue", "Sonde à vue")]]);
const REGISTRE = {
  trouverDef: (id: string) => FICHES.get(id),
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

/** Une vue qui appelle un geste, comme la glissière d'un clavier ou le bouton d'un explorateur. */
function VueAGeste({ id }: { id: string }) {
  const gestes = useGestes();
  return createElement("button", { className: "vue-geste", onClick: () => gestes.onChangerParametre(id, "Gain", 1) }, "geste");
}

const faute = { reinitialiser: false, parametre: false };
const journal: string[] = [];
const GESTES = gestesDelegues(() => ({
  onReinitialiser: (id: string) => {
    if (faute.reinitialiser) throw new Error("le geste ↺ a levé");
    journal.push(`↺ ${id}`);
  },
  onChangerParametre: (id: string, nom: string) => {
    if (faute.parametre) throw new Error("le geste de la vue a levé");
    journal.push(`${nom} ${id}`);
  },
}) as Partial<GestesNoeud>);

const noeud = (id: string, ficheId: string, y: number) => ({
  id, type: "atelier", position: { x: 0, y }, width: 260, height: 120, data: { ficheId, parametres: {} },
});
/** Les mêmes nœuds à chaque rendu : rien ne relève une frontière tombée que son bouton. */
const NOEUDS = [noeud("n1", "sonde-simple", 0), noeud("n2", "sonde-a-vue", 200)];

describe("ce que lève un geste du nœud ou de sa vue", () => {
  const noeudDom = (id: string) => hote.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;

  beforeAll(async () => {
    configurerRegistreUI(REGISTRE);
    oublierVues();
    declarerVues([{ correspond: parId("sonde-a-vue"), vue: VueAGeste, position: "avant" }]);
    await act(async () => {
      racine.render(createElement(ErreurBoundary, null,
        createElement("div", { style: { width: 800, height: 600 } },
          createElement(FournisseurDeGestes, { value: GESTES },
            createElement(ReactFlowProvider, null,
              createElement(ReactFlow, { nodes: NOEUDS, edges: [], nodeTypes, edgeTypes }))))));
    });
    await act(async () => {});
  });

  it("UN GESTE QUI NE LÈVE PAS FAIT CE QU'IL FAISAIT, du nœud comme de sa vue", async () => {
    expect(hote.querySelectorAll(".react-flow__node").length, "les deux nœuds sont montés : sinon rien n'est éprouvé").toBe(2);
    await act(async () => { noeudDom("n1").querySelector<HTMLButtonElement>(".attic-node-btn-reset")!.click(); });
    await act(async () => { noeudDom("n2").querySelector<HTMLButtonElement>(".vue-geste")!.click(); });
    expect(journal).toEqual(["↺ n1", "Gain n2"]);
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
  });

  it("↺ QUI LÈVE SE DIT DANS SON NŒUD, et ni à la fenêtre ni sur l'écran entier", async () => {
    faute.reinitialiser = true;
    await act(async () => { noeudDom("n1").querySelector<HTMLButtonElement>(".attic-node-btn-reset")!.click(); });
    faute.reinitialiser = false;
    expect(fenetre, "l'erreur est allée à la fenêtre, en « Uncaught »").toEqual([]);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(noeudDom("n1").querySelector(".attic-frontiere-noeud pre")?.textContent).toBe("le geste ↺ a levé");
    expect(noeudDom("n1").querySelector(".attic-frontiere-noeud strong")?.textContent, "le titre dit le geste, et non l'affichage").toBe(GESTE);
    expect(noeudDom("n1").textContent, "un gestionnaire a pu agir avant de lever : rien n'est promis").not.toContain(NON_APPLIQUEE);
    expect(tenues(GESTE), "dite une fois, sous la marque du journal").toEqual(["le geste ↺ a levé"]);
    expect(noeudDom("n2").querySelector(".attic-node-nom")?.textContent, "l'autre nœud reste").toBe("Sonde à vue");
  });

  it("« REVENIR » RELÈVE LE NŒUD, et ses gestes reprennent", async () => {
    await act(async () => { bouton(noeudDom("n1"), "Revenir").click(); });
    expect(noeudDom("n1").querySelector(".attic-frontiere")).toBeNull();
    journal.length = 0;
    await act(async () => { noeudDom("n1").querySelector<HTMLButtonElement>(".attic-node-btn-reset")!.click(); });
    expect(journal).toEqual(["↺ n1"]);
  });

  it("UN GESTE DE LA VUE QUI LÈVE SE DIT DANS LA VUE, et le nœud garde son en-tête et ses ports", async () => {
    faute.parametre = true;
    await act(async () => { noeudDom("n2").querySelector<HTMLButtonElement>(".vue-geste")!.click(); });
    faute.parametre = false;
    expect(fenetre).toEqual([]);
    expect(global()).toBe(false);
    const n = noeudDom("n2");
    expect(n.querySelector(".attic-frontiere-vue pre")?.textContent).toBe("le geste de la vue a levé");
    expect(n.querySelector(".attic-node-nom")?.textContent).toBe("Sonde à vue");
    expect(n.querySelector(".attic-node-ports")).not.toBeNull();
    expect(n.querySelector(".attic-frontiere-vue strong")?.textContent).toBe(GESTE);
    expect(tenues(GESTE)).toEqual(["le geste de la vue a levé"]);
  });
});

// ── 2. Le relais du canevas ──

/** Le `set` tenu de l'atelier réduit, pour que les cas le pressent comme un geste le ferait. */
const tenu: { setNoeuds: Dispatch<SetStateAction<string[]>> | null } = { setNoeuds: null };

/** L'état au-dessus, comme `Atelier` ; un panneau à côté, et le canevas sous sa frontière avec le relais. */
function AtelierReduit() {
  const [noeuds, poser] = useState(["a", "b"]);
  const relais = useRelais("frontiere.canevas");
  tenu.setNoeuds = useMiseAJourTenue(poser, relais.relancer);
  return createElement(Fragment, null,
    createElement("div", { className: "panneau" }, noeuds.join(",")),
    createElement(FrontiereLocale, { lieu: "frontiere.canevas", forme: "panneau" },
      createElement(RelaisDeChute, { relais }),
      createElement("div", { className: "canevas" }, noeuds.join(","))));
}

describe("ce que lève une mise à jour du graphe", () => {
  const panneau = () => hote.querySelector(".panneau")?.textContent;
  const canevas = () => hote.querySelector(".canevas")?.textContent;
  const repli = () => hote.querySelector(".attic-frontiere-panneau pre")?.textContent;
  const lever = (message: string) => () => { throw new Error(message); };

  beforeAll(async () => {
    await act(async () => { racine.render(null); });
    await act(async () => { racine.render(createElement(ErreurBoundary, null, createElement(AtelierReduit))); });
  });

  it("ELLE SE DIT À LA PLACE DU CANEVAS, laisse l'état d'avant elle, et le panneau d'à côté reste", async () => {
    expect(canevas(), "le canevas est monté : sinon rien n'est éprouvé").toBe("a,b");
    await act(async () => { tenu.setNoeuds!(lever("la mise à jour a levé")); });
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(repli()).toBe("la mise à jour a levé");
    expect(canevas()).toBeUndefined();
    expect(panneau(), "l'état est celui d'avant la mise à jour").toBe("a,b");
    expect(tenues(GESTE), "dite une fois").toEqual(["la mise à jour a levé"]);
    expect(hote.querySelector(".attic-frontiere-panneau strong")?.textContent).toBe(GESTE);
    expect(hote.querySelector(".attic-frontiere-panneau")?.textContent, "la mise à jour qui a levé n'a pas été appliquée").toContain(NON_APPLIQUEE);
  });

  it("LE CANEVAS DÉJÀ TOMBÉ, LA SUIVANTE EST DITE DANS LA CONSOLE, et rien d'autre ne tombe", async () => {
    await act(async () => { tenu.setNoeuds!(lever("la seconde a levé")); });
    expect(global()).toBe(false);
    expect(panneau()).toBe("a,b");
    expect(repli(), "le repli garde la première").toBe("la mise à jour a levé");
    expect(tenues(GESTE)).toEqual(["la seconde a levé"]);
  });

  it("« REVENIR » RELÈVE LE CANEVAS SUR LE MÊME ÉTAT, et le relais y est reposé", async () => {
    await act(async () => { bouton(hote, "Revenir").click(); });
    expect(canevas()).toBe("a,b");
    await act(async () => { tenu.setNoeuds!((l) => [...l, "c"]); });
    expect([panneau(), canevas()], "une mise à jour saine s'applique").toEqual(["a,b,c", "a,b,c"]);
    await act(async () => { tenu.setNoeuds!(lever("la troisième a levé")); });
    expect(repli(), "le relais reposé rend la suivante au canevas").toBe("la troisième a levé");
    expect(panneau()).toBe("a,b,c");
  });
});

// ── 3. La forme d'App.tsx ──

describe("dans App.tsx", () => {
  const texte = readFileSync(resolve(RACINE, "src/ui/App.tsx"), "utf8");
  const source = ts.createSourceFile("App.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = new Map<string, ts.Expression | undefined>();
  const usages = new Map<string, number>();
  const relaisPoses: string[] = [];
  const visiter = (n: ts.Node, lieu: string | null) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name)) declarations.set(n.name.text, n.initializer);
    if (ts.isIdentifier(n)) usages.set(n.text, (usages.get(n.text) ?? 0) + 1);
    let dessous = lieu;
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "FrontiereLocale") {
      const attribut = n.openingElement.attributes.properties.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "lieu");
      dessous = attribut && ts.isJsxAttribute(attribut) && attribut.initializer ? attribut.initializer.getText() : null;
    }
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText() === "RelaisDeChute") relaisPoses.push(`${lieu} ${n.attributes.getText()}`);
    ts.forEachChild(n, (enfant) => visiter(enfant, dessous));
  };
  visiter(source, null);

  it.each(["setNodes", "setEdges", "setSel"])("%s EST TENU, ET LE `set` NU NE VA NULLE PART AILLEURS", (nom) => {
    const appel = declarations.get(nom);
    expect(appel && ts.isCallExpression(appel) ? appel.expression.getText() : appel?.getText(),
      `${nom} donné nu aux crochets : une mise à jour qui lève remplace l'écran entier`).toBe("useMiseAJourTenue");
    const [nu, relance] = (appel as ts.CallExpression).arguments.map((a) => a.getText());
    expect(relance).toBe("relaisCanevas.relancer");
    expect(usages.get(nu), `\`${nu}\` doit n'être que déclaré et tenu : un crochet qui le reçoit nu échappe au canevas`).toBe(2);
  });

  it("LE RELAIS EST CELUI DU CANEVAS, ET POSÉ SOUS SA FRONTIÈRE", () => {
    expect(declarations.get("relaisCanevas")?.getText()).toBe("useRelais(\"frontiere.canevas\")");
    expect(relaisPoses).toEqual(["\"frontiere.canevas\" relais={relaisCanevas}"]);
  });
});
