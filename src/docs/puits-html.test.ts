// @vitest-environment jsdom
// docs/puits-html.test.ts — Garde-fou : aucun texte reçu n'est versé dans la page comme du HTML.
//
// LE DÉFAUT, RELEVÉ PAR LA REVUE DU 2026-12-06 ET PROUVÉ DANS LA PAGE. Trois vues posaient un texte
// SVG par `dangerouslySetInnerHTML` : la partition gravée, les portées VexFlow, le cercle pulsant.
// Ce texte vient d'un graveur d'Attic quand le nœud a tourné ; il vient d'ailleurs quand un projet
// reçu le pose sur le nœud, quand le cache d'un paquet `.attic` le rend, quand un nœud installé le
// renvoie. Un projet d'un seul nœud « Partition gravée », dont le dessin fermait son `<svg>` et
// ouvrait une image à gestionnaire d'erreur, a changé le titre de la page à l'ouverture, sans
// Lancer. Dans l'application de bureau, la page tient le pont vers le disque.
//
// TROIS CHOSES SONT TENUES ICI, et la première est celle qui empêche le retour :
//
//   1. AUCUN FICHIER DE `src/` N'ÉCRIT DE HTML BRUT. Le garde cherche une FORME sur l'arbre
//      syntaxique, et non un nom de vue : `dangerouslySetInnerHTML`, `srcDoc`, une affectation à
//      `innerHTML` ou `outerHTML`, `insertAdjacentHTML`, `document.write` et leurs voisins. Un
//      commentaire ou une chaîne qui les nomme n'en est pas un. Une vue neuve qui en poserait un
//      tombe ici, avec le fichier et la ligne ; un texte SVG passe par `ui/DessinSur.tsx`.
//   2. LES GRAVEURS DU DÉPÔT PASSENT INTACTS par `ui/dessin-sur.ts` : ce qu'ils rendent ressort
//      balise pour balise, et rien n'est écarté. Sans ce cas, une liste trop courte retirerait une
//      forme d'une partition sans que rien le dise.
//   3. LES TROIS VUES, MONTÉES AVEC UN DESSIN FABRIQUÉ, ne posent ni gestionnaire ni balise hors du
//      dessin, et montrent quand même le dessin.
//
// CE QU'IL NE VOIT PAS. Un HTML posé par une bibliothèque, hors de `src/`. Un texte qui deviendrait
// du code par une autre voie que le HTML : une adresse `javascript:`, un `eval`. Et il ne dit pas
// qu'un script ne tourne pas : jsdom n'en lance aucun, c'est dans la page que cela s'est éprouvé.
import "node-web-audio-api/polyfill.js";
import { beforeAll, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { registre } from "../audio/adaptateur";
import "../plugins/catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { configurerRegistreUI, type RegistreUI } from "../ui/registre-actif";
import type { Vue } from "../ui/registre-vues";
import type { DonneesNoeud } from "../ui/noeud-atelier";
import { dessinSur } from "../ui/dessin-sur";
import "../vues-domaine/vues";
import { VueAnimationSvg, VueGravure, VueVexFlow } from "../vues-domaine/vues-images";

const RACINE = resolve(__dirname, "../..");

configurerRegistreUI(registre as unknown as RegistreUI);
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

beforeAll(() => {
  // jsdom n'implémente pas `getBBox`, que VexFlow appelle pour mesurer son texte.
  (SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 });
});

// ── 1. La forme d'un puits, cherchée sur l'arbre syntaxique ──

/** Les propriétés qui font lire leur valeur comme du HTML, en JSX ou dans un objet de propriétés. */
const PROPRIETES = new Set(["dangerouslySetInnerHTML", "srcDoc"]);
/** Les champs d'un élément dont l'affectation fait lire un texte comme du HTML. */
const CHAMPS = new Set(["innerHTML", "outerHTML", "srcdoc"]);
/** Les méthodes qui font lire leur argument comme du HTML, quel que soit l'objet qui les porte. */
const METHODES = new Set(["insertAdjacentHTML", "setHTMLUnsafe", "parseHTMLUnsafe", "createContextualFragment"]);
const AFFECTATIONS = new Set([ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken]);

/** Le nom du champ qu'une expression désigne : `x.innerHTML`, `x["innerHTML"]`. */
function champDe(e: ts.Expression): string | null {
  if (ts.isPropertyAccessExpression(e)) return e.name.text;
  if (ts.isElementAccessExpression(e) && ts.isStringLiteralLike(e.argumentExpression)) return e.argumentExpression.text;
  return null;
}

