// audio/boucle-de-tableau.test.ts — Les boucles rendent les octets de `XxxArray.from` qu'elles remplacent, et
// `XxxArray.from(source, fonction)` ne s'écrit plus dans `src/`.
//
// LE TÉMOIN EST `XxxArray.from` LUI-MÊME, sur ce qu'il traite à part : NaN, −0, les infinis, un nombre que le
// Float32 ne tient pas, un trou de tableau, une source de chaînes. Et la fonction doit être appelée de la même façon,
// valeur et rang, dans le même ordre : un site tire un nombre au hasard à chaque appel.
//
// LE GARDE, et ce qu'il empêche de revenir. L'« Amplificateur » gelait l'application 1,96 s sur un son de 3 min 56,
// relevé le 2026-12-21 dans la page d'Electron : 1,85 s venaient de la seule ligne
// `Float32Array.from(decibels, (db) => Math.pow(10, db / 20))`. `from` suit le protocole d'itération et range chaque
// valeur avant de la convertir ; sur 10,4 millions d'éléments, il coûte dix fois la même boucle, aux mêmes octets. La
// tournure était écrite soixante fois dans `src/`, et rien ne la distingue à la lecture d'une écriture sans coût. Le
// garde lit le code par l'analyseur de TypeScript, qui voit un appel écrit sur plusieurs lignes ; les essais restent
// libres d'écrire `from`.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { float32Depuis, float32Par, float64Depuis, float64Par } from "./boucle-de-tableau";

const memesOctets = (a: Float32Array | Float64Array, b: Float32Array | Float64Array) =>
  a.constructor === b.constructor && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

const SOURCES: ArrayLike<number>[] = [
  Float32Array.of(0, -0, 1.5, -2.25, Number.NaN, Infinity, -Infinity, 1e-45, 3.4e38),
  Float64Array.of(0.1, -0, 1e300, -1e-320, Number.NaN, Math.PI, 2 ** 53 + 1),
  [1, 2, 3.5, -0, Number.NaN],
  // eslint-disable-next-line no-sparse-arrays
  [1, , 3] as number[],
  new Float32Array(0),
];
const FONCTIONS: ((v: number, i: number) => number)[] = [
  (v) => v * 0.7, (v, i) => v - i, (v) => Math.pow(10, v / 20), (v) => 1 / v, (v) => v, (v, i) => (i % 2 ? v : -v),
];

describe("les boucles des tableaux typés", () => {
  it("DEPUIS UNE SOURCE, LES OCTETS DE `from`, en Float32 comme en Float64", () => {
    for (const s of SOURCES) {
      for (const f of FONCTIONS) {
        expect(memesOctets(float32Depuis(s, f), Float32Array.from(s, f)), `${Array.from(s)} · ${f}`).toBe(true);
        expect(memesOctets(float64Depuis(s, f), Float64Array.from(s, f)), `${Array.from(s)} · ${f}`).toBe(true);
      }
    }
  });

  it("UNE SOURCE QUI N'EST PAS DE NOMBRES se convertit par la fonction, comme avec `from`", () => {
    const jetons = ["a", "bb", "ccc"];
    expect(memesOctets(float32Depuis(jetons, (s) => s.length / 3), Float32Array.from(jetons, (s) => s.length / 3))).toBe(true);
    const tranches = [Float32Array.of(1, 2), Float32Array.of(3)];
    expect(memesOctets(float64Depuis(tranches, (t) => t.length), Float64Array.from(tranches, (t) => t.length))).toBe(true);
  });

  it("PAR LONGUEUR, LES OCTETS DE `from({ length })`, longueurs fractionnaires, nulles, négatives ou NaN comprises", () => {
    for (const n of [0, 1, 7, 7.9, 0.4, -3, -0.5, Number.NaN]) {
      const f = (i: number) => Math.sin(i / 3) * 1e39;
      expect(memesOctets(float32Par(n, f), Float32Array.from({ length: n }, (_, i) => f(i))), `longueur ${n}`).toBe(true);
      expect(memesOctets(float64Par(n, f), Float64Array.from({ length: n }, (_, i) => f(i))), `longueur ${n}`).toBe(true);
    }
  });

  it("LA FONCTION EST APPELÉE COMME PAR `from` : valeur et rang, une fois chacun, dans l'ordre", () => {
    const relever = (faire: (f: (v: number, i: number) => number) => unknown) => {
      const appels: [number, number][] = [];
      faire((v, i) => { appels.push([v, i]); return v; });
      return appels;
    };
    const s = Float32Array.of(5, 6, 7, 8);
    expect(relever((f) => float32Depuis(s, f))).toEqual(relever((f) => Float32Array.from(s, f)));
    expect(relever((f) => float64Depuis(s, f))).toEqual(relever((f) => Float64Array.from(s, f)));
    const rangs = (faire: (f: (i: number) => number) => unknown) => {
      const vus: number[] = [];
      faire((i) => { vus.push(i); return i; });
      return vus;
    };
    // Une longueur fractionnaire ne fait pas un appel de trop : `texture-statistique.ts` tire au hasard à chacun.
    for (const n of [5, 5.5, 0.5, -1]) {
      expect(rangs((f) => float32Par(n, f)), `longueur ${n}`).toEqual(rangs((f) => Float32Array.from({ length: n }, (_, i) => f(i))));
      expect(rangs((f) => float64Par(n, f)), `longueur ${n}`).toEqual(rangs((f) => Float64Array.from({ length: n }, (_, i) => f(i))));
    }
  });
});

