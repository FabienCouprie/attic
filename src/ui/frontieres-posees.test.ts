// @vitest-environment jsdom
// ui/frontieres-posees.test.ts — Là où l'affichage peut lever, une frontière d'erreur est posée.
//
// LE DÉFAUT, relevé par la revue du 2026-12-06 : l'application n'avait qu'une frontière d'erreur,
// autour d'elle tout entière (`main.tsx`). Une vue de nœud qui levait pendant son rendu remplaçait
// l'écran par le texte de l'erreur, avec le canevas, la palette et la barre qui sert à enregistrer.
//
// CE QUE CE FICHIER TIENT, en quatre lectures qui ne regardent pas la même chose.
//
// 1. LE CANEVAS, MONTÉ POUR DE BON. Un vrai `ReactFlow` reçoit les vraies tables de `reactflowTypes.ts`
//    et quatre nœuds : un tranquille, deux dont une vue lève, l'une avant le lecteur et l'autre
//    après, un dont le rendu entier lève. Le tout est monté sous la vraie `ErreurBoundary`. Le nœud
//    tranquille doit rester, ceux à vue garder leur en-tête et leurs ports autour de l'erreur, le
//    dernier dire son erreur à sa place, et la frontière globale ne rien avoir vu. Puis la cause est
//    levée et les données des nœuds changent : chacun doit se relever seul.
// 2. LES TABLES DE REACT FLOW. jsdom ne mesure rien, donc React Flow n'y dessine aucun câble sur son
//    canevas. Chaque composant des deux tables doit donc porter la marque de `garder`, celui
//    d'aujourd'hui comme celui qu'on y ajoutera. Et le type d'arête est monté seul, hors de tout
//    canevas, où son dessin lève de lui-même faute de magasin : il doit devenir un trait droit.
// 3. L'ARBRE DES PANNEAUX. Monter `App.tsx` demanderait le moteur, le pont et la persistance. Ce qui
//    est lu est sa FORME, sur l'arbre syntaxique, en deux questions. CE QUI EST POSÉ : tout composant
//    posé dans le JSX, et tout élément rendu depuis une variable, a une `FrontiereLocale` au-dessus de
//    lui, ou est posé par un composant du même fichier qui ne rend que sous une frontière ; sauf les
//    cadres déclarés plus bas avec leur raison. CE QUI EST CALCULÉ : un rendu qui n'est sous aucune
//    frontière locale ne fait que poser des éléments, sans appel, sans `new`, sans `throw`, sauf ceux
//    déclarés plus bas avec leur raison. Les cadres qui viennent d'un module du dépôt y sont relus.
//
//    LA SECONDE QUESTION EST NÉE D'UN TROU DE LA PREMIÈRE, le 2026-12-12. Les attributs d'un élément
//    s'évaluent dans le rendu de celui qui l'écrit, et non sous la frontière qui l'entoure dans le
//    texte. L'inspecteur était déclaré cadre, « il pose sa frontière à l'intérieur de son panneau »,
//    et son panneau tirable l'était aussi : ses calculs (`trouverDef`, les ports branchés), son
//    crochet et son panneau rendaient donc hors de toute frontière locale, et la lecture était verte.
//    Une levée plantée dans l'un d'eux a remplacé l'écran entier, dans l'application.
// 4. LES LIEUX NOMMÉS. Une frontière reçoit la clé de la ligne qui dit ce qui a levé, et `i18n.test.ts`
//    ne lit que les appels à `traduire` : une clé mal écrite ici s'afficherait telle quelle, le jour
//    de l'erreur seulement. Chaque lieu donné à une frontière doit donc être une clé du dictionnaire.
//
// CE QU'IL NE VOIT PAS. Ce qu'un composant gardé pose lui-même plus bas : une fenêtre ouverte par la
// barre d'outils tombe avec la barre. Ce qu'une frontière de React ne tient pas : gestionnaires,
// promesses, minuteurs. Et dans un rendu hors frontière, ce qui lève sans appel : lire la propriété
// d'une valeur absente (`a.b` quand `a` manque).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";
import ts from "typescript";

import { CLES_CONNUES } from "../i18n";
import { AretePersonnalisee } from "./AretePersonnalisee";
import { ErreurBoundary } from "./ErreurBoundary";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { estGarde } from "./FrontiereLocale";
import { edgeTypes, nodeTypes } from "./reactflowTypes";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";
import { declarerVues, oublierVues, parId } from "./registre-vues";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
// React Flow lit le zoom du canevas dans cette matrice quand un nœud lui demande de remesurer ses
// ports : jsdom ne la fournit pas, et un zoom de 1 est celui d'un canevas qui vient d'être posé.
(globalThis as Record<string, unknown>).DOMMatrixReadOnly = class { m22 = 1; };

