// electron/partages.test.ts — Un dossier réseau ne s'ouvre que s'il a été choisi ici (sécurité, D18-A).
//
// LA PREUVE EST UNE CONNEXION, ET NON UN VERDICT. Un juge qui répond « non » après avoir joint le serveur
// aurait le bon verdict et le défaut entier : c'est ce que faisait la barrière des racines, qui suivait les
// liens du chemin. Les cas Windows ouvrent donc un vrai chemin réseau, `\\localhost\pipe\…`, un tube nommé
// que ce fichier tient, et comptent qui s'y connecte. RIEN NE SORT DE LA MACHINE.
//
// CHAQUE CANAL DE FICHIERS Y PASSE, SANS LISTE : le cas prend ceux que les modules enregistrent, et leur donne
// le chemin à toutes les places. Un canal ajouté demain est éprouvé sans qu'on y touche.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const partages = exiger("./partages.cjs");
const cap = exiger("./capacites-chemins.cjs");
const { installerIpcPartages, admettreLesPartagesConnus } = exiger("./ipc-partages.cjs");

const win = process.platform === "win32";
type Canal = (...args: unknown[]) => unknown;

let bac: string;
let erreurs: string[];
beforeEach(() => {
  bac = mkdtempSync(join(tmpdir(), "attic-partages-"));
  erreurs = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((...m: unknown[]) => { erreurs.push(m.join(" ")); });
  partages.oublierLesPartages();
  cap.oublierLesRacines();
});
afterEach(() => {
  vi.restoreAllMocks();
  partages.oublierLesPartages();
  cap.oublierLesRacines();
  rmSync(bac, { recursive: true, force: true });
});

describe("un chemin réseau se reconnaît à son texte", () => {
  const forme = (c: unknown) => partages.formeReseau(c, "win32");

  it("TOUTES LES GRAPHIES D'UN MÊME DOSSIER RENDENT LA MÊME FORME", () => {
    for (const c of ["\\\\Nas\\Sons\\a.wav", "//nas/sons/a.wav", "/\\nas\\sons\\a.wav", "\\/nas/sons/a.wav",
      "\\\\?\\UNC\\nas\\sons\\a.wav", "//?/unc/nas/sons/a.wav", "\\\\.\\UNC\\nas\\sons\\a.wav",
      "\\\\nas\\sons\\x\\..\\a.wav", "  \\\\nas\\sons\\a.wav"]) {
      expect(forme(c), c).toBe("//nas/sons/a.wav");
    }
  });

  it("un chemin du disque, un chemin relatif et un chemin vide n'en sont pas", () => {
    for (const c of ["C:\\sons\\a.wav", "c:/sons//a.wav", "Z:\\a.wav", "\\\\?\\C:\\sons\\a.wav", "\\\\.\\c:\\a.wav",
      "\\sons\\a.wav", "/sons/a.wav", "oonx/a.onnx", "..\\a", "", null, undefined]) {
      expect(forme(c), String(c)).toBeNull();
    }
  });

  it("un serveur sans partage, et un préfixe qui ne mène pas à un lecteur, en sont", () => {
    expect(forme("\\\\nas")).toBe("//nas");
    expect(forme("\\\\?\\GLOBALROOT\\Device\\Mup\\nas\\sons")).toBe("//?/globalroot/device/mup/nas/sons");
  });

  it("HORS DE WINDOWS, IL N'Y EN A PAS : « //serveur/x » y est un chemin du disque", () => {
    expect(partages.formeReseau("//nas/sons/a.wav", "linux")).toBeNull();
    expect(partages.partageAdmis("//nas/sons/a.wav", "linux")).toBe(true);
  });
});

