// electron/boite-du-lancement.test.ts — Une seule boîte dit, au lancement, tout ce que la séance précédente
// a laissé (demande de Fabien du 2026-12-19).
//
// Mesuré avant, dans Electron : une séance tuée figée pendant une écriture ouvrait deux boîtes l'une
// par-dessus l'autre, celle du blocage (D68-A) et celle de l'écriture coupée (D71-A), chacune sur son
// propre écouteur. Le dernier cas part des deux traces qu'une telle séance laisse sur le disque, son
// journal et son registre.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const { creerBoiteDuLancement, optionsDesPropos } = exiger("./boite-du-lancement.cjs");
const { proposDeLaMortFigee, lignesDeBlocage } = exiger("./veilleur-principal.cjs");
const { proposDesConstats, DOSSIER_DU_REGISTRE } = exiger("./ecritures-interrompues.cjs");
const T = exiger("./plantages-textes.cjs");

type Formuler = (cle: string, valeurs?: Record<string, unknown>) => string;
const enLangue = (langue: string): Formuler => (cle, valeurs) => T.formuler(langue, cle, valeurs);
const apres = () => new Promise((r) => setTimeout(r, 0));

function fenetre(detruite = false) {
  return { webContents: new EventEmitter(), isDestroyed: () => detruite };
}

function monter({ estAEcarter = undefined as ((c: unknown) => boolean) | undefined, reponse = 1 } = {}) {
  const app = new EventEmitter();
  const etat = { langue: "fr" };
  const boite = { showMessageBox: vi.fn((_fenetre: unknown, _options: Record<string, unknown>) => Promise.resolve({ response: reponse })) };
  const ouvrirJournal = vi.fn();
  const lancement = creerBoiteDuLancement({ app, boite, ouvrirJournal, estAEcarter, formuler: (cle: string, v?: Record<string, unknown>) => T.formuler(etat.langue, cle, v) });
  const naitre = (f = fenetre()) => { app.emit("browser-window-created", {}, f); return f; };
  return { app, etat, boite, ouvrirJournal, lancement, naitre };
}

describe("la boîte du lancement", () => {
  it("PARAÎT UNE FOIS, sur la première fenêtre chargée, avec l'heure du blocage", () => {
    const { app, boite, lancement, naitre } = monter();
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    // Deux fenêtres créées avant qu'aucune ne soit chargée, comme deux fenêtres rouvertes à la relance.
    const f1 = naitre();
    const f2 = naitre();
    expect(boite.showMessageBox, "pas avant que la page soit chargée").not.toHaveBeenCalled();
    f2.webContents.emit("did-finish-load");
    f1.webContents.emit("did-finish-load");
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox).toHaveBeenCalledTimes(1);
    const [parent, options] = boite.showMessageBox.mock.calls[0];
    expect(parent).toBe(f2);
    expect(options).toMatchObject({ type: "warning", title: "Attic", message: "Attic s'est arrêtée pendant qu'elle était occupée, depuis 21:33:04.",
      buttons: ["Ouvrir le journal", "OK"], defaultId: 1, cancelId: 1, noLink: true });
    expect(options.detail).toBe(T.formuler("fr", "dialogue.figee.detail"));
    expect(app.listenerCount("browser-window-created"), "une fois dite, plus d'écouteur").toBe(0);
  });

  it("DEUX PROPOS, UNE BOÎTE : le message du premier, et les deux détails", () => {
    const { app, boite, lancement, naitre } = monter();
    const constats =[{ etat: "absent", fichier: "C:\\x\\export.wav", temporaire: "C:\\x\\export.wav.1-a-1.attic-tmp", octets: 154 }];
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    lancement.ajouter((formuler: Formuler) => proposDesConstats(constats, formuler));
    naitre().webContents.emit("did-finish-load");
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox).toHaveBeenCalledTimes(1);
    const [, options] = boite.showMessageBox.mock.calls[0];
    expect(options.message).toBe("Attic s'est arrêtée pendant qu'elle était occupée, depuis 21:33:04.");
    const paragraphes = String(options.detail).split("\n\n");
    expect(paragraphes).toHaveLength(2);
    expect(paragraphes[0]).toContain("peut manquer au graphe");
    expect(paragraphes[1]).toContain("L'écriture de C:\\x\\export.wav n'avait pas fini");
    expect(app.listenerCount("browser-window-created"), "un seul écouteur pour les deux, parti avec la boîte").toBe(0);
  });

  it("sans propos, ni boîte ni écouteur", () => {
    const { app, boite, naitre } = monter();
    expect(app.listenerCount("browser-window-created")).toBe(0);
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox).not.toHaveBeenCalled();
  });

  it("saute le journal, les boîtes et une fenêtre détruite, et paraît sur la fenêtre suivante", () => {
    const journal = fenetre();
    const { boite, lancement, naitre } = monter({ estAEcarter: (c) => c === journal.webContents });
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    naitre(journal).webContents.emit("did-finish-load");
    naitre(fenetre(true)).webContents.emit("did-finish-load");
    expect(boite.showMessageBox).not.toHaveBeenCalled();
    const f = naitre();
    f.webContents.emit("did-finish-load");
    expect(boite.showMessageBox.mock.calls[0][0]).toBe(f);
  });

  it("« Ouvrir le journal » l'ouvre, « OK » non, et une boîte qui échoue ne lève pas", async () => {
    for (const [reponse, ouvert] of [[0, 1], [1, 0]] as const) {
      const { ouvrirJournal, lancement, naitre } = monter({ reponse });
      lancement.ajouter(proposDeLaMortFigee("21:33:04"));
      naitre().webContents.emit("did-finish-load");
      await apres();
      expect(ouvrirJournal).toHaveBeenCalledTimes(ouvert);
    }
    const { boite, ouvrirJournal, lancement, naitre } = monter();
    boite.showMessageBox.mockImplementation(() => Promise.reject(new Error("fenêtre fermée")));
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    naitre().webContents.emit("did-finish-load");
    await apres();
    expect(ouvrirJournal).not.toHaveBeenCalled();
  });

  it("parle la langue du moment où elle paraît", () => {
    const { etat, boite, lancement, naitre } = monter();
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    etat.langue = "en";
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox.mock.calls[0][1].message).toBe("Attic stopped while it was busy, since 21:33:04.");
  });

  it("`dire` montre tout de suite un seul propos, sur la fenêtre donnée, sans toucher à ceux du lancement", () => {
    const { boite, lancement, naitre } = monter();
    lancement.ajouter(proposDeLaMortFigee("21:33:04"));
    const f = fenetre();
    lancement.dire(f, () => ({ message: "un lot", detail: "son détail" }));
    expect(boite.showMessageBox.mock.calls).toEqual([[f, optionsDesPropos([{ message: "un lot", detail: "son détail" }], enLangue("fr"))]]);
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox).toHaveBeenCalledTimes(2);
    expect(boite.showMessageBox.mock.calls[1][1].message).toContain("occupée");
  });
});