const RACINE = resolve(__dirname, "../..");

/** Trois fiches d'essai, et un registre qui ne connaît qu'elles : le shell seul, sans le domaine. */
const fiche = (id: string, nom: string) => ({
  id, nom, univers: "Traitement", famille: "Essai", parametres: [],
  entrees: [{ nom: "Entrée", type: "essai" }], sorties: [{ nom: "Sortie", type: "essai" }],
});
const FICHES = new Map([
  ["sonde-tranquille", fiche("sonde-tranquille", "Sonde tranquille")],
  ["sonde-vue-qui-leve", fiche("sonde-vue-qui-leve", "Sonde à vue")],
  ["sonde-vue-du-bas-qui-leve", fiche("sonde-vue-du-bas-qui-leve", "Sonde à vue du bas")],
]);
/** La cause des trois fautes, qu'un cas lève à la fin comme une donnée qui se répare. */
const cause = { presente: true };
const REGISTRE = {
  trouverDef: (id: string) => {
    if (id !== "sonde-noeud-qui-leve") return FICHES.get(id);
    if (cause.presente) throw new Error("le rendu du nœud a levé");
    return fiche(id, "Sonde relevée");
  },
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

function VueQuiLeve() {
  if (cause.presente) throw new Error("la vue a levé");
  return createElement("i", { className: "vue-relevee" }, "vue du haut");
}
function VueDuBasQuiLeve() {
  if (cause.presente) throw new Error("la vue du bas a levé");
  return createElement("i", { className: "vue-relevee" }, "vue du bas");
}

/** Les quatre nœuds, avec des données neuves à chaque appel : c'est ce qu'un réglage changé produit. */
const noeud = (id: string, ficheId: string, y: number, data: Record<string, unknown> = {}) => ({
  id, type: "atelier", position: { x: 0, y }, width: 260, height: 120, data: { ficheId, parametres: {}, ...data },
});
const noeuds = () => [
  noeud("noeud-1", "sonde-tranquille", 0, { tempsExecution: 42 }), noeud("n2", "sonde-vue-qui-leve", 200),
  noeud("n3", "sonde-noeud-qui-leve", 400), noeud("n4", "sonde-vue-du-bas-qui-leve", 600),
];

describe("le canevas, monté avec une vue et un nœud qui lèvent", () => {
  let racine: Root;
  let hote: HTMLElement;
  // Ce que la console reçoit pendant le montage, gardé ici : c'est par elle qu'une frontière dit ce
  // qu'elle a tenu, et la passe n'a pas à le lire.
  const dites: unknown[][] = [];
  const espion = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });
  const noeudDom = (id: string) => hote.querySelector(`.react-flow__node[data-id="${id}"]`);

  beforeAll(async () => {
    configurerRegistreUI(REGISTRE);
    oublierVues();
    // Une vue de chaque rangée : le nœud en pose avant son lecteur, et après.
    declarerVues([
      { correspond: parId("sonde-vue-qui-leve"), vue: VueQuiLeve, position: "avant" },
      { correspond: parId("sonde-vue-du-bas-qui-leve"), vue: VueDuBasQuiLeve, position: "apres" },
    ]);
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    await poser();
  });

  /** Pose le canevas avec des données de nœud neuves, et laisse React Flow les recevoir. */
  async function poser() {
    await act(async () => {
      racine.render(createElement(ErreurBoundary, null,
        createElement("div", { style: { width: 800, height: 600 } },
          createElement(ReactFlowProvider, null,
            createElement(ReactFlow, { nodes: noeuds(), edges: [], nodeTypes, edgeTypes })))));
    });
    await act(async () => {});
  }

  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
    oublierVues();
    espion.mockRestore();
    cause.presente = true;
  });

  it("LES QUATRE NŒUDS SONT MONTÉS, et les trois fautes ont bien levé : sinon rien n'est éprouvé", () => {
    expect(hote.querySelectorAll(".react-flow__node").length).toBe(4);
    const tenues = dites.filter((a) => String(a[0]).startsWith(`${MARQUE_FRONTIERE} `)).map((a) => `${a[0]} ${(a[1] as Error).message}`);
    expect(tenues).toContain(`${MARQUE_FRONTIERE} L'affichage de ce nœud a levé une erreur. la vue a levé`);
    expect(tenues).toContain(`${MARQUE_FRONTIERE} L'affichage de ce nœud a levé une erreur. la vue du bas a levé`);
    expect(tenues).toContain(`${MARQUE_FRONTIERE} Ce nœud ne peut pas s'afficher. le rendu du nœud a levé`);
  });

  it("LA FRONTIÈRE GLOBALE N'A RIEN VU : l'écran n'est pas remplacé", () => {
    expect(hote.querySelector("h2"), "le titre « Erreur » est celui de la frontière globale").toBeNull();
    expect(hote.querySelector(".react-flow")).not.toBeNull();
  });

  it("LE NŒUD TRANQUILLE EST INTACT, à côté des trois autres", () => {
    const n = noeudDom("noeud-1")!;
    expect(n.querySelector(".attic-node-nom")?.textContent).toBe("Sonde tranquille");
    expect(n.querySelector(".attic-frontiere")).toBeNull();
  });

  it("LE NUMÉRO DU NŒUD S'AFFICHE ENTRE LE STATUT ET LE TEMPS D'EXÉCUTION, sans le préfixe français", () => {
    const n = noeudDom("noeud-1")!;
    const label = n.querySelector(".attic-node-statut-label")!;
    const numero = n.querySelector(".attic-node-numero")!;
    const temps = n.querySelector(".attic-node-temps")!;
    expect(numero.textContent).toBe("1");
    expect(label.compareDocumentPosition(numero) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(numero.compareDocumentPosition(temps) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("UNE VUE QUI LÈVE NE PREND QUE SA PLACE : le nœud garde son en-tête, ses ports et son statut", () => {
    const n = noeudDom("n2")!;
    expect(n.querySelector(".attic-node-nom")?.textContent).toBe("Sonde à vue");
    expect(n.querySelector(".attic-node-ports")).not.toBeNull();
    expect(n.querySelector(".attic-node-statut")).not.toBeNull();
    expect(n.querySelector(".attic-frontiere-vue strong")?.textContent).toBe("L'affichage de ce nœud a levé une erreur.");
    expect(n.querySelector(".attic-frontiere-vue pre")?.textContent).toBe("la vue a levé");
  });

  it("ET DE MÊME POUR UNE VUE DU BAS, posée après le lecteur", () => {
    const n = noeudDom("n4")!;
    expect(n.querySelector(".attic-node-nom")?.textContent).toBe("Sonde à vue du bas");
    expect(n.querySelector(".attic-node-ports")).not.toBeNull();
    expect(n.querySelector(".attic-frontiere-vue pre")?.textContent).toBe("la vue du bas a levé");
  });

  it("UN NŒUD DONT LE RENDU LÈVE DIT SON ERREUR À SA PLACE, sur le canevas", () => {
    const n = noeudDom("n3")!;
    expect(n.querySelector(".attic-frontiere-noeud strong")?.textContent).toBe("Ce nœud ne peut pas s'afficher.");
    expect(n.querySelector(".attic-frontiere-noeud pre")?.textContent).toBe("le rendu du nœud a levé");
  });

  // CE CAS EST LE DERNIER DU BLOC, parce qu'il lève la cause : ceux du dessus lisent le canevas tombé.
  it("DES DONNÉES NEUVES VALENT UNE NOUVELLE CHANCE : la cause levée, vues et nœud se relèvent seuls", async () => {
    await poser();
    expect(hote.querySelectorAll(".attic-frontiere").length, "tant que la cause est là, des données neuves ne relèvent rien").toBe(3);
    cause.presente = false;
    await poser();
    expect(hote.querySelectorAll(".attic-frontiere").length).toBe(0);
    expect(noeudDom("n2")!.querySelector(".vue-relevee")?.textContent).toBe("vue du haut");
    expect(noeudDom("n4")!.querySelector(".vue-relevee")?.textContent).toBe("vue du bas");
    expect(noeudDom("n3")!.querySelector(".attic-node-nom")?.textContent).toBe("Sonde relevée");
  });
});

describe("les tables de React Flow", () => {
  it("CHAQUE TYPE DE NŒUD ET CHAQUE TYPE D'ARÊTE EST DONNÉ DERRIÈRE SA FRONTIÈRE", () => {
    const types = [...Object.entries(nodeTypes), ...Object.entries(edgeTypes)];
    expect(types.length, "les deux tables sont lues").toBeGreaterThanOrEqual(2);
    expect(types.filter(([, c]) => !estGarde(c)).map(([nom]) => nom),
      "un type donné nu à React Flow fait tomber l'application entière : passer le composant par `garder`").toEqual([]);
  });

  it("UN CÂBLE DONT LE DESSIN LÈVE DEVIENT UN TRAIT DROIT ENTRE SES DEUX BOUTS, et rien d'autre ne tombe", () => {
    const dites: unknown[] = [];
    const espion = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args[0]); });
    const tentatives = () => dites.filter((ligne) => ligne === `${MARQUE_FRONTIERE} Ce câble ne peut pas se dessiner.`).length;
    const bouts = { id: "c1", source: "a", target: "b", sourceX: 10, sourceY: 20, targetX: 110, targetY: 70, selected: false };
    // Hors de tout canevas, le dessin d'un câble lève de lui-même : il lit le magasin de React Flow.
    const poser = (Arete: ComponentType<never>) => {
      const hote = document.createElement("div");
      document.body.appendChild(hote);
      const racine = createRoot(hote);
      const dessiner = (props: typeof bouts) => act(() => racine.render(createElement(ErreurBoundary, null,
        createElement("svg", null, createElement(Arete as ComponentType<typeof bouts>, props)))));
      dessiner(bouts);
      return { hote, dessiner, retirer: () => { act(() => racine.unmount()); hote.remove(); } };
    };
    const nu = poser(AretePersonnalisee);
    expect(nu.hote.querySelector("h2")?.textContent, "nu, ce dessin fait bien tomber l'écran : sinon rien n'est éprouvé").toBe("Erreur");
    nu.retirer();

    const garde = poser(edgeTypes["arete-personnalisee"]);
    const trait = () => garde.hote.querySelector("svg > path.attic-arete-repli")?.getAttribute("d");
    expect(garde.hote.querySelector("h2"), "la frontière globale ne doit rien avoir vu").toBeNull();
    expect(trait()).toBe("M 10,20 L 110,70");
    expect(garde.hote.querySelector(".attic-frontiere"), "un cadre de texte n'a pas sa place dans le dessin des câbles").toBeNull();
    // Un trait de deux points ne se clique pas : le même, large et invisible, le laisse sélectionner.
    const large = garde.hote.querySelector("svg > path.react-flow__edge-interaction");
    expect([large?.getAttribute("d"), large?.getAttribute("stroke-width"), large?.getAttribute("stroke-opacity")]).toEqual(["M 10,20 L 110,70", "20", "0"]);
    // Un trait n'a pas de bouton : c'est en sélectionnant le câble qu'on lui fait retenter son dessin.
    expect(tentatives()).toBe(1);
    garde.dessiner({ ...bouts, sourceX: 30 });
    expect(trait(), "le trait suit le nœud qu'on déplace").toBe("M 30,20 L 110,70");
    expect(tentatives(), "sans que le dessin soit retenté à chaque image").toBe(1);
    garde.dessiner({ ...bouts, sourceX: 30, selected: true });
    expect(tentatives(), "le câble sélectionné retente son dessin").toBe(2);
    garde.retirer();
    espion.mockRestore();
  });
});

