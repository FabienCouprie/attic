// scripts/makensis-sans-cmd.test.ts — Le crochet qui fait lancer makensis.exe sans makensis.cmd.
//
// CE QUE CE FICHIER GARDE. `scripts/makensis-sans-cmd.cjs` fait lancer par electron-builder le
// `makensis.exe` du paquet NSIS au lieu de son `makensis.cmd`, que cross-spawn 7.1 et suivants
// échappent d'une façon que makensis.exe ne lit pas (l'histoire est en tête du script). La CI
// ordinaire ne construit pas l'installeur : sans ces cas, une régression du crochet ne se verrait
// qu'à la release, après une vingtaine de minutes de téléchargements.
//
// TROIS CHOSES SONT TENUES.
//   1. Le remplacement rend le `.exe` du même paquet avec `NSISDIR`, et laisse tout le reste tel
//      quel : hors de Windows, et quand electron-builder rend déjà un `.exe`.
//   2. Il atteint l'appel d'electron-builder : le crochet est déclaré dans `package.json`, et
//      NsisTarget appelle `getMakeNsisPath` à travers l'objet de module que le crochet modifie.
//   3. Aucune copie de cross-spawn antérieure à 7.1.0 ne revient, ni dans le verrou que lisent
//      `npm audit` et Dependabot, ni dans `node_modules/.package-lock.json` qui dit ce qui est
//      installé. C'est elle que visaient les alertes Dependabot 149 et 150.
import { afterEach, describe, expect, it } from "vitest";
import { createRequire } from "module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join, win32 } from "path";

const RACINE = join(import.meta.dirname, "..");
const exiger = createRequire(import.meta.url);

type Lancement = { path: string; env?: Record<string, string> };
type Toolset = { getMakeNsisPath: (...args: unknown[]) => Promise<Lancement> };
const crochet = exiger("./makensis-sans-cmd.cjs") as {
  beforePack: () => Promise<void>;
  lancementDirect: (l: Lancement | null, plateforme?: string, existe?: (p: string) => boolean) => Lancement | null;
  poser: (toolset?: Toolset) => void;
  moduleToolsetWindows: (racine?: string) => Toolset;
};

const PAQUET = "C:\\cache\\nsis@1.2.1\\nsis-bundle-3.12-abcde";
const CMD = win32.join(PAQUET, "makensis.cmd");
const WINDOWS = win32.join(PAQUET, "windows");
const EXE_BIN = win32.join(WINDOWS, "Bin", "makensis.exe");
const EXE_RACINE = win32.join(WINDOWS, "makensis.exe");

/** Un disque simulé qui ne connaît que ces fichiers. */
const disque = (...fichiers: string[]) => (p: string) => fichiers.includes(p);

describe("le lancement de makensis", () => {
  it("rend le makensis.exe de windows/Bin, avec NSISDIR sur windows/, à la place de makensis.cmd", () => {
    expect(crochet.lancementDirect({ path: CMD }, "win32", disque(EXE_BIN, EXE_RACINE)))
      .toEqual({ path: EXE_BIN, env: { NSISDIR: WINDOWS } });
  });

  it("prend windows/makensis.exe quand le paquet n'a pas de Bin/, comme les paquets NSIS 3.13", () => {
    expect(crochet.lancementDirect({ path: CMD }, "win32", disque(EXE_RACINE)))
      .toEqual({ path: EXE_RACINE, env: { NSISDIR: WINDOWS } });
  });

  it("garde l'environnement qu'electron-builder avait posé", () => {
    expect(crochet.lancementDirect({ path: CMD, env: { AUTRE: "1" } }, "win32", disque(EXE_BIN)))
      .toEqual({ path: EXE_BIN, env: { AUTRE: "1", NSISDIR: WINDOWS } });
  });

  it("reconnaît makensis.cmd quelle que soit la casse", () => {
    const cmd = win32.join(PAQUET, "MAKENSIS.CMD");
    expect(crochet.lancementDirect({ path: cmd }, "win32", disque(EXE_BIN))?.path).toBe(EXE_BIN);
  });

  it("ne touche à rien hors de Windows, où cross-spawn ne passe pas par cmd.exe", () => {
    const lancement = { path: "/cache/nsis-bundle-3.12/makensis" };
    expect(crochet.lancementDirect(lancement, "linux", disque(EXE_BIN))).toBe(lancement);
  });

  it("ne touche à rien quand electron-builder rend déjà un .exe : le jour où l'amont aura corrigé", () => {
    const lancement = { path: EXE_BIN, env: { NSISDIR: WINDOWS } };
    expect(crochet.lancementDirect(lancement, "win32", disque(EXE_BIN))).toBe(lancement);
  });

  it("nomme le fichier qui manque, plutôt que de lancer un .cmd qui tomberait sans dire pourquoi", () => {
    expect(() => crochet.lancementDirect({ path: CMD }, "win32", disque()))
      .toThrow(/makensis\.exe introuvable dans le paquet NSIS.*windows\\Bin\\makensis\.exe/);
  });
});