const RACINE = resolve(__dirname, "../..");
const TYPES = /^(Float32|Float64|Int8|Int16|Int32|Uint8|Uint8Clamped|Uint16|Uint32|BigInt64|BigUint64)Array$/;

/** Les sources de `src/`, essais et déclarations exceptés. */
function* sources(dossier: string): Generator<string> {
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom);
    if (statSync(chemin).isDirectory()) yield* sources(chemin);
    else if (/\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom) && !nom.endsWith(".d.ts")) yield chemin;
  }
}

/** Les lignes où un tableau typé est construit par `from` avec une fonction de conversion. */
function appelsFautifs(nom: string, texte: string): number[] {
  const sf = ts.createSourceFile(nom, texte, ts.ScriptTarget.Latest, true, nom.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lignes: number[] = [];
  const visiter = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "from"
      && ts.isIdentifier(n.expression.expression) && TYPES.test(n.expression.expression.text) && n.arguments.length >= 2) {
      lignes.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
    }
    ts.forEachChild(n, visiter);
  };
  visiter(sf);
  return lignes;
}

describe("les tableaux typés se calculent en boucle dans tout src/", () => {
  it("AUCUN `XxxArray.from(source, fonction)` DANS src/", () => {
    const fautifs: string[] = [];
    for (const chemin of sources(join(RACINE, "src"))) {
      const texte = readFileSync(chemin, "utf8");
      if (!texte.includes("Array.from(")) continue;
      for (const ligne of appelsFautifs(chemin, texte)) fautifs.push(`${relative(RACINE, chemin).replaceAll("\\", "/")}:${ligne}`);
    }
    expect(fautifs, [
      "",
      "UN TABLEAU TYPÉ EST CONSTRUIT PAR `from` AVEC UNE FONCTION DE CONVERSION.",
      "",
      "Sur un son de 3 min 56, cette tournure tenait le fil de la page 1,6 à 2 s, dix fois la même boucle, aux mêmes",
      "octets : c'était le gel de l'« Amplificateur ». Écrire `float32Depuis(source, f)`, `float32Par(n, (i) => …)`, ou",
      "leurs pareils en Float64, de `audio/boucle-de-tableau.ts`.",
      "",
    ].join("\n")).toEqual([]);
  });

  it("LE GARDE VOIT LA TOURNURE, sur plusieurs lignes et sous la forme `{ length }`, et elle seule", () => {
    expect(appelsFautifs("a.ts", "const a = Float32Array.from(x,\n  (v) => v * 2);")).toEqual([1]);
    expect(appelsFautifs("a.ts", "const b = Float64Array.from({ length: n }, (_, i) => i);")).toEqual([1]);
    expect(appelsFautifs("a.tsx", "const c = <div>{Uint8Array.from(s, f).length}</div>;")).toEqual([1]);
    expect(appelsFautifs("a.ts", "Float32Array.from(x); Array.from(x, f); Float32Array.of(1, 2); new Float32Array(x);")).toEqual([]);
  });
});
