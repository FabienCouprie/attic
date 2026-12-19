// docs/contrat-pont-type.test.ts — L'interface atteint le pont par son type, jamais par un transtypage.
//
// ═══ POURQUOI CE FICHIER EXISTE (T9-B) ═══
//
// Jusqu'au 2026-12-19, l'interface lisait le pont par `(window as any).api`, en cent dix-sept endroits :
// une fonction mal nommée, un argument déplacé ou un champ lu sous un autre nom ne se voyaient qu'à
// l'exécution. `types/pont-principal.ts` déclare maintenant `window.api`, et `tsc -b` vérifie chaque
// appel. Un seul transtypage suffit à s'en passer, et `tsc` ne peut pas le refuser : c'est ce qu'il
// demande. Ce garde le refuse à sa place.
//
// ═══ CE QU'IL CHERCHE ═══
//
// Une lecture de `api` sur `window`, `globalThis` ou `self` vus sous un autre type que `Window` : sous
// `any`, ou sous une copie à la main du pont (`(globalThis as { api?: { … } }).api`), que rien ne compare à
// la déclaration. `window.api as any` perd le type après coup : c'est la même faute. L'arbre syntaxique est
// lu, et non le texte : un alias, une déstructuration ou `["api"]` sont la même lecture, et `d.api`, une
// dépendance passée en argument, n'en est pas une.
//
// CE QU'IL NE VOIT PAS : une fonction qui reçoit le pont par un paramètre `api: any`.
//
// DEUX VOIES RESTENT, que `tsc` vérifie : `window.api`, et `(globalThis as unknown as Window).api` là où
// `window` peut manquer.
//
// LES COPIES D'AVANT SONT EN DETTE, fichier par fichier, et la dette ne fait que baisser. LES CAS
// (`*.test.ts`) ET LES SPECS SONT HORS DE PORTÉE : ils ne lisent pas le pont, ils en posent un faux.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** Les fichiers qui portent encore une copie à la main du pont, et combien. */
const DETTE = new Map<string, number>([
  ["audio/io.ts", 1],
  ["plugins/esthetique.ts", 1],
  ["plugins/export-sf2.ts", 1],
  ["plugins/fusion-dossier-soundfont.ts", 1],
  ["plugins/lire-soundfont.ts", 1],
  ["plugins/message-modele.ts", 1],
  ["ui/AvisPrincipalOccupe.tsx", 1],
  ["ui/ErreurBoundary.tsx", 1],
  ["ui/configuration.ts", 1],
  ["ui/fenetre.ts", 1],
  ["ui/hooks/useCommandesBarre.ts", 1],
  ["ui/reprise-des-fenetres.ts", 2],
  ["ui/sans-le-graphe.ts", 1],
  ["vues-domaine/vues-code.tsx", 1],
]);

/** Les noms sous lesquels la page et ses workers désignent l'objet global. */
const GLOBAUX = new Set(["window", "globalThis", "self"]);
/** Les types sous lesquels `api` garde celui de la déclaration. Sans transtypage, `tsc` vérifie seul. */
const ADMIS = new Set(["", "Window", "Window & typeof globalThis"]);

/**
 * Le type sous lequel une expression voit l'objet global : celui de son dernier transtypage, une chaîne
 * vide sans transtypage, et `null` quand elle n'en part pas.
 */
function vueDuGlobal(e: ts.Expression, alias: Map<string, string>): string | null {
  if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isSatisfiesExpression(e)) return vueDuGlobal(e.expression, alias);
  if (ts.isAsExpression(e) || ts.isTypeAssertionExpression(e)) {
    return vueDuGlobal(e.expression, alias) === null ? null : e.type.getText().replace(/\s+/g, " ");
  }
  // `globalThis.window`, et `(globalThis as { window?: … }).window` : la même fenêtre, sous la même vue.
  if (ts.isPropertyAccessExpression(e) && e.name.text === "window") return vueDuGlobal(e.expression, alias);
  if (ts.isConditionalExpression(e)) return vueDuGlobal(e.whenTrue, alias) ?? vueDuGlobal(e.whenFalse, alias);
  if (ts.isBinaryExpression(e)) return vueDuGlobal(e.left, alias) ?? vueDuGlobal(e.right, alias);
  if (ts.isIdentifier(e)) return alias.get(e.text) ?? (GLOBAUX.has(e.text) ? "" : null);
  return null;
}

/** Vrai quand la lecture perd son type aussitôt : `window.api as any`, ou `const api: any = window.api`. */
function detypeeApresCoup(lecture: ts.Node): boolean {
  let n = lecture.parent;
  while (ts.isParenthesizedExpression(n) || ts.isNonNullExpression(n)) n = n.parent;
  return ts.isAsExpression(n) || ts.isTypeAssertionExpression(n)
    || (ts.isVariableDeclaration(n) && n.type?.kind === ts.SyntaxKind.AnyKeyword);
}

