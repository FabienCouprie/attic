// electron/ecriture-sure.test.ts — Une écriture qui meurt en route laisse l'ancien fichier entier (D18-A).
//
// Mesuré le 2026-12-12 : le principal abattu pendant l'écriture d'un projet de 20 Mo laissait 2,5 Mio
// de JSON coupé à la place d'un projet qui se relisait. Ces cas tiennent `ecriture-sure.cjs`, et les
// deux canaux qui écrivent un projet par lui.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, promises as fsp, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const { ecrireSurement } = exiger("./ecriture-sure.cjs");
const cap = exiger("./capacites-chemins.cjs");
const ex = exiger("./exemples-proteges.cjs");
const { installerIpcFichiers } = exiger("./ipc-fichiers.cjs");

const ANCIEN = JSON.stringify({ version: 1, travail: "le projet d'avant" });
const NEUF = JSON.stringify({ version: 1, travail: "x".repeat(200_000) });

let bac: string;
let cible: string;
beforeEach(() => {
  bac = mkdtempSync(join(tmpdir(), "attic-ecriture-sure-"));
  cible = join(bac, "projet.json");
  writeFileSync(cible, ANCIEN);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  cap.oublierLesRacines();
  ex.oublierLesExemples();
  rmSync(bac, { recursive: true, force: true });
});

const temporaires = () => readdirSync(bac).filter((f) => f.endsWith(".attic-tmp"));
const erreur = (code: string) => Object.assign(new Error(code), { code });
/** `fs.promises`, dont les cas remplacent une fonction ou deux. */
const avec = (o: Record<string, unknown>) => ({ ...fsp, ...o });
type Poignee = Awaited<ReturnType<typeof fsp.open>>;

describe("écrire sans laisser un fichier à moitié écrit", () => {
  it("REMPLACE LA CIBLE PAR UN TEMPORAIRE RENOMMÉ, et n'en laisse aucun", async () => {
    expect(await ecrireSurement(cible, NEUF)).toBe("atomique");
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
    expect(temporaires()).toEqual([]);
  });

  it("PENDANT TOUTE L'ÉCRITURE, LA CIBLE GARDE L'ANCIEN CONTENU : c'est l'instant d'une mort (D18)", async () => {
    // L'écriture du temporaire s'arrête à mi-chemin et ne finit jamais, comme sous un principal abattu.
    let ouverte: Poignee | null = null;
    let aMiChemin = false;
    const open = async (p: string, f: string) => {
      const h = await fsp.open(p, f);
      ouverte = h;
      return {
        writeFile: async (o: Buffer) => { await h.writeFile(o.subarray(0, o.length / 2)); aMiChemin = true; await new Promise(() => {}); },
        sync: () => h.sync(), close: () => h.close(),
      };
    };
    try {
      void ecrireSurement(cible, NEUF, avec({ open }));
      await vi.waitFor(() => expect(aMiChemin).toBe(true));
      expect(readFileSync(cible, "utf8"), "la cible a été touchée avant le renommage").toBe(ANCIEN);
      expect(temporaires(), "le neuf s'écrit à côté").toHaveLength(1);
    } finally { await (ouverte as Poignee | null)?.close(); }
  });

  it("LE CONTENU EST POUSSÉ SUR LE DISQUE ET FERMÉ AVANT LE RENOMMAGE", async () => {
    const ordre: string[] = [];
    const open = async (p: string, f: string) => {
      const h = await fsp.open(p, f);
      return {
        writeFile: async (o: Buffer) => { ordre.push("écrire"); await h.writeFile(o); },
        sync: async () => { ordre.push("pousser"); await h.sync(); },
        close: async () => { ordre.push("fermer"); await h.close(); },
      };
    };
    const rename = async (a: string, b: string) => { ordre.push("renommer"); await fsp.rename(a, b); };
    await ecrireSurement(cible, NEUF, avec({ open, rename }));
    expect(ordre).toEqual(["écrire", "pousser", "fermer", "renommer"]);
  });

  it("UN RENOMMAGE REFUSÉ, LA CIBLE TENUE PAR UN AUTRE PROGRAMME, S'ÉCRIT EN PLACE, sans temporaire laissé", async () => {
    // Mesuré sous Windows le 2026-12-12 : EPERM dès qu'un autre processus tient la cible ouverte.
    for (const code of ["EPERM", "EBUSY", "EACCES"]) {
      writeFileSync(cible, ANCIEN);
      const rename = async () => { throw erreur(code); };
      expect(await ecrireSurement(cible, NEUF, avec({ rename })), code).toBe("en-place");
      expect(readFileSync(cible, "utf8"), code).toBe(NEUF);
      expect(temporaires(), code).toEqual([]);
    }
  });

  it("UN AUTRE REFUS DU RENOMMAGE REMONTE, la cible intacte", async () => {
    const rename = async () => { throw erreur("EXDEV"); };
    await expect(ecrireSurement(cible, NEUF, avec({ rename }))).rejects.toMatchObject({ code: "EXDEV" });
    expect(readFileSync(cible, "utf8")).toBe(ANCIEN);
    expect(temporaires()).toEqual([]);
  });

  it("UN TEMPORAIRE QUI NE S'ÉCRIT PAS (disque plein) NE SE REPLIE PAS : la cible reste, et l'échec remonte", async () => {
    const writeFile = vi.fn(fsp.writeFile);
    const open = async (p: string, f: string) => {
      const h = await fsp.open(p, f);
      return { writeFile: async () => { throw erreur("ENOSPC"); }, sync: () => h.sync(), close: () => h.close() };
    };
    await expect(ecrireSurement(cible, NEUF, avec({ open, writeFile }))).rejects.toMatchObject({ code: "ENOSPC" });
    expect(writeFile, "l'écriture en place viderait la cible").not.toHaveBeenCalled();
    expect(readFileSync(cible, "utf8")).toBe(ANCIEN);
    expect(temporaires()).toEqual([]);
  });

  it("UN DOSSIER QUI REFUSE LE TEMPORAIRE s'écrit en place", async () => {
    const open = async () => { throw erreur("EACCES"); };
    expect(await ecrireSurement(cible, NEUF, avec({ open }))).toBe("en-place");
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
  });

  it("UN LIEN SYMBOLIQUE S'ÉCRIT AU TRAVERS, sans être remplacé par un fichier", async () => {
    const open = vi.fn();
    const lstat = async () => ({ isSymbolicLink: () => true });
    expect(await ecrireSurement(cible, NEUF, avec({ lstat, open }))).toBe("en-place");
    expect(open).not.toHaveBeenCalled();
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
  });

  it("UN FICHIER NEUF S'ÉCRIT AUSSI, et des octets passent tels quels", async () => {
    const neuf = join(bac, "neuf.wav");
    expect(await ecrireSurement(neuf, Uint8Array.from([0, 1, 2, 255]))).toBe("atomique");
    expect([...readFileSync(neuf)]).toEqual([0, 1, 2, 255]);
  });
});