describe.runIf(win)("un dossier réseau admis", () => {
  const admis = partages.partageAdmis as (c: string) => boolean;

  it("SANS RIEN DE CHOISI, AUCUN NE L'EST ; un chemin du disque l'est toujours", () => {
    expect(admis("\\\\nas\\sons\\a.wav")).toBe(false);
    expect(admis("C:\\sons\\a.wav")).toBe(true);
  });

  it("CONTIENT CE QUI EST DESSOUS, sous toutes ses graphies, ET RIEN D'AUTRE", () => {
    partages.accorderPartage("\\\\nas\\sons\\batterie");
    for (const c of ["\\\\nas\\sons\\batterie", "//NAS/Sons/Batterie/kick.wav", "\\\\?\\UNC\\nas\\sons\\batterie\\a\\b.wav"]) {
      expect(admis(c), c).toBe(true);
    }
    for (const c of ["\\\\nas\\sons\\batterie-bis\\a.wav", "\\\\nas\\sons\\a.wav", "\\\\autre\\sons\\batterie\\a.wav",
      "\\\\nas@8080\\sons\\batterie\\a.wav", "\\\\nas\\sons\\batterie\\..\\voix\\a.wav",
      "\\\\?\\UNC\\nas\\sons\\batterie\\..\\..\\..\\autre\\sons\\a.wav"]) {
      expect(admis(c), c).toBe(false);
    }
  });

  it("UNE REMONTÉE QUE LA MISE EN FORME NE RÉSOUT PAS n'est sous aucun dossier", () => {
    partages.accorderPartage("\\\\nas");
    expect(admis("\\\\nas\\sons\\a.wav")).toBe(true);
    expect(admis("\\\\nas\\..\\autre\\a.wav")).toBe(false);
  });

  it("UN DOSSIER QUI NE NOMME AUCUN SERVEUR N'ADMET RIEN : il admettrait tout", () => {
    for (const c of ["\\\\", "//", "\\\\?\\", "\\\\?", "\\\\."]) {
      partages.accorderPartage(c);
      partages.admettrePartage(c);
    }
    expect(admis("\\\\nas\\sons\\a.wav")).toBe(false);
    expect(admis("\\\\?\\GLOBALROOT\\Device\\Mup\\nas\\sons")).toBe(false);
  });

  it("EST RELU AU LANCEMENT SUIVANT quand il a été choisi, et pas quand il est à l'application", () => {
    const fichier = join(bac, "partages-choisis.json");
    partages.memoriserLesPartages(fichier);
    partages.accorderPartage("\\\\nas\\sons");
    partages.admettrePartage("\\\\srv\\profils");
    partages.oublierLesPartages();
    expect(admettreLesPartagesConnus({ dossiersDeLApplication: ["\\\\srv\\attic", undefined], fichier })).toBe(1);
    expect(admis("\\\\nas\\sons\\a.wav")).toBe(true);
    expect(admis("\\\\srv\\attic\\exemples\\a.json")).toBe(true);
    expect(admis("\\\\srv\\profils\\a")).toBe(false);
  });

  it("UN PLAFOND LES BORNE, et un dossier réemployé ne vieillit pas", () => {
    const fichier = join(bac, "partages-choisis.json");
    partages.memoriserLesPartages(fichier);
    partages.accorderPartage("\\\\nas\\premier");
    partages.accorderPartage("\\\\nas\\deuxieme");
    partages.accorderPartage("\\\\nas\\premier");
    for (let i = 0; i < partages.PARTAGES_GARDES - 1; i++) partages.accorderPartage(`\\\\nas\\d${i}`);
    const gardes = JSON.parse(readFileSync(fichier, "utf8"));
    expect(gardes).toHaveLength(partages.PARTAGES_GARDES);
    expect(gardes).toContain("//nas/premier");
    expect(gardes).not.toContain("//nas/deuxieme");
  });

  it("UN FICHIER ABÎMÉ N'ADMET RIEN, et se dit", () => {
    const fichier = join(bac, "partages-choisis.json");
    writeFileSync(fichier, "{ pas du json");
    expect(partages.memoriserLesPartages(fichier)).toBe(0);
    expect(erreurs.join("\n")).toContain("illisibles");
    writeFileSync(fichier, JSON.stringify({ 0: "//nas/sons" }));
    expect(partages.memoriserLesPartages(fichier)).toBe(0);
    writeFileSync(fichier, JSON.stringify([3, null, "C:/sons", "//"]));
    expect(partages.memoriserLesPartages(fichier)).toBe(0);
  });

  it("UNE RACINE SUR LE RÉSEAU EST ADMISE : celle d'une boîte survit, celle de `config.json` vaut la séance", () => {
    const fichier = join(bac, "partages-choisis.json");
    partages.memoriserLesPartages(fichier);
    cap.accorderRacine("\\\\localhost\\pipe\\attic-absent-boite");
    cap.declarerRacinesDuProprietaire(["\\\\localhost\\pipe\\attic-absent-config"]);
    expect(admis("\\\\localhost\\pipe\\attic-absent-boite\\a.wav")).toBe(true);
    expect(admis("\\\\localhost\\pipe\\attic-absent-config\\a.wav")).toBe(true);
    expect(JSON.parse(readFileSync(fichier, "utf8"))).toEqual(["//localhost/pipe/attic-absent-boite"]);
  });
});

