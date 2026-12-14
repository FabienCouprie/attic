// tests-e2e/sorties-de-la-page-dans-application.spec.ts — Ce que la page, ses cadres et ses workers
// joignent hors de la machine, et comment (D13-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// Depuis la page comme depuis le cadre des nœuds installés, `connect-src` laissait partir un POST vers
// l'API de Hugging Face, un PUT dans tout seau de `storage.googleapis.com`, un POST vers Kaggle. Un
// worker servi par fichier, qui ne reçoit aucune politique, joignait n'importe quel hôte. Et
// `telecharger:url` partait de tout seau.
//
// ═══ CE QUE L'ÉPREUVE TIENT ═══
//
// Les hôtes retirés lèvent une violation dans la page et dans le cadre. Un POST vers un hôte admis
// est coupé par la règle des méthodes. Le worker de Vosk, vers un hôte hors de la liste, est coupé par
// le filtre de la session. `telecharger:url` refuse un seau quelconque. TÉMOINS : Hugging Face et les
// langues de Tesseract ne lèvent aucune violation, et le seau de Magenta passe le départ.
//
// RIEN NE SORT DE LA MACHINE : hors ligne strict, profil jetable. Le journal du principal dit QUELLE
// règle a coupé : « sortie refusée » pour celle-ci, « hors ligne strict » pour le hors-ligne, qui ne
// voit que ce que la liste admet.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

const RETIRES = [
  "https://storage.googleapis.com/sonde-d13-seau/x?d=CANARI", "https://tfhub.dev/sonde?d=CANARI",
  "https://www.kaggle.com/api/v1/sonde?d=CANARI", "https://sonde-d13.googleusercontent.com/?d=CANARI",
  "https://cdn.jsdelivr.net/npm/sonde-d13/x?d=CANARI",
];
const ADMIS = ["https://huggingface.co/sonde-d13/resolve/main/x", "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz"];

let dossier = "";
let application: ElectronApplication;
let page: Page;
const lignes: string[] = [];

const journal = () => lignes.join("").split(/\r?\n/);
const vu = (motif: string) => journal().some((l) => l.includes(motif));

/** Les violations de `connect-src` levées par ces adresses, dans la page. */
const violationsDansLaPage = (adresses: string[], methode = "GET") => page.evaluate(async ({ adresses, methode }) => {
  const v: string[] = [];
  const noter = (e: SecurityPolicyViolationEvent) => v.push(e.blockedURI);
  document.addEventListener("securitypolicyviolation", noter);
  const options: RequestInit = methode === "GET" ? {} : { method: methode, body: "CANARI" };
  for (const a of adresses) { try { await fetch(a, options); } catch { /* coupée */ } }
  await new Promise((r) => setTimeout(r, 500));
  document.removeEventListener("securitypolicyviolation", noter);
  return v;
}, { adresses, methode });

/** Les mêmes, dans le cadre d'un nœud installé. */
const violationsDansLeCadre = (adresses: string[], methode = "GET") => page.evaluate(async ({ adresses, methode }) => {
  const bac = (globalThis as unknown as { __attic_bac__: {
    executer: (c: string, code: string, ctx: Record<string, unknown>, p: (m: string) => void) => Promise<Record<string, unknown>>;
    oublier: (c: string) => void;
  } }).__attic_bac__;
  const code = "module.exports = async () => { const v = [];"
    + " document.addEventListener('securitypolicyviolation', (e) => v.push(e.blockedURI));"
    + ` for (const a of ${JSON.stringify(adresses)}) { try { await fetch(a, { method: ${JSON.stringify(methode)}, body: ${methode === "GET" ? "undefined" : "'CANARI'"} }); } catch (e) {} }`
    + " await new Promise((r) => setTimeout(r, 500)); return { valeurs: [], violations: v }; };";
  const r = await bac.executer("sorties-d13", code, {
    noeud: { id: "n", data: {} }, repertoireTravail: "", parametres: {}, entrees: [], sortiesBranchees: [], reglagesDeProjet: {},
  }, () => {});
  bac.oublier("sorties-d13");
  return r.violations as string[];
}, { adresses, methode });

const origines = (v: string[]) => v.map((a) => new URL(a).origin);

