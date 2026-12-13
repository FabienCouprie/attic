// electron/fenetre-journal.test.ts — La fenêtre du journal : une seule, à elle seule ses canaux, et
// fermée avec la dernière fenêtre d'Attic.
import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require_ = createRequire(import.meta.url);
const { installerFenetreJournal, PAGE } = require_("./fenetre-journal.cjs");
const { creerJournal } = require_("./journal-plantages.cjs");

const disqueMuet = {
  readFileSync: () => { throw Object.assign(new Error("ENOENT"), { code: "ENOENT" }); },
  statSync: () => ({ size: 0 }), renameSync: () => {}, appendFileSync: () => {}, mkdirSync: () => {},
};

function montage({ dev = false } = {}) {
  const app = new EventEmitter();
  const toutes: any[] = [];
  class FausseFenetre extends EventEmitter {
    options: any; detruite = false; visible = true; reduite = false;
    webContents: any;
    loadURL = vi.fn(); loadFile = vi.fn(); show = vi.fn(); focus = vi.fn(); restore = vi.fn();
    constructor(options: any = {}) {
      super();
      this.options = options;
      this.webContents = Object.assign(new EventEmitter(), { send: vi.fn(), setWindowOpenHandler: vi.fn(), isCrashed: () => false });
      toutes.push(this);
      app.emit("browser-window-created", {}, this);
    }
    isDestroyed() { return this.detruite; }
    isVisible() { return this.visible; }
    isMinimized() { return this.reduite; }
    close() { this.detruite = true; this.emit("closed"); }
    static getAllWindows() { return toutes.filter((w) => !w.detruite); }
  }
  const traitants = new Map<string, (...a: any[]) => unknown>();
  const ipcMain = { handle: (canal: string, f: (...a: any[]) => unknown) => traitants.set(canal, f) };
  const shell = { showItemInFolder: vi.fn() };
  const clipboard = { writeText: vi.fn() };
  const journal = creerJournal({ dossier: "/profil", fs: disqueMuet });
  const etat = { langue: "fr", annoncee: false };
  // DANS L'ORDRE DE `main.cjs` : la pose avant la première fenêtre, sans quoi celle-ci échapperait
  // à « browser-window-created » et le journal ne se fermerait pas avec elle.
  const f = installerFenetreJournal({ app, BrowserWindow: FausseFenetre, ipcMain, shell, clipboard, journal, etat, dev, dist: "/dist/journal.html" });
  const attic = new FausseFenetre({ titre: "Attic" });
  const appeler = (canal: string, sender: unknown, ...args: unknown[]) => traitants.get(canal)!({ sender }, ...args);
  const leJournal = () => toutes.find((w) => w.options.webPreferences?.preload?.endsWith("preload-journal.cjs"));
  return { app, attic, f, journal, etat, appeler, leJournal, shell, clipboard, toutes, FausseFenetre };
}

describe("la fenêtre du journal", () => {
  it("s'ouvre une seule fois, sur sa page, avec son préchargement en bac à sable", () => {
    const m = montage();
    m.appeler("journal:ouvrir", m.attic.webContents);
    m.appeler("journal:ouvrir", m.attic.webContents);
    const j = m.leJournal();
    expect(m.toutes.filter((w) => w === j)).toHaveLength(1);
    expect(m.toutes).toHaveLength(2);
    expect(j.options.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, sandbox: true });
    expect(j.loadURL).toHaveBeenCalledWith(pathToFileURL("/dist/journal.html").href);
    expect(j.loadFile).not.toHaveBeenCalled();
    expect(j.focus).toHaveBeenCalledTimes(1);
    expect(m.f.estLeJournal(j.webContents)).toBe(true);
    expect(m.f.estLeJournal(m.attic.webContents)).toBe(false);
  });

  it("charge la page du serveur de développement en développement", () => {
    const m = montage({ dev: true });
    m.appeler("journal:ouvrir", m.attic.webContents);
    expect(m.leJournal().loadURL).toHaveBeenCalledWith(`http://localhost:5175/${PAGE}`);
  });

  it("ne sert ses canaux qu'à elle : l'application ne lit pas le journal par là", async () => {
    const m = montage();
    m.appeler("journal:ouvrir", m.attic.webContents);
    const j = m.leJournal();
    expect(await m.appeler("journal:etat", m.attic.webContents)).toBeNull();
    m.appeler("journal:copier", m.attic.webContents, "volé");
    m.appeler("journal:ouvrir-dossier", m.attic.webContents);
    expect(m.clipboard.writeText).not.toHaveBeenCalled();
    expect(m.shell.showItemInFolder).not.toHaveBeenCalled();
    const etat: any = await m.appeler("journal:etat", j.webContents);
    expect(etat.langue).toBe("fr");
    expect(etat.niveaux).toEqual(["erreur", "avertissement", "info", "detail"]);
    expect(etat.textes["page.titre"]).toBe("Journal d'Attic");
    m.appeler("journal:copier", j.webContents, "texte");
    expect(m.clipboard.writeText).toHaveBeenCalledWith("texte");
  });

  it("envoie chaque entrée à la fenêtre ouverte", () => {
    const m = montage();
    m.appeler("journal:ouvrir", m.attic.webContents);
    m.journal.noter({ niveau: "detail", source: "console-page", message: "x", ephemere: true });
    expect(m.leJournal().webContents.send).toHaveBeenCalledWith("journal:entree", expect.objectContaining({ message: "x" }));
  });

  it("se ferme avec la dernière fenêtre d'Attic, pour que l'application quitte", () => {
    const m = montage();
    m.appeler("journal:ouvrir", m.attic.webContents);
    const j = m.leJournal();
    m.attic.close();
    expect(j.isDestroyed()).toBe(true);
  });

  it("reste ouverte tant qu'une autre fenêtre d'Attic vit", () => {
    const m = montage();
    const seconde = new m.FausseFenetre({ titre: "Attic 2" });
    m.appeler("journal:ouvrir", m.attic.webContents);
    m.attic.close();
    expect(m.leJournal().isDestroyed()).toBe(false);
    seconde.close();
    expect(m.leJournal().isDestroyed()).toBe(true);
  });
});

