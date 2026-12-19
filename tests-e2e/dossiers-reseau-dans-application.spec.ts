// tests-e2e/dossiers-reseau-dans-application.spec.ts — Un projet ne fait joindre aucun serveur (sécurité, D18-A).
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Un projet nomme ses fichiers par leur chemin, et l'application les relit à l'ouverture. Sous Windows, un
// chemin réseau s'ouvre comme un autre, et c'est le système qui joint le serveur. La règle
// (`electron/partages.cjs`) : seulement un dossier que la personne a choisi sur cette machine. Les cas
// vitest passent le chemin à chaque canal ; ICI, on tient la chaîne entière : un projet ouvert par la boîte,
// ses vues, un lancement, la séance reprise, et l'avis.
//
// LA PREUVE EST UN COMPTE DE CONNEXIONS, sur des tubes nommés que l'épreuve tient : `\\localhost\pipe\…` est
// un vrai chemin réseau, et RIEN NE SORT DE LA MACHINE. LE TÉMOIN est le même fichier, une fois son dossier
// choisi dans une boîte : le tube le voit. Sans lui, un chemin mal écrit passerait l'épreuve.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const MARQUE = `attic-reseau-${process.pid}`;

/** Un tube par fichier du projet : son nom, et combien de fois on s'y est connecté. */
const connexions: Record<string, number> = {};
const tubes: Server[] = [];
const reseau = (nom: string) => `\\\\localhost\\pipe\\${MARQUE}-${nom}`;

let dossier = "";
let application: ElectronApplication;
let page: Page;

async function tenirUnTube(nom: string): Promise<void> {
  connexions[nom] = 0;
  const tube = createServer((c) => { connexions[nom] += 1; c.on("error", () => {}); c.end(); });
  await new Promise<void>((ok, ko) => { tube.once("error", ko); tube.listen(`\\\\.\\pipe\\${MARQUE}-${nom}`, ok); });
  tubes.push(tube);
}

const avis = () => page.locator(".attic-avis-rejet-message");

test.describe.serial("un projet ne fait joindre aucun serveur réseau (D18-A)", () => {
  test.skip(process.platform !== "win32", "un chemin réseau ne s'ouvre comme un fichier que sous Windows");
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    for (const nom of ["son.wav", "image.png", "film.mp4", "kit.sfz"]) await tenirUnTube(nom);
    dossier = mkdtempSync(join(tmpdir(), "attic-dossiers-reseau-"));
    mkdirSync(join(dossier, "profil"), { recursive: true });
    const noeud = (id: string, ficheId: string, parametres: Record<string, unknown>, y: number, saisies = {}) =>
      ({ id, type: "atelier", position: { x: 100, y }, data: { ficheId, parametres, ...saisies } });
    writeFileSync(join(dossier, "projet-recu.json"), JSON.stringify({
      nodes: [
        noeud("son", "entree-audio", { Chemin: reseau("son.wav") }, 100),
        noeud("image", "entree-image", { Chemin: reseau("image.png") }, 400),
        noeud("film", "extrait-video", { Chemin: reseau("film.mp4") }, 700),
        noeud("kit", "banque-sfz", { Source: "Fichier SFZ" }, 1100, { sfzChemin: reseau("kit.sfz"), sfzNom: "kit.sfz" }),
      ],
      edges: [],
    }));
    application = await electron.launch({
      args: [RACINE, "--lang=fr", `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.evaluate(() => localStorage.setItem("attic-lang", "fr"));
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    for (const t of tubes) t.close();
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("L'OUVRIR NE JOINT RIEN, ET L'AVIS NOMME LE DOSSIER", async () => {
    await application.evaluate(({ dialog }, p) => {
      (dialog as unknown as Record<string, unknown>).showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    }, join(dossier, "projet-recu.json"));
    await page.locator('button[aria-label^="Importer un projet"]').click();
    await expect(page).toHaveTitle("[Attic] projet-recu.json", { timeout: 30_000 });
    await expect(page.locator(".react-flow__node")).toHaveCount(4, { timeout: 30_000 });
    await expect(avis().filter({ hasText: "\\\\localhost\\pipe\\" }), "un seul avis pour les quatre fichiers du dossier").toHaveCount(1);
    // LES VUES LISENT APRÈS LA POSE : la mesure d'avant voyait la vue du film s'y connecter à ce moment.
    await page.waitForTimeout(3000);
    expect(connexions).toEqual({ "son.wav": 0, "image.png": 0, "film.mp4": 0, "kit.sfz": 0 });
  });

  test("NI LE LANCER, NI L'ADRESSE D'UN FILM, NI REPRENDRE LA SÉANCE", async () => {
    const ok = page.locator(".attic-boite button", { hasText: "OK" });
    if (await ok.count()) await ok.first().click();
    while (await avis().count()) await page.locator(".attic-avis-rejet-fermer").first().click();
    await page.locator(".attic-btn-lancer").click();
    // L'AVIS FERMÉ REVIENT : le lancement a bien demandé les fichiers, et le message du nœud nomme le sien.
    await expect(avis().filter({ hasText: "\\\\localhost\\pipe\\" })).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator('.react-flow__node[data-id="kit"] .attic-node-message')).toContainText("kit.sfz", { timeout: 60_000 });
    const etat = await page.evaluate(async (c) => {
      const v = document.createElement("video");
      const fini = new Promise((r) => { v.onerror = () => r("refusé"); v.onloadedmetadata = () => r("lu"); });
      v.src = `attic-fichier://f/${encodeURI(c.replace(/\\/g, "/"))}`;
      return fini;
    }, reseau("film.mp4"));
    expect(etat).toBe("refusé");
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
    await expect(page.locator(".react-flow__node")).toHaveCount(4, { timeout: 30_000 });
    await expect(avis().first(), "la séance reprise dit encore ce qu'elle n'a pas joint").toContainText("localhost");
    await page.waitForTimeout(3000);
    expect(connexions).toEqual({ "son.wav": 0, "image.png": 0, "film.mp4": 0, "kit.sfz": 0 });
  });

  test("TÉMOIN : le dossier choisi dans une boîte se lit, et le choix est gardé pour la fois suivante", async () => {
    await application.evaluate(({ dialog }, p) => {
      (dialog as unknown as Record<string, unknown>).showOpenDialog = async () => ({ canceled: false, filePaths: [p] });
    }, reseau("son.wav"));
    await page.evaluate(async (c) => {
      await window.api!.choisirFichier({});
      await window.api!.lireBinaire(c);
    }, reseau("image.png"));
    await expect.poll(() => connexions["image.png"], { message: "le tube ne voit rien : les cas d'avant ne prouveraient rien" })
      .toBeGreaterThan(0);
    expect(JSON.parse(readFileSync(join(dossier, "profil", "partages-choisis.json"), "utf8"))).toEqual(["//localhost/pipe"]);
  });
});
