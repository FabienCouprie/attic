// tests-e2e/projet-mal-forme-dans-application.spec.ts — Un fichier étranger ou une séance abîmée ne coûtent
// plus le fichier qui les portait.
//
// POURQUOI DANS L'APPLICATION : la perte tenait au fichier courant, que seul Electron connaît. MESURÉ LE
// 2026-12-20 (Electron 43) : un `package.json` importé par erreur devenait le fichier courant, et la
// sauvegarde automatique le réécrivait 24 s après le premier geste ; un câble sans port dans la séance
// reprise ouvrait un canevas vide sous le titre du projet, et un nœud posé y remplaçait les huit du fichier.
//
// CES CAS LISENT LE TITRE DE LA FENÊTRE, qui nomme le fichier courant : sans lui, la sauvegarde automatique
// n'écrit rien. Ils n'attendent donc pas ses trente secondes.
//
// Lancer `npm run build` d'abord : l'épreuve se saute sans `dist/`. Profil jetable, rien d'autre n'est écrit.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const EXEMPLE = join(RACINE, "exemples", "un-choral-harmonise.json");

let dossier: string;
let app: ElectronApplication | null = null;
test.beforeEach(() => {
  test.skip(!existsSync(BUILD), "pas de build : lancer `npm run build` d'abord");
  dossier = mkdtempSync(join(tmpdir(), "attic-projet-mal-forme-"));
});
test.afterEach(async () => { await app?.close().catch(() => {}); app = null; if (dossier) await effacerProfil(dossier); });

async function lancer(): Promise<Page> {
  app = await electron.launch({
    args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`, "--lang=fr"], cwd: RACINE,
    env: { ...process.env, NODE_ENV: "test", ATTIC_RACINES: dossier },
  });
  const page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 30000 });
  await page.waitForTimeout(1500);
  return page;
}

/** Recharge la page sur cette séance, rattachée à ce fichier. */
async function reprendre(page: Page, encours: string, fichier: string) {
  await page.evaluate(([e, f]) => {
    for (const s of [localStorage, sessionStorage]) { s.setItem("attic-encours", e); s.setItem("attic-current-file-path", f); }
    Storage.prototype.setItem = () => {}; // le journal de la page qui part ne réécrit pas cette séance
    location.reload();
  }, [encours, fichier]);
}

const texteDeLaBoite = (page: Page) => page.locator(".attic-boite").innerText({ timeout: 20000 });
const noeuds = (page: Page) => page.locator(".react-flow__node").count();

test("UN JSON QUI N'EST PAS D'ATTIC EST REFUSÉ, et ne devient pas le fichier courant", async () => {
  test.setTimeout(90_000);
  const fichier = join(dossier, "package.json"), contenu = JSON.stringify({ name: "autre", version: "1.0.0" });
  writeFileSync(fichier, contenu);
  const page = await lancer();
  page.on("filechooser", (c) => void c.setFiles(fichier));
  await page.keyboard.press("Control+o");
  expect(await texteDeLaBoite(page)).toContain("n'est pas un projet d'Attic");
  expect(await page.title()).toBe("Attic");
  expect(readFileSync(fichier, "utf8")).toBe(contenu);
});

test("UN CÂBLE SANS PORT N'EMPORTE PAS LA SÉANCE : les huit nœuds reviennent, et il est nommé", async () => {
  test.setTimeout(90_000);
  const fichier = join(dossier, "choral.json");
  copyFileSync(EXEMPLE, fichier);
  const projet = JSON.parse(readFileSync(fichier, "utf8"));
  projet.edges[0].sourceHandle = null;
  const page = await lancer();
  await reprendre(page, JSON.stringify(projet), fichier);
  expect(await texteDeLaBoite(page)).toContain(projet.edges[0].id);
  expect(await noeuds(page)).toBe(projet.nodes.length);
  expect(await page.title()).toBe("[Attic] choral.json");
});

test("UNE SÉANCE ILLISIBLE N'EST PLUS RATTACHÉE À SON PROJET, qui reste tel quel", async () => {
  test.setTimeout(90_000);
  const fichier = join(dossier, "choral.json");
  copyFileSync(EXEMPLE, fichier);
  const contenu = readFileSync(fichier, "utf8");
  const page = await lancer();
  await reprendre(page, contenu.slice(0, contenu.length / 2), fichier);
  const question = await texteDeLaBoite(page);
  expect(question).toContain("n'a pas pu être reprise");
  expect(question).toContain("choral.json");
  expect(await page.title()).toBe("Attic");
  await page.click(".attic-boite-annuler");
  expect(await noeuds(page)).toBe(0);
  expect(readFileSync(fichier, "utf8")).toBe(contenu);
});
