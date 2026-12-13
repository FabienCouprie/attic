// electron/fichiers-ouverts.test.ts — Un projet ne s'ouvre pas dans deux fenêtres (D20-B).
//
// Les canaux sont les vrais, installés sur un faux `ipcMain` ; les fenêtres sont des témoins qui
// notent ce qu'on leur fait. Ce qu'on éprouve : la fenêtre qui tient un fichier est ramenée, celle
// qui demande ne se ramène pas elle-même, et une fenêtre fermée ne tient plus rien.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { installerFichiersOuverts, cleDuChemin } = require("./fichiers-ouverts.cjs");

type Ecouteur = (event: { sender: unknown }, ...args: unknown[]) => unknown;

function banc() {
  const surOn = new Map<string, Ecouteur>();
  const surHandle = new Map<string, Ecouteur>();
  const ipcMain = { on: (c: string, f: Ecouteur) => surOn.set(c, f), handle: (c: string, f: Ecouteur) => surHandle.set(c, f) };
  const fenetres: ReturnType<typeof fenetre>[] = [];
  function fenetre(id: number) {
    const fin: (() => void)[] = [];
    const f = {
      gestes: [] as string[], reduite: false, detruite: false,
      webContents: { id, once: (ev: string, cb: () => void) => { if (ev === "destroyed") fin.push(cb); } },
      isDestroyed: () => f.detruite, isMinimized: () => f.reduite,
      restore: () => { f.gestes.push("restore"); f.reduite = false; },
      show: () => f.gestes.push("show"), focus: () => f.gestes.push("focus"),
      fermer: () => { f.detruite = true; fin.forEach((cb) => cb()); },
    };
    return f;
  }
  const BrowserWindow = { getAllWindows: () => fenetres.filter((f) => !f.detruite) };
  installerFichiersOuverts({ ipcMain, BrowserWindow });
  const ouvrir = (id: number) => { const f = fenetre(id); fenetres.push(f); return f; };
  const tenir = (f: ReturnType<typeof fenetre>, chemin: unknown) => surOn.get("fenetre:fichier-courant")!({ sender: f.webContents }, chemin);
  const ramener = (f: ReturnType<typeof fenetre>, chemin: unknown) => surHandle.get("fenetre:ramener-fichier")!({ sender: f.webContents }, chemin);
  return { ouvrir, tenir, ramener };
}

describe("un projet ne s'ouvre pas dans deux fenêtres (D20-B)", () => {
  it("LA FENÊTRE QUI TIENT LE FICHIER EST RAMENÉE, même réduite", () => {
    const b = banc();
    const a = b.ouvrir(1);
    const c = b.ouvrir(2);
    b.tenir(a, "C:\\p\\projet.json");
    a.reduite = true;
    expect(b.ramener(c, "C:\\p\\projet.json")).toBe(true);
    expect(a.gestes).toEqual(["restore", "show", "focus"]);
    expect(c.gestes).toEqual([]);
  });

  it("CELLE QUI DEMANDE NE SE RAMÈNE PAS ELLE-MÊME : elle rouvre son propre fichier", () => {
    const b = banc();
    const a = b.ouvrir(1);
    b.tenir(a, "C:\\p\\projet.json");
    expect(b.ramener(a, "C:\\p\\projet.json")).toBe(false);
    expect(a.gestes).toEqual([]);
  });

  it("LE MÊME FICHIER SOUS UNE AUTRE GRAPHIE EST LE MÊME", () => {
    const b = banc();
    const a = b.ouvrir(1);
    const c = b.ouvrir(2);
    b.tenir(a, "C:\\p\\Projet.json");
    expect(b.ramener(c, "c:/p/sous/../projet.json")).toBe(process.platform === "win32");
  });

  it("UNE FENÊTRE FERMÉE, OU QUI A QUITTÉ SON FICHIER, NE LE TIENT PLUS", () => {
    const b = banc();
    const a = b.ouvrir(1);
    const c = b.ouvrir(2);
    const d = b.ouvrir(3);
    b.tenir(a, "C:\\p\\projet.json");
    b.tenir(c, "C:\\p\\autre.json");
    a.fermer();
    expect(b.ramener(d, "C:\\p\\projet.json")).toBe(false);
    b.tenir(c, null);
    expect(b.ramener(d, "C:\\p\\autre.json")).toBe(false);
    expect(c.gestes).toEqual([]);
  });

  it("UN CHEMIN QUI N'EN EST PAS UN NE RAMÈNE RIEN", () => {
    const b = banc();
    const a = b.ouvrir(1);
    const c = b.ouvrir(2);
    b.tenir(a, "C:\\p\\projet.json");
    for (const x of [undefined, null, "", 42, { chemin: "C:\\p\\projet.json" }]) expect(b.ramener(c, x)).toBe(false);
    expect(a.gestes).toEqual([]);
  });

  it("LE PRINCIPAL INSTALLE CES CANAUX : sans eux, la page demanderait en vain", () => {
    const main = readFileSync(new URL("./main.cjs", import.meta.url), "utf8")
      .split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    expect(main).toMatch(/^require\("\.\/fichiers-ouverts\.cjs"\)\.installerFichiersOuverts\(\{ ipcMain, BrowserWindow \}\);$/m);
  });

  it("LA CLÉ D'UN CHEMIN EST SANS CASSE SOUS WINDOWS, ET NON AILLEURS", () => {
    expect(cleDuChemin("C:\\P\\Projet.json", "win32")).toBe(cleDuChemin("c:/p/projet.json", "win32"));
    expect(cleDuChemin("/p/Projet.json", "linux")).not.toBe(cleDuChemin("/p/projet.json", "linux"));
  });
});