test.describe.serial("la page, ses cadres et ses workers ne joignent que la liste des sorties, en GET", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test.beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-sorties-"));
    application = await electron.launch({
      args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    application.process().stdout?.on("data", (d) => lignes.push(String(d)));
    application.process().stderr?.on("data", (d) => lignes.push(String(d)));
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("TÉMOINS : Hugging Face et les langues de Tesseract ne lèvent rien, et seul le hors-ligne les coupe", async () => {
    expect(await violationsDansLaPage(ADMIS)).toEqual([]);
    expect(await violationsDansLeCadre(ADMIS)).toEqual([]);
    await expect.poll(() => vu("hors ligne strict : requête vers https://huggingface.co coupée")).toBe(true);
    await expect.poll(() => vu("hors ligne strict : requête vers https://cdn.jsdelivr.net coupée")).toBe(true);
  });

  test("LES HÔTES RETIRÉS LÈVENT UNE VIOLATION, dans la page et dans le cadre des nœuds", async () => {
    const attendues = origines(RETIRES).sort();
    expect(origines(await violationsDansLaPage(RETIRES)).sort()).toEqual(attendues);
    expect(origines(await violationsDansLeCadre(RETIRES)).sort()).toEqual(attendues);
  });

  test("UN POST VERS UN HÔTE ADMIS EST COUPÉ PAR LA RÈGLE DES MÉTHODES, dans la page et dans le cadre", async () => {
    expect(await violationsDansLaPage(["https://huggingface.co/api/repos/create"], "POST")).toEqual([]);
    await expect.poll(() => vu("sortie refusée vers https://huggingface.co : méthode POST")).toBe(true);
    expect(await violationsDansLeCadre(["https://cdn-lfs.huggingface.co/sonde-d13"], "PUT")).toEqual([]);
    await expect.poll(() => vu("sortie refusée vers https://cdn-lfs.huggingface.co : méthode PUT")).toBe(true);
    expect(vu("hors ligne strict : requête vers https://cdn-lfs.huggingface.co"), "le hors-ligne a coupé avant la règle").toBe(false);
  });

  test("UN WORKER SERVI PAR FICHIER, QUE LA POLITIQUE N'ATTEINT PAS, EST COUPÉ PAR LE FILTRE DE LA SESSION", async () => {
    const vosk = await page.evaluate(() => new Promise<string>((resoudre) => {
      const w = new Worker(new URL("vosk-worker.js", document.baseURI));
      w.onerror = (e) => resoudre(`ERREUR ${String((e as ErrorEvent).message)}`);
      w.onmessage = (e) => resoudre(`MESSAGE ${JSON.stringify(e.data)}`);
      w.postMessage({ action: "load", modelUrl: "https://sonde-d13-worker.invalid/m.tar.gz?d=CANARI" });
      setTimeout(() => resoudre("SILENCE"), 20000);
    }));
    expect(vosk, "le worker de Vosk n'a pas tenté son téléchargement : le cas ne prouverait rien").toMatch(/error/i);
    await expect.poll(() => vu("sortie refusée vers https://sonde-d13-worker.invalid : adresse hors de la liste")).toBe(true);
    expect(vu("hors ligne strict : requête vers https://sonde-d13-worker.invalid"), "seul le hors-ligne a coupé le worker").toBe(false);
    expect(journal().join("\n")).not.toContain("CANARI");
  });

  test("TELECHARGER:URL NE PART PAS D'UN SEAU QUELCONQUE ; le seau de Magenta passe le départ", async () => {
    const r = await page.evaluate(async () => {
      const api = (globalThis as unknown as { api: { telechargerUrl: (u: string) => Promise<{ erreur?: string }> } }).api;
      return {
        seau: (await api.telechargerUrl("https://storage.googleapis.com/sonde-d13-seau/x?d=CANARI")).erreur ?? "",
        magenta: (await api.telechargerUrl("https://storage.googleapis.com/magentadata/js/checkpoints/ddsp/violin/model.json")).erreur ?? "",
      };
    });
    expect(r.seau).toMatch(/^adresse refusee : storage\.googleapis\.com/);
    expect(r.magenta, "le seau de Magenta n'a pas passé le départ").toMatch(/^Hors ligne strict/);
  });
});
