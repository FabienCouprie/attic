// tests-e2e/dossier-modeles-dans-electron.spec.ts — Le dossier des modèles, choisi par `config.json`,
// dans l'application elle-même.
//
// ═══ CE QUE CETTE ÉPREUVE TIENT, ET QU'AUCUN CAS UNITAIRE NE PEUT TENIR ═══
//
// Pièce C3 du plan du fichier de configuration (2026-11-19). `electron/configuration.test.ts` tient
// le défaut et la lecture, `electron/dossier-ressources.test.ts` la migration ; reste le fil entre les
// deux, dans `main.cjs`, que seul Electron fait courir. Ce que le gestionnaire de modèles reçoit
// (`modeles:etat`, son champ `dossier`) est le dossier que les nœuds lisent :
//   — sans fichier, c'est celui du profil, comme avant ;
//   — écrit, et absent, l'ancien y est renommé avec ce qu'il porte ;
//   — écrit, et déjà là, il sert, et l'ancien reste où il était.
//
// UN PROFIL JETABLE PAR LANCEMENT, et un dossier de modèles jetable sur le même disque, sauf pour le cas qui
// passe d'un disque à l'autre : le système y refuse le renommage, et « Déplacer » copie.
//
// ET LE BOUTON « DÉPLACER » (2026-12-21), cliqué dans le panneau : les cas de
// `electron/dossier-des-modeles.test.ts` tiennent ce qui se déplace, ceux-ci le fil du panneau au disque.
import { test, expect, _electron as electron, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, parse } from "node:path";
import { fileURLToPath } from "node:url";
import { effacerProfil, profilAvec } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const TEMOIN = join("oonx", "temoin-c3.txt");

/** Lance l'application sur ce profil, et rend ce que `voir` y relève. */
async function dansAttic<T>(profil: string, voir: (page: Page) => Promise<T>): Promise<T> {
  const app = await electron.launch({ args: [RACINE, `--user-data-dir=${profil}`], cwd: RACINE, env: { ...process.env, NODE_ENV: "test" } });
  try {
    const page = await app.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60_000 });
    return await voir(page);
  } finally {
    await app.close().catch(() => {});
  }
}

type Etat = { dossier: string; ancien: { dossier: string; vers: string; octets: number; sert: boolean } | null };
/** Ce que le gestionnaire de modèles reçoit. */
const etatDe = (page: Page) =>
  page.evaluate(() => (window as unknown as { api: { modelesEtat: () => Promise<Etat> } }).api.modelesEtat());

const dossierServi = (profil: string) => dansAttic(profil, async (page) => (await etatDe(page)).dossier);

/** Ouvre le panneau, clique « Déplacer », et attend que l'ancien dossier n'ait plus rien. */
async function cliquerDeplacer(page: Page): Promise<string> {
  await page.locator(".attic-barre-outils button.attic-btn-icon", { hasText: "→" }).click();
  const avis = page.locator(".attic-modeles-panneau .attic-modeles-ancien");
  const texte = await avis.innerText();
  await avis.locator("button").click();
  await expect.poll(async () => (await etatDe(page)).ancien, { timeout: 60_000 }).toBeNull();
  return texte;
}

const choisir = (profil: string, dossier: string) =>
  writeFileSync(join(profil, "config.json"), JSON.stringify({ windows: { dossierModeles: dossier } }));

/** Pose un fichier témoin dans un dossier de modèles. */
function poserTemoin(dossier: string, contenu: string) {
  mkdirSync(join(dossier, "oonx"), { recursive: true });
  writeFileSync(join(dossier, TEMOIN), contenu);
}

