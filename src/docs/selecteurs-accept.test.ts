// docs/selecteurs-accept.test.ts — Garde-fou : un sélecteur `accept` d'une spec désigne encore une
// entrée de fichier que l'application pose.
//
// POURQUOI CE GARDE EXISTE. La PR 370 a ouvert l'import aux paquets `.attic` : l'entrée de la barre
// d'outils est passée de `accept=".json"` à `accept=".json,.attic"`. Quatre specs la cherchaient par
// `[accept=".json"]`, qui exige l'égalité, et `setInputFiles` attendait une entrée qui n'existait
// plus jusqu'au délai du cas : 300 s, relevé le 2026-11-17, sans que rien nomme la cause. Le
// sélecteur est corrigé depuis la PR 385, et le délai de 15 s posé le 2026-12-06 fait tomber plus
// vite un sélecteur périmé, mais toujours au bout d'une épreuve de bout en bout, que la CI ne lance
// pas toutes. Ce garde le fait tomber à la passe de vitest, en nommant la spec et la ligne.
//
// IL CHERCHE UNE FORME, ET NON UN NOM. D'un côté, chaque sélecteur d'attribut sur `accept`, avec
// son opérateur, dans les chaînes des fichiers de `tests-e2e/` ; de l'autre, chaque valeur
// d'`accept` que `src/` pose en dur, lue sur l'arbre syntaxique : un attribut JSX `accept="…"`,
// une affectation `x.accept = "…"` ou un `setAttribute("accept", "…")`. Un commentaire n'est ni
// l'un ni l'autre, des deux côtés. Et les `*.test.ts(x)` de `src/` sont hors du relevé, ce garde
// compris : une entrée qu'un test fabrique n'est pas une entrée de l'application.
//
// LA RÈGLE EST CELLE DE CHROMIUM, MESURÉE LE 2026-12-06 sur le navigateur de Playwright : la casse
// d'`accept` ne compte pas (`[accept=".JSON,.ATTIC"]` trouve `.json,.attic`, quand le même essai sur
// un `data-x` ne trouve rien) ; `~=` découpe aux espaces et non aux virgules ; le drapeau `s` n'est
// pas reconnu, et le sélecteur qui le porte est refusé ici comme il l'est là-bas.
//
// CE QU'IL NE VOIT PAS. Une valeur calculée, comme les extensions d'une collection dans
// `vues-collections.tsx`, ne se lit pas d'ici et n'est l'offre d'aucun sélecteur. Il ne juge que
// l'attribut : le reste du sélecteur (`.inspecteur`, le nœud visé, `type=file`) n'est pas vérifié.
// Un sélecteur coupé par une substitution, `[accept="${x}"]`, ne se lit pas non plus : il est
// refusé, plutôt que compté pour bon.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";

const RACINE = resolve(__dirname, "../..");

/** Un sélecteur sur `accept` : présence seule, ou opérateur, valeur entre guillemets ou nue, drapeau `i`. */
const SELECTEUR = /\[\s*accept\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]"']+))\s*([iI])?\s*)?\]/gy;
/** Tout début de sélecteur sur `accept`, lisible ou non. */
const DEBUT = /\[\s*accept\b/g;

interface Demande { ou: string; texte: string; operateur?: string; valeur: string }
interface Offre { ou: string; valeur: string }

/** Ce que Chromium répond à `[accept<operateur>"<attendu>"]` devant `accept="<valeur>"`. */
function designe(operateur: string | undefined, attendu: string, valeur: string): boolean {
  if (operateur === undefined) return true;
  // La casse ne compte pas pour `accept`, avec ou sans le drapeau `i` : la règle du HTML.
  const v = valeur.toLowerCase(), a = attendu.toLowerCase();
  switch (operateur) {
    case "=": return v === a;
    case "~=": return a !== "" && !/\s/.test(a) && v.split(/\s+/).includes(a);
    case "|=": return v === a || v.startsWith(`${a}-`);
    case "^=": return a !== "" && v.startsWith(a);
    case "$=": return a !== "" && v.endsWith(a);
    case "*=": return a !== "" && v.includes(a);
    default: return false;
  }
}

const arbre = (chemin: string, source: string) => ts.createSourceFile(chemin, source, ts.ScriptTarget.Latest, true,
  chemin.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

const ligne = (sf: ts.SourceFile, n: ts.Node) => `${sf.fileName}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`;

/** Le texte d'une expression qui ne peut valoir qu'une seule chaîne. */
const chaine = (e: ts.Node | undefined): string | null =>
  e && (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) ? e.text : null;

/** Les valeurs d'`accept` qu'un fichier de `src/` pose en dur, et seulement celles-là. */
function offresDe(chemin: string, source: string): Offre[] {
  const sf = arbre(chemin, source), out: Offre[] = [];
  const visite = (n: ts.Node): void => {
    let valeur: string | null = null;
    if (ts.isJsxAttribute(n) && n.name.getText(sf) === "accept" && n.initializer) {
      valeur = ts.isJsxExpression(n.initializer) ? chaine(n.initializer.expression) : chaine(n.initializer);
    } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken
      && ts.isPropertyAccessExpression(n.left) && n.left.name.text === "accept") {
      valeur = chaine(n.right);
    } else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)
      && n.expression.name.text === "setAttribute" && chaine(n.arguments[0]) === "accept") {
      valeur = chaine(n.arguments[1]);
    }
    if (valeur !== null) out.push({ ou: ligne(sf, n), valeur });
    ts.forEachChild(n, visite);
  };
  visite(sf);
  return out;
}

