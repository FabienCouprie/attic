// tests-e2e/vider-le-journal-dans-application.spec.ts — « Vider », dans la fenêtre du journal de
// l'application construite (demande de Fabien du 2026-12-21).
//
// ═══ CE QUE CETTE ÉPREUVE TIENT ═══
//
//   — « Annuler » ne touche à rien ; « Vider » vide la liste, la pastille et les deux fichiers ;
//   — rouvrir le journal, puis relancer Attic, ne ramène aucune ancienne ligne, et la séance vidée puis
//     fermée n'est pas dite arrêtée d'un coup ;
//   — une erreur qui suit le vidage s'affiche et s'écrit ;
//   — tuée net juste après le vidage, Attic le dit au lancement suivant ;
//   — un fichier que le disque refuse se dit dans la boîte, et rien n'est effacé.
//
// SUR UN PROFIL JETABLE. `electron/vider-le-journal.test.ts` tient les mêmes règles dans le code.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { boitesDuSysteme, prochaineBoite, remplacerLaBoiteDuSysteme, repondre, texteDeLaBoite } from "./boite-du-principal";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/** `--lang=fr` : ce que le principal écrit avant que la page n'annonce sa langue suit celle du système. */
async function ouvrir(profil: string): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`, "--lang=fr"],
    env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
  });
  const page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  await remplacerLaBoiteDuSysteme(app);
  return { app, page };
}

const icone = (page: Page) => page.getByRole("button", { name: /Ouvrir le journal de l'application/ });

/** Ouvre le journal par son icône, au niveau « Infos » : la marque du vidage est une info. */
async function ouvrirLeJournal(app: ElectronApplication, page: Page): Promise<Page> {
  const [journal] = await Promise.all([app.waitForEvent("window", (p) => p.url().includes("journal.html")), icone(page).click()]);
  await journal.getByRole("button", { name: "Infos" }).click();
  return journal;
}

/** Une erreur non attrapée de la page, que le journal reçoit par la console. */
const faireTomber = (page: Page, message: string) => page.evaluate((m) => { setTimeout(() => { throw new Error(m); }, 0); }, message);

const lignes = (journal: Page) => journal.locator(".ligne .message").allInnerTexts();

async function vider(app: ElectronApplication, journal: Page, reponse: "Vider" | "Annuler"): Promise<void> {
  const [boite] = await Promise.all([prochaineBoite(app), journal.getByRole("button", { name: "Vider" }).click()]);
  expect(await texteDeLaBoite(boite)).toMatch(/^Vider le journal \?\n\nToutes ses lignes seront effacées/);
  await repondre(boite, reponse);
}

test.describe("vider le journal, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(240_000);

  let dossier = "";
  let profil = "";
  let app: ElectronApplication | null = null;
  const fichier = () => join(profil, "plantages.log");
  test.beforeEach(() => { dossier = mkdtempSync(join(tmpdir(), "attic-vider-journal-")); profil = join(dossier, "profil"); });
  test.afterEach(async () => {
    await app?.close().catch(() => {});
    await effacerProfil(profil);
    rmSync(dossier, { recursive: true, force: true });
  });

  test("LA LISTE, LA PASTILLE ET LES DEUX FICHIERS, et rien d'ancien ne revient", async () => {
    let page: Page;
    ({ app, page } = await ouvrir(profil));
    writeFileSync(`${fichier()}.1`, "ancienne génération\n");
    let journal = await ouvrirLeJournal(app, page);
    // ARRIVÉE JOURNAL RÉDUIT : elle monte à la pastille, et y reste quand on le restaure.
    const reduire = (oui: boolean) => app!.evaluate(({ BrowserWindow }, r) => {
      const w = BrowserWindow.getAllWindows().find((f) => f.webContents.getURL().includes("journal.html"))!;
      if (r) w.minimize(); else w.restore();
    }, oui);
    await reduire(true);
    await faireTomber(page, "panne d'avant");
    await expect(icone(page)).toHaveAccessibleName(/1 erreur\(s\) non vue\(s\)/);
    await reduire(false);
    await expect.poll(() => lignes(journal)).toContainEqual(expect.stringContaining("panne d'avant"));

    await vider(app, journal, "Annuler");
    expect(await lignes(journal), "« Annuler » a effacé").toContainEqual(expect.stringContaining("panne d'avant"));
    expect(readFileSync(fichier(), "utf8")).toContain("panne d'avant");

    await vider(app, journal, "Vider");
    await expect(journal.locator(".ligne")).toHaveCount(0);
    await expect(journal.locator("#compte")).toHaveText("0 sur 0");
    await expect(icone(page)).not.toHaveAccessibleName(/non vue/);
    expect(existsSync(`${fichier()}.1`), "la génération gardée est restée").toBe(false);
    expect(readFileSync(fichier(), "utf8")).not.toContain("panne d'avant");

    await faireTomber(page, "panne d'après");
    await expect.poll(() => lignes(journal)).toEqual([expect.stringContaining("panne d'après")]);
    expect(readFileSync(fichier(), "utf8")).toContain("panne d'après");

    await journal.close();
    journal = await ouvrirLeJournal(app, page);
    await expect.poll(() => lignes(journal)).toEqual([expect.stringContaining("panne d'après")]);
    await app.close();

    ({ app, page } = await ouvrir(profil));
    journal = await ouvrirLeJournal(app, page);
    await expect.poll(() => lignes(journal)).toContainEqual("Journal vidé.");
    const relues = (await lignes(journal)).join("\n");
    expect(relues).toContain("panne d'après");
    expect(relues).toContain("Attic se ferme.");
    expect(relues, "une ancienne ligne est revenue").not.toContain("panne d'avant");
    expect(relues, "une séance fermée est dite interrompue").not.toContain("sans se fermer");
    expect(await boitesDuSysteme(app), "la boîte du système a remplacé celle d'Attic").toBe(0);
  });

  test("TUÉE NET APRÈS LE VIDAGE, elle le dit au lancement suivant", async () => {
    let page: Page;
    ({ app, page } = await ouvrir(profil));
    let journal = await ouvrirLeJournal(app, page);
    await vider(app, journal, "Vider");
    await expect(journal.locator(".ligne")).toHaveCount(0);
    // LE PID D'ATTIC, et non celui de `app.process()`, qui est un lanceur.
    const pid = await app.evaluate(() => process.pid);
    const fermee = app.waitForEvent("close");
    process.kill(pid, "SIGKILL");
    await fermee;

    ({ app, page } = await ouvrir(profil));
    journal = await ouvrirLeJournal(app, page);
    await expect.poll(() => lignes(journal)).toContainEqual(expect.stringMatching(/^La séance précédente s'est arrêtée sans se fermer/));
  });

  test("UN FICHIER QUE LE DISQUE REFUSE se dit, et rien n'est effacé", async () => {
    let page: Page;
    ({ app, page } = await ouvrir(profil));
    const journal = await ouvrirLeJournal(app, page);
    await faireTomber(page, "panne gardée");
    await expect.poll(() => lignes(journal)).toContainEqual(expect.stringContaining("panne gardée"));
    // UN DOSSIER À LA PLACE DE LA GÉNÉRATION GARDÉE : le système refuse de l'effacer comme un fichier.
    mkdirSync(`${fichier()}.1`);
    // LA SECONDE BOÎTE S'ATTEND AVANT LE GESTE qui l'amène : la première est déjà ouverte, et ne compte pas.
    const [question] = await Promise.all([prochaineBoite(app), journal.getByRole("button", { name: "Vider" }).click()]);
    const refus = prochaineBoite(app);
    await repondre(question, "Vider");
    const boite = await refus;
    expect(await texteDeLaBoite(boite)).toMatch(/^Le journal n'a pas été vidé : plantages\.log\.1 n'a pas pu être effacé \(E[A-Z]+\)/);
    await repondre(boite, "OK");
    const restees = (await lignes(journal)).join("\n");
    expect(restees).toContain("panne gardée");
    expect(restees).toContain("Le journal n'a pas été vidé");
    expect(readFileSync(fichier(), "utf8")).toContain("panne gardée");

    rmdirSync(`${fichier()}.1`);
    await vider(app, journal, "Vider");
    await expect(journal.locator(".ligne")).toHaveCount(0);
  });
});