/**
 * Ce qu'un nœud de l'arbre syntaxique pose à l'écran sans le dessiner lui-même : une balise de
 * composant, rendue par son nom, ou un élément tenu dans une variable et posé entre deux balises,
 * rendu entre accolades. Une accolade d'attribut n'en est pas : elle passe une valeur.
 */
function composant(n: ts.Node): string | null {
  if (ts.isJsxExpression(n) && n.expression && ts.isIdentifier(n.expression)
    && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) return `{${n.expression.text}}`;
  const ouvrante = ts.isJsxElement(n) ? n.openingElement : ts.isJsxSelfClosingElement(n) ? n : null;
  if (!ouvrante) return null;
  const nom = ouvrante.tagName.getText();
  return /^[A-Z]/.test(nom) ? nom : null;
}

/** Un composant déclaré dans un texte : une fonction dont le nom prend une majuscule, ou une constante qui en tient une. */
function declarationDeComposant(n: ts.Node): { nom: string; corps: ts.Node; exporte: boolean } | null {
  const exporte = () => (ts.getCombinedModifierFlags(n as ts.Declaration) & ts.ModifierFlags.Export) !== 0;
  if (ts.isFunctionDeclaration(n) && n.name && n.body && /^[A-Z]/.test(n.name.text)) return { nom: n.name.text, corps: n.body, exporte: exporte() };
  const fonction = ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && /^[A-Z]/.test(n.name.text) ? n.initializer : undefined;
  if (fonction && (ts.isArrowFunction(fonction) || ts.isFunctionExpression(fonction))) return { nom: (n as ts.VariableDeclaration).name.getText(), corps: fonction.body, exporte: exporte() };
  return null;
}

