// plugins/repli-du-defaut.test.ts — Le repli d'un appel est le défaut déclaré du réglage.
//
// CE QUE `paramNombre` FAIT DÉSORMAIS, et c'est la racine d'une famille de défauts. Il rend la
// valeur enregistrée sur le nœud ; à défaut, le `defaut` DÉCLARÉ du réglage ; à défaut encore, le
// littéral de l'appel. Avant, le second maillon consultait `defautEn`, le champ du défaut textuel
// traduit, typé sur une chaîne : aucun des réglages numériques du catalogue n'en déclare un qui soit
// un nombre, de sorte que la condition était toujours fausse et que le littéral décidait seul.
//
// CE QUE CELA COÛTAIT. Un nœud créé reçoit chaque réglage déclaré ; un graphe enregistré AVANT qu'un
// réglage existe ne le porte pas. Le littéral décidait donc du sort de ces nœuds, et il pouvait
// différer du défaut que l'inspecteur affiche : le kit de batterie d'un projet ancien sortait sur un
// preset mélodique, et la largeur de l'oscillateur analogique sur un créneau symétrique.
//
// CE QUE CE CONTRAT GARDE. Le littéral n'est plus qu'une redondance, et une redondance qui dérive
// est trompeuse : elle annonce une valeur que le run n'emploie plus. Ce cas exige donc qu'elle dise
// la même chose que la déclaration.
//
// ET IL N'EXEMPTE QUE LA LECTURE DE MIGRATION DÉCLARÉE. Un appel qui lit un réglage que sa fiche ne
// déclare plus n'a pas de déclaration à comparer : `paramNombre` y retombe sur le littéral, qui est
// alors la valeur de l'ancien réglage, et c'est son seul emploi légitime. La boîte à groove lit
// ainsi « Instrument », qu'elle a remplacé par une case par partie.
//
// UN REPLI QUI N'EST PAS UN LITTÉRAL EST JUGÉ AUSSI, depuis le 2026-12-05, sur la règle de Fabien.
// Ce cas ne lisait les appels que par un motif, sur un nombre écrit. Le masque de zones passait la
// moitié de son ancien « Fondu » en repli de ses deux fondus déclarés, que le moteur ne prend jamais,
// et un projet à « Fondu: 40 » rendait 10 ms au lieu de 20 ; ce partage se fait désormais au
// chargement, par `reglagesScindes`. Sur un réglage déclaré, une constante nommée doit donc valoir le
// défaut déclaré, comme un littéral ; et un repli CALCULÉ est refusé, puisque le run ne le prend
// jamais. Les appels se lisent par l'arbre syntaxique, et la constante se résout par la source seule.
//
// CE QU'IL NE VOIT TOUJOURS PAS : un appel dont le NOM n'est pas une chaîne écrite, un gabarit
// `Gain ${n}` ou le paramètre d'une fonction d'aide, et un appel écrit avant toute fiche, qui n'est
// rattaché à aucune. Relevé le 2026-12-05 : 37 appels de la première sorte, 42 de la seconde.
//
// CE CAS DÉDUISAIT LA MIGRATION D'UNE ABSENCE, jusqu'au 2026-11-11 : tout nom que la fiche ne
// déclarait pas passait pour un ancien réglage, une faute de frappe comprise. La migration est
// désormais un fait déclaré, `anciensReglages` sur la fiche (`plugins/fiche.ts`), et un nom qui n'est
// ni déclaré ni ancien est une faute. Le compilateur la refuse dans les fiches aux noms vérifiés ;
// ce cas la refuse aussi dans celles qui ne le sont pas encore, pour les lectures qu'il voit.
import { describe, expect, it } from "vitest";
import ts from "typescript";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { idSurLaLigne } from "../docs/appels-de-reglage";
import { toutesLesFiches } from "./catalogue-pret";

