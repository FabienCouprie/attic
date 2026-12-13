// electron/ipc-maj.test.ts — La sauvegarde prise avant d'installer une mise à jour est demandée à une
// fenêtre d'atelier, et à une seule.
//
// LE DÉFAUT : à `update-downloaded`, la demande `maj:backup-demande` partait à la première fenêtre
// vivante de `BrowserWindow.getAllWindows()`. Cette liste rend aussi la fenêtre du journal et les
// boîtes de panne (D42-A), dont les préchargements n'écoutent pas ce canal. MESURÉ LE 2026-12-14 par
// une sonde sur Electron 43.8.3 (Windows, profil jetable) : la liste rend la plus récente d'abord, si
// bien que l'atelier A ouvert puis le journal, elle rend [journal, A] et la demande partait au journal.
// Rien n'était sauvegardé avant l'installation. Avec la correction, la demande va à A.
//
// L'ORDRE DE CETTE LISTE N'EST PAS DOCUMENTÉ : chaque cas tient sous les deux ordres, la plus récente
// d'abord et l'ordre d'ouverture. Sans la correction, chacun des deux ordres en fait tomber.
//
// LE JOURNAL ET LA BOÎTE SONT CEUX DE LEURS MODULES, ouverts par `fenetre-journal.cjs` et
// `boite-attic.cjs` sur la même fausse `BrowserWindow` que les ateliers.
import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require_ = createRequire(import.meta.url);
const { installerIpcMaj } = require_("./ipc-maj.cjs");
const { registreDesAteliers } = require_("./fenetres.cjs");
const { installerFenetreJournal } = require_("./fenetre-journal.cjs");
const { installerBoiteAttic } = require_("./boite-attic.cjs");
const { creerJournal } = require_("./journal-plantages.cjs");

const DEMANDE = "maj:backup-demande";

type Ordre = "recente" | "ouverture";
const ORDRES: [string, Ordre][] = [
  ["la plus récente d'abord, comme Electron 43.8.3", "recente"],
  ["dans l'ordre d'ouverture", "ouverture"],
];

const disqueMuet = {
  readFileSync: () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); },
  statSync: () => ({ size: 0 }), renameSync: () => {}, appendFileSync: () => {}, mkdirSync: () => {},
};

function montage(ordre: Ordre) {
  const app = new EventEmitter();
  const toutes: any[] = [];
  class FausseFenetre extends EventEmitter {
    options: any; detruite = false;
    webContents: any;
    loadURL = vi.fn(() => Promise.resolve()); show = vi.fn(); focus = vi.fn(); restore = vi.fn();
    constructor(options: any = {}) {
      super();
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), { send: vi.fn(), setWindowOpenHandler: vi.fn(), isCrashed: () => false });
      toutes.push(this);
      app.emit("browser-window-created", {}, this);
    }
    isDestroyed() { return this.detruite; }
    isVisible() { return true; }
    isMinimized() { return false; }
    close() { if (this.detruite) return; this.detruite = true; this.emit("closed"); }
    destroy() { this.close(); }
    static getAllWindows() {
      const vivantes = toutes.filter((w) => !w.detruite);
      return ordre === "recente" ? vivantes.reverse() : vivantes;
    }
  }
  const ipcMain = { handle: vi.fn(), on: vi.fn() };
  const etat = { langue: "fr", annoncee: false, theme: "black" };
  // DANS L'ORDRE DE `main.cjs` : le journal et les boîtes avant la première fenêtre.
  const journal = installerFenetreJournal({
    app, BrowserWindow: FausseFenetre, ipcMain, shell: { showItemInFolder: vi.fn() }, clipboard: { writeText: vi.fn() },
    journal: creerJournal({ dossier: "/profil", fs: disqueMuet }), etat, dev: false, dist: "/dist/journal.html",
  });
  const boites = installerBoiteAttic({
    BrowserWindow: FausseFenetre, ipcMain, dialog: { showMessageBox: vi.fn(async () => ({ response: 0 })) }, etat,
    dev: false, dist: "/dist/boite.html", minuter: () => 0, annuler: () => {},
  });
  const ateliers = registreDesAteliers();
  const autoUpdater = Object.assign(new EventEmitter(), { autoDownload: true, autoInstallOnAppQuit: false });
  installerIpcMaj({ ipcMain, BrowserWindow: FausseFenetre, autoUpdater, CHEMIN_SAUVEGARDE_MAJ: () => "/profil/maj.json", fenetresAtelier: ateliers.ouverts });

  // COMME `creerFenetre` DE `main.cjs` : une fenêtre sur la page d'Attic, inscrite au registre.
  const ouvrirAtelier = () => ateliers.inscrire(new FausseFenetre({ webPreferences: { preload: "/electron/preload.cjs" } }));
  const ouvrirJournal = () => { journal.ouvrir(); return toutes.at(-1); };
  // SANS FENÊTRE PARENTE, comme l'avertissement de la mort du processus graphique.
  const ouvrirBoite = () => { void boites.showMessageBox({ type: "warning", message: "…", buttons: ["OK"] }); return toutes.at(-1); };
  const telecharger = () => autoUpdater.emit("update-downloaded", { version: "9.9.9" });
  const demandes = (f: any) => f.webContents.send.mock.calls.filter(([canal]: [string]) => canal === DEMANDE).length;
  return { ouvrirAtelier, ouvrirJournal, ouvrirBoite, telecharger, demandes, journal, boites };
}

