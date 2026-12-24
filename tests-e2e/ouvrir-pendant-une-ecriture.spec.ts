// tests-e2e/ouvrir-pendant-une-ecriture.spec.ts — Ouvrir un autre projet pendant que l'ancien s'enregistre, ou
// pendant que le nouveau se lit encore.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Revue du 2026-12-24. Écrire un projet se demande au principal, et la réponse se fait attendre sur un disque
// lent ou un dossier réseau. Deux pertes en venaient :
//   · un Ctrl+S fini après l'ouverture d'un autre projet reposait l'ancien fichier comme fichier courant, et
//     l'enregistrement suivant y écrivait le projet ouvert ;
//   · un projet ouvert depuis l'intérieur d'un outil, et long à relire ses fichiers, laissait la sauvegarde
//     automatique écrire cet intérieur dans le projet quitté, à la place de son atelier.
//
// Les règles s'éprouvent sans écran dans `src/ui/hooks/usePersistance-ecriture-tardive.test.ts`. CE QUI NE SE
// VOIT QUE D'ICI, c'est ce que les deux fichiers portent sur le disque à la fin, dans l'application construite.
//
// LE DISQUE EST RALENTI PAR LE PRINCIPAL, qui retient l'opération voulue jusqu'à ce que l'épreuve la libère :
// aucune durée ne décide. Profil et dossier jetables. Lancer `npm run build` d'abord.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { suivreLaBoite } from "./boite-attic";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const BOUTON_IMPORTER = 'button[aria-label^="Importer un projet"], button[aria-label^="Import a project"]';

const noeud = (id: string, y: number, ficheId = "entree-audio", data: Record<string, unknown> = {}) =>
  ({ id, type: "atelier", position: { x: 0, y }, data: { ficheId, parametres: {}, ...data } });
const projet = (nodes: ReturnType<typeof noeud>[], metas: unknown[] = []) =>
  JSON.stringify({ version: 1, nodes, edges: [], metas, viewport: { x: 420, y: 160, zoom: 0.8 } });
const surLeDisque = (fichier: string) => (JSON.parse(readFileSync(fichier, "utf8")) as { nodes: { id: string }[] }).nodes.map((n) => n.id).sort();

type Retenues = { __retenue?: (() => void) | null };
/** Retient la première opération `quoi` du principal sur ce fichier, jusqu'à `liberer`. */
const retenir = (app: ElectronApplication, quoi: "rename" | "readFile", fichier: string) => app.evaluate((_e, [nom, cible]) => {
  const g = globalThis as unknown as Retenues;
  const fsp = process.getBuiltinModule("fs").promises as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  const vraie = fsp[nom];
  let faite = false;
  g.__retenue = null;
  fsp[nom] = async (...a) => {
    if (!faite && a.some((x) => x === cible)) { faite = true; await new Promise<void>((r) => { g.__retenue = r; }); }
    return vraie(...a);
  };
}, [quoi, fichier] as const);
const estRetenue = (app: ElectronApplication) => app.evaluate(() => !!(globalThis as unknown as Retenues).__retenue);
const liberer = (app: ElectronApplication) => app.evaluate(() => { (globalThis as unknown as Retenues).__retenue?.(); });

let dossier: string;
let A: string;
let B: string;
let app: ElectronApplication;
let page: Page;
let messages: string[];