// ─── LE LECTEUR ────────────────────────────────────────────────────────────────────────────────
//
// POURQUOI L'ARBRE ET NON LE MOTIF. Le motif d'avant ne prenait qu'un nombre écrit sur la ligne de
// l'appel : une constante nommée ou une expression lui échappait, un appel écrit sur plusieurs lignes
// aussi, et il prenait pour des appels deux exemples écrits dans un commentaire. Relevé le
// 2026-12-05 : le motif rendait 1 638 lectures, l'arbre lit 1 680 appels à nom écrit, 1 636 à repli
// littéral et 44 à repli constant.
//
// POURQUOI LA SYNTAXE SEULE. Un programme TypeScript entier coûte dix secondes, et son vérificateur
// ne donne une valeur qu'aux constantes à type littéral : 31 des 44, toutes égales à ce que rend ce
// lecteur ; les 13 autres sont typées `number`. Le lecteur suit la portée lexicale depuis l'appel
// (paramètres, blocs, boucles, masquage), les `const` du fichier, ses imports relatifs et leurs
// réexportations, les propriétés d'objets et les éléments de tableaux littéraux, les quatre
// opérations et `Math`. Une variable, un paramètre, un appel, un import de paquet rendent « calculé ».
//
// IL VIT DANS CE FICHIER, et non dans `docs/` : un module de `src/` qui n'est pas un cas importerait
// `typescript` pour le serveur de développement (`scripts/imports-declares.test.ts`).

type Repli = { forme: "litteral" | "constante"; valeur: number } | { forme: "calcule"; raison: string };
type Liaison = { init: ts.Expression } | { raison: string };

/** Les fichiers, lus une fois chacun ; le lecteur se remplace pour éprouver des sources connues. */
class Sources {
  private readonly cache = new Map<string, ts.SourceFile | null>();
  private readonly lire: (chemin: string) => string | null;
  constructor(lire: (chemin: string) => string | null = (c) => existsSync(c) ? readFileSync(c, "utf-8") : null) {
    this.lire = lire;
  }
  source(chemin: string): ts.SourceFile | null {
    const cle = resolve(chemin);
    if (!this.cache.has(cle)) {
      const texte = this.lire(cle);
      this.cache.set(cle, texte === null ? null : ts.createSourceFile(cle, texte, ts.ScriptTarget.Latest, true));
    }
    return this.cache.get(cle)!;
  }
  module(depuis: string, specificateur: string): ts.SourceFile | null {
    if (!specificateur.startsWith(".")) return null;
    const base = resolve(dirname(depuis), specificateur.replace(/\.js$/, ""));
    for (const c of [base, `${base}.ts`, join(base, "index.ts")]) {
      if (c.endsWith(".ts") && this.source(c)) return this.source(c);
    }
    return null;
  }
}

function lie(nom: ts.BindingName, cible: string): "simple" | "destructure" | null {
  if (ts.isIdentifier(nom)) return nom.text === cible ? "simple" : null;
  return nom.elements.some((e) => !ts.isOmittedExpression(e) && lie(e.name, cible)) ? "destructure" : null;
}

/** La liaison de `nom` parmi les instructions d'un bloc, imports compris. */
function dansLeBloc(instrs: readonly ts.Statement[], nom: string, s: Sources, fichier: string): Liaison | null {
  for (const st of instrs) {
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        const l = lie(d.name, nom);
        if (!l) continue;
        if (l === "destructure") return { raison: `${nom} vient d'une déstructuration` };
        if (!(st.declarationList.flags & ts.NodeFlags.Const) || !d.initializer) return { raison: `${nom} est une variable` };
        return { init: d.initializer };
      }
    } else if ((ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) && st.name?.text === nom) {
      return { raison: `${nom} n'est pas une constante` };
    } else if (ts.isImportDeclaration(st) && st.importClause && ts.isStringLiteral(st.moduleSpecifier)) {
      const { name, namedBindings: nb } = st.importClause;
      if (name?.text === nom || (nb && ts.isNamespaceImport(nb) && nb.name.text === nom)) return { raison: `${nom} est un import entier` };
      const el = nb && ts.isNamedImports(nb) ? nb.elements.find((e) => e.name.text === nom) : undefined;
      if (!el) continue;
      const m = s.module(fichier, st.moduleSpecifier.text);
      return m ? exporte(m, (el.propertyName ?? el.name).text, s) : { raison: `${nom} vient du paquet « ${st.moduleSpecifier.text} »` };
    }
  }
  return null;
}