describe("la boîte et l'annonce", () => {
  it.runIf(win)("UNE BOÎTE NE PART PAS D'UN DOSSIER RÉSEAU JAMAIS CHOISI, et garde ses autres options", () => {
    const filtres = [{ name: "WAV", extensions: ["wav"] }];
    expect(partages.sansPartageRefuse({ defaultPath: "\\\\nas\\sons", filters: filtres }))
      .toEqual({ defaultPath: undefined, filters: filtres });
    partages.accorderPartage("\\\\nas\\sons");
    expect(partages.sansPartageRefuse({ defaultPath: "\\\\nas\\sons" }).defaultPath).toBe("\\\\nas\\sons");
    // LA FENÊTRE passe par là aussi, en premier argument : elle doit en sortir elle-même.
    const fenetre = { id: 1 };
    expect(partages.sansPartageRefuse(fenetre)).toBe(fenetre);
    expect(partages.sansPartageRefuse(undefined)).toBeUndefined();
  });

  it.runIf(win)("UN REFUS VA À LA FENÊTRE QUI LISAIT, ou à toutes si on ne la connaît pas ; le journal le dit une fois", () => {
    const recus: [number, unknown][] = [];
    const fenetre = (id: number) => ({ webContents: { id, send: (canal: string, etat: unknown) => recus.push([id, [canal, etat]]) } });
    let courant: unknown = 2;
    installerIpcPartages({
      ipcMain: { on: () => {} }, ateliers: { ouverts: () => [fenetre(1), fenetre(2)] }, proprietaireCourant: () => courant,
    });
    expect(partages.lecturePermise("\\\\nas\\sons\\a.wav")).toBe(false);
    expect(recus).toEqual([[2, ["partage:refuse", { dossier: "\\\\nas\\sons\\" }]]]);
    courant = undefined;
    partages.lecturePermise("\\\\nas\\sons\\b.wav");
    expect(recus.slice(1).map(([id]) => id)).toEqual([1, 2]);
    partages.lecturePermise("\\\\nas\\sons\\batterie", { dossier: true });
    expect(recus.at(-1)![1]).toEqual(["partage:refuse", { dossier: "\\\\nas\\sons\\batterie" }]);
    expect(erreurs.filter((e) => e.includes("jamais choisi ici"))).toHaveLength(2);
  });

  it.runIf(win)("UN FICHIER CHARGÉ PAR LA PERSONNE ADMET SON DOSSIER, et lui seul", () => {
    const canaux = new Map<string, Canal>();
    installerIpcPartages({
      ipcMain: { on: (nom: string, f: Canal) => canaux.set(nom, f) }, ateliers: { ouverts: () => [] }, proprietaireCourant: () => 1,
    });
    canaux.get("partage:fichier-choisi")!({}, "\\\\nas\\sons\\batterie\\kick.wav");
    canaux.get("partage:fichier-choisi")!({}, 3);
    expect(partages.partageAdmis("\\\\nas\\sons\\batterie\\snare.wav")).toBe(true);
    expect(partages.partageAdmis("\\\\nas\\sons\\voix.wav")).toBe(false);
  });

  it("LE PRÉCHARGEMENT ANNONCE LE CHEMIN QUE LE SYSTÈME DONNE, pour un dossier réseau seulement", () => {
    const envois: unknown[][] = [];
    let pont: Record<string, Canal> = {};
    let chemin = "";
    const electron = {
      contextBridge: { exposeInMainWorld: (_nom: string, api: Record<string, Canal>) => { pont = api; } },
      ipcRenderer: { invoke: () => Promise.resolve(null), send: (...a: unknown[]) => envois.push(a), on: () => {}, removeListener: () => {} },
      webUtils: { getPathForFile: () => chemin },
    };
    // LE SCRIPT DU DÉPÔT, LU TEL QUEL : le bac à sable ne lui donne que « electron », ce cas aussi.
    new Function("require", "process", readFileSync(new URL("./preload.cjs", import.meta.url), "utf8"))(() => electron, process);
    for (const c of ["\\\\nas\\sons\\kick.wav", "C:\\sons\\kick.wav", "/home/moi/kick.wav", ""]) {
      chemin = c;
      expect(pont.cheminFichier({})).toBe(c);
    }
    expect(envois).toEqual([["partage:fichier-choisi", "\\\\nas\\sons\\kick.wav"]]);
    expect(Object.values(pont).map(String).filter((s) => s.includes("partage:fichier-choisi")), "la page ne doit pas pouvoir l'annoncer elle-même")
      .toHaveLength(1);
  });
});

