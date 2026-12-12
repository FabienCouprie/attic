// electron/scripts-delai.test.ts — Un script Python ou Julia qui depasse son delai (D19-A).
//
// ═══ MESURE LA NUIT DU 2026-12-12 AU 13 ═══
//
// Un script de 180 s qui lance un sous-processus, borne a 5 s : Python mourait au delai, son
// sous-processus SURVIVAIT, orphelin, et le noeud ne disait que « Command failed: …python.exe …py ».
// Le `timeout` d `execFile` ne tue que l enfant direct.
//
// CE CAS PASSE PAR LE VRAI GESTIONNAIRE, avec Node pour interprete : il execute le fichier ecrit
// quelle que soit son extension. Le sous-processus est DETACHE, sans quoi il mourrait de toute
// facon avec son parent (voir `travaux.test.ts`), et le cas ne prouverait rien.
import { describe, expect, it, afterAll } from "vitest";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { installerIpcScripts } = require("./ipc-scripts.cjs");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const S = require("./scripts-autorises.cjs");

const dossier = mkdtempSync(join(tmpdir(), "attic-delai-"));
afterAll(() => { S.memoriserLesScripts(null); rmSync(dossier, { recursive: true, force: true }); });

/** Le processus `pid` vit-il encore ? */
function vivant(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function attendreLaMort(pid: number, delaiMs = 10000): Promise<boolean> {
  const fin = Date.now() + delaiMs;
  while (Date.now() < fin) {
    if (!vivant(pid)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return !vivant(pid);
}

/** Les gestionnaires installes sur un faux Electron, Node faisant l interprete des deux langages. */
function installer() {
  const gestionnaires = new Map<string, (event: unknown, options: unknown) => Promise<unknown>>();
  const app = {
    getPath: () => dossier,
    getLocale: () => "fr-FR",
  };
  installerIpcScripts({
    ipcMain: { handle: (canal: string, fn: (event: unknown, options: unknown) => Promise<unknown>) => gestionnaires.set(canal, fn) },
    app,
    BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] },
    dialog: {},
    showOpenDialogSuivi: async () => ({ canceled: true, filePaths: [] }),
    interpretes: { python: process.execPath, julia: process.execPath },
  });
  return gestionnaires;
}

describe("un script qui depasse son delai (D19-A)", () => {
  const gestionnaires = installer();

  for (const langage of ["python", "julia"]) {
    it(`« ${langage}:executer » : le delai emporte le sous-processus du script, et le dit`, async () => {
      const temoin = join(dossier, `pid-${langage}.txt`);
      // Le script ecrit le pid de son sous-processus, puis dort.
      const code = [
        "const { spawn } = require('child_process');",
        "const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true });",
        "require('fs').writeFileSync(process.env.ATTIC_TEMOIN, String(c.pid));",
        "setTimeout(() => {}, 60000);",
      ].join("\n");
      S.memoriserLesScripts(join(dossier, "autorises.json"));
      S.autoriserScript(code);

      const executer = gestionnaires.get(`${langage}:executer`);
      expect(executer, "gestionnaire introuvable").toBeTypeOf("function");
      const resultat = await executer!({}, { code, timeout: 1500, env: { ATTIC_TEMOIN: temoin } }) as { ok: boolean; erreur: string };

      expect(existsSync(temoin), "le script n a pas lance son sous-processus : le cas ne prouverait rien").toBe(true);
      const pid = Number(readFileSync(temoin, "utf8"));
      expect(resultat.ok).toBe(false);
      expect(resultat.erreur, "le delai n est pas nomme").toBe(S.messageDelaiDepasse(langage, 1500, false));
      expect(await attendreLaMort(pid), "le sous-processus a survecu au delai").toBe(true);
    }, 20000);
  }

  it("UN SCRIPT QUI ECHOUE DE LUI-MEME garde son propre message, et non celui du delai", async () => {
    const code = "process.stderr.write('panne voulue'); process.exit(3);";
    S.memoriserLesScripts(join(dossier, "autorises.json"));
    S.autoriserScript(code);
    const resultat = await gestionnaires.get("python:executer")!({}, { code, timeout: 5000 }) as { ok: boolean; erreur: string };
    expect(resultat).toMatchObject({ ok: false, erreur: "panne voulue" });
  });
});

describe("le message du delai", () => {
  it("DIT LE DELAI EN SECONDES, a la virgule en francais et au point en anglais", () => {
    expect(S.messageDelaiDepasse("python", 1500, false)).toBe(
      "Le script Python a dépassé son délai de 1,5 s : il a été arrêté, avec les programmes qu'il avait lancés.");
    expect(S.messageDelaiDepasse("julia", 30000, true)).toBe(
      "The Julia script exceeded its 30 s time limit: it was stopped, along with the programs it had started.");
  });
});