/** La déclaration qu'un module exporte sous `nom`, réexportations suivies. */
function exporte(m: ts.SourceFile, nom: string, s: Sources, vus = new Set<string>()): Liaison {
  if (vus.has(`${m.fileName}|${nom}`)) return { raison: `cycle d'exports sur ${nom}` };
  vus.add(`${m.fileName}|${nom}`);
  const local = dansLeBloc(m.statements.filter((st) => !ts.isImportDeclaration(st)), nom, s, m.fileName);
  if (local) return local;
  for (const st of m.statements) {
    if (!ts.isExportDeclaration(st) || st.isTypeOnly) continue;
    const spec = st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : null;
    const cible = spec ? s.module(m.fileName, spec) : m;
    if (st.exportClause && ts.isNamedExports(st.exportClause)) {
      const el = st.exportClause.elements.find((e) => e.name.text === nom);
      if (!el) continue;
      const source = (el.propertyName ?? el.name).text;
      if (!cible) return { raison: `${nom} réexporté du paquet « ${spec} »` };
      return spec ? exporte(cible, source, s, vus) : dansLeBloc(m.statements, source, s, m.fileName) ?? { raison: `${source} introuvable` };
    }
    if (!st.exportClause && spec && cible) {
      const l = exporte(cible, nom, s, vus);
      if ("init" in l || !l.raison.endsWith("introuvable")) return l;
    }
  }
  return { raison: `${nom} introuvable` };
}

/** La liaison d'un identifiant là où il est écrit : on remonte la portée jusqu'au fichier. */
function liaison(id: ts.Identifier, s: Sources): Liaison {
  const fichier = id.getSourceFile().fileName;
  for (let n: ts.Node | undefined = id.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n) && n.parameters.some((p) => lie(p.name, id.text))) return { raison: `${id.text} est un paramètre` };
    if ((ts.isForStatement(n) || ts.isForOfStatement(n) || ts.isForInStatement(n)) && n.initializer
      && ts.isVariableDeclarationList(n.initializer) && n.initializer.declarations.some((d) => lie(d.name, id.text))) {
      return { raison: `${id.text} est une variable de boucle` };
    }
    if (ts.isCatchClause(n) && n.variableDeclaration && lie(n.variableDeclaration.name, id.text)) return { raison: `${id.text} est une exception` };
    if (ts.isBlock(n) || ts.isSourceFile(n) || ts.isModuleBlock(n) || ts.isCaseClause(n) || ts.isDefaultClause(n)) {
      const l = dansLeBloc(n.statements, id.text, s, fichier);
      if (l) return l;
    }
  }
  return { raison: `${id.text} est un global` };
}

function deballer(e: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)
    || ts.isNonNullExpression(e) || ts.isTypeAssertionExpression(e)) e = e.expression;
  return e;
}