describe("les erreurs non vues", () => {
  it("montent dans la barre quand le journal est fermé, et l'ouvrir les marque vues", () => {
    const m = montage();
    m.journal.noter({ niveau: "erreur", source: "page", message: "a" });
    m.journal.noter({ niveau: "avertissement", source: "processus", message: "b" });
    m.journal.noter({ niveau: "erreur", source: "principal", message: "c" });
    expect(m.attic.webContents.send.mock.calls).toEqual([["journal:non-vues", 1], ["journal:non-vues", 2]]);
    m.appeler("journal:ouvrir", m.attic.webContents);
    expect(m.journal.nonVues()).toBe(0);
    expect(m.attic.webContents.send).toHaveBeenLastCalledWith("journal:non-vues", 0);
    // LA FENÊTRE DU JOURNAL NE REÇOIT PAS SA PROPRE PASTILLE.
    expect(m.leJournal().webContents.send).not.toHaveBeenCalledWith("journal:non-vues", expect.anything());
  });

  it("ne sont pas envoyées à une fenêtre dont le rendu est mort", () => {
    // VU DANS L'APPLICATION LE 2026-12-12 : l'envoi faisait écrire à Electron « Render frame was
    // disposed » sur la console, qui revenait au journal en avertissement parasite.
    const m = montage();
    m.attic.webContents.isCrashed = () => true;
    m.journal.noter({ niveau: "erreur", source: "page", message: "Page arrêtée" });
    expect(m.attic.webContents.send).not.toHaveBeenCalled();
    expect(m.journal.nonVues()).toBe(1);
  });

  it("sont vues aussitôt quand le journal est à l'écran, et pas quand il est réduit", () => {
    const m = montage();
    m.appeler("journal:ouvrir", m.attic.webContents);
    m.journal.noter({ niveau: "erreur", source: "page", message: "vue" });
    expect(m.journal.nonVues()).toBe(0);
    m.leJournal().reduite = true;
    m.journal.noter({ niveau: "erreur", source: "page", message: "pas vue" });
    expect(m.journal.nonVues()).toBe(1);
  });

  it("« journal:suivre » rend le compte et retient la langue de l'interface", async () => {
    const m = montage();
    m.journal.noter({ niveau: "erreur", source: "page", message: "a" });
    expect(await m.appeler("journal:suivre", m.attic.webContents, "en")).toEqual({ nonVues: 1 });
    expect(m.etat).toEqual({ langue: "en", annoncee: true });
    await m.appeler("journal:suivre", m.attic.webContents, "klingon");
    expect(m.etat.langue).toBe("en");
  });

  it("« journal:suivre » retient aussi le thème, l'envoie au journal ouvert, qui s'ouvre à ses couleurs (D42-A, D45-A)", async () => {
    const m = montage();
    await m.appeler("journal:suivre", m.attic.webContents, "fr", "violet");
    expect((m.etat as { theme?: string }).theme).toBe("violet");
    m.appeler("journal:ouvrir", m.attic.webContents);
    const j = m.leJournal();
    expect(j.options.backgroundColor, "le fond du violet, --bg-app").toBe("#17162f");
    expect(((await m.appeler("journal:etat", j.webContents)) as { theme: string }).theme).toBe("violet");
    await m.appeler("journal:suivre", m.attic.webContents, "fr", "black");
    expect(j.webContents.send).toHaveBeenCalledWith("journal:theme", "black");
    j.webContents.send.mockClear();
    await m.appeler("journal:suivre", m.attic.webContents, "fr", "black");
    await m.appeler("journal:suivre", m.attic.webContents, "fr", "<script>");
    expect(j.webContents.send, "un thème inchangé ou inconnu ne s'envoie pas").not.toHaveBeenCalledWith("journal:theme", expect.anything());
    expect((m.etat as { theme?: string }).theme).toBe("black");
  });
});
