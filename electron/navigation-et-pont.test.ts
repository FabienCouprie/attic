// electron/navigation-et-pont.test.ts — Une fenêtre ne quitte pas les pages de l'application, et le pont
// ne répond qu'à elles.
//
// Les gardes de `navigation-et-pont.cjs` sur des contenus simulés, puis leur pose : `main.cjs` les
// installe avant le premier canal, la fenêtre écrit ses préférences, et chaque page livrée est connue.
// Ce que ces cas ne disent pas, qu'Electron émet bien ces événements sur un vrai clic, l'épreuve
// `tests-e2e/navigation-et-pont-dans-application.spec.ts` le mesure.
import { describe, it, expect, vi } from "vitest";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const require_ = createRequire(import.meta.url);
const {
  PAGES, SOUS_CADRES, REFUS, estPageDeLApplication, garderLePont, garderLaNavigation, installerNavigationEtPont,
} = require_("./navigation-et-pont.cjs");
const { ADRESSE_DE_DEVELOPPEMENT } = require_("./fenetres.cjs");

const DIST = join(tmpdir(), "attic epreuve", "dist");
const CONSTRUIT = { dev: false, dossierDist: DIST, adresseDev: ADRESSE_DE_DEVELOPPEMENT };
const DEVELOPPEMENT = { ...CONSTRUIT, dev: true };
const page = (nom: string) => pathToFileURL(join(DIST, nom)).href;
const permise = (url: string, contexte: typeof CONSTRUIT & { plateforme?: string } = CONSTRUIT) =>
  estPageDeLApplication(url, contexte);

