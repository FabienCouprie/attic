// tests-e2e/copie-du-stockage-dans-application.spec.ts — La base de Chromium perdue, Attic se relance sur la
// séance qu'on avait quittée, et le dit (D79-A).
//
// POURQUOI DANS L'APPLICATION : ce que Chromium fait d'une base abîmée, il le décide seul. MESURÉ LE
// 2026-12-20 (Electron 43) : le repère `CURRENT` à zéro, comme après une coupure de courant, il recrée une
// base vide sans un mot, et Attic se relançait sans projet, sans outils ni réglages. Les cas d'
// `electron/copie-du-stockage.test.ts` et de `src/ui/copie-du-stockage.test.ts` ne voient pas cela.
//
// Lancer `npm run build` d'abord : l'épreuve se saute sans `dist/`. Profil jetable, rien d'autre n'est écrit.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

const GRAPHE = JSON.stringify({
  nodes: [
    { id: "n1", position: { x: 80, y: 120 }, data: { ficheId: "oscillateur", parametres: {} } },
    { id: "n2", position: { x: 520, y: 120 }, data: { ficheId: "echo", parametres: {} } },
  ],
  edges: [], date: "2000-01-01T00:00:00.000Z",
});

let profil: string;
let app: ElectronApplication | null = null;
test.beforeEach(() => { profil = mkdtempSync(join(tmpdir(), "attic-copie-")); });
test.afterEach(async () => { await app?.close().catch(() => {}); app = null; rmSync(profil, { recursive: true, force: true }); });

async function lancer(): Promise<Page> {
  app = await electron.launch({ args: [RACINE, `--user-data-dir=${profil}`], env: { ...process.env, NODE_ENV: "test" } });
  const page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 30000 });
  await page.waitForTimeout(1500);
  return page;
}

/** Attic se quitte comme par son menu : chaque fenêtre répond, et la dernière copie part. */
async function quitter() {
  const partie = app!.waitForEvent("close", { timeout: 60000 });
  await app!.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 50); });
  await partie;
  app = null;
}

const seance = (p: Page) => p.evaluate(() => ({
  noeuds: [...document.querySelectorAll(".react-flow__node")].map((n) => n.getAttribute("data-id")).sort(),
  repertoire: localStorage.getItem("attic-repertoire"),
  boite: document.querySelector(".attic-boite")?.textContent ?? null,
}));

test("UNE BASE PERDUE REND LA SÉANCE QUITTÉE, et le dit une fois", async () => {
  test.skip(!existsSync(BUILD), "pas de build : lancer `npm run build` d'abord");
  test.setTimeout(180_000);

  let page = await lancer();
  expect((await seance(page)).boite, "un premier lancement n'a rien perdu").toBeNull();
  await page.evaluate((g) => { localStorage.setItem("attic-encours", g); localStorage.setItem("attic-repertoire", "D:\\Sons"); }, GRAPHE);
  await page.reload();
  await page.waitForSelector('.react-flow__node[data-id="n2"]');
  await quitter();

  const repere = join(profil, "Local Storage", "leveldb", "CURRENT");
  writeFileSync(repere, Buffer.alloc(statSync(repere).size));

  page = await lancer();
  const rendue = await seance(page);
  expect(rendue.noeuds).toEqual(["n1", "n2"]);
  expect(rendue.repertoire).toBe("D:\\Sons");
  expect(rendue.boite).toContain("revenu vide");
  await page.click(".attic-boite-ok");
  await quitter();

  page = await lancer();
  expect(await seance(page), "la base neuve tient la séance : plus rien à rendre, ni à dire")
    .toEqual({ noeuds: ["n1", "n2"], repertoire: "D:\\Sons", boite: null });
});