/** L'expression à laquelle un nom ou un accès se ramène, sans rien calculer encore. */
function suivre(e: ts.Expression, s: Sources, prof: number): { n: ts.Expression } | { raison: string } {
  e = deballer(e);
  if (prof > 40) return { raison: "chaîne trop longue" };
  if (ts.isIdentifier(e)) {
    const l = liaison(e, s);
    return "init" in l ? suivre(l.init, s, prof + 1) : l;
  }
  if (!ts.isPropertyAccessExpression(e) && !ts.isElementAccessExpression(e)) return { n: e };
  let cle: string;
  if (ts.isPropertyAccessExpression(e)) cle = e.name.text;
  else {
    const a = deballer(e.argumentExpression);
    const v = ts.isStringLiteral(a) ? { v: a.text } : valeur(a, s, prof + 1);
    if (!("v" in v)) return { raison: `indice calculé, ${e.getText()}` };
    cle = String(v.v);
  }
  const o = suivre(e.expression, s, prof + 1);
  if ("raison" in o) return o;
  if (ts.isObjectLiteralExpression(o.n)) {
    // LA DERNIÈRE ÉCRITURE D'UNE CLÉ GAGNE : on lit à rebours, et un étalement rencontré avant elle
    // peut la porter. `{ ...modulation, defauts: [0.05, 1] }` se lit donc ; `{ b: 1, ...x }` non.
    for (const p of [...o.n.properties].reverse()) {
      if (ts.isSpreadAssignment(p)) return { raison: `${cle} peut venir d'un étalement` };
      if (!p.name || !(ts.isIdentifier(p.name) || ts.isStringLiteral(p.name) || ts.isNumericLiteral(p.name)) || p.name.text !== cle) continue;
      if (ts.isPropertyAssignment(p)) return suivre(p.initializer, s, prof + 1);
      if (ts.isShorthandPropertyAssignment(p)) return suivre(p.name, s, prof + 1);
      return { raison: `${cle} est une méthode ou un accesseur` };
    }
    return { raison: `${cle} absent de l'objet` };
  }
  if (ts.isArrayLiteralExpression(o.n) && /^\d+$/.test(cle) && !o.n.elements.some(ts.isSpreadElement)) {
    const el = o.n.elements[Number(cle)];
    return el && !ts.isOmittedExpression(el) ? suivre(el, s, prof + 1) : { raison: `élément ${cle} absent` };
  }
  return { raison: `accès dans une valeur calculée, ${e.getText()}` };
}

const OPERATIONS: Partial<Record<ts.SyntaxKind, (a: number, b: number) => number>> = {
  [ts.SyntaxKind.PlusToken]: (a, b) => a + b, [ts.SyntaxKind.MinusToken]: (a, b) => a - b,
  [ts.SyntaxKind.AsteriskToken]: (a, b) => a * b, [ts.SyntaxKind.SlashToken]: (a, b) => a / b,
  [ts.SyntaxKind.PercentToken]: (a, b) => a % b, [ts.SyntaxKind.AsteriskAsteriskToken]: (a, b) => a ** b,
};
const MATH: Record<string, (...a: number[]) => number> = {
  round: Math.round, floor: Math.floor, ceil: Math.ceil, trunc: Math.trunc, abs: Math.abs, min: Math.min,
  max: Math.max, sqrt: Math.sqrt, pow: Math.pow, log: Math.log, log2: Math.log2, log10: Math.log10, exp: Math.exp,
};

function valeur(e: ts.Expression, s: Sources, prof: number): { v: number } | { raison: string } {
  e = deballer(e);
  if (prof > 40) return { raison: "chaîne trop longue" };
  if (ts.isNumericLiteral(e)) return { v: Number(e.text) };
  if (ts.isPrefixUnaryExpression(e) && (e.operator === ts.SyntaxKind.MinusToken || e.operator === ts.SyntaxKind.PlusToken)) {
    const a = valeur(e.operand, s, prof + 1);
    return "v" in a && e.operator === ts.SyntaxKind.MinusToken ? { v: -a.v } : a;
  }
  if (ts.isBinaryExpression(e)) {
    const f = OPERATIONS[e.operatorToken.kind];
    if (!f) return { raison: `opérateur ${e.operatorToken.getText()}` };
    const a = valeur(e.left, s, prof + 1);
    if (!("v" in a)) return a;
    const b = valeur(e.right, s, prof + 1);
    return "v" in b ? { v: f(a.v, b.v) } : b;
  }
  const deMath = (x: ts.Expression) => ts.isPropertyAccessExpression(x) && ts.isIdentifier(x.expression) && x.expression.text === "Math";
  if (deMath(e) && ts.isPropertyAccessExpression(e) && (e.name.text === "PI" || e.name.text === "E")) {
    return { v: e.name.text === "PI" ? Math.PI : Math.E };
  }
  if (ts.isCallExpression(e)) {
    const c = e.expression;
    const f = deMath(c) && ts.isPropertyAccessExpression(c) && Object.hasOwn(MATH, c.name.text) ? MATH[c.name.text] : null;
    if (!f) return { raison: `appel de ${c.getText()}` };
    const args: number[] = [];
    for (const a of e.arguments) {
      const v = valeur(a, s, prof + 1);
      if (!("v" in v)) return v;
      args.push(v.v);
    }
    return { v: f(...args) };
  }
  if (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e)) {
    const n = suivre(e, s, prof + 1);
    return "raison" in n ? n : n.n === e ? { raison: e.getText() } : valeur(n.n, s, prof + 1);
  }
  return { raison: e.getText().replace(/\s+/g, " ").slice(0, 80) };
}

