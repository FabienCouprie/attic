// electron/lots-en-cours.test.ts — Un lot en un fichier : le nom de travail renommé à la fin (D73-A), et un
// lot coupé dit au lancement suivant comme au rechargement de sa page (D72-A).
//
// Mesuré le 2026-12-14 : Attic tuée, ou sa page abattue, à 10 passes sur 30 laissait sous le nom final
// un WAV à l'en-tête valide de 10 passes, sans un mot ; « Écraser » perdait l'ancien fichier dès la
// première passe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const L = exiger("./lots-en-cours.cjs");
const EI = exiger("./ecritures-interrompues.cjs");
const { creerBoiteDuLancement } = exiger("./boite-du-lancement.cjs");
const T = exiger("./plantages-textes.cjs");

let bac: string;
let registre: string;
beforeEach(() => {
  bac = fs.mkdtempSync(join(tmpdir(), "attic-lots-en-cours-"));
  registre = join(bac, "profil", EI.DOSSIER_DU_REGISTRE);
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(bac, { recursive: true, force: true });
});

const inscriptions = () => (fs.existsSync(registre) ? fs.readdirSync(registre) : []);
const lire = (nom: string) => JSON.parse(fs.readFileSync(join(registre, nom), "utf8"));
const cibleDe = (nom = "compilation.wav") => join(bac, nom);
const TRAVAIL = "compilation.attic-lot.wav";

describe("le nom de travail et le registre des lots (D73-A)", () => {
  it("le nom de travail se pose avant l'extension, à côté de la cible", () => {
    expect(L.nomDeTravail("C:\\sortie\\compilation.wav")).toBe("C:\\sortie\\compilation.attic-lot.wav");
    expect(L.nomDeTravail("/a/b.c/x.WAV")).toBe("/a/b.c/x.attic-lot.WAV");
  });

  it("un lot s'inscrit à l'ouverture, compte ses passes, et s'efface à sa clôture", async () => {
    const lots = L.creerLots({ dossier: registre });
    const { id, travail } = await lots.ouvrir({ cible: cibleDe(), total: 30, fenetre: 7 });
    expect(travail).toBe(join(bac, TRAVAIL));
    const [nom] = inscriptions();
    expect(nom).toMatch(/^lot-\d+-[0-9a-z]+-1\.json$/);
    expect(lire(nom)).toMatchObject({ cible: cibleDe(), travail, passes: 0, total: 30 });
    expect(await lots.avancer(id, 10, 7)).toBe(true);
    expect(lire(nom).passes).toBe(10);
    expect(await lots.avancer(id, 11, 8)).toBe(false);
    expect(lire(nom).passes).toBe(10);
    expect(await lots.clore(id, true, 7)).toMatchObject({ etat: "vide" });
    expect(inscriptions()).toEqual([]);
  });

  it("CLORE UN LOT ACHEVÉ RENOMME LE TRAVAIL SUR LA CIBLE, et remplace la cible d'avant", async () => {
    fs.writeFileSync(cibleDe(), "avant");
    const lots = L.creerLots({ dossier: registre });
    const { id, travail } = await lots.ouvrir({ cible: cibleDe(), total: 2, fenetre: 1 });
    fs.writeFileSync(travail, "neuf");
    expect(fs.readFileSync(cibleDe(), "utf8")).toBe("avant");
    expect((await lots.clore(id, true, 1)).etat).toBe("acheve");
    expect(fs.readFileSync(cibleDe(), "utf8")).toBe("neuf");
    expect(fs.existsSync(travail)).toBe(false);
    expect(await lots.clore(id, true, 1)).toBeNull();
  });

  it("un lot arrêté garde son travail sous son nom ; une autre fenêtre ne le clôt pas", async () => {
    fs.writeFileSync(cibleDe(), "avant");
    const lots = L.creerLots({ dossier: registre });
    const { id, travail } = await lots.ouvrir({ cible: cibleDe(), total: 2, fenetre: 1 });
    fs.writeFileSync(travail, "moitie");
    expect(await lots.clore(id, false, 2)).toBeNull();
    expect((await lots.clore(id, false, 1)).etat).toBe("arrete");
    expect(fs.readFileSync(cibleDe(), "utf8")).toBe("avant");
    expect(fs.readFileSync(travail, "utf8")).toBe("moitie");
  });

  it("un renommage refusé laisse le travail sous son nom : « tenu »", async () => {
    const fsp = { ...fs.promises, rename: async () => { throw Object.assign(new Error("EPERM"), { code: "EPERM" }); } };
    const lots = L.creerLots({ dossier: registre, fsp });
    const { id, travail } = await lots.ouvrir({ cible: cibleDe(), total: 1, fenetre: 1 });
    fs.writeFileSync(travail, "fini");
    expect((await lots.clore(id, true, 1)).etat).toBe("tenu");
    expect(fs.existsSync(travail)).toBe(true);
    expect(inscriptions()).toEqual([]);
  });

  it("un registre qui refuse d'écrire n'empêche pas le lot", async () => {
    const fsp = { ...fs.promises, writeFile: async () => { throw new Error("EACCES"); } };
    const lots = L.creerLots({ dossier: registre, fsp });
    const { id } = await lots.ouvrir({ cible: cibleDe(), total: 1, fenetre: 1 });
    expect(await lots.avancer(id, 1, 1)).toBe(true);
    expect((await lots.clore(id, false, 1)).etat).toBe("vide");
  });

  it("les lots d'une page morte quittent la mémoire, et leur inscription reste", async () => {
    const lots = L.creerLots({ dossier: registre });
    const a = await lots.ouvrir({ cible: cibleDe("a.wav"), total: 3, fenetre: 1 });
    await lots.ouvrir({ cible: cibleDe("b.wav"), total: 3, fenetre: 2 });
    const morts = lots.morts(1);
    expect(morts.map((l: { id: string }) => l.id)).toEqual([a.id]);
    expect(lots.morts(1)).toEqual([]);
    expect(await lots.avancer(a.id, 1, 1)).toBe(false);
    expect(inscriptions()).toHaveLength(2);
  });
});