type Canal = (...args: unknown[]) => Promise<unknown> | unknown;

/** Les canaux de `ipc-fichiers.cjs`, installés avec des témoins ; le dialogue choisit `cible`. */
function canaux(): (nom: string) => Canal {
  const m = new Map<string, Canal>();
  installerIpcFichiers({
    ipcMain: { handle: (nom: string, f: Canal) => m.set(nom, f) },
    app: { isPackaged: false, getPath: () => bac, getLocale: () => "fr-FR" },
    BrowserWindow: { fromWebContents: () => null },
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    shell: {},
    showSaveDialogSuivi: async () => ({ canceled: false, filePath: cible }),
    showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
    contexteRessources: () => ({}),
  });
  cap.declarerRacine(bac);
  return (nom) => m.get(nom) ?? (() => { throw new Error(`canal absent : ${nom}`); });
}

describe("les canaux qui écrivent un fichier choisi", () => {
  it("`fichier:ecrire` ET `fichier:sauvegarder` PASSENT PAR LE TEMPORAIRE RENOMMÉ", async () => {
    const canal = canaux();
    const rename = vi.spyOn(fsp, "rename");
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: NEUF })).toBe(cible);
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
    expect(rename).toHaveBeenLastCalledWith(expect.stringMatching(/\.attic-tmp$/), cible);
    writeFileSync(cible, ANCIEN);
    expect(await canal("fichier:sauvegarder")({}, { data: NEUF, defaultPath: cible })).toBe(cible);
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
    expect(rename).toHaveBeenCalledTimes(2);
    expect(temporaires()).toEqual([]);
  });

  // Relevé par la revue du 2026-12-24 : ce canal-ci écrivait encore sur la destination même. Il porte le paquet
  // `.attic`, les sons et les films exportés, donc les fichiers les plus longs à écrire.
  it("`fichier:sauvegarder-binaire` AUSSI, et une écriture qui échoue laisse l'ancien fichier entier", async () => {
    const canal = canaux();
    const rename = vi.spyOn(fsp, "rename");
    const octets = Uint8Array.from([0, 1, 2, 255]);
    for (const buffer of [octets, octets.buffer]) {
      expect(await canal("fichier:sauvegarder-binaire")({}, { buffer, defaultPath: cible })).toBe(cible);
      expect([...readFileSync(cible)]).toEqual([0, 1, 2, 255]);
      expect(rename).toHaveBeenLastCalledWith(expect.stringMatching(/\.attic-tmp$/), cible);
    }
    writeFileSync(cible, ANCIEN);
    // LE DISQUE SE REMPLIT, où que l'écriture se fasse : dans le temporaire, ou sur la cible comme avant.
    const plein = async () => { throw erreur("ENOSPC"); };
    const ouvrir = fsp.open;
    vi.spyOn(fsp, "open").mockImplementation(async (...a) => Object.assign(await ouvrir(...a), { writeFile: plein }));
    vi.spyOn(fsp, "writeFile").mockImplementation(async (c) => { writeFileSync(c as string, "coupé"); return plein(); });
    await expect(canal("fichier:sauvegarder-binaire")({}, { buffer: octets, defaultPath: cible })).rejects.toMatchObject({ code: "ENOSPC" });
    expect(readFileSync(cible, "utf8"), "la version d'avant est perdue").toBe(ANCIEN);
    expect(temporaires()).toEqual([]);
  });

  it("`fichier:ecrire` ÉCRIT ENCORE QUAND UN AUTRE PROGRAMME TIENT LE PROJET : en place, comme avant", async () => {
    const canal = canaux();
    vi.spyOn(fsp, "rename").mockRejectedValueOnce(erreur("EPERM"));
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: NEUF })).toBe(cible);
    expect(readFileSync(cible, "utf8")).toBe(NEUF);
    expect(temporaires()).toEqual([]);
  });
});
