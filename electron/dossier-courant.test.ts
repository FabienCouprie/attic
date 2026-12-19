// electron/dossier-courant.test.ts — Un programme nommé seul ne se prend pas dans le dossier courant (D17-A).
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION CONSTRUITE : lancée depuis un dossier qui portait un faux
// `julia.exe`, un faux `taskkill.exe` et un faux `songsee.exe`, Attic les lançait à la place des vrais.
//
// Ces cas tiennent trois choses : la variable est posée, sous Windows seulement ; elle l'est AVANT tout
// autre module du principal, puisque la détection des interprètes tourne au chargement ; et Windows la
// respecte, par libuv (`spawn`, `execFile`) comme par `cmd.exe` (`execSync`). La spec
// `tests-e2e/programmes-du-dossier-courant.spec.ts` rejoue la mesure dans l'application.
//
// LE TROISIÈME CAS PASSE PAR UN NODE À PART. libuv lit l'environnement du processus qui lance, et la
// variable est peut-être déjà dans celui-ci : le terminal de Claude Code la pose. L'enfant part donc
// d'un environnement où elle a été retirée, et le témoin prouve que, sans elle, le programme se lance.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { VARIABLE, sortirLeDossierCourantDeLaRecherche } = require("./dossier-courant.cjs");

describe("la variable qui retire le dossier courant de la recherche", () => {
  it("EST POSÉE SOUS WINDOWS, par-dessus une valeur vide", () => {
    for (const env of [{}, { [VARIABLE]: "" }] as NodeJS.ProcessEnv[]) {
      expect(sortirLeDossierCourantDeLaRecherche(env, "win32")).toBe(true);
      expect(env[VARIABLE]).toBe("1");
    }
  });

  it("N'EST PAS POSÉE AILLEURS : le dossier courant n'y est cherché que si le PATH le dit", () => {
    const env: NodeJS.ProcessEnv = {};
    expect(sortirLeDossierCourantDeLaRecherche(env, "linux")).toBe(false);
    expect(env).toEqual({});
  });
});

describe("le moment où main.cjs la pose", () => {
  it("AVANT TOUT AUTRE MODULE, hors Electron lui-même", () => {
    const code = readFileSync(new URL("./main.cjs", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
    const requis = [...code.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(requis.slice(0, 2)).toEqual(["electron", "./dossier-courant.cjs"]);
    expect(code).toMatch(/^require\("\.\/dossier-courant\.cjs"\)\.sortirLeDossierCourantDeLaRecherche\(\);$/m);
  });
});

describe.runIf(process.platform === "win32")("ce que Windows en fait", () => {
  let dossier = "";

  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-dossier-courant-"));
    // Deux programmes sans effet : `where.exe` renommé, pour libuv qui ne cherche que .com et .exe, et
    // un fichier de commandes, pour `cmd.exe`.
    copyFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "where.exe"), join(dossier, "attic-temoin-uv.exe"));
    writeFileSync(join(dossier, "attic-temoin-cmd.cmd"), "@exit /b 0\r\n");
    writeFileSync(join(dossier, "lanceur.cjs"), [
      'const { spawnSync, execSync } = require("child_process");',
      'if (process.argv[3] === "posee") require(process.argv[2]).sortirLeDossierCourantDeLaRecherche();',
      'const uv = spawnSync("attic-temoin-uv.exe", ["/?"], { windowsHide: true }).error?.code ?? "lancé";',
      'let cmd = "lancé";',
      'try { execSync("attic-temoin-cmd", { stdio: "pipe", windowsHide: true }); } catch { cmd = "introuvable"; }',
      "process.stdout.write(JSON.stringify({ uv, cmd }));",
    ].join("\n"));
  });

  afterAll(() => rmSync(dossier, { recursive: true, force: true }));

  function lancerDepuisLeDossier(mode: "sans" | "posee"): unknown {
    const env = { ...process.env };
    for (const cle of Object.keys(env)) if (cle.toLowerCase() === VARIABLE.toLowerCase()) delete env[cle];
    const r = spawnSync(process.execPath, [join(dossier, "lanceur.cjs"), join(__dirname, "dossier-courant.cjs"), mode], {
      cwd: dossier, env, encoding: "utf8", windowsHide: true,
    });
    return JSON.parse(r.stdout || JSON.stringify({ panne: r.stderr }));
  }

  it("TÉMOIN : sans elle, un programme du dossier courant se lance par son seul nom", () => {
    expect(lancerDepuisLeDossier("sans")).toEqual({ uv: "lancé", cmd: "lancé" });
  });

  it("POSÉE EN COURS DE ROUTE, ni libuv ni cmd.exe ne le trouvent plus", () => {
    expect(lancerDepuisLeDossier("posee")).toEqual({ uv: "ENOENT", cmd: "introuvable" });
  });
});
