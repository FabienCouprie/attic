// electron/script-dans-son-dossier.test.ts — Un script autorisé s'exécute seul dans un dossier neuf.
//
// RELEVÉ PAR LA REVUE DU 2026-12-24 (sécurité). Le script Python ou Julia que la personne vient d'autoriser
// s'écrivait dans le dossier temporaire commun, sous `attic-script-<millisecondes>.py`. Deux fenêtres dans la
// même milliseconde partageaient le fichier, et l'une exécutait le code de l'autre ; sur un poste partagé, un
// autre compte pouvait préparer ce nom. Et Python cherche ses modules d'abord dans le dossier du script : le
// dossier commun à tous les comptes.
//
// CES CAS PASSENT PAR LE VRAI GESTIONNAIRE, avec Node pour interprète, comme `scripts-delai.test.ts` : il
// exécute le fichier écrit quelle que soit son extension, et dit d'où il tourne.
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { basename, dirname, join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcScripts } = require("./ipc-scripts.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const S = require("./scripts-autorises.cjs");

const bac = mkdtempSync(join(tmpdir(), "essai-script-"));
afterAll(() => { S.memoriserLesScripts(null); rmSync(bac, { recursive: true, force: true }); });
afterEach(() => { vi.restoreAllMocks(); });

const gestionnaires = new Map<string, (event: unknown, options: unknown) => Promise<{ ok: boolean; stdout?: string; erreur?: string }>>();
installerIpcScripts({
  ipcMain: { handle: (canal: string, fn: never) => gestionnaires.set(canal, fn) },
  app: { getPath: () => bac, getLocale: () => "fr-FR" },
  BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] },
  dialog: {},
  showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
  interpretes: { python: process.execPath, julia: process.execPath },
});

/** Exécute ce code, déjà autorisé. */
function executer(langage: string, code: string) {
  S.memoriserLesScripts(join(bac, "autorises.json"));
  S.autoriserScript(code);
  return gestionnaires.get(`${langage}:executer`)!({}, { code });
}

const OU_JE_SUIS = `const fs = require("fs");
process.stdout.write(JSON.stringify({ dossier: __dirname, contenu: fs.readdirSync(__dirname), mode: fs.statSync(__dirname).mode & 0o777 }));`;

describe("un script autorisé", () => {
  for (const [langage, nom] of [["python", "script.py"], ["julia", "script.jl"]]) {
    it(`« ${langage}:executer » L'EXÉCUTE SEUL DANS UN DOSSIER NEUF, effacé une fois fini`, async () => {
      const r = await executer(langage, OU_JE_SUIS);
      expect(r.erreur).toBeUndefined();
      const vu = JSON.parse(r.stdout!) as { dossier: string; contenu: string[]; mode: number };
      expect(basename(vu.dossier)).toMatch(/^attic-script-.{6}$/);
      expect(vu.contenu, "il partage son dossier").toEqual([nom]);
      // Le compte qui l'a lancé, et lui seul. Windows ne tient pas ces droits-là, et son dossier temporaire est au compte.
      if (process.platform !== "win32") expect(vu.mode.toString(8)).toBe("700");
      expect(existsSync(vu.dossier), "le dossier reste après le script").toBe(false);
      expect(existsSync(dirname(vu.dossier))).toBe(true);
    });
  }

  it("DEUX SCRIPTS LANCÉS DANS LA MÊME MILLISECONDE EXÉCUTENT CHACUN LE LEUR", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const [a, b] = await Promise.all([executer("python", "process.stdout.write('le premier')"), executer("python", "process.stdout.write('le second')")]);
    expect([a.stdout, b.stdout], "une fenêtre a exécuté le code de l'autre").toEqual(["le premier", "le second"]);
  });

  // Sous Windows, poser un lien symbolique demande un droit que la CI n'a pas.
  it.skipIf(process.platform === "win32")("UN NOM PRÉPARÉ D'AVANCE NE DÉTOURNE PAS SON ÉCRITURE", async () => {
    const instant = 1_800_000_000_001;
    vi.spyOn(Date, "now").mockReturnValue(instant);
    const victime = join(bac, "un-fichier-de-la-personne.txt");
    writeFileSync(victime, "intact");
    const piege = join(tmpdir(), `attic-script-${instant}.py`);
    symlinkSync(victime, piege);
    try {
      const r = await executer("python", "process.stdout.write('execute')");
      expect(r.stdout).toBe("execute");
      expect(readFileSync(victime, "utf8"), "le script s'est écrit au travers du lien").toBe("intact");
    } finally { rmSync(piege, { force: true }); }
  });
});