describe("après une séance tuée figée pendant une écriture", () => {
  let profil: string;
  beforeEach(() => { profil = fs.mkdtempSync(join(tmpdir(), "attic-boite-du-lancement-")); });
  afterEach(() => { fs.rmSync(profil, { recursive: true, force: true }); });

  it("plantages.cjs ajoute la mort figée AVANT les écritures : la cause donne le message", () => {
    const source = fs.readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    const boite = source.indexOf("const boiteDuLancement = creerBoiteDuLancement({");
    const mort = source.indexOf("boiteDuLancement.ajouter(proposDeLaMortFigee(");
    const ecritures = source.indexOf("lancement: boiteDuLancement,");
    expect(boite).toBeGreaterThan(0);
    expect(mort).toBeGreaterThan(boite);
    expect(ecritures).toBeGreaterThan(mort);
    expect(source).toMatch(/if \(interruption && interruption\.cle === "seance\.interrompue\.figee"\) \{\s*boiteDuLancement\.ajouter\(/);
  });

  it("les deux constats du disque donnent une boîte et deux lignes au journal", () => {
    // Ce que laisse la mort : une ligne `principal.fige` sans fin, et une inscription avec son temporaire.
    const { creerJournal, seancePrecedente } = exiger("./journal-plantages.cjs");
    const { constaterInterruption } = exiger("./plantages.cjs");
    const { installerEcrituresInterrompues } = exiger("./ecritures-interrompues.cjs");
    const avant = creerJournal({ dossier: profil, fs });
    avant.noter({ niveau: "info", source: "principal", cle: "demarrage", valeurs: {}, message: "départ" });
    const maintenant = Date.now();
    fs.appendFileSync(avant.chemin, lignesDeBlocage({ depuis: maintenant - 3000, maintenant, langue: "fr", cause: { cle: "principal.cause", valeurs: { noms: "doc:ouvrir" } } }));
    const cible = join(profil, "export.wav");
    const temporaire = `${cible}.1-a-1.attic-tmp`;
    fs.writeFileSync(temporaire, "coupé");
    fs.mkdirSync(join(profil, DOSSIER_DU_REGISTRE));
    fs.writeFileSync(join(profil, DOSSIER_DU_REGISTRE, "1-a-1.json"), JSON.stringify({ t: new Date(maintenant).toISOString(), cible, temporaire, octets: 400 }));

    const journal = creerJournal({ dossier: profil, fs });
    const interruption = constaterInterruption({ journal, etat: { langue: "fr" }, precedente: seancePrecedente(journal.entrees()) });
    expect(interruption.cle).toBe("seance.interrompue.figee");
    const { app, boite, lancement, naitre } = monter();
    lancement.ajouter(proposDeLaMortFigee(interruption.valeurs.depuis));
    installerEcrituresInterrompues({ app: Object.assign(app, { getPath: () => profil }), journal, langue: () => "fr", lancement });
    naitre().webContents.emit("did-finish-load");
    expect(boite.showMessageBox).toHaveBeenCalledTimes(1);
    const options = boite.showMessageBox.mock.calls[0][1];
    expect(options.message).toContain("Attic s'est arrêtée pendant qu'elle était occupée");
    expect(options.detail).toContain(`L'écriture de ${cible} n'avait pas fini`);
    expect(fs.existsSync(temporaire), "le temporaire est effacé").toBe(false);
    expect(journal.entrees().slice(-2).map((e: { cle: string }) => e.cle)).toEqual(["seance.interrompue.figee", "ecriture.interrompue.absent"]);
  });
});