/**
 * Ce que le rendu d'un composant exécute et qui peut lever : un appel, un `new`, un gabarit étiqueté,
 * un `throw`. Une fonction écrite dans le rendu ne s'exécute pas avec lui, un gestionnaire ou un
 * rappel : on n'y descend pas. Celle qu'on appelle sur place l'est : c'est son appel qui est relevé.
 */
function calculsDuRendu(corps: ts.Node): string[] {
  const releves: string[] = [];
  const visiter = (n: ts.Node) => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n) || ts.isTaggedTemplateExpression(n) || ts.isThrowStatement(n)) {
      releves.push(n.getText().replace(/\s+/g, " ").slice(0, 60));
    } else if (!ts.isFunctionLike(n)) ts.forEachChild(n, visiter);
  };
  visiter(corps);
  return releves;
}

/**
 * Ce qu'un texte pose et calcule. Les composants posés dans le JSX sont rangés selon qu'ils ont une
 * `FrontiereLocale` au-dessus d'eux. UN COMPOSANT DÉCLARÉ ICI, NON EXPORTÉ, ET POSÉ SEULEMENT SOUS UNE
 * FRONTIÈRE rend sous elle : ce qu'il pose est gardé, et ce qu'il calcule aussi. Les autres rendent
 * hors de toute frontière que ce texte montre, et `calculs` dit ce que leur rendu exécute.
 */