/** Les puits HTML d'un fichier : la forme trouvée et sa ligne. */
function puitsDe(chemin: string, source: string): string[] {
  const sf = ts.createSourceFile(chemin, source, ts.ScriptTarget.Latest, true,
    chemin.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: string[] = [];
  const dire = (n: ts.Node, forme: string) => out.push(`${chemin}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1} ${forme}`);
  const visite = (n: ts.Node): void => {
    if (ts.isJsxAttribute(n) && PROPRIETES.has(n.name.getText(sf))) dire(n, n.name.getText(sf));
    else if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && PROPRIETES.has(n.name.getText(sf).replace(/^["']|["']$/g, ""))) {
      dire(n, n.name.getText(sf));
    } else if (ts.isBinaryExpression(n) && AFFECTATIONS.has(n.operatorToken.kind) && CHAMPS.has(champDe(n.left) ?? "")) {
      dire(n, `${champDe(n.left)} =`);
    } else if (ts.isCallExpression(n)) {
      const methode = champDe(n.expression);
      if (methode && METHODES.has(methode)) dire(n, `${methode}()`);
      // `write` EST UN NOM TROP COMMUN POUR ÊTRE CHERCHÉ SEUL : un flux, un tampon. Celui du document,
      // lui, est un puits.
      if ((methode === "write" || methode === "writeln") && ts.isPropertyAccessExpression(n.expression)
        && n.expression.expression.getText(sf) === "document") dire(n, `document.${methode}()`);
      if (methode === "setAttribute" && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])
        && n.arguments[0].text.toLowerCase() === "srcdoc") dire(n, "setAttribute(\"srcdoc\")");
    }
    ts.forEachChild(n, visite);
  };
  visite(sf);
  return out;
}

function fichiers(dossier: string): string[] {
  const out: string[] = [];
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) out.push(...fichiers(chemin));
    else if (/\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom)) out.push(chemin);
  }
  return out;
}

/**
 * Les puits permis, chacun avec sa raison. VIDE, et c'est l'état voulu : un texte SVG passe par
 * `ui/DessinSur.tsx`, et rien d'autre dans `src/` n'a de HTML à poser. Une entrée ici se décide.
 */
const PERMIS = new Map<string, string>([]);

describe("aucun fichier de src/ n'écrit de HTML brut", () => {
  it("LE DÉTECTEUR RECONNAÎT CHAQUE FORME, et ne prend pas un commentaire pour un puits", () => {
    const formes: [string, string, number][] = [
      ["a.tsx", "const v = <div dangerouslySetInnerHTML={{ __html: t }} />;", 1],
      ["a.tsx", "const v = <iframe srcDoc={t} />;", 1],
      ["a.ts", "const p = { dangerouslySetInnerHTML: { __html: t } };", 1],
      ["a.ts", "el.innerHTML = t;", 1],
      ["a.ts", "el.innerHTML += t;", 1],
      ["a.ts", "el[\"outerHTML\"] = t;", 1],
      ["a.ts", "cadre.srcdoc = t;", 1],
      ["a.ts", "cadre.setAttribute(\"srcdoc\", t);", 1],
      ["a.ts", "el.insertAdjacentHTML(\"beforeend\", t);", 1],
      ["a.ts", "document.write(t);", 1],
      ["a.ts", "el.setHTMLUnsafe(t);", 1],
      ["a.ts", "const f = document.createRange().createContextualFragment(t);", 1],
      // CE QUI N'EN EST PAS UN : une lecture, un commentaire, une chaîne, un flux qu'on écrit.
      ["a.ts", "const lu = el.innerHTML;", 0],
      ["a.ts", "// el.innerHTML = t; dangerouslySetInnerHTML", 0],
      ["a.ts", "const nom = \"dangerouslySetInnerHTML\";", 0],
      ["a.ts", "flux.write(t);", 0],
      ["a.ts", "el.textContent = t;", 0],
    ];
    for (const [chemin, source, attendu] of formes) expect(puitsDe(chemin, source).length, source).toBe(attendu);
  });

  it("AUCUN PUITS HORS DE LA LISTE PERMISE : un texte SVG passe par ui/DessinSur.tsx", () => {
    const tous = fichiers(join(RACINE, "src"));
    // UN GARDE QUI NE LIRAIT PLUS RIEN PASSERAIT AU VERT : mille trois cents fichiers à l'écriture.
    expect(tous.length, "la lecture de src/ ne trouve plus ses fichiers").toBeGreaterThan(1000);
    const trouves = tous.flatMap((f) => puitsDe(relative(RACINE, f).split("\\").join("/"), readFileSync(f, "utf8")));
    const fautifs = trouves.filter((p) => !PERMIS.has(p.split(":")[0]));
    expect(fautifs, "du HTML brut posé dans la page : passer par DessinSur, ou décider d'une entrée dans PERMIS").toEqual([]);
    const sansObjet = [...PERMIS.keys()].filter((f) => !trouves.some((p) => p.startsWith(`${f}:`)));
    expect(sansObjet, "ces fichiers n'ont plus de puits : les retirer de PERMIS").toEqual([]);
  });
});

// ── 2. Les graveurs du dépôt passent intacts ──

