// electron/export-node-zip.test.ts — L'export d'un nœud en .zip n'écrit que là où l'on écrit.
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `node:exporter-zip` prenait du rendu son chemin de sortie et son dossier d'assets, sans contrôle :
// il écrivait un `.bat` hors de toute racine, créait les dossiers manquants, écrasait un fichier
// existant, et emballait un dossier quelconque du disque.
//
// ═══ LA RÈGLE (D11-A, décision de Fabien du 2026-12-14) ═══
//
// Le chemin de sortie passe par les trois contrôles de `fichier:ecrire` ; les assets se prennent
// par l'identifiant du nœud, dans son dossier d'installation. Ces cas installent le vrai handler
// sur un faux `ipcMain`, avec de vraies racines et de vrais fichiers dans un dossier jetable.
// `tests-e2e/export-zip-dans-application.spec.ts` tient la même règle dans l'application construite.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AdmZip from "adm-zip";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const cap = require("./capacites-chemins.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const exemples = require("./exemples-proteges.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerExportNodeZip } = require("./export-node-zip.cjs");

type Rendu = { ok: boolean; path?: string; erreur?: string };
let dossier = "";
let racine = "";
let dehors = "";
let secrets = "";
let exporter: (options: Record<string, unknown>) => Promise<Rendu>;

beforeEach(() => {
  dossier = mkdtempSync(join(tmpdir(), "attic-export-zip-"));
  racine = join(dossier, "racine");
  dehors = join(dossier, "dehors");
  secrets = join(dossier, "secrets");
  for (const d of [racine, dehors, secrets, join(dossier, "nodes", "mon-noeud", "assets")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(dossier, "nodes", "mon-noeud", "assets", "son.txt"), "ASSET");
  writeFileSync(join(secrets, "secret.txt"), "SECRET");
  writeFileSync(join(dehors, "precieux.txt"), "precieux");
  cap.oublierLesRacines();
  cap.declarerRacine(racine);
  const canaux = new Map<string, (...a: unknown[]) => unknown>();
  installerExportNodeZip({ ipcMain: { handle: (n: string, f: (...a: unknown[]) => unknown) => canaux.set(n, f) }, racineNodes: () => join(dossier, "nodes") });
  exporter = async (options) => (await canaux.get("node:exporter-zip")!({}, options)) as Rendu;
});
afterEach(() => {
  cap.oublierLesRacines();
  exemples.oublierLesExemples();
  rmSync(dossier, { recursive: true, force: true });
});

const NODE = { manifest: { id: "mon-noeud" }, executerCode: "export default 1;", notice: null, dependencies: [] };
const entrees = (zip: string) => new AdmZip(zip).getEntries().map((e) => e.entryName).sort();

describe("le chemin de sortie de l'export", () => {
  it("TÉMOIN : dans une racine, l'export passe, avec les assets du nœud", async () => {
    const sortie = join(racine, "mon-noeud.zip");
    expect(await exporter({ ...NODE, nodeId: "mon-noeud", outputPath: sortie })).toEqual({ ok: true, path: sortie });
    expect(entrees(sortie)).toEqual(["assets/son.txt", "dependencies.json", "executer.js", "manifest.json"]);
  });

  it("hors des racines, il est refusé, et ne crée ni fichier ni dossier", async () => {
    const r = await exporter({ ...NODE, nodeId: "mon-noeud", outputPath: join(dehors, "neuf", "x.zip") });
    expect(r.ok).toBe(false);
    expect(String(r.erreur)).toMatch(/racines/);
    expect(existsSync(join(dehors, "neuf"))).toBe(false);
  });

  it("hors des racines, il n'écrase pas un fichier existant", async () => {
    expect((await exporter({ ...NODE, outputPath: join(dehors, "precieux.txt") })).ok).toBe(false);
    expect(readFileSync(join(dehors, "precieux.txt"), "utf8")).toBe("precieux");
  });

  it("une extension exécutable est refusée, même dans une racine", async () => {
    expect((await exporter({ ...NODE, outputPath: join(racine, "sonde.bat") })).ok).toBe(false);
    expect(readdirSync(racine)).toEqual([]);
  });

  it("le dossier des exemples est refusé, même sous une racine", async () => {
    const lesExemples = join(racine, "exemples");
    mkdirSync(lesExemples);
    exemples.declarerDossierExemples(lesExemples);
    expect((await exporter({ ...NODE, outputPath: join(lesExemples, "x.zip") })).ok).toBe(false);
    expect(readdirSync(lesExemples)).toEqual([]);
  });

  it("un chemin absent ou qui n'est pas une chaîne est refusé", async () => {
    expect((await exporter({ ...NODE })).ok).toBe(false);
    expect((await exporter({ ...NODE, outputPath: 42 })).ok).toBe(false);
  });
});

describe("les assets de l'export", () => {
  it("un dossier nommé par la page n'est pas emballé : seuls comptent ceux du nœud", async () => {
    const sortie = join(racine, "x.zip");
    expect((await exporter({ ...NODE, nodeId: "mon-noeud", assetsDir: secrets, outputPath: sortie })).ok).toBe(true);
    expect(entrees(sortie)).toEqual(["assets/son.txt", "dependencies.json", "executer.js", "manifest.json"]);
  });

  it("un identifiant refusé exporte sans assets, et ne sort pas du dossier des nœuds", async () => {
    for (const nodeId of ["../secrets", "..", "", undefined]) {
      const sortie = join(racine, `x-${String(nodeId).length}.zip`);
      expect((await exporter({ ...NODE, nodeId, assetsDir: secrets, outputPath: sortie })).ok).toBe(true);
      expect(entrees(sortie)).toEqual(["dependencies.json", "executer.js", "manifest.json"]);
    }
  });
});

describe("un seul export, et la page ne nomme plus de dossier d'assets", () => {
  const lire = (chemin: string) => readFileSync(join(__dirname, "..", chemin), "utf8");
  it("`node:exporter-zip` n'est installé qu'ici, et `gestion-nodes.ts` passe l'identifiant", () => {
    const electron = readdirSync(__dirname).filter((f) => f.endsWith(".cjs"));
    const ou = electron.filter((f) => /ipcMain\.handle\(\s*["']node:exporter-zip["']/.test(lire(join("electron", f))));
    expect(ou).toEqual(["export-node-zip.cjs"]);
    const page = lire(join("src", "plugins", "gestion-nodes.ts"));
    expect(page).not.toMatch(/assetsDir/);
    expect(page).toMatch(/exporterNodeZip\(\{[^}]*\bnodeId\b[^}]*\boutputPath\b/);
  });
});
