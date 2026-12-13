// electron/ecriture-sans-dossier.test.ts — Le dossier d'un projet ne se recrée pas, et ce qu'il est
// devenu se dit (D26-A et D27-A, décidées par Fabien le 2026-12-13).
//
// MESURÉ le 2026-12-13 sur une instance jetable : un dossier de projet supprimé pendant la séance
// revenait au battement suivant de la sauvegarde automatique, `fichier:ecrire` créant les dossiers
// manquants ; déplacé, il était recréé à l'ancienne place, et deux copies divergeaient. Ces cas
// tiennent l'option qui l'empêche, le canal qui dit ce qu'est devenu le dossier, et le préchargement
// qui les passe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, promises as fsp, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const exiger = createRequire(import.meta.url);
const cap = exiger("./capacites-chemins.cjs");
const { installerIpcFichiers } = exiger("./ipc-fichiers.cjs");

type Canal = (...args: unknown[]) => Promise<unknown> | unknown;

let bac: string;
let erreurs: string[];
beforeEach(() => {
  bac = mkdtempSync(join(tmpdir(), "attic-sans-dossier-"));
  erreurs = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation((...m: unknown[]) => { erreurs.push(m.join(" ")); });
});
afterEach(() => {
  vi.restoreAllMocks();
  cap.oublierLesRacines();
  rmSync(bac, { recursive: true, force: true });
});

/** Les canaux de `ipc-fichiers.cjs`, installés avec des témoins, le bac déclaré racine. */
function canaux(): (nom: string) => Canal {
  const m = new Map<string, Canal>();
  installerIpcFichiers({
    ipcMain: { handle: (nom: string, f: Canal) => m.set(nom, f) },
    app: { isPackaged: false, getPath: () => bac, getLocale: () => "fr-FR" },
    BrowserWindow: { fromWebContents: () => null },
    dialog: { showMessageBox: async () => ({ response: 0 }) },
    shell: {},
    showSaveDialogSuivi: async () => ({ canceled: true }),
    showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
    contexteRessources: () => ({}),
  });
  cap.declarerRacine(bac);
  return (nom) => m.get(nom) ?? (() => { throw new Error(`canal absent : ${nom}`); });
}

describe("`fichier:ecrire` et un dossier qui n'est plus là (D26-A)", () => {
  it("SANS L'OPTION, UN DOSSIER MANQUANT SE CRÉE, comme avant : les autres écritures du pont n'y perdent rien", async () => {
    const cible = join(bac, "neuf", "sous", "x.json");
    expect(await canaux()("fichier:ecrire")({}, { chemin: cible, buffer: "{}" })).toBe(cible);
    expect(readFileSync(cible, "utf8")).toBe("{}");
  });

  it("AVEC `sansCreerDossier`, UN DOSSIER ABSENT REFUSE : rien n'est créé, `null` est rendu, et le journal dit pourquoi", async () => {
    const cible = join(bac, "parti", "projet.json");
    expect(await canaux()("fichier:ecrire")({}, { chemin: cible, buffer: "{}", sansCreerDossier: true })).toBeNull();
    expect(existsSync(join(bac, "parti")), "le dossier a été recréé").toBe(false);
    expect(erreurs.join("\n")).toContain(`fichier:ecrire REFUSE: ${cible} — son dossier n'existe plus, et il n'est pas recréé`);
  });

  it("AVEC `sansCreerDossier`, UN DOSSIER PRÉSENT S'ÉCRIT, et une option qui n'est pas `true` ne compte pas", async () => {
    const canal = canaux();
    mkdirSync(join(bac, "la"));
    const cible = join(bac, "la", "projet.json");
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: "{}", sansCreerDossier: true })).toBe(cible);
    const autre = join(bac, "cree", "projet.json");
    expect(await canal("fichier:ecrire")({}, { chemin: autre, buffer: "{}", sansCreerDossier: "oui" })).toBe(autre);
  });

  it("UN FICHIER À LA PLACE DU DOSSIER ÉCHOUE, avec ou sans l'option, et n'est pas touché", async () => {
    const canal = canaux();
    writeFileSync(join(bac, "projet"), "x");
    const cible = join(bac, "projet", "projet.json");
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: "{}", sansCreerDossier: true })).toBeNull();
    expect(await canal("fichier:ecrire")({}, { chemin: cible, buffer: "{}" })).toBeNull();
    expect(readFileSync(join(bac, "projet"), "utf8")).toBe("x");
  });
});