describe("ce qu'est une page de l'application", () => {
  it("construite : index.html et journal.html sous dist/, quelles que soient la requête et le fragment", () => {
    expect(permise(page("index.html"))).toBe(true);
    expect(permise(`${page("index.html")}?fenetre=nouvelle`)).toBe(true);
    expect(permise(`${page("index.html")}#vue`)).toBe(true);
    expect(permise(page("journal.html"))).toBe(true);
    expect(permise(`${page("assets")}/../index.html`)).toBe(true);
    expect(permise(`${page("assets")}/../../dist/journal.html`)).toBe(true);
    expect(permise(`${page("assets")}/../../ailleurs/index.html`)).toBe(false);
  });

  it("construite : RIEN D'AUTRE, ni un autre fichier local, ni le web, ni le serveur de développement", () => {
    for (const url of [
      page("cadre-noeud.html"), page("assets/index.js"), page("index.html.html"),
      pathToFileURL(join(tmpdir(), "attic epreuve", "dist-x", "index.html")).href,
      pathToFileURL(join(tmpdir(), "ailleurs", "index.html")).href,
      "http://127.0.0.1:5341/index.html", `${ADRESSE_DE_DEVELOPPEMENT}/`, "https://example.org/",
      "data:text/html,<p>x</p>", "about:blank", "javascript:void 0", "pas une adresse", "",
    ]) expect(permise(url), url).toBe(false);
  });

  it("construite : le chemin se compare sans casse sous Windows, et à la lettre ailleurs", () => {
    const criee = page("index.html").replace(/^file:\/\//, "").toUpperCase();
    expect(permise(`file://${criee}`, { ...CONSTRUIT, plateforme: "win32" })).toBe(true);
    expect(permise(`file://${criee}`, { ...CONSTRUIT, plateforme: "linux" })).toBe(false);
  });

  it("en développement : l'origine du serveur de développement, et elle seule", () => {
    for (const url of [`${ADRESSE_DE_DEVELOPPEMENT}/`, `${ADRESSE_DE_DEVELOPPEMENT}/?fenetre=nouvelle`, `${ADRESSE_DE_DEVELOPPEMENT}/journal.html`]) {
      expect(permise(url, DEVELOPPEMENT), url).toBe(true);
    }
    const { port } = new URL(ADRESSE_DE_DEVELOPPEMENT);
    for (const url of [`http://localhost:${Number(port) + 1}/`, `http://127.0.0.1:${port}/`, `https://localhost:${port}/`,
      `ws://localhost:${port}/`, page("index.html")]) {
      expect(permise(url, DEVELOPPEMENT), url).toBe(false);
    }
  });
});

/** Un contenu web simulé, l'événement qu'Electron lui passe, et ce que la garde en a fait. */
function contenuGarde() {
  const contenu = new EventEmitter();
  const shell = { openExternal: vi.fn(async () => {}) };
  const journal = { warn: vi.fn() };
  garderLaNavigation(contenu, (url: string) => permise(url), { shell, journal });
  const naviguer = (evenementNom: string, url: string, isMainFrame = true) => {
    const e = { url, isMainFrame, preventDefault: vi.fn() };
    contenu.emit(evenementNom, e);
    return e.preventDefault.mock.calls.length > 0;
  };
  return { contenu, shell, journal, naviguer };
}

describe("la garde de navigation", () => {
  it("laisse aller la fenêtre d'une page de l'application à une autre", () => {
    const { naviguer, shell } = contenuGarde();
    expect(naviguer("will-navigate", `${page("index.html")}?fenetre=nouvelle`)).toBe(false);
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("REFUSE UNE ADRESSE WEB, ET L'OUVRE DANS LE NAVIGATEUR DU SYSTÈME", () => {
    const { naviguer, shell, journal } = contenuGarde();
    expect(naviguer("will-navigate", "https://example.org/notice")).toBe(true);
    expect(shell.openExternal).toHaveBeenCalledWith("https://example.org/notice");
    expect(journal.warn).toHaveBeenCalledTimes(1);
  });

  it("REFUSE UN FICHIER LOCAL HORS DE L'APPLICATION, SANS RIEN OUVRIR", () => {
    const { naviguer, shell } = contenuGarde();
    expect(naviguer("will-navigate", pathToFileURL(join(tmpdir(), "piege.html")).href)).toBe(true);
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("REFUSE UNE REDIRECTION HORS DE L'APPLICATION, sans l'ouvrir : elle ne vient pas d'un geste", () => {
    const { naviguer, shell } = contenuGarde();
    expect(naviguer("will-redirect", "https://example.org/")).toBe(true);
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("laisse les sous-cadres, qui n'ont pas de pont, et les outils de développement", () => {
    const { naviguer } = contenuGarde();
    expect(naviguer("will-redirect", "https://example.org/", false)).toBe(false);
    expect(naviguer("will-navigate", "devtools://devtools/bundled/devtools_app.html")).toBe(false);
  });

  it("lit l'adresse de l'ancienne signature quand l'événement ne la porte pas", () => {
    const { contenu } = contenuGarde();
    const e = { preventDefault: vi.fn() };
    contenu.emit("will-navigate", e, "https://example.org/");
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it("est posée sur tout contenu web que l'application crée", () => {
    const app = new EventEmitter();
    const ipcMain = Object.assign(new EventEmitter(), { handle: vi.fn() });
    installerNavigationEtPont({ app, ipcMain, shell: { openExternal: vi.fn() }, ...CONSTRUIT, journal: { warn: vi.fn() } });
    const contenu = new EventEmitter();
    app.emit("web-contents-created", {}, contenu);
    expect(contenu.listenerCount("will-navigate")).toBe(1);
    expect(contenu.listenerCount("will-redirect")).toBe(1);
  });
});

/** Un `ipcMain` qui se conduit comme celui d'Electron : `handleOnce` passe par `this.handle`. */
/** Un traitement de canal : ses arguments sont ceux du rendu, que rien ne type, comme chez Electron. */
type Traitement = (e: unknown, ...a: any[]) => unknown;

class FauxIpcMain extends EventEmitter {
  traitements = new Map<string, Traitement>();
  handle = (canal: string, f: Traitement) => { this.traitements.set(canal, f); };
  handleOnce = (canal: string, f: Traitement) => {
    this.handle(canal, (e, ...a) => { this.traitements.delete(canal); return f(e, ...a); });
  };
  invoquer(canal: string, e: unknown, ...a: unknown[]) { return this.traitements.get(canal)!(e, ...a); }
}

const DE_L_APPLICATION = () => ({ senderFrame: { url: page("index.html"), parent: null }, returnValue: undefined as unknown });
const ETRANGER = () => ({ senderFrame: { url: "http://127.0.0.1:5341/x.html", parent: null }, returnValue: undefined as unknown });
const SOUS_CADRE = () => ({ senderFrame: { url: page("index.html"), parent: {} }, returnValue: undefined as unknown });

function pontGarde() {
  const ipcMain = new FauxIpcMain();
  const journal = { warn: vi.fn() };
  garderLePont(ipcMain, (url: string) => permise(url), journal);
  return { ipcMain, journal };
}

describe("l'enveloppe du pont", () => {
  it("un canal répond au cadre principal d'une page de l'application", async () => {
    const { ipcMain } = pontGarde();
    ipcMain.handle("c", (_e: unknown, x: number) => x * 2);
    expect(await ipcMain.invoquer("c", DE_L_APPLICATION(), 21)).toBe(42);
  });

  it("REFUSE UNE AUTRE PAGE, UN SOUS-CADRE, ET UN CADRE DISPARU OU ILLISIBLE, sans appeler le canal", () => {
    const { ipcMain } = pontGarde();
    const traitement = vi.fn();
    ipcMain.handle("c", traitement);
    const illisible = { get senderFrame() { throw new Error("Render frame was disposed"); } };
    for (const e of [ETRANGER(), SOUS_CADRE(), { senderFrame: null }, illisible, undefined]) {
      expect(() => ipcMain.invoquer("c", e)).toThrow(REFUS);
    }
    expect(traitement).not.toHaveBeenCalled();
  });

  it("dit chaque refus une fois par canal et par origine, sans le chemin, et nomme un fichier comme tel", () => {
    const { ipcMain, journal } = pontGarde();
    ipcMain.handle("c", vi.fn());
    for (let i = 0; i < 3; i++) expect(() => ipcMain.invoquer("c", ETRANGER())).toThrow();
    expect(journal.warn).toHaveBeenCalledTimes(1);
    expect(journal.warn.mock.calls[0][0]).toContain("http://127.0.0.1:5341");
    expect(journal.warn.mock.calls[0][0]).not.toContain("x.html");
    const fichier = { senderFrame: { url: pathToFileURL(join(tmpdir(), "piege.html")).href, parent: null } };
    expect(() => ipcMain.invoquer("c", fichier)).toThrow();
    expect(journal.warn.mock.calls[1][0]).toContain("un fichier hors de l'application");
    expect(journal.warn.mock.calls[1][0]).not.toContain("piege");
  });

  it("handleOnce passe par l'enveloppe, une seule fois", () => {
    const { ipcMain } = pontGarde();
    ipcMain.handleOnce("c", () => "servi");
    expect(() => ipcMain.invoquer("c", ETRANGER())).toThrow(REFUS);
    expect(ipcMain.invoquer("c", DE_L_APPLICATION())).toBe("servi");
    expect(ipcMain.traitements.has("c")).toBe(false);
  });

  it("garde l'emballage déjà posé par main.cjs : il tourne AUTOUR, et le canal refusé n'est pas atteint", () => {
    // L'ORDRE EST CELUI-LÀ, et non l'inverse : l'emballage posé le premier enregistre le traitement
    // qu'il reçoit, qui est déjà l'enveloppe. Dans `main.cjs`, ce sont le propriétaire des travaux et,
    // s'il est armé, le relevé des chemins : ni l'un ni l'autre n'atteint le canal.
    const ipcMain = new FauxIpcMain();
    const autour = vi.fn();
    const brut = ipcMain.handle;
    ipcMain.handle = (canal, f) => brut(canal, (e, ...a) => { autour(); return f(e, ...a); });
    garderLePont(ipcMain, (url: string) => permise(url), { warn: vi.fn() });
    const traitement = vi.fn(() => "ok");
    ipcMain.handle("c", traitement);
    expect(() => ipcMain.invoquer("c", ETRANGER())).toThrow(REFUS);
    expect(traitement).not.toHaveBeenCalled();
    expect(ipcMain.invoquer("c", DE_L_APPLICATION())).toBe("ok");
    expect(autour).toHaveBeenCalledTimes(2);
  });

  it("UN MESSAGE REFUSÉ N'EST PAS TRANSMIS, ET UN APPEL SYNCHRONE REÇOIT null au lieu d'attendre", () => {
    const { ipcMain } = pontGarde();
    const ecouteur = vi.fn((e: { returnValue: unknown }) => { e.returnValue = "sauvegarde"; });
    ipcMain.on("s", ecouteur);
    const etranger = ETRANGER();
    ipcMain.emit("s", etranger);
    expect(ecouteur).not.toHaveBeenCalled();
    expect(etranger.returnValue).toBeNull();
    const ami = DE_L_APPLICATION();
    ipcMain.emit("s", ami);
    expect(ami.returnValue).toBe("sauvegarde");
  });

  it("removeListener et off retirent un écouteur par son original, comme fermeture-sauvegarde le fait", () => {
    const { ipcMain } = pontGarde();
    const a = vi.fn();
    const b = vi.fn();
    ipcMain.on("p", a);
    ipcMain.addListener("p", b);
    ipcMain.removeListener("p", a);
    ipcMain.off("p", b);
    expect(ipcMain.listenerCount("p")).toBe(0);
  });

  it("once : un message refusé ne le consomme pas, le premier accepté le retire", () => {
    const { ipcMain } = pontGarde();
    const f = vi.fn();
    ipcMain.once("o", f);
    ipcMain.emit("o", ETRANGER());
    expect(ipcMain.listenerCount("o")).toBe(1);
    ipcMain.emit("o", DE_L_APPLICATION());
    ipcMain.emit("o", DE_L_APPLICATION());
    expect(f).toHaveBeenCalledTimes(1);
    expect(ipcMain.listenerCount("o")).toBe(0);
    ipcMain.once("o", f);
    ipcMain.removeListener("o", f);
    expect(ipcMain.listenerCount("o")).toBe(0);
  });
});

/** Le code seul : un nom cité en commentaire n'est pas un appel. */
const codeSeul = (texte: string) => texte
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/(\s)\/\/.*$/, "$1")).join("\n");
const lire = (nom: string) => readFileSync(new URL(nom, import.meta.url), "utf8");
const MODULES = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".cjs"));

describe("la pose, dans main.cjs et dans les fenêtres", () => {
  const principal = codeSeul(lire("./main.cjs"));

  it("L'ENVELOPPE EST POSÉE AVANT LE PREMIER CANAL, ceux du journal compris", () => {
    const pose = principal.indexOf("installerNavigationEtPont(");
    const premiers = [
      principal.indexOf("installerPlantages("),
      principal.search(/ipcMain\.(handle|on)\(\s*["'`]/),
      principal.search(/installerIpc\w*\(/),
    ];
    expect(pose, "main.cjs ne pose plus la garde").toBeGreaterThan(-1);
    for (const i of premiers) {
      expect(i, "un repère a disparu : ce cas ne garde plus rien").toBeGreaterThan(-1);
      expect(pose).toBeLessThan(i);
    }
  });

  it("AUCUN MODULE NE POSE DE CANAL EN SE CHARGEANT, NI SUR LE PONT D'UN SEUL CONTENU", () => {
    // `main.cjs` charge ses modules avant de poser l'enveloppe : un canal enregistré au chargement lui
    // échapperait. `webContents.ipc` est un second pont, par contenu, que l'enveloppe ne voit pas.
    // `main.cjs` pose les siens à son premier niveau, mais après l'enveloppe : le cas d'avant le tient.
    for (const nom of MODULES) {
      const code = codeSeul(lire(`./${nom}`));
      if (nom !== "main.cjs") expect(code, nom).not.toMatch(/^(electron\.)?ipcMain\.\w+\(/m);
      expect(code, nom).not.toMatch(/\.ipc\.(handle|handleOnce|on|once|addListener|prependListener)\(/);
    }
  });

  it("LA FENÊTRE PRINCIPALE ÉCRIT SON BAC À SABLE ET REFUSE DE NAVIGUER AU DÉPÔT", () => {
    const preferences = principal.match(/webPreferences:\s*\{[^}]*preload\.cjs[^}]*\}/)?.[0] ?? "";
    expect(preferences, "préférences de la fenêtre principale introuvables").not.toBe("");
    expect(preferences).toMatch(/sandbox:\s*true/);
    expect(preferences).toMatch(/navigateOnDragDrop:\s*false/);
  });

  it("toute fenêtre qui porte un préchargement est en bac à sable, et aucune ne rouvre une porte", () => {
    let vues = 0;
    for (const nom of MODULES) {
      const code = codeSeul(lire(`./${nom}`));
      for (const m of code.matchAll(/webPreferences:\s*\{[^}]*\}/g)) {
        if (!/preload:/.test(m[0])) continue;
        vues += 1;
        expect(m[0], nom).toMatch(/sandbox:\s*true/);
      }
      expect(code, nom).not.toMatch(/(navigateOnDragDrop|nodeIntegrationInSubFrames|webviewTag|nodeIntegration):\s*true|sandbox:\s*false/);
    }
    expect(vues, "aucune fenêtre lue : ce cas ne garde plus rien").toBeGreaterThanOrEqual(2);
  });

  it("CHAQUE PAGE LIVRÉE EST UNE PAGE DE FENÊTRE OU UN SOUS-CADRE DÉCLARÉ, et rien d'autre n'y est inscrit", () => {
    const livrees = ["index.html", ...readdirSync(new URL("../public/", import.meta.url)).filter((f) => f.endsWith(".html"))];
    expect(livrees.filter((p) => !PAGES.includes(p) && !SOUS_CADRES.includes(p)),
      "page livrée inconnue de navigation-et-pont.cjs : son pont lui serait refusé").toEqual([]);
    for (const p of [...PAGES, ...SOUS_CADRES]) {
      expect(p === "index.html" ? existsSync(new URL("../index.html", import.meta.url)) : livrees.includes(p), p).toBe(true);
    }
  });

  it("l'adresse du serveur de développement n'est écrite qu'une fois", () => {
    const ou = MODULES.filter((nom) => codeSeul(lire(`./${nom}`)).includes(ADRESSE_DE_DEVELOPPEMENT));
    expect(ou).toEqual(["fenetres.cjs"]);
  });
});