/** Chaque lecture du pont dans ce texte : sa ligne, et si elle garde le type de la déclaration. */
function lecturesDuPont(texte: string, nom = "x.tsx"): { ligne: number; typee: boolean }[] {
  const source = ts.createSourceFile(nom, texte, ts.ScriptTarget.Latest, true);
  const alias = new Map<string, string>();
  const lues: { ligne: number; typee: boolean }[] = [];
  const noter = (noeud: ts.Node, vue: string | null) => {
    if (vue === null) return;
    const ligne = source.getLineAndCharacterOfPosition(noeud.getStart()).line + 1;
    lues.push({ ligne, typee: ADMIS.has(vue) && !detypeeApresCoup(noeud) });
  };
  const visiter = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && n.initializer) {
      const vue = vueDuGlobal(n.initializer, alias);
      // `const w: any = window` voit la fenêtre sous le type écrit, comme un transtypage.
      const sousQuelType = vue === null ? null : n.type?.getText() ?? vue;
      if (ts.isIdentifier(n.name) && sousQuelType !== null) alias.set(n.name.text, sousQuelType);
      if (ts.isObjectBindingPattern(n.name) && n.name.elements.some((x) => (x.propertyName ?? x.name).getText() === "api")) {
        noter(n, sousQuelType);
      }
    }
    if (ts.isPropertyAccessExpression(n) && n.name.text === "api") noter(n, vueDuGlobal(n.expression, alias));
    if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) && n.argumentExpression.text === "api") {
      noter(n, vueDuGlobal(n.expression, alias));
    }
    ts.forEachChild(n, visiter);
  };
  visiter(source);
  return lues;
}

function sources(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) return sources(chemin);
    return /\.tsx?$/.test(nom) && !/\.(test|d)\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

/** Les lectures de tout `src/`, par fichier relatif à `src/`. */
const PAR_FICHIER = new Map(sources(SRC).flatMap((chemin) => {
  const texte = readFileSync(chemin, "utf8");
  const lues = /\bapi\b/.test(texte) ? lecturesDuPont(texte, chemin) : [];
  return lues.length > 0 ? [[relative(SRC, chemin).split(sep).join("/"), lues] as const] : [];
}));
const nonTypees = (fichier: string) => (PAR_FICHIER.get(fichier) ?? []).filter((l) => !l.typee);

describe("l'interface atteint le pont par son type", () => {
  it.each([
    ["(window as any).api.lire();"],
    ["const r = (window as any)?.api?.lire();"],
    ["(window as any)['api'].lire();"],
    ["(globalThis as any).window.api.lire();"],
    ["const w = window as any;\nw.api.lire();"],
    ["const w: any = window;\nw.api.lire();"],
    ["const { api } = window as any;"],
    ["const { api: pont } = globalThis as unknown as { api: Pont };"],
    ["const api = (globalThis as { api?: { lire?: () => void } }).api;"],
    ["const api = (globalThis as { window?: { api?: Pont } }).window?.api;"],
    ["const api = ((typeof window !== 'undefined' ? window : undefined) as any)?.api;"],
    ["const vue = <p>{(window as any).api.nom}</p>;"],
    ["(window.api as any).lire();"],
    ["const api: any = window.api;"],
  ])("refuse %s", (texte) => {
    expect(lecturesDuPont(texte).filter((l) => !l.typee)).toHaveLength(1);
  });

  it.each([
    ["window.api?.lire();"],
    ["const api = typeof window !== 'undefined' ? window.api : undefined;"],
    ["const api = () => (globalThis as unknown as Window).api;"],
    ["const { api } = window;"],
  ])("admet %s", (texte) => {
    expect(lecturesDuPont(texte)).toEqual([expect.objectContaining({ typee: true })]);
  });

  it.each([
    ["d.api?.cloreLot(1);"],
    ["const { api } = options;"],
    ["// (window as any).api.lire();"],
    ["const s = '(window as any).api';"],
    ["(globalThis as any).__attic_sf2__;"],
  ])("ne prend pas pour une lecture du pont %s", (texte) => {
    expect(lecturesDuPont(texte)).toEqual([]);
  });

  it("AUCUN FICHIER N'AJOUTE UNE LECTURE QUE `tsc` NE VÉRIFIE PAS", () => {
    const fautes = [...PAR_FICHIER.keys()].flatMap((f) => {
      const lues = nonTypees(f);
      return lues.length > (DETTE.get(f) ?? 0) ? lues.map((l) => `src/${f}:${l.ligne}`) : [];
    });
    expect(fautes, "Lisez le pont par `window.api`, ou par `(globalThis as unknown as Window).api` là où `window` "
      + "peut manquer ; une fonction absente de `types/pont-principal.ts` s'y déclare").toEqual([]);
  });

  it("la dette baisse dès qu'un fichier rend une de ses copies", () => {
    const allegees = [...DETTE].filter(([f, n]) => nonTypees(f).length < n)
      .map(([f, n]) => `${f} : ${nonTypees(f).length}, au lieu de ${n}`);
    expect(allegees, "La dette a baissé : reportez-le ici, elle ne remonte plus").toEqual([]);
  });

  it("le garde voit bien les lectures du pont, et ne passe pas au vert en n'examinant plus rien", () => {
    expect([...PAR_FICHIER.values()].flat().filter((l) => l.typee).length).toBeGreaterThan(100);
  });
});
