// electron/boite-attic.test.ts — La boîte du principal aux couleurs d'Attic (D42-A) : le contrat de
// `dialog.showMessageBox`, la boîte du système quand elle ne paraît pas, et ses canaux à elle seule.
// Avec la copie des couleurs des deux thèmes, que ses pages lisent hors de Vite.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require_ = createRequire(import.meta.url);
const { installerBoiteAttic, etatDeLaBoite, DELAI_MS, LARGEUR } = require_("./boite-attic.cjs");

function montage({ dev = false } = {}) {
  const toutes: any[] = [];
  class FausseFenetre extends EventEmitter {
    options: any; detruite = false; montree = false; taille: number[] = []; position: number[] = [];
    webContents: any;
    loadURL = vi.fn(() => Promise.resolve());
    focus = vi.fn(); center = vi.fn();
    constructor(options: any = {}) {
      super();
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() });
      toutes.push(this);
    }
    isDestroyed() { return this.detruite; }
    destroy() { if (this.detruite) return; this.detruite = true; this.emit("closed"); }
    show() { this.montree = true; }
    setContentSize(l: number, h: number) { this.taille = [l, h]; }
    getSize() { return this.taille; }
    setPosition(x: number, y: number) { this.position = [x, y]; }
    getBounds() { return { x: 100, y: 50, width: 1400, height: 860 }; }
  }
  const traitants = new Map<string, (...a: any[]) => unknown>();
  const ipcMain = { handle: (canal: string, f: (...a: any[]) => unknown) => traitants.set(canal, f) };
  const dialog = { showMessageBox: vi.fn(async () => ({ response: 1, checkboxChecked: false })) };
  const etat = { langue: "fr", theme: "violet" };
  const boite = installerBoiteAttic({ BrowserWindow: FausseFenetre, ipcMain, dialog, etat, dev, dist: "/dist/boite.html" });
  const appeler = (canal: string, sender: unknown, ...args: unknown[]) => traitants.get(canal)!({ sender }, ...args);
  const derniere = () => toutes.at(-1);
  return { boite, dialog, etat, appeler, toutes, derniere, FausseFenetre, traitants };
}