describe("le remplacement de getMakeNsisPath", () => {
  it("enveloppe la fonction d'origine, une seule fois même posé deux fois", async () => {
    let appels = 0;
    const toolset: Toolset = { getMakeNsisPath: async () => { appels++; return { path: "/x/makensis" }; } };
    crochet.poser(toolset);
    const pose = toolset.getMakeNsisPath;
    crochet.poser(toolset);
    expect(toolset.getMakeNsisPath, "un second passage ne doit pas envelopper l'enveloppe").toBe(pose);
    await toolset.getMakeNsisPath("1.2.1");
    expect(appels).toBe(1);
  });

  it("refuse un module qui n'exporte plus getMakeNsisPath, au lieu de ne rien faire", () => {
    expect(() => crochet.poser({} as Toolset)).toThrow(/n'exporte plus getMakeNsisPath/);
  });
});

describe("le branchement dans electron-builder", () => {
  const avant = process.env.ELECTRON_BUILDER_NSIS_DIR;
  let dossier: string | null = null;
  let original: Toolset["getMakeNsisPath"] | null = null;

  afterEach(() => {
    if (original) crochet.moduleToolsetWindows(RACINE).getMakeNsisPath = original;
    original = null;
    if (avant === undefined) delete process.env.ELECTRON_BUILDER_NSIS_DIR;
    else process.env.ELECTRON_BUILDER_NSIS_DIR = avant;
    if (dossier) rmSync(dossier, { recursive: true, force: true });
    dossier = null;
  });

  it("le crochet est déclaré dans package.json, et le fichier exporte beforePack", () => {
    const paquet = JSON.parse(readFileSync(join(RACINE, "package.json"), "utf8")) as { build?: { beforePack?: string } };
    expect(paquet.build?.beforePack, "build.beforePack doit désigner le crochet").toBe("./scripts/makensis-sans-cmd.cjs");
    expect(existsSync(join(RACINE, paquet.build!.beforePack!))).toBe(true);
    expect(typeof crochet.beforePack).toBe("function");
  });

  it("NsisTarget appelle getMakeNsisPath à travers l'objet de module que le crochet modifie", () => {
    // Le remplacement n'agit que si l'appel relit la propriété du module au moment d'appeler. Une
    // version d'electron-builder qui la copierait au chargement le rendrait inerte, et seule la
    // release le dirait.
    const toolset = crochet.moduleToolsetWindows(RACINE);
    const appBuilderLib = dirname(dirname(dirname(exiger.resolve("app-builder-lib/out/toolsets/windows.js", {
      paths: [dirname(exiger.resolve("electron-builder/package.json", { paths: [RACINE] }))],
    }))));
    const nsisTarget = join(appBuilderLib, "out", "targets", "nsis", "NsisTarget.js");
    const source = readFileSync(nsisTarget, "utf8");
    const liaison = /const (\w+) = require\("\.\.\/\.\.\/toolsets\/windows"\);/.exec(source);
    expect(liaison, "NsisTarget ne charge plus toolsets/windows comme avant : relire le crochet").not.toBeNull();
    expect(createRequire(nsisTarget)("../../toolsets/windows"), "NsisTarget doit charger le module que le crochet modifie")
      .toBe(toolset);
    const appels = [...source.matchAll(/(\(0, )?(\w+)\.getMakeNsisPath\)?\(/g)];
    expect(appels.length, "NsisTarget n'appelle plus getMakeNsisPath : relire le crochet").toBeGreaterThan(0);
    for (const [, , objet] of appels) expect(objet).toBe(liaison![1]);
  });

  it.runIf(process.platform === "win32")("sur le vrai module, un makensis.cmd devient le makensis.exe du même paquet", async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-makensis-"));
    mkdirSync(join(dossier, "windows", "Bin"), { recursive: true });
    writeFileSync(join(dossier, "makensis.cmd"), "@\"%~dp0windows\\Bin\\makensis.exe\" %*\r\n");
    writeFileSync(join(dossier, "windows", "Bin", "makensis.exe"), "");
    process.env.ELECTRON_BUILDER_NSIS_DIR = dossier;

    const toolset = crochet.moduleToolsetWindows(RACINE);
    original = toolset.getMakeNsisPath;
    expect((await original("1.2.1")).path, "sans le crochet, electron-builder rend le .cmd").toBe(join(dossier, "makensis.cmd"));

    crochet.poser(toolset);
    expect(await toolset.getMakeNsisPath("1.2.1")).toEqual({
      path: join(dossier, "windows", "Bin", "makensis.exe"),
      env: { NSISDIR: join(dossier, "windows") },
    });
  });
});

type Verrou = { packages?: Record<string, { version?: string }> };

/** Les copies de cross-spawn d'un verrou, avec leur version. */
function copiesDeCrossSpawn(verrou: Verrou): [string, string][] {
  return Object.entries(verrou.packages ?? {})
    .filter(([chemin]) => chemin === "node_modules/cross-spawn" || chemin.endsWith("/node_modules/cross-spawn"))
    .map(([chemin, paquet]) => [chemin, paquet.version ?? "?"]);
}

/** Vrai si la version précède 7.1.0, la première que GHSA-ghv9-86vm-4v8m et GHSA-m6qr-m48x-3xhh disent corrigée. */
function anterieureA710(version: string): boolean {
  const [majeure, mineure] = version.split(".").map(Number);
  if (!Number.isFinite(majeure) || !Number.isFinite(mineure)) return true;
  return majeure < 7 || (majeure === 7 && mineure < 1);
}

describe("cross-spawn sous la version corrigée", () => {
  const ETATS = [
    ["package-lock.json", join(RACINE, "package-lock.json")],
    ["node_modules/.package-lock.json", join(RACINE, "node_modules", ".package-lock.json")],
  ] as const;

  it("la lecture trouve une copie ancienne quand il y en a une", () => {
    const verrou: Verrou = { packages: {
      "node_modules/cross-spawn": { version: "7.1.2" },
      "node_modules/builder-util/node_modules/cross-spawn": { version: "7.0.6" },
    } };
    expect(copiesDeCrossSpawn(verrou).filter(([, v]) => anterieureA710(v)))
      .toEqual([["node_modules/builder-util/node_modules/cross-spawn", "7.0.6"]]);
    expect(["6.0.5", "7.0.0", "7.0.6", "x"].map(anterieureA710)).toEqual([true, true, true, true]);
    expect(["7.1.0", "7.1.2", "8.0.0"].map(anterieureA710)).toEqual([false, false, false]);
  });

  for (const [etat, chemin] of ETATS) {
    it(`aucune copie antérieure à 7.1.0 dans ${etat}`, () => {
      expect(existsSync(chemin), `${etat} manque : lancer npm install.`).toBe(true);
      const copies = copiesDeCrossSpawn(JSON.parse(readFileSync(chemin, "utf8")) as Verrou);
      expect(copies.length, `La lecture de ${etat} ne trouve aucune copie de cross-spawn.`).toBeGreaterThan(0);
      expect(copies.filter(([, v]) => anterieureA710(v)), [
        `${etat} installe de nouveau cross-spawn sous 7.1.0 (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh).`,
        "L'installeur n'en a plus besoin : scripts/makensis-sans-cmd.cjs fait lancer makensis.exe sans cmd.exe.",
      ].join("\n")).toEqual([]);
    });
  }
});
