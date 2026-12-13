// electron/extraire-archive.test.ts — L'archive d'un modèle se déplie dans un fil, et le principal
// reste libre pendant ce temps (D30-A).
//
// MESURÉ AVANT, LE 2026-12-13 : déplier une archive de 450 Mo dans le principal l'a tenu 37,4 s d'un
// seul tenant, la fenêtre figée. Ces cas déplient une vraie archive par le vrai fil, et mesurent que
// la boucle de l'appelant tourne PENDANT l'extraction : déplier sur place, la promesse serait tenue
// avant que la moindre minuterie ait pu revenir.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const requerir = createRequire(import.meta.url);
const { extraireArchive, deplier, cibleDansLeDossier } = requerir("./extraire-archive.cjs");
const AdmZip = requerir("adm-zip");

let racine = "";
let zip = "";
const contenus: Record<string, Buffer> = {
  "oonx/modele/onnx/gros.onnx": randomBytes(6 * 1024 * 1024),
  "oonx/modele/onnx/petit.onnx": randomBytes(300 * 1024),
  "oonx/modele/LICENSE.md": Buffer.from("licence", "utf8"),
};

beforeAll(() => {
  racine = mkdtempSync(join(tmpdir(), "attic-extraire-archive-"));
  const archive = new AdmZip();
  for (const [nom, octets] of Object.entries(contenus)) archive.addFile(nom, octets);
  zip = join(racine, "modele.zip");
  archive.writeZip(zip);
});
afterAll(() => { rmSync(racine, { recursive: true, force: true }); });

describe("extraireArchive : le fil déplie, le principal reste libre", () => {
  it("pose chaque fichier à sa place, octet pour octet, et dit chaque fichier posé", async () => {
    const dossier = join(racine, "deplie-1");
    const avancements: { fait: number; nombre: number; octets: number; total: number }[] = [];
    const fini = await extraireArchive(zip, dossier, { surAvancement: (a: any) => avancements.push(a) });
    for (const [nom, octets] of Object.entries(contenus)) {
      expect(readFileSync(join(dossier, nom)).equals(octets), nom).toBe(true);
    }
    const total = Object.values(contenus).reduce((s, o) => s + o.length, 0);
    expect(fini).toEqual({ entrees: 3, octets: total });
    expect(avancements.map((a) => a.fait)).toEqual([1, 2, 3]);
    expect(avancements.every((a) => a.nombre === 3 && a.total === total)).toBe(true);
    expect(avancements.at(-1)?.octets).toBe(total);
  });

  it("LA BOUCLE DE L'APPELANT TOURNE PENDANT L'EXTRACTION, ce que l'extraction sur place empêchait", async () => {
    const dossier = join(racine, "deplie-2");
    let tours = 0;
    const minuteur = setInterval(() => { tours++; }, 2);
    let toursALaFin = -1;
    try {
      await extraireArchive(zip, dossier).then(() => { toursALaFin = tours; });
    } finally {
      clearInterval(minuteur);
    }
    // Sur place, la promesse est tenue dans le même tour que l'extraction : aucune minuterie n'a pu
    // revenir avant. Dans un fil, le principal attend sa réponse en tournant.
    expect(toursALaFin).toBeGreaterThan(0);
  });

  it("une archive illisible rompt la promesse avec la cause du fil, au lieu de la laisser pendre", async () => {
    const abimee = join(racine, "abimee.zip");
    writeFileSync(abimee, randomBytes(4096));
    await expect(extraireArchive(abimee, join(racine, "deplie-3"))).rejects.toThrow(/\S/);
  });

  it("un avancement qui lève ne rompt pas l'extraction", async () => {
    const dossier = join(racine, "deplie-4");
    await expect(extraireArchive(zip, dossier, { surAvancement: () => { throw new Error("vue tombée"); } }))
      .resolves.toMatchObject({ entrees: 3 });
    expect(existsSync(join(dossier, "oonx/modele/LICENSE.md"))).toBe(true);
  });

  it("un fil qui sort sans répondre rompt la promesse", async () => {
    const { EventEmitter } = await import("node:events");
    const fil = new EventEmitter();
    const promesse = extraireArchive("x.zip", "d", { creerFil: () => fil });
    fil.emit("exit", 1);
    await expect(promesse).rejects.toThrow(/sans finir \(code 1\)/);
  });
});

describe("deplier : la règle d'avant, dans le fil", () => {
  /** Une fausse archive, pour des noms qu'adm-zip ne laisserait peut-être pas écrire. */
  const fausse = (noms: string[]) => class {
    getEntries() {
      return noms.map((n) => ({ entryName: n, isDirectory: n.endsWith("/"), header: { size: 1 }, getData: () => Buffer.from("x") }));
    }
  };

  it("refuse une entrée qui sort du dossier, avec le message d'avant, et n'écrit pas hors du dossier", () => {
    const ecrits: string[] = [];
    const fs = { mkdirSync: () => {}, writeFileSync: (c: string) => { ecrits.push(c); } };
    const dossier = resolve(racine, "garde");
    expect(() => deplier({ zip: "z", dossier }, () => {}, { fs, AdmZip: fausse(["a.txt", "../../vole.txt"]) }))
      .toThrow("Chemin hors du dossier : ../../vole.txt");
    expect(ecrits).toEqual([join(dossier, "a.txt")]);
  });

  it("saute les dossiers, et ne compte que les fichiers", () => {
    const dits: number[] = [];
    const fs = { mkdirSync: () => {}, writeFileSync: () => {} };
    const r = deplier({ zip: "z", dossier: racine }, (a: any) => dits.push(a.nombre), { fs, AdmZip: fausse(["d/", "d/a", "d/b"]) });
    expect(r.entrees).toBe(2);
    expect(dits).toEqual([2, 2]);
  });

  it("cibleDansLeDossier refuse le dossier lui-même et ce qui en sort", () => {
    expect(cibleDansLeDossier(racine, "a/b")).toBe(join(racine, "a", "b"));
    expect(cibleDansLeDossier(racine, "..")).toBeNull();
    expect(cibleDansLeDossier(racine, ".")).toBeNull();
    expect(cibleDansLeDossier(racine, "../x")).toBeNull();
  });
});

describe("ipc-modeles.cjs : le téléchargement des modèles passe par le fil", () => {
  it("ne déplie plus rien lui-même", () => {
    const source = readFileSync(resolve(__dirname, "ipc-modeles.cjs"), "utf8");
    const code = source.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    expect(code).not.toMatch(/require\(\s*["']adm-zip["']\s*\)/);
    expect(code).not.toMatch(/getData\s*\(/);
    expect(code).toMatch(/await extraireArchive\(res\.temporaire, dossierModele/);
  });

  it("relaie l'avancement de chaque fichier posé à la page, sous la phase d'extraction", () => {
    const source = readFileSync(resolve(__dirname, "ipc-modeles.cjs"), "utf8");
    expect(source).toMatch(/surAvancement: \(a\) => dire\(\{\s*phase: "extraction", modele: modele\.id, nom: modele\.nom, \.\.\.avancement,\s*extraction: \{ fait: a\.fait, nombre: a\.nombre, fraction:/);
  });
});