/** Ce qu'une mort laisse d'un lot : son inscription, et s'il le faut le travail et la cible. */
function laisserUnLot({ travail = true, cible = false, passes = 10, total = 30, inscription = "" } = {}) {
  fs.mkdirSync(registre, { recursive: true });
  if (travail) fs.writeFileSync(join(bac, TRAVAIL), "dix passes");
  if (cible) fs.writeFileSync(cibleDe(), "avant");
  const texte = inscription || JSON.stringify({ t: "x", cible: cibleDe(), travail: join(bac, TRAVAIL), passes, total });
  fs.writeFileSync(join(registre, `lot-1-a-${fs.readdirSync(registre).length + 1}.json`), texte);
}
const constater = () => L.constaterLotsInterrompus({ dossier: registre });

describe("le constat du lancement suivant (D72-A)", () => {
  it("un lot coupé sur une cible d'avant : « ancien », et ni le travail ni la cible ne sont touchés", () => {
    laisserUnLot({ cible: true });
    expect(constater()).toEqual([{ genre: "lot", etat: "ancien", cible: cibleDe(), travail: join(bac, TRAVAIL), passes: 10, total: 30 }]);
    expect(fs.readFileSync(cibleDe(), "utf8")).toBe("avant");
    expect(fs.readFileSync(join(bac, TRAVAIL), "utf8")).toBe("dix passes");
    expect(inscriptions()).toEqual([]);
  });

  it("sans cible : « absent » ; sans travail : « rien »", () => {
    laisserUnLot();
    expect(constater().map((c: { etat: string }) => c.etat)).toEqual(["absent"]);
    laisserUnLot({ travail: false });
    fs.rmSync(join(bac, TRAVAIL));
    expect(constater().map((c: { etat: string }) => c.etat)).toEqual(["rien"]);
  });

  it("une inscription coupée, ou dont le travail n'est pas celui de la cible, s'oublie sans rien dire", () => {
    laisserUnLot({ inscription: "{\"cible\":" });
    laisserUnLot({ inscription: JSON.stringify({ cible: cibleDe(), travail: join(bac, "autre.wav"), passes: 1, total: 2 }) });
    expect(constater()).toEqual([]);
    expect(inscriptions()).toEqual([]);
  });

  it("les inscriptions des écritures et des lots ne se confondent pas", () => {
    laisserUnLot({ cible: true });
    fs.writeFileSync(join(registre, "1-a-1.json"), JSON.stringify({ cible: cibleDe("x.wav"), temporaire: cibleDe("y"), octets: 1 }));
    expect(EI.constaterEcrituresInterrompues({ dossier: registre }).map((c: { etat: string }) => c.etat)).toEqual(["incertain"]);
    expect(constater().map((c: { etat: string }) => c.etat)).toEqual(["ancien"]);
  });

  it("sans registre, aucun constat", () => {
    expect(constater()).toEqual([]);
  });
});

