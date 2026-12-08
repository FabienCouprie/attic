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
//    est lu est sa FORME, sur l'arbre syntaxique : tout composant posé dans le JSX, et tout élément
//    rendu depuis une variable, a une `FrontiereLocale` au-dessus de lui, sauf les cadres déclarés
//    plus bas avec leur raison.
// 4. LES LIEUX NOMMÉS. Une frontière reçoit la clé de la ligne qui dit ce qui a levé, et `i18n.test.ts`
//    ne lit que les appels à `traduire` : une clé mal écrite ici s'afficherait telle quelle, le jour
//    de l'erreur seulement. Chaque lieu donné à une frontière doit donc être une clé du dictionnaire.
//
// CE QU'IL NE VOIT PAS. Ce qu'un composant gardé pose lui-même plus bas : une fenêtre ouverte par la
// barre d'outils tombe avec la barre. Et ce qu'une frontière de React ne tient pas : gestionnaires,
// promesses, minuteurs.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { act, createElement, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";
import ts from "typescript";

import { CLES_CONNUES } from "../i18n";
import { AretePersonnalisee } from "./AretePersonnalisee";
import { ErreurBoundary } from "./ErreurBoundary";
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
const noeud = (id: string, ficheId: string, y: number) => ({
  id, type: "atelier", position: { x: 0, y }, width: 260, height: 120, data: { ficheId, parametres: {} },
});
const noeuds = () => [
  noeud("n1", "sonde-tranquille", 0), noeud("n2", "sonde-vue-qui-leve", 200), noeud("n3", "sonde-noeud-qui-leve", 400),
  noeud("n4", "sonde-vue-du-bas-qui-leve", 600),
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
    const tenues = dites.filter((a) => String(a[0]).startsWith("[attic] ")).map((a) => `${a[0]} ${(a[1] as Error).message}`);
    expect(tenues).toContain("[attic] L'affichage de ce nœud a levé une erreur. la vue a levé");
    expect(tenues).toContain("[attic] L'affichage de ce nœud a levé une erreur. la vue du bas a levé");
    expect(tenues).toContain("[attic] Ce nœud ne peut pas s'afficher. le rendu du nœud a levé");
  });

  it("LA FRONTIÈRE GLOBALE N'A RIEN VU : l'écran n'est pas remplacé", () => {
    expect(hote.querySelector("h2"), "le titre « Erreur » est celui de la frontière globale").toBeNull();
    expect(hote.querySelector(".react-flow")).not.toBeNull();
  });

  it("LE NŒUD TRANQUILLE EST INTACT, à côté des trois autres", () => {
    const n = noeudDom("n1")!;
    expect(n.querySelector(".attic-node-nom")?.textContent).toBe("Sonde tranquille");
    expect(n.querySelector(".attic-frontiere")).toBeNull();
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
    const tentatives = () => dites.filter((ligne) => ligne === "[attic] Ce câble ne peut pas se dessiner.").length;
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

/** Les composants posés dans le JSX d'un texte, rangés selon qu'ils ont une `FrontiereLocale` au-dessus d'eux. */
function composantsDuJsx(texte: string): { nus: string[]; gardes: string[] } {
  const source = ts.createSourceFile("lu.tsx", texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const nus: string[] = [];
  const gardes: string[] = [];
  const visiter = (n: ts.Node, sousFrontiere: boolean) => {
    const nom = composant(n);
    if (nom && nom !== "FrontiereLocale") (sousFrontiere ? gardes : nus).push(nom);
    ts.forEachChild(n, (enfant) => visiter(enfant, sousFrontiere || nom === "FrontiereLocale"));
  };
  visiter(source, false);
  return { nus, gardes };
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
    InspecteurDuCanevas: "il pose sa frontière à l'intérieur de son panneau, lu ci-dessous",
  }],
  ["src/ui/InspecteurDuCanevas.tsx", {
    PanneauInspecteur: "le cadre tirable de l'inspecteur, qui doit rester quand l'inspecteur lève",
  }],
];

describe("l'arbre des panneaux", () => {
  it.each(ARBRES)("DANS %s, TOUT COMPOSANT POSÉ A UNE FRONTIÈRE AU-DESSUS DE LUI, sauf ses cadres", (fichier, cadres) => {
    const { nus, gardes } = composantsDuJsx(readFileSync(resolve(RACINE, fichier), "utf8"));
    expect(gardes.length, "la lecture ne trouve plus aucun composant gardé").toBeGreaterThan(0);
    expect(nus.filter((nom) => !(nom in cadres)),
      "un panneau sans frontière fait tomber l'application entière quand il lève : l'entourer de `FrontiereLocale`").toEqual([]);
    // Un cadre déclaré qui n'est plus dans le fichier, ou qui a reçu sa frontière, sort de la liste.
    expect(Object.keys(cadres).filter((nom) => !nus.includes(nom)), "ces cadres ne sont plus nus : les retirer").toEqual([]);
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
    const { nus, gardes } = composantsDuJsx([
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
