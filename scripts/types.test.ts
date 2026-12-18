// scripts/types.test.ts — `npm run types` voit-il ce qu'un projet importe d'un autre ?
//
// POURQUOI CE TEST. C'est ce que `tsc -b` cesse de voir dès qu'un `tsconfig` active `incremental`
// (mesuré le 2026-12-18, TypeScript 6.0.3, en tête de `types.mjs`) : il sort à 0 sur un renommage
// oublié dans un autre projet. Le premier cas rejoue ce renommage sur deux petits projets, avec le
// vrai compilateur ; le dernier interdit l'option aux `tsconfig` du dépôt.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { dossierDesEtats, projets, verifier } from "./types.mjs";

const DEPOT = resolve(__dirname, "..");
const dossiers: string[] = [];

/** Un arbre jetable dont `tsconfig.json` nomme ces projets. */
function arbre(noms: string[]): string {
  const racine = mkdtempSync(join(tmpdir(), "attic-types-"));
  dossiers.push(racine);
  writeFileSync(join(racine, "tsconfig.json"), JSON.stringify({ files: [], references: noms.map((path) => ({ path })) }));
  return racine;
}

afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("ce que la passe voit", () => {
  it("un renommage oublié dans un autre projet, et le redit à la passe suivante", async () => {
    const racine = arbre(["./tsconfig.a.json", "./tsconfig.b.json"]);
    const options = { noEmit: true, strict: true, skipLibCheck: true, types: [], lib: ["ES2023"], module: "esnext", moduleResolution: "bundler" };
    for (const nom of ["a", "b"]) {
      mkdirSync(join(racine, nom));
      writeFileSync(join(racine, `tsconfig.${nom}.json`), JSON.stringify({ compilerOptions: options, include: [nom] }));
    }
    writeFileSync(join(racine, "a/source.ts"), "export const mesure = 1;\n");
    writeFileSync(join(racine, "b/lecteur.ts"), 'import { mesure } from "../a/source";\nexport const double = mesure * 2;\n');
    expect(await verifier(racine)).toMatchObject({ code: 0, echecs: [] });

    writeFileSync(join(racine, "a/source.ts"), "export const releve = 1;\n");
    for (const passe of ["première", "seconde"]) {
      let dit = "";
      const r = await verifier(racine, { dire: (t) => { dit += t; } });
      expect(r, passe).toMatchObject({ code: 1, echecs: ["./tsconfig.b.json"] });
      expect(dit, passe).toMatch(/b\/lecteur\.ts\(1,10\): error TS2305/);
    }
  }, 120_000);

  it("chaque projet une fois, sans dépasser le nombre de compilations demandé", async () => {
    const noms = ["a", "b", "c", "d", "e"].map((n) => `./tsconfig.${n}.json`);
    const vus: string[] = [];
    let enCours = 0;
    let crete = 0;
    const r = await verifier(arbre(noms), {
      deFront: 2,
      lancer: async (_racine, projet) => {
        vus.push(projet);
        crete = Math.max(crete, ++enCours);
        await new Promise((suite) => setImmediate(suite));
        enCours--;
        return { code: 0, dit: "" };
      },
    });
    expect(r).toEqual({ code: 0, projets: noms, echecs: [] });
    expect(vus).toEqual(noms);
    expect(crete).toBe(2);
  });

  it("une compilation tuée compte comme un échec, et n'arrête pas les autres", async () => {
    let dit = "";
    const r = await verifier(arbre(["./a.json", "./b.json"]), {
      deFront: 1,
      lancer: async (_racine, projet) => ({ code: projet === "./a.json" ? null : 0, dit: "" }),
      dire: (t) => { dit += t; },
    });
    expect(r).toMatchObject({ code: 1, echecs: ["./a.json"] });
    expect(dit).toContain("rien de prouvé");
  });

  it("un tsconfig.json sans projet est refusé, et non rendu vert", async () => {
    await expect(verifier(arbre([]))).rejects.toThrow(/aucun projet/);
  });
});

describe("les projets du dépôt", () => {
  it("deux arbres ne partagent pas leurs états, même sous un node_modules commun", () => {
    expect(dossierDesEtats("E:/un").split(/[\\/]/).pop()).not.toBe(dossierDesEtats("E:/deux").split(/[\\/]/).pop());
  });

  it("aucun n'active incremental ni composite, qui rendraient tsc -b faux vert", () => {
    const liste = projets(DEPOT);
    expect(liste.length).toBeGreaterThan(0);
    const fautifs = ["./tsconfig.json", ...liste].filter((p) => /"(?:incremental|composite)"\s*:\s*true/.test(readFileSync(join(DEPOT, p), "utf8")));
    expect(fautifs, "tsc -b ne compare que les fichiers racines d'un projet : avec cette option, il sort à 0 sur une erreur née d'un autre projet. La voie rapide est npm run types.").toEqual([]);
  });
});