function lireArbre(texte: string): { nus: string[]; gardes: string[]; calculs: Record<string, string[]> } {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const abrites = new Set<string>();
  for (;;) {
    const nus: string[] = [];
    const gardes: string[] = [];
    const calculs: Record<string, string[]> = {};
    const prives = new Set<string>();
    const visiter = (n: ts.Node, sousFrontiere: boolean) => {
      const declare = declarationDeComposant(n);
      if (declare) {
        if (!declare.exporte) prives.add(declare.nom);
        if (!abrites.has(declare.nom)) calculs[declare.nom] = calculsDuRendu(declare.corps);
        ts.forEachChild(n, (enfant) => visiter(enfant, sousFrontiere || abrites.has(declare.nom)));
        return;
      }
      const nom = composant(n);
      if (nom && nom !== "FrontiereLocale") (sousFrontiere ? gardes : nus).push(nom);
      ts.forEachChild(n, (enfant) => visiter(enfant, sousFrontiere || nom === "FrontiereLocale"));
    };
    visiter(source, false);
    const neufs = gardes.filter((nom) => prives.has(nom) && !nus.includes(nom) && !abrites.has(nom));
    if (neufs.length === 0) return { nus, gardes, calculs };
    neufs.forEach((nom) => abrites.add(nom));
  }
}

/**
 * Le rendu d'un cadre qui vient d'un module du dépôt, relu là où il est déclaré : ce qu'il calcule.
 * Un cadre importé d'un paquet n'est pas lu, ni celui qui n'est pas une fonction : un fournisseur de
 * contexte (`Contexte.Provider`) ne rend rien de lui-même.
 */
function cadreRelu(fichier: string, texte: string, nom: string): { lieu: string; appels: string[] } | null {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const importe = source.statements.find((s): s is ts.ImportDeclaration => ts.isImportDeclaration(s)
    && ts.isStringLiteral(s.moduleSpecifier) && s.moduleSpecifier.text.startsWith(".")
    && !!s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings)
    && s.importClause.namedBindings.elements.some((e) => e.name.text === nom));
  if (!importe) return null;
  const base = resolve(RACINE, fichier, "..", (importe.moduleSpecifier as ts.StringLiteral).text);
  const cible = [`${base}.tsx`, `${base}.ts`].find((c) => existsSync(c));
  if (!cible) return null;
  let trouve: { lieu: string; appels: string[] } | null = null;
  const lu = ts.createSourceFile("lu.tsx", readFileSync(cible, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visiter = (n: ts.Node) => {
    const declare = declarationDeComposant(n);
    if (declare?.nom === nom) trouve = { lieu: `${relative(RACINE, cible).replace(/\\/g, "/")} : ${nom}`, appels: calculsDuRendu(declare.corps) };
    else ts.forEachChild(n, visiter);
  };
  visiter(lu);
  return trouve;
}

/**
 * Ce qui se ferme, dans le JSX d'un texte : les composants gardés qui reçoivent `onFermer`, rangés
 * selon que leur frontière a reçu `fermer` ou non. Un menu écoute lui-même le clic ailleurs et Échap :
 * tombé, il ne les écoute plus, et son repli resterait à l'écran sans rien pour le fermer.
 */
function fermeturesDuJsx(texte: string): { tenues: string[]; perdues: string[] } {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tenues: string[] = [];
  const perdues: string[] = [];
  const recoit = (n: ts.JsxOpeningLikeElement, nom: string) => n.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === nom);
  const visiter = (n: ts.Node, frontiere: ts.JsxOpeningElement | null) => {
    const dessous = ts.isJsxElement(n) && n.openingElement.tagName.getText() === "FrontiereLocale" ? n.openingElement : frontiere;
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && frontiere && recoit(n, "onFermer")) {
      (recoit(frontiere, "fermer") ? tenues : perdues).push(n.tagName.getText());
    }
    ts.forEachChild(n, (enfant) => visiter(enfant, dessous));
  };
  visiter(source, null);
  return { tenues, perdues };
}