/** Ce qu'est le repli d'un appel : un nombre écrit, une constante que la source fixe, ou un calcul. */
function repliDeLAppel(e: ts.Expression, s: Sources): Repli {
  const d = deballer(e);
  const ecrit = ts.isNumericLiteral(d)
    || (ts.isPrefixUnaryExpression(d) && d.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(d.operand));
  const v = valeur(e, s, 0);
  return "v" in v ? { forme: ecrit ? "litteral" : "constante", valeur: v.v } : { forme: "calcule", raison: v.raison };
}

/** Chaque appel `paramNombre("Nom", repli)` d'un fichier, et ce qu'est son repli. */
function appelsDuFichier(sf: ts.SourceFile, s: Sources): { ligne: number; reglage: string; texte: string; repli: Repli }[] {
  const out: { ligne: number; reglage: string; texte: string; repli: Repli }[] = [];
  const visiter = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && n.arguments.length >= 2) {
      const c = n.expression;
      const [nom, repli] = n.arguments;
      if (((ts.isPropertyAccessExpression(c) && c.name.text === "paramNombre") || (ts.isIdentifier(c) && c.text === "paramNombre"))
        && (ts.isStringLiteral(nom) || ts.isNoSubstitutionTemplateLiteral(nom))) {
        out.push({
          ligne: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line, reglage: nom.text,
          texte: repli.getText(sf).replace(/\s+/g, " "), repli: repliDeLAppel(repli, s),
        });
      }
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return out;
}

/**
 * Chaque appel des greffons, rattaché à la fiche de l'`id` connu le plus proche au-dessus, comme
 * `appelsDeReglage` le fait (`docs/appels-de-reglage.ts`). `connues` écarte l'`id` d'un algorithme
 * ou d'une option, écrit dans un exécuteur, qui prendrait sinon les lectures qui suivent.
 */
function appelsDeParamNombre(connues: ReadonlySet<string>) {
  const racine = join(process.cwd(), "src", "plugins");
  const s = new Sources();
  const out: { fichier: string; ligne: number; fiche: string; reglage: string; texte: string; repli: Repli }[] = [];
  for (const fichier of readdirSync(racine)) {
    if (!fichier.endsWith(".ts") || fichier.includes(".test.")) continue;
    const sf = s.source(join(racine, fichier))!;
    const ficheDeLigne: string[] = [];
    let fiche = "";
    for (const ligne of sf.text.split(/\r?\n/)) {
      const id = idSurLaLigne(ligne);
      if (id && connues.has(id)) fiche = id;
      ficheDeLigne.push(fiche);
    }
    for (const a of appelsDuFichier(sf, s)) out.push({ ...a, fichier, ligne: a.ligne + 1, fiche: ficheDeLigne[a.ligne] });
  }
  return out;
}