const OPTIONS = {
  type: "error", title: "Attic", message: "La page d'Attic s'est arrêtée (plantage).", detail: "Le graphe en cours est gardé.",
  buttons: ["Recharger", "Fermer la fenêtre"], defaultId: 0, cancelId: 0, noLink: true,
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("la boîte du principal aux couleurs d'Attic", () => {
  it("PARAÎT MODALE SUR SA FENÊTRE, une fois sa page peinte, à sa hauteur, et rend le bouton choisi", async () => {
    const m = montage();
    const parent = new m.FausseFenetre({ titre: "Attic" });
    const promesse = m.boite.showMessageBox(parent, OPTIONS);
    const b = m.derniere();
    expect(b.options).toMatchObject({ parent, modal: true, show: false, frame: false, skipTaskbar: true, alwaysOnTop: false, backgroundColor: "#1f1d3e" });
    expect(b.options.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, sandbox: true });
    expect(b.options.webPreferences.preload).toMatch(/preload-boite\.cjs$/);
    expect(b.loadURL).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/.*\/dist\/boite\.html$/));
    expect(b.montree, "montrée avant d'être peinte").toBe(false);
    expect(m.appeler("boite:etat", b.webContents)).toEqual({
      langue: "fr", theme: "violet", genre: "error", message: OPTIONS.message, detail: OPTIONS.detail,
      boutons: OPTIONS.buttons, defaut: 0, annuler: 0,
    });
    m.appeler("boite:prete", b.webContents, 171.4);
    expect(b.montree).toBe(true);
    expect(b.taille).toEqual([LARGEUR, 171]);
    expect(b.position).toEqual([100 + (1400 - LARGEUR) / 2, Math.round(50 + (860 - 171) / 3)]);
    m.appeler("boite:repondre", b.webContents, 1);
    expect(await promesse).toEqual({ response: 1, checkboxChecked: false });
    expect(b.detruite).toBe(true);
    expect(m.dialog.showMessageBox, "la boîte du système a paru aussi").not.toHaveBeenCalled();
  });

  it("SANS FENÊTRE D'ATTIC, elle reste devant, dans la barre des tâches, au milieu de l'écran", async () => {
    const m = montage();
    const promesse = m.boite.showMessageBox({ ...OPTIONS, type: "warning", buttons: ["Ouvrir le journal", "OK"], defaultId: 1, cancelId: 1 });
    const b = m.derniere();
    expect(b.options).toMatchObject({ modal: false, skipTaskbar: false, alwaysOnTop: true });
    expect(m.appeler("boite:etat", b.webContents)).toMatchObject({ genre: "warning", defaut: 1, annuler: 1 });
    m.appeler("boite:prete", b.webContents, 150);
    expect(b.center).toHaveBeenCalled();
    m.appeler("boite:repondre", b.webContents, 0);
    expect((await promesse).response).toBe(0);
  });

  it("FERMÉE AUTREMENT QUE PAR UN BOUTON, ou par un indice hors des boutons, elle vaut l'annulation", async () => {
    const m = montage();
    const fermee = m.boite.showMessageBox({ ...OPTIONS, cancelId: 1 });
    m.appeler("boite:prete", m.derniere().webContents, 150);
    m.derniere().destroy();
    expect((await fermee).response).toBe(1);
    const horsBornes = m.boite.showMessageBox({ ...OPTIONS, cancelId: 1 });
    m.appeler("boite:repondre", m.derniere().webContents, 7);
    expect((await horsBornes).response).toBe(1);
  });

  it(`PAS PARUE EN ${DELAI_MS} MS, LA BOÎTE DU SYSTÈME PREND SA PLACE, avec les mêmes options et la même fenêtre`, async () => {
    const m = montage();
    const parent = new m.FausseFenetre({ titre: "Attic" });
    const promesse = m.boite.showMessageBox(parent, OPTIONS);
    const b = m.derniere();
    await vi.advanceTimersByTimeAsync(DELAI_MS - 1);
    expect(m.dialog.showMessageBox).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(m.dialog.showMessageBox).toHaveBeenCalledWith(parent, OPTIONS);
    expect(b.detruite).toBe(true);
    expect(await promesse).toEqual({ response: 1, checkboxChecked: false });
    // Une page qui se réveille trop tard ne montre plus rien.
    m.appeler("boite:prete", b.webContents, 150);
    expect(b.montree).toBe(false);
  });

  it("SA PAGE MORTE OU PAS CHARGÉE, LA BOÎTE DU SYSTÈME LA REMPLACE, même déjà montrée", async () => {
    const m = montage();
    const morte = m.boite.showMessageBox(OPTIONS);
    m.appeler("boite:prete", m.derniere().webContents, 150);
    m.derniere().webContents.emit("render-process-gone", {}, { reason: "crashed" });
    expect(m.dialog.showMessageBox).toHaveBeenCalledWith(OPTIONS);
    expect((await morte).response).toBe(1);
    const pasChargee = m.boite.showMessageBox(OPTIONS);
    m.derniere().webContents.emit("did-fail-load", {}, -6, "ERR_FILE_NOT_FOUND", "file:///dist/boite.html", true);
    expect(m.dialog.showMessageBox).toHaveBeenCalledTimes(2);
    expect((await pasChargee).response).toBe(1);
  });

  it("UNE FENÊTRE QUI NE PEUT PAS SE CRÉER LAISSE LA BOÎTE DU SYSTÈME DIRE LE MESSAGE", async () => {
    const dialog = { showMessageBox: vi.fn(async () => ({ response: 0, checkboxChecked: false })) };
    const ipcMain = { handle: () => {} };
    const BrowserWindow = function () { throw new Error("le processus graphique est mort"); };
    const boite = installerBoiteAttic({ BrowserWindow, ipcMain, dialog, etat: { langue: "fr", theme: "black" }, dev: false });
    expect((await boite.showMessageBox(OPTIONS)).response).toBe(0);
    expect(dialog.showMessageBox).toHaveBeenCalledWith(OPTIONS);
  });

  it("LE SIGNAL LA FERME COMME UNE ANNULATION, et un signal déjà levé n'ouvre rien", async () => {
    const m = montage();
    const controle = new AbortController();
    const promesse = m.boite.showMessageBox({ ...OPTIONS, cancelId: 1, signal: controle.signal });
    const b = m.derniere();
    m.appeler("boite:prete", b.webContents, 150);
    controle.abort();
    expect((await promesse).response).toBe(1);
    expect(b.detruite).toBe(true);
    const avant = m.toutes.length;
    expect((await m.boite.showMessageBox({ ...OPTIONS, signal: controle.signal })).response).toBe(0);
    expect(m.toutes).toHaveLength(avant);
  });

  it("SES CANAUX NE RÉPONDENT QU'À UNE BOÎTE OUVERTE, et chacune ne lit que sa question", async () => {
    const m = montage();
    const intrus = { id: "page d'Attic" };
    const a = m.boite.showMessageBox({ ...OPTIONS, message: "première" });
    const ba = m.derniere();
    m.boite.showMessageBox({ ...OPTIONS, message: "seconde" });
    const bb = m.derniere();
    expect(m.appeler("boite:etat", intrus)).toBeNull();
    expect(m.appeler("boite:etat", ba.webContents).message).toBe("première");
    expect(m.appeler("boite:etat", bb.webContents).message).toBe("seconde");
    m.appeler("boite:repondre", intrus, 1);
    m.appeler("boite:prete", intrus, 100);
    expect(ba.detruite || bb.detruite || ba.montree || bb.montree).toBe(false);
    expect(m.boite.estUneBoite(ba.webContents)).toBe(true);
    m.appeler("boite:repondre", ba.webContents, 1);
    expect((await a).response).toBe(1);
    expect(m.boite.estUneBoite(ba.webContents)).toBe(false);
    expect(m.appeler("boite:etat", ba.webContents), "une boîte fermée répond encore").toBeNull();
    expect([...m.traitants.keys()].sort()).toEqual(["boite:etat", "boite:prete", "boite:repondre"]);
  });

  it("en développement, sa page vient du serveur de développement", () => {
    const m = montage({ dev: true });
    void m.boite.showMessageBox(OPTIONS);
    expect(m.derniere().loadURL).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\/localhost:\d+\/boite\.html$/));
  });
});