/** Un faux `ipcMain` et une fausse page, de quoi invoquer les trois canaux comme `preload.cjs`. */
function canaux({ refuser = [] as string[] } = {}) {
  const gerants = new Map<string, (e: unknown, d: unknown) => Promise<unknown>>();
  const ipcMain = { handle: (canal: string, f: (e: unknown, d: unknown) => Promise<unknown>) => gerants.set(canal, f) };
  const lots = L.creerLots({ dossier: registre });
  const noter = vi.fn();
  const dits: { contenu: unknown; constats: { etat: string; passes: number }[] }[] = [];
  const verdict = vi.fn((_quoi: string, chemin: string) => !refuser.some((r) => chemin.endsWith(r)));
  L.installerIpcLots({ ipcMain, lots, verdict, noter, direSurFenetre: (contenu: unknown, constats: never[]) => { dits.push({ contenu, constats }); } });
  const page = Object.assign(new EventEmitter(), { id: 3 });
  const invoquer = (canal: string, demande: unknown, sender: unknown = page) => gerants.get(canal)!({ sender }, demande);
  return { invoquer, page, noter, dits, verdict, gerants };
}
const apresLesEcouteurs = () => new Promise((r) => setTimeout(r, 20));

describe("les trois canaux du lot", () => {
  it("lot:ouvrir rend le nom de travail choisi ici, après le verdict des écritures au fil sur les deux noms", async () => {
    const { invoquer, verdict, gerants } = canaux();
    expect([...gerants.keys()].sort()).toEqual(["lot:avancer", "lot:clore", "lot:ouvrir"]);
    const r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 4 }) as { id: string; travail: string };
    expect(r.travail).toBe(join(bac, TRAVAIL));
    expect(verdict.mock.calls).toEqual([["lot", cibleDe()], ["lot", join(bac, TRAVAIL)]]);
    expect(await invoquer("lot:avancer", { id: r.id, passes: 2 })).toBe(true);
    expect(await invoquer("lot:avancer", { id: r.id, passes: -1 })).toBe(false);
  });

  it("lot:ouvrir refuse une cible sans extension, un total faux, ou un nom que le verdict refuse", async () => {
    expect(await canaux().invoquer("lot:ouvrir", { cible: join(bac, "sans"), total: 2 })).toBeNull();
    expect(await canaux().invoquer("lot:ouvrir", { cible: cibleDe(), total: 0 })).toBeNull();
    expect(await canaux().invoquer("lot:ouvrir", { cible: 12, total: 2 })).toBeNull();
    expect(await canaux().invoquer("lot:ouvrir", null)).toBeNull();
    expect(await canaux({ refuser: [".attic-lot.wav"] }).invoquer("lot:ouvrir", { cible: cibleDe(), total: 2 })).toBeNull();
    expect(inscriptions()).toEqual([]);
  });

  it("lot:clore renomme, et le journal dit un renommage refusé ou un fichier pas fini", async () => {
    const { invoquer, noter } = canaux();
    let r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 4 }) as { id: string; travail: string };
    fs.writeFileSync(r.travail, "x");
    await invoquer("lot:avancer", { id: r.id, passes: 2 });
    expect(await invoquer("lot:clore", { id: r.id, achever: false })).toEqual({ etat: "arrete" });
    expect(noter).toHaveBeenCalledWith("lot.arrete", { fichier: cibleDe(), nom: "compilation.wav", travail: TRAVAIL, passes: 2, total: 4 }, "info");
    r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 4 }) as { id: string; travail: string };
    expect(await invoquer("lot:clore", { id: r.id, achever: "oui" })).toEqual({ etat: "arrete" });
    r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 1 }) as { id: string; travail: string };
    expect(await invoquer("lot:clore", { id: r.id, achever: true })).toEqual({ etat: "acheve" });
    expect(fs.readFileSync(cibleDe(), "utf8")).toBe("x");
    expect(await invoquer("lot:clore", { id: "inconnu", achever: true })).toBeNull();
  });

  it("LA PAGE RECHARGÉE DIT LES LOTS QU'ELLE MENAIT, une fois, et seulement les siens", async () => {
    const { invoquer, page, noter, dits } = canaux();
    const autre = Object.assign(new EventEmitter(), { id: 4 });
    const r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 30 }) as { id: string; travail: string };
    await invoquer("lot:ouvrir", { cible: cibleDe("b.wav"), total: 2 }, autre);
    fs.writeFileSync(r.travail, "dix passes");
    await invoquer("lot:avancer", { id: r.id, passes: 10 });
    page.emit("did-finish-load");
    await apresLesEcouteurs();
    expect(noter).toHaveBeenCalledWith("lot.interrompu.absent", { fichier: cibleDe(), nom: "compilation.wav", travail: TRAVAIL, passes: 10, total: 30 }, "avertissement");
    expect(dits).toHaveLength(1);
    expect(dits[0].contenu).toBe(page);
    expect(dits[0].constats.map((c) => [c.etat, c.passes])).toEqual([["absent", 10]]);
    // L'inscription du lot mort est effacée : il a été dit, le lancement suivant ne le redira pas.
    expect(inscriptions().map((n) => lire(n).cible)).toEqual([cibleDe("b.wav")]);
    page.emit("did-finish-load");
    await apresLesEcouteurs();
    expect(dits).toHaveLength(1);
    expect(await invoquer("lot:clore", { id: r.id, achever: true })).toBeNull();
  });

  it("une page qui se charge sans lot mort ne dit rien", async () => {
    const { invoquer, page, noter, dits } = canaux();
    const r = await invoquer("lot:ouvrir", { cible: cibleDe(), total: 2 }) as { id: string };
    await invoquer("lot:clore", { id: r.id, achever: false });
    page.emit("did-finish-load");
    await apresLesEcouteurs();
    expect(noter).not.toHaveBeenCalled();
    expect(dits).toEqual([]);
  });
});