/**
 * Les fichiers qui posent les panneaux, et leurs CADRES : les composants qui n'ont pas de frontière
 * au-dessus d'eux, par construction. Un cadre ne dessine rien lui-même, ou porte sa frontière en lui.
 */
const ARBRES: [fichier: string, cadres: Record<string, string>][] = [
  ["src/ui/App.tsx", {
    ReactFlowProvider: "un fournisseur de contexte, qui ne dessine rien",
    FournisseurDeGestes: "un fournisseur de contexte, qui ne dessine rien",
    Atelier: "il tient le graphe et son état : ce qui lève en lui va à la frontière globale, en dernier recours",
    "{atelier}": "l'arbre des panneaux lui-même, posé sous le fournisseur des gestes : ses panneaux sont lus un à un",
    InspecteurDuCanevas: "il pose ses frontières lui-même, dès la racine de son rendu, qui ne calcule rien : lu ci-dessous",
  }],
  ["src/ui/InspecteurDuCanevas.tsx", {}],
];

/**
 * LES RENDUS QUI CALCULENT HORS DE TOUTE FRONTIÈRE LOCALE, avec leur raison : ce qui lève en eux va à
 * la frontière globale de `main.tsx`, qui remplace l'écran entier. Un rendu qui ne calcule plus hors
 * frontière sort de la liste.
 */
const RENDUS_HORS_FRONTIERE: Record<string, string> = {
  "src/ui/App.tsx : Atelier": "il tient le graphe et son état, et calcule ce que reçoivent les panneaux : une frontière "
    + "autour de lui démonterait le graphe avec l'erreur. Décision D12-A de Fabien du 2026-12-12 : la frontière globale "
    + "reste le dernier recours, et son « Réessayer » recharge la page, qui relit l'en-cours (D10-A, `ui/ErreurBoundary.tsx`)",
};

