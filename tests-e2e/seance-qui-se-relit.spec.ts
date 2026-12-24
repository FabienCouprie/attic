// tests-e2e/seance-qui-se-relit.spec.ts — Fermer Attic, ou ouvrir un autre projet, pendant que la séance se relit encore.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Seconde revue du 2026-12-24. Au lancement, le fichier courant est déjà celui de la séance, et le canevas est vide tant que
// ses sons ne sont pas relus. Fermer Attic à ce moment écrivait ce canevas vide dans le projet : il était perdu. Et un projet
// ouvert entre-temps était remplacé par la séance, enfin relue, que la sauvegarde automatique écrivait dans son fichier.
//
// Les règles s'éprouvent sans écran dans `src/ui/hooks/reprise-en-route.test.ts`. CE QUI NE SE VOIT QUE D'ICI, c'est ce que
// le projet porte sur le disque une fois l'application vraiment fermée.
//
// LA RELECTURE EST RETENUE PAR LE PRINCIPAL jusqu'à ce que l'épreuve la libère : aucune durée ne décide. Profil et dossier
// jetables. Lancer `npm run build` d'abord.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { suivreLaBoite } from "./boite-attic";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const BOUTON_IMPORTER = 'button[aria-label^="Importer un projet"], button[aria-label^="Import a project"]';

const noeud = (id: string, y: number, data: Record<string, unknown> = {}) =>
  ({ id, type: "atelier", position: { x: 0, y }, data: { ficheId: "entree-audio", parametres: {}, ...data } });
const projet = (...nodes: ReturnType<typeof noeud>[]) =>
  JSON.stringify({ version: 1, nodes, edges: [], metas: [], viewport: { x: 420, y: 160, zoom: 0.8 } });
const surLeDisque = (fichier: string) => (JSON.parse(readFileSync(fichier, "utf8")) as { nodes: { id: string }[] }).nodes.map((n) => n.id).sort();

type Retenues = { __retenue?: (() => void) | null };
let dossier: string, A: string, B: string, son: string;
let app: ElectronApplication, page: Page;
let messages: string[];

/** L'application, dont le dialogue d'ouverture sert les fichiers donnés, dans l'ordre. */
async function lancer(...aOuvrir: string[]) {
  app = await electron.launch({ args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`], env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" } });
  await app.evaluate(({ dialog }, fichiers) => {
    const suite = [...fichiers];
    (dialog as unknown as Record<string, unknown>).showOpenDialog = async () => ({ canceled: false, filePaths: [suite.shift()!] });
  }, aOuvrir);
  page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  messages = await suivreLaBoite(page);
}
const ouvrir = () => page.locator(BOUTON_IMPORTER).first().click();
const attendre = (id: string) => page.waitForSelector(`.react-flow__node[data-id="${id}"]`, { timeout: 30_000 });

/** Ouvre A, attend que la séance le garde, puis la recharge en retenant son fichier : le canevas est vide, A est le fichier courant. */
async function seanceEnRoute() {
  await ouvrir();
  await attendre("a2");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("attic-encours") ?? ""), { timeout: 15_000 }).toContain("a2");
  await app.evaluate((_e, cible) => {
    const g = globalThis as unknown as Retenues;
    const fsp = process.getBuiltinModule("fs").promises as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const vraie = fsp.readFile;
    let faite = false;
    fsp.readFile = async (...a) => {
      if (!faite && a[0] === cible) { faite = true; await new Promise<void>((r) => { g.__retenue = r; }); }
      return vraie(...a);
    };
  }, son);
  await page.reload();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  await expect.poll(() => app.evaluate(() => !!(globalThis as unknown as Retenues).__retenue),
    { timeout: 20_000, message: "la séance n'attend pas son fichier : l'épreuve ne prouverait rien" }).toBe(true);
  expect(await page.locator(".react-flow__node").count(), "le canevas est encore vide").toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("attic-current-file-path"))).toBe(A);
}
const liberer = () => app.evaluate(() => { (globalThis as unknown as Retenues).__retenue?.(); });

test.describe("pendant que la séance se relit", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(150_000);

  test.beforeEach(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-seance-lente-"));
    A = join(dossier, "seance.json");
    B = join(dossier, "autre.json");
    son = join(dossier, "son.wav");
    copyFileSync(join(RACINE, "tests-e2e", "son-de-reference.wav"), son);
    writeFileSync(A, projet(noeud("a1", 0, { audioChemin: son, audioNom: "son.wav" }), noeud("a2", 260)));
    writeFileSync(B, projet(noeud("b1", 0)));
  });
  test.afterEach(async () => {
    await app?.close().catch(() => {});
    rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  });

  test("FERMER ATTIC GARDE LE PROJET, et le lancement suivant le rouvre", async () => {
    await lancer(A);
    await seanceEnRoute();
    await app.close();
    expect(surLeDisque(A), "le projet a été écrasé par un canevas vide").toEqual(["a1", "a2"]);
    await lancer();
    await attendre("a1");
    await attendre("a2");
  });

  test("UN AUTRE PROJET OUVERT RESTE OUVERT, et la séance ne s'écrit pas dedans", async () => {
    await lancer(A, B);
    await seanceEnRoute();
    await ouvrir();
    await attendre("b1");
    await liberer();
    await page.waitForTimeout(2500);
    expect(await page.locator(".react-flow__node").evaluateAll((ns) => ns.map((n) => n.getAttribute("data-id")).sort()), "la séance s'est posée par-dessus")
      .toEqual(["b1"]);
    expect(messages, "elle n'avait rien à perdre : rien ne se demande").toEqual([]);
    await app.close();
    expect([surLeDisque(A), surLeDisque(B)]).toEqual([["a1", "a2"], ["b1"]]);
  });
});