describe("le journal et la boîte des lots coupés (D72-A)", () => {
  const formuler = (cle: string, valeurs: Record<string, unknown>) => T.formuler("fr", cle, valeurs);
  const lot = (etat: string, nom = "compilation.wav") => ({ genre: "lot", etat, cible: cibleDe(nom), travail: L.nomDeTravail(cibleDe(nom)), passes: 10, total: 30 });

  function installer() {
    const app = Object.assign(new EventEmitter(), { getPath: () => join(bac, "profil") });
    const noter = vi.fn();
    const boites: { fenetre: unknown; options: Record<string, unknown> }[] = [];
    const lancement = creerBoiteDuLancement({
      app, formuler, ouvrirJournal: () => {},
      boite: { showMessageBox: async (fenetre: unknown, options: Record<string, unknown>) => { boites.push({ fenetre, options }); return { response: 1 }; } },
    });
    return { app, noter, boites, r: EI.installerEcrituresInterrompues({ app, journal: { noter }, langue: () => "fr", lancement }) };
  }

  it("un lot nommé, ses passes faites, et où est ce qu'il a écrit", () => {
    const o = EI.proposDesConstats([lot("ancien")], formuler);
    expect(o.message).toBe("Le lot qui écrivait compilation.wav s'est arrêté en route.");
    expect(o.detail).toBe(`Le lot qui écrivait ${cibleDe()} s'est arrêté en route (passes faites : 10 sur 30). compilation.wav garde son contenu d'avant ; ce que le lot a écrit est dans ${TRAVAIL}, à côté.`);
  });

  it("plusieurs lots se comptent ; mêlés à des écritures, la boîte parle d'écritures", () => {
    expect(EI.proposDesConstats([lot("absent"), lot("rien", "b.wav")], formuler).message).toBe("2 lots se sont arrêtés en route.");
    const ecriture = { etat: "ancien", fichier: cibleDe("x.wav"), temporaire: cibleDe("x.wav.1.attic-tmp"), octets: 3 };
    expect(EI.proposDesConstats([lot("absent"), ecriture], formuler).message).toBe("2 écritures de fichiers n'avaient pas fini quand Attic s'est arrêtée.");
  });

  it("AU LANCEMENT, les lots coupés passent avant les écritures, au journal comme dans la boîte", async () => {
    laisserUnLot({ cible: true });
    fs.writeFileSync(join(registre, "1-a-1.json"), JSON.stringify({ cible: cibleDe("x.wav"), temporaire: cibleDe("y"), octets: 1 }));
    const { app, noter, boites, r } = installer();
    expect(noter.mock.calls.map(([e]) => e.cle)).toEqual(["lot.interrompu.ancien", "ecriture.interrompue.incertain"]);
    expect(noter.mock.calls[0][0].message).toContain("passes faites : 10 sur 30");
    const webContents = new EventEmitter();
    app.emit("browser-window-created", {}, { webContents, isDestroyed: () => false });
    webContents.emit("did-finish-load");
    await apresLesEcouteurs();
    expect(String(boites[0].options.detail).split("\n\n")[0]).toContain("Le lot qui écrivait");
    expect(typeof r.installerIpcLots).toBe("function");
  });

  it("UNE PAGE TOMBÉE DIT SON LOT TOUT DE SUITE, sur sa propre fenêtre, et pas sur une fenêtre fermée", async () => {
    const { noter, boites, r } = installer();
    const gerants = new Map<string, (e: unknown, d: unknown) => Promise<{ id: string; travail: string }>>();
    let fermee = false;
    const fenetre = { isDestroyed: () => fermee };
    r.installerIpcLots({ ipcMain: { handle: (canal: string, f: never) => gerants.set(canal, f) }, verdictDuMorceau: () => true, BrowserWindow: { fromWebContents: () => fenetre } });
    const page = Object.assign(new EventEmitter(), { id: 3 });
    const couper = async () => {
      const lotOuvert = await gerants.get("lot:ouvrir")!({ sender: page }, { cible: cibleDe(), total: 30 });
      fs.writeFileSync(lotOuvert.travail, "dix passes");
      page.emit("did-finish-load");
      await apresLesEcouteurs();
    };
    await couper();
    expect(boites.map((b) => [b.fenetre, b.options.message])).toEqual([[fenetre, "Le lot qui écrivait compilation.wav s'est arrêté en route."]]);
    fermee = true;
    await couper();
    expect(boites).toHaveLength(1);
    expect(noter, "le journal, lui, garde les deux").toHaveBeenCalledTimes(2);
  });

  it("chaque phrase des lots existe dans les deux langues", () => {
    const cles = [...Object.values(L.CLES_LOT), "lot.nom.tenu", "lot.arrete", "dialogue.lot.message", "dialogue.lots.message"] as string[];
    for (const langue of ["fr", "en"]) {
      for (const cle of cles) expect(T.TEXTES[langue][cle], `${langue} ${cle}`).toEqual(expect.any(String));
    }
  });

  it("main.cjs installe les canaux avec le verdict des écritures au fil, et le préchargement les expose", () => {
    const main = fs.readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
    expect(main).toMatch(/plantages\.installerIpcLots\(\{ ipcMain, verdictDuMorceau, BrowserWindow \}\)/);
    const preload = fs.readFileSync(new URL("./preload.cjs", import.meta.url), "utf8");
    for (const [nom, canal] of [["ouvrirLot", "lot:ouvrir"], ["avancerLot", "lot:avancer"], ["cloreLot", "lot:clore"]]) {
      expect(preload).toMatch(new RegExp(`${nom}: \\([^)]*\\) => ipcRenderer\\.invoke\\("${canal}"`));
    }
  });
});
