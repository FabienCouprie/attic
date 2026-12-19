// tests-e2e/programmes-du-dossier-courant.spec.ts — Attic ne lance pas un programme du dossier d'où on l'a lancée (D17-A).
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Sous Windows, un programme lancé par son seul nom se cherche d'abord dans le dossier courant. MESURÉ
// LE 2026-12-19 dans l'application construite, lancée depuis un dossier où étaient posés quatre faux
// programmes : `julia.exe` tournait dès le lancement, sans un geste, `taskkill.exe` à « Arrêter »,
// `songsee.exe` au premier spectrogramme.
//
// Les cas vitest (`electron/dossier-courant.test.ts`) tiennent la variable, sa place dans `main.cjs` et ce
// que Windows en fait. ICI, on tient l'application : lancée depuis le dossier piégé, elle démarre,
// arrête un travail, et aucun des faux programmes n'a laissé de trace.
//
// LE FAUX PROGRAMME EST COMPILÉ SUR PLACE, par le compilateur C# livré avec Windows : libuv ne cherche que
// des .com et des .exe, et un binaire n'a rien à faire dans le dépôt. Il écrit son nom dans un fichier
// posé à côté de lui, et sort.
//
// LE TÉMOIN VIENT EN DERNIER : la variable retirée du processus principal, le même « Arrêter » lance le
// faux `taskkill.exe`. Sans lui, un piège mal posé passerait l'épreuve.
//
// LA VARIABLE EST RETIRÉE DE L'ENVIRONNEMENT DONNÉ À L'APPLICATION : le terminal de Claude Code la pose,
// et l'épreuve y serait verte sans la correction.
//
// RIEN NE SORT DE LA MACHINE : hors ligne strict et profil jetable.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const VARIABLE = "NoDefaultCurrentDirectoryInExePath";
const WINDOWS = process.env.SystemRoot ?? "C:\\Windows";
const COMPILATEUR = join(WINDOWS, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
const FAUX = ["python", "python3", "py", "julia", "taskkill", "songsee"];

const SOURCE = `using System.IO;
using System.Reflection;
class Temoin {
  static int Main() {
    string moi = Assembly.GetExecutingAssembly().Location;
    File.AppendAllText(Path.Combine(Path.GetDirectoryName(moi), "TEMOIN.txt"), Path.GetFileName(moi) + "\\n");
    return 1;
  }
}
`;

let dossier = "";
let piege = "";
let application: ElectronApplication;
let page: Page;

/** Les faux programmes qui ont tourné, dans l'ordre. */
function traces(): string[] {
  const f = join(piege, "TEMOIN.txt");
  return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean) : [];
}

/** Lance un vrai travail au nom de la fenêtre, puis l'arrête par le canal du bouton « Arrêter ». */
async function arreterUnTravail(): Promise<{ ok: boolean; tues: number }> {
  await application.evaluate(({ BrowserWindow }, { racine, ping }) => {
    const charger = process.getBuiltinModule("module").createRequire(`${racine}\\electron\\main.cjs`);
    const { avecProprietaire, lancerTravail } = charger("./travaux.cjs");
    const id = BrowserWindow.getAllWindows()[0].webContents.id;
    void avecProprietaire(id, () => lancerTravail(ping, ["-n", "60", "127.0.0.1"], undefined));
  }, { racine: RACINE, ping: join(WINDOWS, "System32", "PING.EXE") });
  return page.evaluate(async () => {
    const r = await (window as unknown as { api: { travauxAnnuler: () => Promise<{ ok: boolean; tues: number }> } }).api.travauxAnnuler();
    return { ok: r.ok, tues: r.tues };
  });
}

test.describe.serial("un programme du dossier courant n'est pas lancé à la place du vrai (D17-A)", () => {
  test.skip(process.platform !== "win32", "la recherche dans le dossier courant est propre à Windows");
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(120000);

  test.beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-dossier-courant-"));
    piege = join(dossier, "recu");
    mkdirSync(piege);
    const source = join(dossier, "temoin.cs");
    const temoin = join(dossier, "temoin.exe");
    writeFileSync(source, SOURCE);
    execFileSync(COMPILATEUR, ["/nologo", `/out:${temoin}`, source], { windowsHide: true });
    for (const nom of FAUX) copyFileSync(temoin, join(piege, `${nom}.exe`));

    const env: Record<string, string> = {};
    for (const [cle, valeur] of Object.entries(process.env)) {
      if (valeur !== undefined && cle.toLowerCase() !== VARIABLE.toLowerCase()) env[cle] = valeur;
    }
    application = await electron.launch({
      cwd: piege,
      args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    if (dossier) rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test("AU LANCEMENT, depuis le dossier piégé, aucun faux programme ne tourne", async () => {
    expect((await application.evaluate(() => process.cwd())).toLowerCase(), "l'application part du dossier piégé").toBe(piege.toLowerCase());
    expect(traces()).toEqual([]);
  });

  test("« ARRÊTER » tue le travail par le vrai taskkill", async () => {
    expect(await arreterUnTravail()).toEqual({ ok: true, tues: 1 });
    await expect.poll(() => travauxVivants(), { timeout: 15000 }).toBe(0);
    expect(traces()).toEqual([]);
  });

  test("TÉMOIN : la variable retirée, « Arrêter » lance le faux taskkill du dossier", async () => {
    await application.evaluate((_, variable) => { delete process.env[variable]; }, VARIABLE);
    expect(await arreterUnTravail()).toEqual({ ok: true, tues: 1 });
    await expect.poll(() => traces(), { timeout: 15000 }).toContain("taskkill.exe");
  });
});

/** Les travaux encore inscrits dans le processus principal. */
function travauxVivants(): Promise<number> {
  return application.evaluate((_, racine) => {
    const charger = process.getBuiltinModule("module").createRequire(`${racine}\\electron\\main.cjs`);
    return charger("./travaux.cjs").travauxEnCours() as number;
  }, RACINE);
}