describe("`fichier:nature` dit ce qu'est devenu un chemin (D27-A)", () => {
  it("« dossier », « fichier » ou « absent », y compris sous un fichier", async () => {
    const nature = canaux()("fichier:nature");
    writeFileSync(join(bac, "f.txt"), "x");
    expect(await nature({}, bac)).toBe("dossier");
    expect(await nature({}, join(bac, "f.txt"))).toBe("fichier");
    expect(await nature({}, join(bac, "rien"))).toBe("absent");
    expect(await nature({}, join(bac, "f.txt", "sous"))).toBe("absent");
  });

  it("NE RÉPOND RIEN d'un chemin relatif ou qui n'est pas une chaîne", async () => {
    const nature = canaux()("fichier:nature");
    for (const c of ["relatif/x", "", 42, undefined, null, { chemin: bac }]) expect(await nature({}, c)).toBeNull();
  });

  it("UNE AUTRE ERREUR DU DISQUE NE SE FAIT PAS PASSER POUR UNE ABSENCE : on ne sait pas, et on le dit", async () => {
    const nature = canaux()("fichier:nature");
    vi.spyOn(fsp, "stat").mockRejectedValueOnce(Object.assign(new Error("EACCES"), { code: "EACCES" }));
    expect(await nature({}, bac)).toBeNull();
  });
});

/** Le préchargement chargé sur un faux « electron » : rend l'api exposée et les appels au principal. */
function chargerLePont() {
  const appels: [string, unknown][] = [];
  let api: Record<string, (...args: unknown[]) => unknown> = {};
  const electron = {
    contextBridge: { exposeInMainWorld: (_nom: string, a: typeof api) => { api = a; } },
    ipcRenderer: { on() {}, removeListener() {}, send() {}, sendSync: () => undefined,
      invoke: async (canal: string, arg: unknown) => { appels.push([canal, arg]); } },
    webUtils: {},
  };
  const cheminElectron = exiger.resolve("electron");
  const cheminPont = exiger.resolve("./preload.cjs");
  const avant = exiger.cache[cheminElectron];
  exiger.cache[cheminElectron] = { id: cheminElectron, filename: cheminElectron, loaded: true, exports: electron } as unknown as NodeJS.Module;
  delete exiger.cache[cheminPont];
  try {
    exiger(cheminPont);
  } finally {
    if (avant) exiger.cache[cheminElectron] = avant; else delete exiger.cache[cheminElectron];
    delete exiger.cache[cheminPont];
  }
  return { api, appels };
}

describe("le préchargement", () => {
  it("`ecrireFichier` NE DEMANDE `sansCreerDossier` QUE SUR DEMANDE, et `natureDuChemin` interroge `fichier:nature`", async () => {
    const { api, appels } = chargerLePont();
    await api.ecrireFichier("C:/p/x.json", "{}");
    await api.ecrireFichier("C:/p/x.json", "{}", { sansCreerDossier: true });
    await api.ecrireFichier("C:/p/x.json", "{}", { sansCreerDossier: "oui" });
    await api.natureDuChemin("C:/p");
    expect(appels).toEqual([
      ["fichier:ecrire", { chemin: "C:/p/x.json", buffer: "{}", sansCreerDossier: false }],
      ["fichier:ecrire", { chemin: "C:/p/x.json", buffer: "{}", sansCreerDossier: true }],
      ["fichier:ecrire", { chemin: "C:/p/x.json", buffer: "{}", sansCreerDossier: false }],
      ["fichier:nature", "C:/p"],
    ]);
  });
});