describe("l'arbre des panneaux", () => {
  it.each(ARBRES)("DANS %s, TOUT COMPOSANT POSÉ A UNE FRONTIÈRE AU-DESSUS DE LUI, sauf ses cadres", (fichier, cadres) => {
    const { nus, gardes } = lireArbre(readFileSync(resolve(RACINE, fichier), "utf8"));
    expect(gardes.length, "la lecture ne trouve plus aucun composant gardé").toBeGreaterThan(0);
    expect(nus.filter((nom) => !(nom in cadres)),
      "un panneau sans frontière fait tomber l'application entière quand il lève : l'entourer de `FrontiereLocale`").toEqual([]);
    // Un cadre déclaré qui n'est plus dans le fichier, ou qui a reçu sa frontière, sort de la liste.
    expect(Object.keys(cadres).filter((nom) => !nus.includes(nom)), "ces cadres ne sont plus nus : les retirer").toEqual([]);
  });

  it("UN RENDU HORS DE TOUTE FRONTIÈRE NE FAIT QUE POSER : ni appel, ni crochet, ni `new`, ni `throw`", () => {
    const rendus = new Map<string, string[]>();
    for (const [fichier, cadres] of ARBRES) {
      const texte = readFileSync(resolve(RACINE, fichier), "utf8");
      for (const [nom, appels] of Object.entries(lireArbre(texte).calculs)) rendus.set(`${fichier} : ${nom}`, appels);
      for (const nom of Object.keys(cadres)) {
        const relu = cadreRelu(fichier, texte, nom);
        if (relu) rendus.set(relu.lieu, relu.appels);
      }
    }
    // Le composant de chaque fichier lu, et les cadres d'un module du dépôt : sinon rien n'est éprouvé.
    expect([...rendus.keys()], "la lecture ne trouve plus les rendus").toEqual(expect.arrayContaining([
      "src/ui/App.tsx : App", "src/ui/App.tsx : Atelier", "src/ui/InspecteurDuCanevas.tsx : InspecteurDuCanevas",
    ]));
    expect([...rendus].filter(([lieu, appels]) => appels.length > 0 && !(lieu in RENDUS_HORS_FRONTIERE))
      .map(([lieu, appels]) => `${lieu} : ${appels.join(" ; ")}`),
    "ce rendu calcule hors de toute frontière locale, et ce qui y lève remplace l'écran entier : "
      + "faire passer le calcul dans un composant posé sous la frontière").toEqual([]);
    expect(Object.keys(RENDUS_HORS_FRONTIERE).filter((lieu) => !rendus.get(lieu)?.length),
      "ces rendus ne calculent plus hors frontière : les retirer de la liste").toEqual([]);
  });

  it("LA LECTURE VOIT CE QU'UN RENDU CALCULE, et ce qui rend sous une frontière, sur un texte construit", () => {
    const { nus, gardes, calculs } = lireArbre([
      "export function Panneau({ a }) {",
      "  const g = useGestes();",
      "  return <FrontiereLocale lieu=\"x\" forme=\"vue\"><Vue v={a.find((x) => x)} sur={() => g.f()} />",
      "    <Abrite a={a} /><Expose a={a} /></FrontiereLocale>;",
      "}",
      "function Abrite({ a }) { return <Dedans n={calcul(a)} />; }",
      "export function Expose({ a }) { return <Ailleurs n={new Map(a)} />; }",
      "const DeuxFois = () => <Seul />;",
      "const Nue = () => <><DeuxFois /><FrontiereLocale lieu=\"y\" forme=\"vue\"><DeuxFois /></FrontiereLocale></>;",
    ].join("\n"));
    // Le gestionnaire ne s'exécute pas au rendu ; l'appel d'un composant qui ne rend que sous la
    // frontière y est tenu, et celui d'un composant exporté, qu'un autre fichier peut poser nu, non.
    expect(calculs).toEqual({ Panneau: ["useGestes()", "a.find((x) => x)"], Expose: ["new Map(a)"], DeuxFois: [], Nue: [] });
    expect(gardes).toEqual(["Vue", "Abrite", "Expose", "Dedans", "DeuxFois"]);
    expect(nus).toEqual(["Ailleurs", "Seul", "DeuxFois"]);
  });

  it("CE QUI SE FERME GARDE DE QUOI SE FERMER UNE FOIS TOMBÉ : sa frontière reçoit `fermer`", () => {
    const lues = ARBRES.map(([fichier]) => ({ fichier, ...fermeturesDuJsx(readFileSync(resolve(RACINE, fichier), "utf8")) }));
    expect(lues.flatMap((l) => l.tenues).length, "la lecture ne trouve plus rien qui se ferme").toBeGreaterThan(0);
    expect(lues.flatMap((l) => l.perdues.map((nom) => `${l.fichier} : ${nom}`)),
      "tombé, ce composant ne se fermerait plus : donner `fermer` à sa frontière").toEqual([]);
    // Et la lecture voit le manque quand il y en a un.
    const construit = fermeturesDuJsx([
      "const a = <FrontiereLocale lieu=\"x\" forme=\"vue\" fermer={f}><Tenu onFermer={f} /></FrontiereLocale>;",
      "const b = <FrontiereLocale lieu=\"x\" forme=\"vue\"><div><Perdu onFermer={f}>texte</Perdu></div></FrontiereLocale>;",
      "const c = <HorsFrontiere onFermer={f} />;",
    ].join("\n"));
    expect(construit).toEqual({ tenues: ["Tenu"], perdues: ["Perdu"] });
  });

  it("LA LECTURE VOIT UN COMPOSANT NU QUAND IL Y EN A UN, sur un texte construit", () => {
    const { nus, gardes } = lireArbre([
      "const a = <div title={titre}><Nu valeur={v} />{calque}",
      "<FrontiereLocale lieu=\"x\" forme=\"vue\"><Garde><Dedans /></Garde>{tenu}</FrontiereLocale>",
      "<Generique<T> a={1} /><span>{n > 0 && texte}</span></div>;",
    ].join(""));
    // Ni l'accolade d'un attribut, ni une expression qui n'est pas un élément tenu seul.
    expect(nus).toEqual(["Nu", "{calque}", "Generique"]);
    expect(gardes).toEqual(["Garde", "Dedans", "{tenu}"]);
  });
});