test.describe("le dossier des modèles, choisi par config.json, dans Electron", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.skip(process.platform !== "win32", "Les chemins de l'épreuve sont ceux de Windows ; Linux n'a pas de construction.");
  test.setTimeout(300_000);

  test("SANS FICHIER, LE DOSSIER DU PROFIL, COMME AVANT, ET LE FICHIER PROPOSÉ LE MONTRE", async () => {
    const profil = profilAvec(null);
    try {
      const attendu = join(profil, "ressources");
      expect(await dossierServi(profil)).toBe(attendu);
      expect(JSON.parse(readFileSync(join(profil, "config.propose.json"), "utf8")).windows.dossierModeles).toBe(attendu);
    } finally {
      await effacerProfil(profil);
    }
  });

  test("ÉCRIT ET ABSENT, L'ANCIEN DOSSIER Y EST RENOMMÉ AVEC CE QU'IL PORTE", async () => {
    const ailleurs = mkdtempSync(join(tmpdir(), "attic-modeles-"));
    const voulu = join(ailleurs, "modeles");
    const profil = profilAvec(JSON.stringify({ windows: { dossierModeles: voulu.replace(/\\/g, "/") } }));
    try {
      poserTemoin(join(profil, "ressources"), "ancien");
      expect(await dossierServi(profil)).toBe(voulu);
      expect(readFileSync(join(voulu, TEMOIN), "utf8"), "le témoin doit avoir suivi le renommage").toBe("ancien");
      expect(existsSync(join(profil, "ressources")), "l'ancien dossier doit avoir été renommé").toBe(false);
    } finally {
      await effacerProfil(profil);
      await effacerProfil(ailleurs);
    }
  });

  test("ÉCRIT ET DÉJÀ LÀ, IL SERT, ET L'ANCIEN RESTE OÙ IL ÉTAIT", async () => {
    const ailleurs = mkdtempSync(join(tmpdir(), "attic-modeles-"));
    const profil = profilAvec(JSON.stringify({ windows: { dossierModeles: ailleurs } }));
    try {
      poserTemoin(join(profil, "ressources"), "ancien");
      poserTemoin(ailleurs, "nouveau");
      expect(await dossierServi(profil)).toBe(ailleurs);
      expect(readFileSync(join(ailleurs, TEMOIN), "utf8")).toBe("nouveau");
      expect(readFileSync(join(profil, "ressources", TEMOIN), "utf8"), "l'ancien ne doit pas être touché").toBe("ancien");
    } finally {
      await effacerProfil(profil);
      await effacerProfil(ailleurs);
    }
  });

  test("CHANGÉ D'UN DOSSIER À UN AUTRE, LE PANNEAU LE DIT, ET « DÉPLACER » AMÈNE LES MODÈLES", async () => {
    const ailleurs = mkdtempSync(join(tmpdir(), "attic-modeles-"));
    const [d1, d2] = [join(ailleurs, "d1"), join(ailleurs, "d2")];
    const profil = profilAvec(null);
    try {
      choisir(profil, d1);
      poserTemoin(d1, "premier");
      expect(await dansAttic(profil, etatDe)).toMatchObject({ dossier: d1, ancien: null });
      choisir(profil, d2);
      await dansAttic(profil, async (page) => {
        expect(await etatDe(page)).toMatchObject({ dossier: d2, ancien: { dossier: d1, vers: d2, sert: false } });
        const avis = await cliquerDeplacer(page);
        expect(avis).toContain(d1);
        expect(avis).toContain(d2);
      });
      expect(readFileSync(join(d2, TEMOIN), "utf8")).toBe("premier");
      expect(existsSync(join(d1, TEMOIN))).toBe(false);
    } finally {
      await effacerProfil(profil);
      await effacerProfil(ailleurs);
    }
  });

  test("SUR UN AUTRE DISQUE, L'ANCIEN SERT JUSQU'À « DÉPLACER », QUI COPIE, CHANGE DE DOSSIER ET VIDE L'ANCIEN", async () => {
    test.skip(parse(RACINE).root.toLowerCase() === parse(tmpdir()).root.toLowerCase(), "Le dépôt et le dossier temporaire sont sur le même disque : rien à passer d'un disque à l'autre.");
    mkdirSync(join(RACINE, "test-results"), { recursive: true });
    const ailleurs = mkdtempSync(join(RACINE, "test-results", "attic-modeles-"));
    const voulu = join(ailleurs, "modeles");
    const profil = profilAvec(null);
    const lourd = Buffer.alloc(40_000_000, 7);
    try {
      choisir(profil, voulu);
      poserTemoin(join(profil, "ressources"), "ancien");
      writeFileSync(join(profil, "ressources", "oonx", "lourd.onnx"), lourd);
      await dansAttic(profil, async (page) => {
        expect(await etatDe(page)).toMatchObject({ dossier: join(profil, "ressources"), ancien: { vers: voulu, sert: true } });
        await cliquerDeplacer(page);
        expect((await etatDe(page)).dossier, "le nouveau sert sans relancer").toBe(voulu);
      });
      expect(readFileSync(join(voulu, TEMOIN), "utf8")).toBe("ancien");
      expect(readFileSync(join(voulu, "oonx", "lourd.onnx")).equals(lourd)).toBe(true);
      expect(existsSync(join(profil, "ressources")), "l'ancien doit être vidé").toBe(false);
      expect(await dansAttic(profil, etatDe), "et au lancement suivant").toMatchObject({ dossier: voulu, ancien: null });
    } finally {
      await effacerProfil(profil);
      await effacerProfil(ailleurs);
    }
  });
});