describe.runIf(win)("aucun canal de fichiers ne joint un dossier réseau jamais choisi", () => {
  let tube: Server;
  let connexions = 0;
  const nom = `attic-partages-${process.pid}`;
  const RESEAU = `\\\\localhost\\pipe\\${nom}`;

  beforeAll(async () => {
    tube = createServer((c) => { connexions += 1; c.on("error", () => {}); c.end(); });
    await new Promise<void>((ok, ko) => { tube.once("error", ko); tube.listen(`\\\\.\\pipe\\${nom}`, ok); });
  });
  afterAll(() => new Promise<void>((ok) => { tube.close(() => ok()); }));
  /** Une connexion faite de façon synchrone n'est comptée qu'au tour suivant de la boucle. */
  const compter = async () => { await new Promise((ok) => setTimeout(ok, 120)); return connexions; };
  // ON ATTEND AUSSI AVANT DE REMETTRE À ZÉRO : les connexions du cas d'avant arriveraient dans celui-ci.
  beforeEach(async () => { await compter(); connexions = 0; });

  /** Les canaux de fichiers, et ceux qu'ils montrent dans une boîte. */
  function installer() {
    const canaux = new Map<string, Canal>();
    const ouverts: unknown[] = [];
    const ipcMain = { handle: (c: string, f: Canal) => canaux.set(c, f) };
    exiger("./ipc-fichiers.cjs").installerIpcFichiers({
      ipcMain, app: { isPackaged: false, getPath: () => bac, getLocale: () => "fr-FR" },
      BrowserWindow: { fromWebContents: () => null }, dialog: { showMessageBox: async () => ({ response: 0 }) },
      shell: { openPath: async (c: string) => { ouverts.push(c); return ""; } },
      showSaveDialogSuivi: async () => ({ canceled: true }), showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
      contexteRessources: () => ({ racineProjet: bac }),
    });
    exiger("./ipc-ecriture-au-fil.cjs").installerIpcEcritureAuFil({ ipcMain });
    exiger("./export-node-zip.cjs").installerExportNodeZip({ ipcMain, racineNodes: () => bac });
    // DES MOTEURS, LE SEUL QUI LISE UN FICHIER DE LA PAGE : les autres lisent des modèles, jugés à part.
    exiger("./ipc-moteurs.cjs").installerIpcMoteurs({
      ipcMain: { handle: (c: string, f: Canal) => { if (c === "songsee:generer") canaux.set(c, f); } },
      contexteRessources: () => ({ racineProjet: bac }), lireManifesteModeles: () => ({ modeles: [] }), sondesModeles: {},
      telechargerModeles: async () => ({ ok: false }), telechargementEnCours: () => false,
    });
    return { canaux, ouverts };
  }

  it("TÉMOIN : le tube voit la lecture d'un dossier choisi", async () => {
    const { canaux } = installer();
    partages.accorderPartage("\\\\localhost\\pipe");
    await canaux.get("fichier:lire-binaire")!({}, RESEAU);
    expect(await compter(), "le tube ne voit rien : les cas suivants ne prouveraient rien").toBeGreaterThan(0);
  });

  it("NI UNE LECTURE, NI UNE ÉCRITURE, NI UNE QUESTION", async () => {
    const { canaux, ouverts } = installer();
    // LE BAC EST INSCRIPTIBLE : sans cela, une copie s'arrête à sa cible, et sa source n'est pas éprouvée.
    cap.declarerRacine(bac);
    const refuses: string[] = [];
    partages.surRefusDePartage((d: string) => refuses.push(d));
    expect(canaux.size, "les canaux ne sont plus ceux de ces trois modules").toBeGreaterThanOrEqual(25);
    const joints: string[] = [];
    for (const suffixe of ["", ".html", ".wav", ".zip"]) {
      const c = `${RESEAU}${suffixe}`;
      const tout = {
        chemin: c, source: c, cible: c, defaultPath: c, outputPath: c, dossierTravail: c,
        cheminEntree: c, options: {}, buffer: new Uint8Array(4), data: "x", debut: 0, fin: 4, position: 0, manifest: {}, executerCode: "", nodeId: "x",
      };
      for (const [canal, traiter] of canaux) {
        for (const demande of [c, tout, { ...tout, cible: join(bac, "copie.bin") }]) {
          const avant = connexions;
          await Promise.resolve().then(() => traiter({ sender: { id: 1 } }, demande, {})).catch(() => {});
          await new Promise((ok) => setTimeout(ok, 5));
          if (connexions > avant) joints.push(canal);
        }
      }
    }
    expect(await compter()).toBe(0);
    expect(joints).toEqual([]);
    expect(ouverts).toEqual([]);
    expect(existsSync(join(bac, "copie.bin"))).toBe(false);
    expect(refuses.length, "aucune lecture refusée : le cas n'a rien éprouvé").toBeGreaterThan(0);
  });

  it("UNE LECTURE REFUSÉE REND CE QUE REND UN FICHIER ABSENT, que chaque lecteur sait déjà dire", async () => {
    const { canaux } = installer();
    const absent = join(bac, "absent.wav");
    const lectures = ["dossier:lire", "fichier:lire-audio", "fichier:lire-binaire", "fichier:lire-texte", "fichier:taille"];
    for (const canal of lectures) {
      const traiter = canaux.get(canal)!;
      expect(await traiter({}, absent, {}), `${canal}, témoin`).toBeNull();
      expect(await traiter({}, `${RESEAU}.wav`, {}), canal).toBeNull();
    }
    expect(await canaux.get("fichier:lire-plage")!({}, { chemin: `${RESEAU}.wav`, debut: 0, fin: 4 })).toBeNull();
    expect(await canaux.get("mp3:extraire-pochette")!({}, `${RESEAU}.mp3`)).toMatchObject({ ok: false });
    expect(await canaux.get("songsee:generer")!({}, { cheminEntree: `${RESEAU}.wav`, options: {} }))
      .toMatchObject({ ok: false, erreur: expect.stringContaining("jamais choisi ici") });
    expect(await compter()).toBe(0);
  });

  it("LE JUGE DES RACINES RÉPOND NON SANS RIEN JOINDRE, lui qui suit les liens d'un chemin", async () => {
    expect(cap.verdictRacine(`${RESEAU}.wav`).ok).toBe(false);
    expect(cap.sousUneRacine(RESEAU)).toBe(false);
    expect(exiger("./exemples-proteges.cjs").sousLesExemples(RESEAU)).toBe(false);
    expect(await compter()).toBe(0);
  });

  it("CHOISIR UN DOSSIER NE PERMET QUE DE LE LIRE : l'écriture demande toujours une racine", () => {
    partages.accorderPartage(RESEAU);
    expect(partages.partageAdmis(`${RESEAU}\\a.wav`)).toBe(true);
    expect(cap.verdictRacine(`${RESEAU}\\a.wav`).ok).toBe(false);
  });

  it("UN ACCORD RÉSEAU SE RELIT SANS JOINDRE SON SERVEUR, et tient quand il ne répond pas", async () => {
    // MESURÉ le 2026-12-19, avant : un dossier réseau accordé, puis injoignable, faisait lever la
    // relecture au démarrage, et Attic n'ouvrait aucune fenêtre.
    const fichier = join(bac, "racines-accordees.json");
    const accord = RESEAU.replace(/\\/g, "/").toLowerCase();
    const absent = "//localhost/attic-absent";
    writeFileSync(fichier, JSON.stringify([accord, absent]));
    expect(cap.memoriserLesAccords(fichier)).toEqual([accord, absent]);
    expect(await compter(), "la relecture a joint le serveur").toBe(0);
    expect(cap.racinesConnues()).toEqual([absent, accord].sort());
  });

  it("UN PARTAGE QUI NE RÉPOND PAS EST UN REFUS, et non une erreur", () => {
    partages.admettrePartage("//localhost/attic-absent");
    expect(cap.verdictRacine("\\\\localhost\\attic-absent\\a.wav").ok).toBe(false);
  }, 30_000);
});