/** Les sélecteurs sur `accept` que portent les chaînes d'un fichier de spec, et ceux qui ne se lisent pas. */
function demandesDe(chemin: string, source: string): { demandes: Demande[]; illisibles: string[] } {
  const sf = arbre(chemin, source), demandes: Demande[] = [], illisibles: string[] = [];
  const visite = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)
      || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      for (const debut of n.text.matchAll(DEBUT)) {
        SELECTEUR.lastIndex = debut.index;
        const m = SELECTEUR.exec(n.text);
        if (!m) { illisibles.push(`${ligne(sf, n)} ${n.text.slice(debut.index, debut.index + 40)}`); continue; }
        demandes.push({ ou: ligne(sf, n), texte: m[0], operateur: m[1], valeur: m[2] ?? m[3] ?? m[4] ?? "" });
      }
    }
    ts.forEachChild(n, visite);
  };
  visite(sf);
  return { demandes, illisibles };
}

function fichiers(dossier: string, garder: (nom: string) => boolean): string[] {
  const out: string[] = [];
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (nom === "node_modules") continue;
    if (statSync(chemin).isDirectory()) out.push(...fichiers(chemin, garder));
    else if (garder(nom)) out.push(chemin);
  }
  return out;
}

const relatif = (f: string) => relative(RACINE, f).split("\\").join("/");