describe("ce que sa page reçoit", () => {
  it("des textes et des indices bornés ; le plan technique et le français quand rien d'autre n'est dit", () => {
    expect(etatDeLaBoite({ message: 7, buttons: [], defaultId: 3, cancelId: -1 }, {})).toEqual({
      langue: "fr", theme: "black", genre: "error", message: "7", detail: "", boutons: ["OK"], defaut: 0, annuler: 0,
    });
    expect(etatDeLaBoite({ type: "warning" }, { langue: "en", theme: "violet" })).toMatchObject({ langue: "en", theme: "violet", genre: "warning" });
  });

  it("plantages.cjs lui passe ses trois dialogues, à la place de la boîte du système", () => {
    const code = readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    expect(code).toMatch(/const boite = installerBoiteAttic\(\{[^}]*dialog[^}]*\}\);/);
    expect(code).toMatch(/installerEcouteurs\(\{[^}]*dialog: boite,/);
  });
});

/** Les variables d'un bloc CSS, de son ouverture à la première accolade fermante. */
function variables(css: string, ouverture: string): Map<string, string> {
  const debut = css.indexOf(ouverture);
  expect(debut, `bloc introuvable : ${ouverture}`).toBeGreaterThanOrEqual(0);
  const bloc = css.slice(debut, css.indexOf("}", debut));
  return new Map([...bloc.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

describe("les couleurs des fenêtres à part (public/fenetres-attic.css)", () => {
  const atelier = readFileSync(new URL("../src/ui/atelier.css", import.meta.url), "utf8");
  const copie = readFileSync(new URL("../public/fenetres-attic.css", import.meta.url), "utf8");

  it("SONT CELLES DES DEUX THÈMES DE atelier.css, valeur pour valeur", () => {
    for (const ouverture of [":root {", '[data-theme="black"] {']) {
      const source = variables(atelier, ouverture);
      const ici = variables(copie, ouverture);
      expect(ici.size, ouverture).toBeGreaterThan(12);
      for (const [nom, valeur] of ici) {
        if (nom === "--avertissement") continue;
        expect(valeur, `${ouverture} ${nom} a divergé de src/ui/atelier.css`).toBe(source.get(nom));
      }
    }
  });

  it("les pages du journal et de la boîte les chargent, et la boîte y prend ses fonds", () => {
    for (const page of ["journal.html", "boite.html"]) {
      expect(readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8"), page).toContain('<link rel="stylesheet" href="fenetres-attic.css">');
    }
    const fonds = readFileSync(new URL("./boite-attic.cjs", import.meta.url), "utf8").match(/const FONDS = \{ violet: "(#\w+)", black: "(#\w+)" \}/);
    expect(fonds?.slice(1)).toEqual([variables(copie, ":root {").get("--bg-surface"), variables(copie, '[data-theme="black"] {').get("--bg-surface")]);
  });
});