describe("`main.cjs` pose la règle aux endroits qu'il tient lui-même", () => {
  const main = readFileSync(new URL("./main.cjs", import.meta.url), "utf8");
  /** Le corps d'un appel, de son premier mot à la première ligne qui le ferme en colonne zéro ou deux. */
  const apres = (ancre: string, longueur: number) => {
    const i = main.indexOf(ancre);
    expect(i, `main.cjs ne porte plus « ${ancre} »`).toBeGreaterThan(0);
    return main.slice(i, i + longueur);
  };

  it("LES DEUX BOÎTES, L'ARCHIVE D'UN NŒUD ET L'ADRESSE D'UN FILM passent par le juge", () => {
    expect(apres("async function showSaveDialogSuivi", 120)).toContain("demande.map(sansPartageRefuse)");
    expect(apres("async function showOpenDialogSuivi", 120)).toContain("demande.map(sansPartageRefuse)");
    expect(apres('ipcMain.handle("node:importer-zip"', 130)).toContain("lecturePermise(zipPath)");
    expect(apres("protocol.handle(SCHEMA_MEDIA", 290)).toContain("!lecturePermise(chemin)");
  });

  it("LES DOSSIERS CONNUS SONT ADMIS AVANT LES RACINES, qui peuvent en être, et avant la première fenêtre", () => {
    const ici = main.indexOf("  admettreLesPartagesConnus({");
    expect(ici).toBeGreaterThan(0);
    expect(ici).toBeLessThan(main.indexOf("= memoriserLesAccords("));
    expect(ici).toBeLessThan(main.indexOf("\n  creerFenetre();"));
  });
});