describe("les sélecteurs `accept` des specs", () => {
  it("LA RÈGLE DE CHAQUE OPÉRATEUR, sur des réponses connues", () => {
    const cas: [string | undefined, string, string, boolean][] = [
      // Le défaut de la PR 370 : l'égalité ne survit pas à une extension ajoutée, la contenance oui.
      ["=", ".json", ".json,.attic", false],
      ["*=", ".json", ".json,.attic", true],
      ["=", ".json,.attic", ".json,.attic", true],
      // Mesuré dans Chromium : la casse ne compte pas pour `accept`.
      ["=", ".JSON,.ATTIC", ".json,.attic", true],
      ["*=", ".JSON", ".json,.attic", true],
      ["*=", ".wav", ".mp3,.ogg", false],
      ["*=", "", ".json", false],
      ["^=", ".json", ".json,.attic", true],
      ["^=", ".attic", ".json,.attic", false],
      ["$=", ".attic", ".json,.attic", true],
      ["$=", ".json", ".json,.attic", false],
      // Mesuré dans Chromium : `~=` découpe aux espaces, non aux virgules.
      ["~=", ".json", ".json,.attic", false],
      ["~=", "audio/*", "audio/* .wav", true],
      ["|=", "audio", "audio-x", true],
      ["|=", "audio", "audio/*", false],
      [undefined, "", ".sf2", true],
    ];
    for (const [op, attendu, valeur, reponse] of cas) {
      expect(designe(op, attendu, valeur), `[accept${op ?? ""}"${attendu}"] devant "${valeur}"`).toBe(reponse);
    }
  });

  it("RELÈVE CE QUE `src/` POSE EN DUR, et rien d'un commentaire ni d'une valeur calculée", () => {
    const source = [
      "// <input accept=\".fantome\" /> dans un commentaire",
      "const a = <input type=\"file\" accept=\".json,.attic\" />;",
      "const b = <input accept={\".sf2\"} />;",
      "const c = <input accept={exts.join(\",\")} />;",
      "inp.accept = \".zip\"; inp.accept = exts.join(\",\");",
      "el.setAttribute(\"accept\", \"audio/*\"); el.setAttribute(\"title\", \".faux\");",
      "const d = { accept: \".objet\" };",
    ].join("\n");
    expect(offresDe("x.tsx", source).map((o) => o.valeur)).toEqual([".json,.attic", ".sf2", ".zip", "audio/*"]);
  });

  it("RELÈVE LES SÉLECTEURS DES CHAÎNES D'UNE SPEC, et refuse ce qu'il ne sait pas lire", () => {
    const source = [
      "// l'ancien page.setInputFiles('input[accept=\".commentaire\"]')",
      "page.setInputFiles('input[type=\"file\"][accept*=\".json\"]', f);",
      "page.locator(`.n[data-id=\"${id}\"] input[type=file][accept=\"audio/*\"]`);",
      "page.locator('input[accept]'); page.locator(\"[accept^=.mid i]\");",
      "page.locator(`[accept=\"${ext}\"]`); page.locator('[accept=\".x\" s]');",
    ].join("\n");
    const { demandes, illisibles } = demandesDe("x.spec.ts", source);
    expect(demandes.map((d) => [d.operateur, d.valeur])).toEqual([["*=", ".json"], ["=", "audio/*"], [undefined, ""], ["^=", ".mid"]]);
    expect(illisibles.map((i) => i.split(" ")[0])).toEqual(["x.spec.ts:5", "x.spec.ts:5"]);
  });

  it("CHAQUE SÉLECTEUR `accept` D'UNE SPEC DÉSIGNE UNE ENTRÉE QUE `src/` POSE", () => {
    const offres = fichiers(join(RACINE, "src"), (n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))
      .flatMap((f) => offresDe(relatif(f), readFileSync(f, "utf8")));
    const lus = fichiers(join(RACINE, "tests-e2e"), (n) => n.endsWith(".ts"))
      .map((f) => demandesDe(relatif(f), readFileSync(f, "utf8")));
    const demandes = lus.flatMap((l) => l.demandes), illisibles = lus.flatMap((l) => l.illisibles);
    // Un garde qui ne relèverait plus rien passerait au vert : le 2026-12-06, douze valeurs posées en
    // dur et dix sélecteurs, dont ceux de l'import, dans sept specs.
    expect(offres.length, "valeurs d'`accept` relevées dans src/").toBeGreaterThanOrEqual(10);
    expect(demandes.length, "sélecteurs `accept` relevés dans tests-e2e/").toBeGreaterThanOrEqual(8);
    expect(illisibles, `Ces sélecteurs sur \`accept\` ne se lisent pas : une substitution les coupe, ou un drapeau inconnu de Chromium les porte.\n  ${illisibles.join("\n  ")}`)
      .toEqual([]);
    const orphelins = demandes.filter((d) => !offres.some((o) => designe(d.operateur, d.valeur, o.valeur)));
    expect(orphelins.map((d) => `${d.ou} ${d.texte}`), orphelins.length === 0 ? "" : [
      `${orphelins.length} sélecteur(s) \`accept\` ne désignent aucune entrée de fichier que src/ pose en dur :`,
      ...orphelins.map((d) => `  ${d.ou} ${d.texte}`),
      "Les valeurs posées :",
      ...[...new Set(offres.map((o) => o.valeur))].map((v) => `  "${v}"`),
      "`setInputFiles` attendrait ces entrées jusqu'à son délai. `[accept*=\".json\"]` survit à une",
      "extension ajoutée, quand `[accept=\".json\"]` exige l'égalité : c'est le défaut de la PR 370.",
    ].join("\n")).toEqual([]);
  });
});