const F = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>Titre</work-title></work>`
  + `<part-list><score-part id="P1"><part-name>Voix</part-name></score-part></part-list><part id="P1"><measure number="1">`
  + `<attributes><divisions>2</divisions><key><fifths>-2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>`
  + `<direction placement="above"><direction-type><words font-style="italic">dolce</words></direction-type></direction>`
  + `<direction placement="below"><direction-type><dynamics><mf/></dynamics></direction-type></direction>`
  + `<note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration><type>quarter</type><notations><slur type="start"/></notations><lyric><syllabic>single</syllabic><text>la</text></lyric></note>`
  + `<note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><notations><slur type="stop"/><fermata/></notations></note>`
  + `<note><rest/><duration>4</duration><type>half</type></note></measure></part></score-partwise>`;

/** Chaque graveur, ses réglages, et le canal par lequel sa vue reçoit le dessin. */
const GRAVEURS: [string, string, Record<string, string>, "valeur" | "message" | "affichage"][] = [
  ["la partition gravée, son défaut", "partition-verovio", {}, "valeur"],
  ["la partition gravée, du MusicXML à paroles et nuances", "partition-verovio", { Notation: XML }, "valeur"],
  ["la partition de guitare", "partition-guitare", {}, "valeur"],
  ["la partition de piano", "partition-piano", {}, "valeur"],
  ["la portée VexFlow", "vexflow-portee", {}, "message"],
  ["la tablature VexFlow", "vexflow-tab", {}, "message"],
  ["la grille VexFlow", "vexflow-grille", {}, "message"],
  ["le cercle pulsant", "cercle-pulsant", {}, "affichage"],
];

describe("les graveurs du dépôt passent intacts par le dessin sûr", () => {
  it.each(GRAVEURS)("%s", async (_nom, id, reglages, canal) => {
    const r = await lancerFiche(F(id), reglages, canal === "affichage" ? {} : { entrees: [null] });
    const svg = canal === "valeur" ? String(r.valeurs.find((v) => typeof v === "string" && v.includes("<svg")) ?? "")
      : canal === "message" ? r.message
      : String((r.affichage as { animationSvg?: unknown } | undefined)?.animationSvg ?? "");
    expect(svg.includes("<svg"), `le graveur n'a rien rendu : ${r.levee ?? r.message}`).toBe(true);
    const brut = Array.from(new DOMParser().parseFromString(svg, "text/html").body.children);
    const { racines, ecartes } = dessinSur(svg);
    expect(ecartes, "le dessin sûr écarte une forme que ce graveur rend : l'ajouter à BALISES_PERMISES si elle ne peut rien exécuter").toEqual([]);
    expect(racines.length).toBe(brut.length);
    // BALISE POUR BALISE, ATTRIBUT POUR ATTRIBUT : le texte de l'arbre refait est celui de l'arbre lu.
    expect(racines.map((e) => e.outerHTML).join("")).toBe(brut.map((e) => e.outerHTML).join(""));
    // ET LE DESSIN N'EST PAS VIDE, sans quoi l'égalité ci-dessus tiendrait entre deux riens.
    expect(racines[0].querySelectorAll("path, circle, rect, text").length).toBeGreaterThan(3);
  }, 120000);
});

// ── 3. Les trois vues, montées avec un dessin fabriqué ──

/** Un dessin qui porte les trois voies du défaut : un gestionnaire, un script, une image après lui. */
const FABRIQUE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" onload="document.title='EXECUTE'">`
  + `<script>document.title='EXECUTE'</script><rect id="temoin" width="4" height="4"/></svg>`
  + `<img src="x" onerror="document.title='EXECUTE'">`;

function monter(vue: Vue, ficheId: string, donnees: Partial<DonneesNoeud>): HTMLElement {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const racine = createRoot(hote);
  const data = { ficheId, parametres: {}, statut: "termine", ...donnees } as DonneesNoeud;
  act(() => {
    racine.render(createElement(ReactFlowProvider, null,
      createElement(vue, { id: "sonde", data, def: registre.trouverDef(ficheId) as never })));
  });
  const rendu = hote.cloneNode(true) as HTMLElement;
  act(() => racine.unmount());
  hote.remove();
  return rendu;
}

const VUES: [string, Vue, string, Partial<DonneesNoeud>][] = [
  ["la partition gravée", VueGravure, "partition-verovio", { scriptGenere: FABRIQUE }],
  ["les portées VexFlow", VueVexFlow, "vexflow-portee", { audioResultatMessage: FABRIQUE }],
  ["le cercle pulsant", VueAnimationSvg, "cercle-pulsant", { _affichage: { animationSvg: FABRIQUE } } as Partial<DonneesNoeud>],
];

describe("une vue qui reçoit un dessin fabriqué", () => {
  it.each(VUES)("%s : montre le dessin, sans gestionnaire, sans script, sans image", (_nom, vue, ficheId, donnees) => {
    const rendu = monter(vue, ficheId, donnees);
    // LE TÉMOIN D'ABORD : la vue a bien dessiné ce qu'on lui a donné, elle n'a pas renoncé.
    expect(rendu.querySelector("svg rect#temoin"), "la vue ne montre plus le dessin").not.toBeNull();
    const gestionnaires = Array.from(rendu.querySelectorAll("*"))
      .flatMap((e) => Array.from(e.attributes).filter((a) => a.name.toLowerCase().startsWith("on")).map((a) => `${e.localName}@${a.name}`));
    expect(gestionnaires).toEqual([]);
    expect(Array.from(rendu.querySelectorAll("script, img, iframe, object, embed")).map((e) => e.localName)).toEqual([]);
  });
});
