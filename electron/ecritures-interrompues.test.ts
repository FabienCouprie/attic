// electron/ecritures-interrompues.test.ts — Une écriture qu'une mort d'Attic coupe : le registre, le constat du
// lancement suivant, le journal et la boîte (D70-A, D71-A).
//
// Mesuré le 2026-12-14 : le principal tué pendant l'écriture de 400 Mo laissait à côté de la cible un
// temporaire de 154 Mo que rien n'effaçait, et rien ne disait que le fichier n'avait pas été écrit.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const exiger = createRequire(import.meta.url);
const EI = exiger("./ecritures-interrompues.cjs");
const { ecrireSurement, temporaireDe } = exiger("./ecriture-sure.cjs");
const { installerIpcFichiers } = exiger("./ipc-fichiers.cjs");
const cap = exiger("./capacites-chemins.cjs");
const { creerBoiteDuLancement } = exiger("./boite-du-lancement.cjs");
const T = exiger("./plantages-textes.cjs");

let bac: string;
let registre: string;
beforeEach(() => {
  bac = fs.mkdtempSync(join(tmpdir(), "attic-ecritures-interrompues-"));
  registre = join(bac, "profil", EI.DOSSIER_DU_REGISTRE);
});
afterEach(() => {
  vi.restoreAllMocks();
  cap.oublierLesRacines();
  fs.rmSync(bac, { recursive: true, force: true });
});

const inscriptions = () => (fs.existsSync(registre) ? fs.readdirSync(registre) : []);
const temporaires = () => fs.readdirSync(bac).filter((f) => f.endsWith(".attic-tmp"));
/** Ce qu'une mort laisse : une inscription au registre, et s'il le faut un temporaire et une cible. */
function laisser(nom: string, { octets = 10, temporaire = 0 as number | null, cible = null as number | null, inscription = "" } = {}) {
  const chemin = join(bac, nom);
  const tmp = temporaireDe(chemin);
  fs.mkdirSync(registre, { recursive: true });
  fs.writeFileSync(join(registre, `${String(inscriptions().length).padStart(3, "0")}.json`),
    inscription || JSON.stringify({ t: "2026-12-14T21:56:09.000Z", cible: chemin, temporaire: tmp, octets }));
  if (temporaire !== null) fs.writeFileSync(tmp, Buffer.alloc(temporaire, 1));
  if (cible !== null) fs.writeFileSync(chemin, Buffer.alloc(cible, 2));
  return { chemin, tmp };
}
const constater = (sf = fs) => EI.constaterEcrituresInterrompues({ dossier: registre, sf });