/** L'application, dont le dialogue d'ouverture sert A, puis B. */
async function lancer() {
  app = await electron.launch({ args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`], env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" } });
  await app.evaluate(({ dialog }, fichiers) => {
    const aOuvrir = [...fichiers];
    const d = dialog as unknown as Record<string, unknown>;
    d.showOpenDialog = async () => ({ canceled: false, filePaths: [aOuvrir.shift()!] });
    d.showSaveDialog = async () => ({ canceled: true });
  }, [A, B]);
  page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  messages = await suivreLaBoite(page);
}
const ouvrir = () => page.locator(BOUTON_IMPORTER).first().click();
const attendre = (id: string) => page.waitForSelector(`.react-flow__node[data-id="${id}"]`, { timeout: 30_000 });
const fichierCourant = () => page.evaluate(() => sessionStorage.getItem("attic-current-file-path"));
async function supprimer(id: string) {
  await page.locator(`.react-flow__node[data-id="${id}"] .attic-node-nom`).click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await page.keyboard.press("Delete");
  await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toHaveCount(0);
}

test.describe("ouvrir un projet pendant une écriture ou une lecture lente", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120_000);

  test.beforeEach(() => {
    dossier = mkdtempSync(join(tmpdir(), "attic-ecriture-lente-"));
    A = join(dossier, "ancien.json");
    B = join(dossier, "ouvert.json");
  });
  test.afterEach(async () => {
    await app?.close().catch(() => {});
    rmSync(dossier, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  });

  test("UN CTRL+S FINI APRÈS L'OUVERTURE NE RATTACHE PAS LE PROJET OUVERT À L'ANCIEN FICHIER", async () => {
    writeFileSync(A, projet([noeud("a1", 0), noeud("a2", 260)]));
    writeFileSync(B, projet([noeud("b1", 0), noeud("b2", 260)]));
    await lancer();
    // LA SAUVEGARDE AUTOMATIQUE EST COUPÉE : ouvrir un autre projet demande alors au lieu d'écrire, et n'attend pas
    // le Ctrl+S encore en route.
    await page.evaluate(() => localStorage.setItem("attic-sauvegarde-auto", "0"));
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
    await ouvrir();
    await attendre("a2");
    await supprimer("a2");

    await retenir(app, "rename", A);
    await page.keyboard.press("Control+s");
    await expect.poll(() => estRetenue(app), { message: "l'enregistrement n'est pas parti : l'épreuve ne prouverait rien" }).toBe(true);
    await ouvrir();
    await attendre("b1");
    expect(messages.join("\n")).toContain("ouvrir quand même");
    await liberer(app);
    await expect.poll(() => surLeDisque(A)).toEqual(["a1"]);
    await page.waitForTimeout(500);
    expect(await fichierCourant(), "l'ancien fichier est redevenu le fichier courant").toBe(B);

    await supprimer("b2");
    await page.keyboard.press("Control+s");
    await expect.poll(() => surLeDisque(B), { message: "le projet ouvert ne s'est pas enregistré dans son fichier" }).toEqual(["b1"]);
    expect(surLeDisque(A), "le projet ouvert a écrasé l'ancien").toEqual(["a1"]);
  });

  test("UN PROJET OUVERT DEPUIS UN OUTIL, LONG À SE RELIRE, LAISSE SON ATELIER AU PROJET QUITTÉ", async () => {
    const son = join(dossier, "son.wav");
    copyFileSync(join(RACINE, "tests-e2e", "son-de-reference.wav"), son);
    const outil = { id: "meta-outil", nom: "Outil d'essai", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: [noeud("dedans", 0)], sousAretes: [] };
    writeFileSync(A, projet([noeud("a1", 0), noeud("o", 260, "meta-outil")], [outil]));
    writeFileSync(B, projet([noeud("b1", 0, "entree-audio", { audioChemin: son, audioNom: "son.wav" })]));
    await lancer();
    await ouvrir();
    await attendre("o");
    await page.locator('.react-flow__node[data-id="o"] .attic-node-nom').dblclick();
    await attendre("dedans");

    await retenir(app, "readFile", son);
    await ouvrir();
    await expect.poll(() => estRetenue(app), { message: "l'ouverture n'attend pas : l'épreuve ne prouverait rien" }).toBe(true);
    // CE QUE LE BATTEMENT APPELLE, demandé par le principal comme à la fermeture : trente secondes de moins à attendre.
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.send("fermeture:sauvegarder"); });
    await page.waitForTimeout(1500);
    expect(surLeDisque(A), "l'intérieur de l'outil a remplacé l'atelier").toEqual(["a1", "o"]);
    await liberer(app);
    await attendre("b1");
    expect(await fichierCourant()).toBe(B);
    expect(surLeDisque(A)).toEqual(["a1", "o"]);
  });
});