describe.each(ORDRES)("la sauvegarde demandée avant une mise à jour, la liste des fenêtres %s", (_libelle, ordre) => {
  it("L'ATELIER PUIS LE JOURNAL : LA DEMANDE VA À L'ATELIER, et au second quand le premier est fermé", () => {
    const m = montage(ordre);
    const a = m.ouvrirAtelier();
    const j = m.ouvrirJournal();
    expect(m.journal.estLeJournal(j.webContents)).toBe(true);
    m.telecharger();
    expect([m.demandes(a), m.demandes(j)], "[atelier A, journal]").toEqual([1, 0]);
    const b = m.ouvrirAtelier();
    a.close();
    m.telecharger();
    expect([m.demandes(b), m.demandes(j)], "A fermé : [atelier B, journal]").toEqual([1, 0]);
    expect(b.webContents.send).toHaveBeenCalledWith("maj:info", expect.objectContaining({ statut: "pret", version: "9.9.9" }));
  });

  it("UNE BOÎTE DE PANNE NE LA REÇOIT PAS NON PLUS (D42-A)", () => {
    const m = montage(ordre);
    const a = m.ouvrirAtelier();
    const boite = m.ouvrirBoite();
    expect(m.boites.estUneBoite(boite.webContents)).toBe(true);
    m.telecharger();
    expect([m.demandes(a), m.demandes(boite)], "[atelier A, boîte]").toEqual([1, 0]);
    const b = m.ouvrirAtelier();
    a.close();
    m.telecharger();
    expect([m.demandes(b), m.demandes(boite)], "A fermé : [atelier B, boîte]").toEqual([1, 0]);
  });

  it("À UNE SEULE FENÊTRE D'ATELIER, la plus ancienne encore ouverte : toutes lisent le même stockage", () => {
    const m = montage(ordre);
    const [a, b, c] = [m.ouvrirAtelier(), m.ouvrirAtelier(), m.ouvrirAtelier()];
    m.telecharger();
    expect([a, b, c].map(m.demandes)).toEqual([1, 0, 0]);
  });

  it("SANS FENÊTRE D'ATELIER, LA DEMANDE NE PART NULLE PART", () => {
    const m = montage(ordre);
    const boite = m.ouvrirBoite();
    m.telecharger();
    expect(m.demandes(boite)).toBe(0);
  });
});

describe("le registre des fenêtres d'atelier", () => {
  it("`main.cjs` INSCRIT CHAQUE FENÊTRE D'ATELIER, ET DONNE LE REGISTRE À LA MISE À JOUR", () => {
    // Sans le registre, `installerIpcMaj` lèverait dans un `try` muet : aucune sauvegarde, aucun mot.
    const code = readFileSync(new URL("./main.cjs", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    const creer = code.match(/async function creerFenetre\([\s\S]*?\n\}/)?.[0] ?? "";
    expect(creer, "`creerFenetre` introuvable").not.toBe("");
    expect(creer).toMatch(/const f = new BrowserWindow\([\s\S]*ateliers\.inscrire\(f\)/);
    expect(code).toMatch(/installerIpcMaj\(\{[^}]*fenetresAtelier:\s*ateliers\.ouverts[^}]*\}\)/);
  });

  it("les rend dans l'ordre d'ouverture ; une fenêtre fermée en sort, une détruite est sautée", () => {
    const fenetre = (detruite = false) => Object.assign(new EventEmitter(), { isDestroyed: () => detruite });
    const registre = registreDesAteliers();
    const [a, b] = [fenetre(), fenetre()];
    expect(registre.inscrire(a)).toBe(a);
    registre.inscrire(b);
    expect(registre.ouverts()).toEqual([a, b]);
    a.emit("closed");
    expect(registre.ouverts(), "sortie à sa fermeture, sans attendre d'être détruite").toEqual([b]);
    registre.inscrire(fenetre(true));
    expect(registre.ouverts()).toEqual([b]);
  });
});