describe("le registre des écritures en cours (D70-A)", () => {
  it("inscrit une écriture avant son temporaire, et l'oublie une fois finie", async () => {
    const r = EI.creerRegistre({ dossier: registre, horloge: () => new Date("2026-12-14T21:56:09Z") });
    const oublier = await r.ouvrir({ cible: "C:/x/a.wav", temporaire: "C:/x/a.wav.1-a-1.attic-tmp", octets: 400 });
    const [nom] = inscriptions();
    expect(JSON.parse(fs.readFileSync(join(registre, nom), "utf8")))
      .toEqual({ t: "2026-12-14T21:56:09.000Z", cible: "C:/x/a.wav", temporaire: "C:/x/a.wav.1-a-1.attic-tmp", octets: 400 });
    await oublier();
    expect(inscriptions()).toEqual([]);
  });

  it("un registre qui refuse d'écrire ne retient pas l'écriture", async () => {
    const r = EI.creerRegistre({ dossier: registre, fsp: { ...fs.promises, writeFile: async () => { throw new Error("ENOSPC"); } } });
    const oublier = await r.ouvrir({ cible: "a", temporaire: "b", octets: 1 });
    await expect(oublier()).resolves.toBeUndefined();
  });

  it("ecrireSurement est inscrite pendant qu'elle écrit, et ne l'est plus après, réussie, repliée ou en échec", async () => {
    const r = EI.creerRegistre({ dossier: registre });
    const cible = join(bac, "export.wav");
    const vues: unknown[][] = [];
    const guette = { ...fs.promises, open: async (p: string, f: string) => {
      vues.push(inscriptions().map((n) => JSON.parse(fs.readFileSync(join(registre, n), "utf8"))));
      return fs.promises.open(p, f);
    } };
    expect(await ecrireSurement(cible, "neuf", guette, r)).toBe("atomique");
    expect(vues).toEqual([[expect.objectContaining({ cible, octets: 4, temporaire: expect.stringMatching(/export\.wav\..*\.attic-tmp$/) })]]);
    expect(inscriptions()).toEqual([]);
    const tenu = { ...fs.promises, rename: async () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } };
    expect(await ecrireSurement(cible, "en place", tenu, r)).toBe("en-place");
    expect(inscriptions()).toEqual([]);
    const plein = { ...fs.promises, open: async () => { throw Object.assign(new Error("ENOSPC"), { code: "ENOSPC" }); } };
    await expect(ecrireSurement(cible, "x", plein, r)).rejects.toThrow("ENOSPC");
    expect(inscriptions()).toEqual([]);
  });

  it("les deux canaux d'écriture passent le registre que main.cjs leur donne", async () => {
    const vues: unknown[] = [];
    const m = new Map<string, (...a: unknown[]) => unknown>();
    const cible = join(bac, "projet.json");
    installerIpcFichiers({
      ipcMain: { handle: (nom: string, f: (...a: unknown[]) => unknown) => m.set(nom, f) },
      app: { isPackaged: false, getPath: () => bac, getLocale: () => "fr-FR" },
      BrowserWindow: { fromWebContents: () => null }, dialog: {}, shell: {},
      showSaveDialogSuivi: async () => ({ canceled: false, filePath: cible }),
      showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }), contexteRessources: () => ({}),
      registreEcritures: { ouvrir: async (e: unknown) => { vues.push(e); return async () => {}; } },
    });
    cap.declarerRacine(bac);
    vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await m.get("fichier:ecrire")!({}, { chemin: cible, buffer: "{}" })).toBe(cible);
    expect(await m.get("fichier:sauvegarder")!({}, { data: "{ }", defaultPath: cible })).toBe(cible);
    expect(vues).toEqual([expect.objectContaining({ cible, octets: 2 }), expect.objectContaining({ cible, octets: 3 })]);
    const main = fs.readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
    expect(main).toMatch(/installerIpcFichiers\(\{[^}]*registreEcritures: plantages\.registreEcritures,/);
    expect(main.indexOf("installerPlantages("), "le constat doit précéder le premier canal d'écriture")
      .toBeLessThan(main.indexOf("installerIpcFichiers({"));
  });
});