describe("le repli d'un réglage absent du nœud", () => {
  it("TOUT RÉGLAGE NUMÉRIQUE DÉCLARE UN DÉFAUT NUMÉRIQUE, sans quoi le repli n'existe pas", () => {
    // C'est la condition du maillon : sans `defaut` numérique sur la déclaration, `paramNombre`
    // retombe sur le littéral et l'on est revenu au point de départ.
    const sans: string[] = [];
    for (const f of toutesLesFiches as any[]) {
      for (const p of f.parametres ?? []) {
        if (p.type === "choix" || p.type === "texte" || p.type === "booleen") continue;
        if (typeof p.plage === "undefined") continue;
        if (typeof p.defaut !== "number") sans.push(`${f.id} · ${p.nom}`);
      }
    }
    expect(sans, sans.length === 0 ? "" :
      `${sans.length} réglage(s) à curseur sans défaut numérique :\n  ${sans.join("\n  ")}`)
      .toEqual([]);
  });

  it("LE REPLI D'UN APPEL DIT LA MÊME CHOSE QUE LA DÉCLARATION, et n'est jamais calculé", () => {
    /** Le défaut déclaré de chaque réglage, par fiche ; les réglages déclarés ; les anciens. */
    const defauts = new Map<string, number>();
    const declares = new Set<string>(), anciens = new Set<string>(), connues = new Set<string>();
    for (const f of toutesLesFiches as any[]) {
      connues.add(f.id);
      for (const p of f.parametres ?? []) {
        declares.add(`${f.id}|${p.nom}`);
        if (typeof p.defaut === "number") defauts.set(`${f.id}|${p.nom}`, p.defaut);
      }
      for (const nom of f.anciensReglages ?? []) anciens.add(`${f.id}|${nom}`);
    }

    const ecarts: string[] = [];
    const calcules: string[] = [];
    const nonDeclares: string[] = [];
    let examines = 0, constantes = 0, migrations = 0;
    for (const a of appelsDeParamNombre(connues)) {
      const cle = `${a.fiche}|${a.reglage}`;
      const ou = `${a.fichier}:${a.ligne} · ${a.fiche} · « ${a.reglage} »`;
      // Une fonction d'aide écrite avant toute fiche n'est rattachée à aucune : la pièce 3 du plan.
      if (!a.fiche) continue;
      if (!declares.has(cle)) {
        // Ni déclaré ni ancien : une faute, que le littéral cachait en servant de repli.
        if (anciens.has(cle)) migrations++;
        else nonDeclares.push(ou);
        continue;
      }
      const declare = defauts.get(cle);
      if (typeof declare !== "number") continue;
      examines++;
      if (a.repli.forme === "calcule") {
        calcules.push(`${ou} : \`${a.texte}\`, ${a.repli.raison}`);
        continue;
      }
      if (a.repli.forme === "constante") constantes++;
      if (a.repli.valeur === declare) continue;
      ecarts.push(`${ou} : appel ${a.repli.forme === "constante" ? `\`${a.texte}\` = ` : ""}${a.repli.valeur},`
        + ` déclaré ${declare}`);
    }

    // Le contrôle n'a de sens que s'il voit les appels : plus de mille en novembre 2026.
    expect(examines, "aucun appel de `paramNombre` rattaché à une déclaration")
      .toBeGreaterThan(500);
    // Et les constantes nommées, que le motif d'avant ne voyait pas : 38 le 2026-12-05.
    expect(constantes, "le cas doit voir les replis écrits en constante nommée").toBeGreaterThan(30);
    expect(ecarts, ecarts.length === 0 ? "" :
      `${ecarts.length} repli(s) diffèrent du défaut déclaré :\n  ${ecarts.join("\n  ")}`)
      .toEqual([]);
    expect(calcules, [
      "Ces replis sont calculés au run, sur un réglage que la fiche déclare : le moteur rend le défaut",
      "déclaré et ne les prend jamais. Écrivez le défaut déclaré. Si le repli héritait d'un ancien",
      "réglage, le partage se déclare sur la fiche et se fait au chargement (`reglagesScindes`).",
    ].join("\n")).toEqual([]);
    // « Instrument » de la boîte à groove, le 2026-11-11. « Fondu » du masque de zones en est sorti le
    // 2026-12-05 : l'exécuteur ne le lit plus, le chargement le partage (`reglagesScindes`).
    expect(migrations, "le cas doit voir les lectures de migration déclarées").toBeGreaterThanOrEqual(1);
    expect(nonDeclares, [
      "Ces appels lisent un réglage que leur fiche ne déclare pas. Une faute de frappe : corrigez le nom.",
      "Un réglage remplacé que l'exécuteur lit encore : nommez-le dans `anciensReglages` sur la fiche.",
    ].join("\n")).toEqual([]);
  });

  it("LE LECTEUR RÉSOUT CE QUE LA SOURCE FIXE, ET DIT CALCULÉ LE RESTE", () => {
    // Le cas précédent ne vaut que ce que vaut cette lecture : une constante mal résolue y passerait
    // pour égale au défaut, ou pour calculée. Chaque appel est un piège de la portée ou des modules,
    // et sa réponse est écrite à la main.
    const racine = resolve("/faux-depot");
    const fichiers = new Map<string, string>([
      [resolve(racine, "constantes.ts"), [
        "export const A = 3;",
        "export const OBJ = { b: 7, c: [1, 2, 9] } as const;",
        "const CACHE = 11;",
        "export { CACHE as RENOMME };",
        "export let MUTABLE = 4;",
      ].join("\n")],
      [resolve(racine, "relais.ts"), "export * from \"./constantes\";\nexport { A as A2 } from \"./constantes\";\n"],
      [resolve(racine, "greffon.ts"), [
        "import { A, OBJ, RENOMME, MUTABLE } from \"./constantes\";",
        "import { A2 } from \"./relais\";",
        "import { PAQUET } from \"paquet\";",
        "const LOCAL = 5;",
        "const DERIVE = LOCAL * 2 + A;",
        "export const fiche = { id: \"temoin\", executer(ctx: any, PARAM: number) {",
        "  ctx.paramNombre(\"litteral\", -2);",
        "  ctx.paramNombre(\"importee\", A);",
        "  ctx.paramNombre(\"propriete\", OBJ.b);",
        "  ctx.paramNombre(\"element\", OBJ.c[2]);",
        "  ctx.paramNombre(\"renommee\", RENOMME);",
        "  ctx.paramNombre(\"relayee\", A2);",
        "  ctx.paramNombre(\"derivee\", DERIVE);",
        "  ctx.paramNombre(\"math\", Math.max(0, -A) + 1);",
        "  { const LOCAL = 99; ctx.paramNombre(\"masquee\", LOCAL); }",
        "  ctx.paramNombre(\"demasquee\", LOCAL);",
        "  ctx.paramNombre(\"avant\", ETALE_AVANT.b);",
        "  ctx.paramNombre(\"variable\", MUTABLE);",
        "  ctx.paramNombre(\"paquet\", PAQUET);",
        "  ctx.paramNombre(\"parametre\", PARAM);",
        "  const h = ctx.paramNombre(\"Fondu\", 20) / 2;",
        "  ctx.paramNombre(\"herite\", h);",
        "  for (const k of [1]) ctx.paramNombre(\"boucle\", k);",
        "  ctx.paramNombre(\"apres\", ETALE_APRES.b);",
        "  ctx.paramNombre(",
        "    \"plusieurs lignes\",",
        "    -A,",
        "  );",
        "} };",
        "const ETALE_AVANT = { ...OBJ, b: 2 };",
        "const ETALE_APRES = { b: 1, ...OBJ };",
      ].join("\n")],
    ]);
    const s = new Sources((c) => fichiers.get(resolve(c)) ?? null);
    const lus = Object.fromEntries(appelsDuFichier(s.source(resolve(racine, "greffon.ts"))!, s)
      .map((a) => [a.reglage, a.repli.forme === "calcule" ? "calculé" : `${a.repli.forme} ${a.repli.valeur}`]));
    expect(lus).toEqual({
      litteral: "litteral -2", importee: "constante 3", propriete: "constante 7", element: "constante 9",
      renommee: "constante 11", relayee: "constante 3", derivee: "constante 13", math: "constante 1",
      masquee: "constante 99", demasquee: "constante 5", avant: "constante 2", "plusieurs lignes": "constante -3",
      variable: "calculé", paquet: "calculé", parametre: "calculé", Fondu: "litteral 20", herite: "calculé",
      boucle: "calculé", apres: "calculé",
    });
  });
});
