// tests-e2e/liens-externes-dans-application.spec.ts — Le navigateur du système ne s'ouvre, sans
// question, que sur les hôtes que cite Attic (D12-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `window.open`, un lien `target=_blank` cliqué par script et `location.href` faisaient appeler
// `shell.openExternal` avec l'adresse entière, pour tout hôte et sans aucun geste : une page où
// tournerait du script pouvait faire sortir ce qu'elle lit dans l'adresse.
//
// ═══ CE QUE L'ÉPREUVE TIENT ═══
//
// Les trois voies vers un hôte non cité ouvrent la boîte d'Attic, qui montre l'hôte ; « Annuler »
// n'ouvre rien, « Ouvrir » ouvre. Une seule boîte à la fois. Un autre schéma ne demande ni n'ouvre
// rien. TÉMOINS : un lien vers un hôte cité, cliqué à la souris, et le lien d'aide s'ouvrent sans boîte.
//
// RIEN NE SORT DE LA MACHINE : hors ligne strict sur un profil jetable, `shell.openExternal` remplacé
// par un relevé, des hôtes en `.invalid`, et la boîte du système remplacée par un relevé qui répond
// « Annuler » (elle ne doit jamais paraître).
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { boitesDuSysteme, prochaineBoite, remplacerLaBoiteDuSysteme, repondre, texteDeLaBoite } from "./boite-du-principal";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const NON_CITE = "https://sonde-d12.invalid/chemin?d=CANARI-D12";
const CITE = "https://github.com/FabienCouprie/attic";

type Ouvertes = { __ouvertes?: string[] };

let dossier = "";
let application: ElectronApplication;
let page: Page;

async function ouvertes(): Promise<string[]> {
  return application.evaluate(() => [...((globalThis as unknown as Ouvertes).__ouvertes ?? [])]);
}

/** Les trois voies, chacune par script et sans geste. */
const VOIES: Record<string, (url: string) => void> = {
  "window.open": (url) => { window.open(url); },
  "un lien target=_blank cliqué par script": (url) => {
    const a = document.createElement("a");
    a.href = url; a.target = "_blank"; document.body.appendChild(a); a.click(); a.remove();
  },
  "location.href": (url) => { setTimeout(() => { location.href = url; }, 0); },
};

/** Pose un lien `target=_blank` par-dessus l'application et le clique à la souris. */
async function cliquerUnLien(url: string) {
  const centre = await page.evaluate((href) => {
    document.getElementById("lien-epreuve")?.remove();
    const a = document.createElement("a");
    a.id = "lien-epreuve"; a.href = href; a.target = "_blank"; a.textContent = "lien de l'épreuve";
    a.style.cssText = "position:fixed;left:40%;top:45%;width:260px;height:48px;z-index:2147483647;display:block;background:#ff0";
    document.body.appendChild(a);
    const r = a.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, url);
  await page.mouse.click(centre.x, centre.y);
  await page.evaluate(() => document.getElementById("lien-epreuve")?.remove());
}

/** Combien de boîtes d'Attic sont ouvertes. */
const boitesOuvertes = () => application.windows().filter((p) => p.url().includes("boite.html")).length;

test.describe.serial("le navigateur du système ne s'ouvre, sans question, que sur les hôtes que cite Attic", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test.beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-liens-externes-"));
    application = await electron.launch({
      args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    const remplace = await application.evaluate(({ shell }) => {
      const g = globalThis as unknown as Ouvertes;
      g.__ouvertes = [];
      shell.openExternal = async (url: string) => { g.__ouvertes!.push(url); };
      return shell.openExternal.toString().includes("__ouvertes");
    });
    expect(remplace, "shell.openExternal n'a pas pu être remplacé : l'épreuve ouvrirait le navigateur").toBe(true);
    await remplacerLaBoiteDuSysteme(application);
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("TÉMOINS : un lien vers un hôte cité, cliqué à la souris, et le lien d'aide s'ouvrent sans boîte", async () => {
    await cliquerUnLien(CITE);
    await expect.poll(ouvertes).toContain(CITE);
    const aide = await page.evaluate(() => (globalThis as unknown as { api: { ouvrirDoc: () => Promise<{ ok: boolean; url: string }> } }).api.ouvrirDoc());
    expect(aide.ok).toBe(true);
    expect(await ouvertes()).toContain(aide.url);
    expect(boitesOuvertes()).toBe(0);
  });

  for (const [nom, voie] of Object.entries(VOIES)) {
    test(`${nom.toUpperCase()} VERS UN HÔTE NON CITÉ ouvre la boîte, qui montre l'hôte ; « Annuler » n'ouvre rien`, async () => {
      const avant = (await ouvertes()).length;
      const attendue = prochaineBoite(application);
      await page.evaluate(voie, NON_CITE);
      const boite = await attendue;
      const texte = await texteDeLaBoite(boite);
      expect(texte).toContain("sonde-d12.invalid");
      await repondre(boite, "Annuler");
      await page.waitForTimeout(500);
      expect((await ouvertes()).length, "une adresse s'est ouverte sans le oui de la personne").toBe(avant);
      expect(page.url()).toContain("index.html");
    });
  }

  test("UNE SEULE BOÎTE À LA FOIS : une demande pendant qu'elle est ouverte est refusée sans boîte", async () => {
    const avant = (await ouvertes()).length;
    const attendue = prochaineBoite(application);
    await page.evaluate((url) => { window.open(url); }, NON_CITE);
    const boite = await attendue;
    await page.evaluate((url) => { window.open(`${url}&deux`); window.open(`${url}&trois`); }, NON_CITE);
    await page.waitForTimeout(1500);
    expect(boitesOuvertes()).toBe(1);
    await repondre(boite, "Annuler");
    await page.waitForTimeout(500);
    expect((await ouvertes()).length).toBe(avant);
  });

  test("« OUVRIR » OUVRE L'ADRESSE ENTIÈRE, et elle seule", async () => {
    const avant = (await ouvertes()).length;
    const attendue = prochaineBoite(application);
    await page.evaluate((url) => { window.open(url); }, NON_CITE);
    await repondre(await attendue, "Ouvrir");
    await expect.poll(async () => (await ouvertes()).slice(avant)).toEqual([NON_CITE]);
  });

  test("UN AUTRE SCHÉMA ne demande ni n'ouvre rien", async () => {
    const avant = (await ouvertes()).length;
    await page.evaluate(() => {
      for (const url of ["file:///C:/Windows/win.ini", "mailto:sonde@sonde-d12.invalid", "ms-settings:privacy"]) window.open(url);
    });
    await page.waitForTimeout(1500);
    expect(boitesOuvertes()).toBe(0);
    expect((await ouvertes()).length).toBe(avant);
  });

  test("LA BOÎTE DU SYSTÈME N'A JAMAIS PRIS LA PLACE DE CELLE D'ATTIC", async () => {
    expect(await boitesDuSysteme(application)).toBe(0);
  });
});