describe("le constat du lancement suivant (D70-A)", () => {
  it("un temporaire laissé à côté d'un fichier d'avant : effacé, et la cible garde son contenu", () => {
    const { chemin, tmp } = laisser("export.wav", { octets: 400, temporaire: 154, cible: 300 });
    expect(constater()).toEqual([{ etat: "ancien", fichier: chemin, temporaire: tmp, octets: 154 }]);
    expect(temporaires()).toEqual([]);
    expect(fs.statSync(chemin).size).toBe(300);
    expect(inscriptions()).toEqual([]);
  });

  it("un temporaire laissé à la place d'un fichier neuf : effacé, le fichier n'a pas été créé", () => {
    const { chemin, tmp } = laisser("neuf.wav", { octets: 400, temporaire: 154 });
    expect(constater()).toEqual([{ etat: "absent", fichier: chemin, temporaire: tmp, octets: 154 }]);
    expect(temporaires()).toEqual([]);
  });

  it("sans temporaire, une cible de la taille attendue a fini : rien à dire", () => {
    laisser("fini.wav", { octets: 400, temporaire: null, cible: 400 });
    expect(constater()).toEqual([]);
    expect(inscriptions()).toEqual([]);
  });

  it("sans temporaire, une cible absente ou d'une autre taille : incertain", () => {
    const a = laisser("coupe.wav", { octets: 400, temporaire: null, cible: 120 });
    const b = laisser("jamais.wav", { octets: 400, temporaire: null });
    expect(constater()).toEqual([{ etat: "incertain", fichier: a.chemin }, { etat: "incertain", fichier: b.chemin }]);
    expect(inscriptions()).toEqual([]);
  });

  it("un temporaire qu'un autre programme tient : dit, et l'inscription reste pour le lancement suivant", () => {
    const { chemin, tmp } = laisser("tenu.wav", { octets: 400, temporaire: 154, cible: 300 });
    const tient = { ...fs, unlinkSync: (p: fs.PathLike) => { if (String(p) === tmp) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" }); fs.unlinkSync(p); } };
    expect(constater(tient as typeof fs)).toEqual([{ etat: "tenu", fichier: chemin, temporaire: tmp }]);
    expect(inscriptions()).toHaveLength(1);
    expect(constater()).toEqual([{ etat: "ancien", fichier: chemin, temporaire: tmp, octets: 154 }]);
  });

  it("une inscription coupée s'oublie sans rien dire, et un temporaire qui n'est pas celui de la cible ne s'efface pas", () => {
    laisser("coupee.wav", { inscription: "{\"t\":\"2026-12-14T21:5", temporaire: null });
    const etranger = join(bac, "garder.txt");
    fs.writeFileSync(etranger, "à garder");
    fs.writeFileSync(join(registre, "zzz.json"), JSON.stringify({ cible: join(bac, "a.wav"), temporaire: etranger, octets: 3 }));
    expect(constater()).toEqual([{ etat: "incertain", fichier: join(bac, "a.wav") }]);
    expect(fs.readFileSync(etranger, "utf8")).toBe("à garder");
    expect(inscriptions()).toEqual([]);
    expect(EI.estSonTemporaire(join(bac, "a.wav"), join(bac, "sous", "a.wav.1-a-1.attic-tmp"))).toBe(false);
    expect(EI.estSonTemporaire(join(bac, "a.wav"), join(bac, "a.wav.1-a-1.attic-tmp"))).toBe(true);
  });

  it("sans registre, aucun constat", () => {
    expect(constater()).toEqual([]);
  });

  it("UN VRAI PROCESSUS TUÉ PENDANT SON ÉCRITURE : le lancement suivant efface son temporaire", async () => {
    const script = join(bac, "ecrire-et-mourir.cjs");
    fs.writeFileSync(script, [
      "const fs = require('fs');",
      "const [, , sure, ei, dossier, cible] = process.argv;",
      "const { ecrireSurement } = require(sure);",
      "const registre = require(ei).creerRegistre({ dossier });",
      "const lent = { ...fs.promises, open: async (p, f) => { const h = await fs.promises.open(p, f); await h.write(Buffer.alloc(4096, 7));",
      "  return { writeFile: () => new Promise(() => {}), sync: async () => {}, close: () => h.close() }; } };",
      "ecrireSurement(cible, Buffer.alloc(100000, 1), lent, registre);",
      "setInterval(() => {}, 1000);",
    ].join("\n"));
    const cible = join(bac, "export.wav");
    fs.writeFileSync(cible, "ancien");
    const ici = (f: string) => fileURLToPath(new URL(f, import.meta.url));
    const enfant = spawn(process.execPath, [script, ici("./ecriture-sure.cjs"), ici("./ecritures-interrompues.cjs"), registre, cible], { stdio: "ignore" });
    const fin = new Promise((r) => enfant.once("exit", r));
    const limite = Date.now() + 15_000;
    while (!(temporaires().length === 1 && fs.statSync(join(bac, temporaires()[0])).size === 4096) && Date.now() < limite) {
      await new Promise((r) => setTimeout(r, 20));
    }
    enfant.kill("SIGKILL");
    await fin;
    expect(temporaires()).toHaveLength(1);
    const [constat] = constater();
    expect(constat).toMatchObject({ etat: "ancien", fichier: cible, octets: 4096 });
    expect(temporaires()).toEqual([]);
    expect(fs.readFileSync(cible, "utf8")).toBe("ancien");
  }, 20_000);
});

/** Une fausse application : ses fenêtres naissent, puis chargent. */
function fausseApplication() {
  const app = Object.assign(new EventEmitter(), { getPath: () => join(bac, "profil") });
  const naitre = () => {
    const webContents = new EventEmitter();
    const fenetre = { webContents, isDestroyed: () => false };
    app.emit("browser-window-created", {}, fenetre);
    return { fenetre, charger: () => webContents.emit("did-finish-load") };
  };
  return { app, naitre };
}

describe("le journal et la boîte du lancement (D71-A)", () => {
  function installer({ langue = "fr", reponse = 1 } = {}) {
    const { app, naitre } = fausseApplication();
    const noter = vi.fn();
    const boites: { fenetre: unknown; options: Record<string, unknown> }[] = [];
    const ouvrirJournal = vi.fn();
    const etat = { langue };
    const ecarte = { contenu: null as unknown };
    const lancement = creerBoiteDuLancement({
      app, ouvrirJournal, formuler: (cle: string, v: Record<string, unknown>) => T.formuler(etat.langue, cle, v),
      boite: { showMessageBox: async (fenetre: unknown, options: Record<string, unknown>) => { boites.push({ fenetre, options }); return { response: reponse }; } },
      estAEcarter: (contenu: unknown) => contenu === ecarte.contenu,
    });
    const r = EI.installerEcrituresInterrompues({ app, journal: { noter }, langue: () => etat.langue, lancement });
    return { app, naitre, noter, boites, ouvrirJournal, etat, r, ecarte };
  }

  it("le journal nomme le fichier, et le registre de la séance est celui du profil", async () => {
    const { chemin, tmp } = laisser("export.wav", { octets: 400, temporaire: 154, cible: 300 });
    const { noter, r } = installer();
    expect(noter).toHaveBeenCalledWith({
      niveau: "avertissement", source: "principal", cle: "ecriture.interrompue.ancien",
      valeurs: { fichier: chemin, temporaire: tmp.split(/[\\/]/).pop(), octets: 154 },
      message: expect.stringContaining(`L'écriture de ${chemin} n'avait pas fini`),
    });
    await (await r.registre.ouvrir({ cible: "a", temporaire: "b", octets: 1 }))();
    expect(r.constats).toHaveLength(1);
  });

  it("la boîte paraît une fois, sur la première fenêtre chargée qui n'est ni le journal ni une boîte", async () => {
    laisser("export.wav", { octets: 400, temporaire: 154, cible: 300 });
    const { naitre, boites, ecarte } = installer();
    const journal = naitre();
    ecarte.contenu = journal.fenetre.webContents;
    const f1 = naitre();
    const f2 = naitre();
    journal.charger();
    f2.charger();
    f1.charger();
    naitre().charger();
    await Promise.resolve();
    expect(boites.map((b) => b.fenetre)).toEqual([f2.fenetre]);
    expect(boites[0].options).toMatchObject({ type: "warning", message: "L'écriture de export.wav n'avait pas fini quand Attic s'est arrêtée.", buttons: ["Ouvrir le journal", "OK"] });
    expect(boites[0].options.detail).toContain("le fichier garde son contenu d'avant");
  });

  it("sans écriture coupée, ni boîte ni écouteur", () => {
    const { app, noter } = installer();
    expect(noter).not.toHaveBeenCalled();
    expect(app.listenerCount("browser-window-created")).toBe(0);
  });

  it("« Ouvrir le journal » l'ouvre, « OK » non ; la boîte parle la langue du moment où elle paraît", async () => {
    laisser("export.wav", { octets: 400, temporaire: 154 });
    const a = installer({ reponse: 0 });
    a.etat.langue = "en";
    a.naitre().charger();
    await new Promise((r) => setTimeout(r, 0));
    expect(a.ouvrirJournal).toHaveBeenCalledTimes(1);
    expect(a.boites[0].options.message).toBe("Writing export.wav had not finished when Attic stopped.");
    laisser("autre.wav", { octets: 400, temporaire: 154 });
    const b = installer({ reponse: 1 });
    b.naitre().charger();
    await new Promise((r) => setTimeout(r, 0));
    expect(b.boites).toHaveLength(1);
    expect(b.ouvrirJournal).not.toHaveBeenCalled();
  });

  it("au-delà de quatre écritures, la boîte en nomme quatre et compte les autres", () => {
    const constats = ["a", "b", "c", "d", "e", "f"].map((n) => ({ etat: "absent", fichier: join(bac, `${n}.wav`), temporaire: join(bac, `${n}.wav.1-a-1.attic-tmp`), octets: 1 }));
    const o = EI.proposDesConstats(constats, (cle: string, v: Record<string, unknown>) => T.formuler("fr", cle, v));
    expect(o.message).toBe("6 écritures de fichiers n'avaient pas fini quand Attic s'est arrêtée.");
    expect(o.detail.split("\n\n")).toHaveLength(EI.DANS_LA_BOITE + 1);
    expect(o.detail).toContain("Et 2 de plus : le journal les nomme toutes.");
  });

  it("chaque phrase existe dans les deux langues", () => {
    for (const cle of [...Object.values(EI.CLES) as string[], "dialogue.ecriture.message", "dialogue.ecritures.message", "dialogue.ecritures.suite"]) {
      expect(T.TEXTES.fr, cle).toHaveProperty([cle]);
      expect(T.TEXTES.en, cle).toHaveProperty([cle]);
    }
  });

  it("plantages.cjs fait le constat avant les écouteurs, et rend le registre", () => {
    const source = fs.readFileSync(new URL("./plantages.cjs", import.meta.url), "utf8");
    expect(source).toMatch(/const ecritures = installerEcrituresInterrompues\(\{ app, journal,/);
    expect(source).toContain("registreEcritures: ecritures.registre");
  });
});