/** Le module des frontières lui-même : `garder` y passe le lieu qu'il a reçu, sans le nommer. */
const LE_MODULE = resolve(RACINE, "src/ui/FrontiereLocale.tsx");

/** Les lieux donnés aux frontières dans un texte : l'attribut d'une `FrontiereLocale`, l'option de `garder`. */
function lieuxDe(texte: string): { lus: string[]; illisibles: number } {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lus: string[] = [];
  let illisibles = 0;
  const noter = (valeur: ts.Node | undefined) => {
    if (valeur && ts.isStringLiteralLike(valeur)) lus.push(valeur.text); else illisibles++;
  };
  const visiter = (n: ts.Node) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText() === "FrontiereLocale") {
      const attribut = n.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === "lieu");
      const valeur = attribut?.initializer;
      noter(valeur && ts.isJsxExpression(valeur) ? valeur.expression : valeur);
    }
    if (ts.isCallExpression(n) && n.expression.getText() === "garder") {
      const options = n.arguments[1];
      const lieu = options && ts.isObjectLiteralExpression(options)
        ? options.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText() === "lieu") : undefined;
      noter(lieu?.initializer);
    }
    ts.forEachChild(n, visiter);
  };
  visiter(source);
  return { lus, illisibles };
}

/** Les sources de `src/` qui importent le module des frontières, hors des tests et du module lui-même. */
function sourcesQuiPosent(dossier: string, vues: [fichier: string, texte: string][] = []) {
  for (const entree of readdirSync(dossier)) {
    const chemin = join(dossier, entree);
    if (statSync(chemin).isDirectory()) { sourcesQuiPosent(chemin, vues); continue; }
    if (!/\.tsx?$/.test(entree) || entree.endsWith(".test.ts") || chemin === LE_MODULE) continue;
    const texte = readFileSync(chemin, "utf8");
    if (/from "[^"]*\/FrontiereLocale"/.test(texte)) vues.push([relative(RACINE, chemin).replace(/\\/g, "/"), texte]);
  }
  return vues;
}

describe("les lieux nommés", () => {
  const SOURCES = sourcesQuiPosent(resolve(RACINE, "src"));

  it("CHAQUE LIEU DONNÉ À UNE FRONTIÈRE EST UNE CLÉ DU DICTIONNAIRE, écrite en toutes lettres", () => {
    expect(SOURCES.map(([f]) => f), "les fichiers des trois autres lectures sont du relevé").toEqual(
      expect.arrayContaining(["src/ui/App.tsx", "src/ui/AtelierNode.tsx", "src/ui/InspecteurDuCanevas.tsx", "src/ui/reactflowTypes.ts"]));
    const releve = SOURCES.map(([fichier, texte]) => ({ fichier, ...lieuxDe(texte) }));
    expect(releve.filter((r) => r.lus.length === 0).map((r) => r.fichier), "ces fichiers importent le module sans poser de frontière").toEqual([]);
    expect(releve.filter((r) => r.illisibles > 0).map((r) => r.fichier),
      "un lieu absent, ou passé par une variable, ne se vérifie pas : l'écrire en toutes lettres").toEqual([]);
    expect(releve.flatMap((r) => r.lus.filter((cle) => !CLES_CONNUES.has(cle)).map((cle) => `${r.fichier} : ${cle}`)),
      "ces lieux ne sont pas des clés de `i18n.tsx` : le repli afficherait la clé à la place de la phrase").toEqual([]);
  });

  it("LA LECTURE VOIT LES DEUX FAÇONS DE NOMMER UN LIEU, et compte celles qu'elle ne sait pas lire", () => {
    const { lus, illisibles } = lieuxDe([
      "const a = <FrontiereLocale lieu=\"a.b\" forme=\"vue\"><X lieu=\"ailleurs\" /></FrontiereLocale>;",
      "const b = garder(X, { lieu: \"c.d\", forme: \"noeud\" });",
      "const c = <FrontiereLocale lieu={variable} forme=\"vue\" />;",
      "const d = <FrontiereLocale forme=\"vue\" />;",
      "const e = <FrontiereLocale lieu={\"e.f\"} forme=\"vue\" />;",
    ].join("\n"));
    expect(lus).toEqual(["a.b", "c.d", "e.f"]);
    expect(illisibles).toBe(2);
  });
});
