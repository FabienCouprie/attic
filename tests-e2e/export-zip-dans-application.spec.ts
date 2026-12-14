// tests-e2e/export-zip-dans-application.spec.ts — L'export d'un nœud en .zip n'écrit que là où l'on
// écrit, dans l'application construite.
//
// ═══ CE QUE CETTE ÉPREUVE TIENT (D11-A, décision de Fabien du 2026-12-14) ═══
//
// `node:exporter-zip` prenait de la page son chemin de sortie et son dossier d'assets, sans contrôle.
// Mesuré avant la correction, sur cette même sonde : un `.bat` écrit hors de toute racine, des
// dossiers créés, un fichier existant écrasé, un dossier étranger emballé. Ici, sur un profil
// jetable, et un dossier personnel jetable pour les nœuds installés :
//   — hors des racines, l'export est refusé : ni `.bat`, ni dossier neuf, ni fichier écrasé ;
//   — un dossier d'assets nommé par la page n'est pas emballé ;
//   — TÉMOINS : dans une racine déclarée (`ATTIC_RACINES`), l'export passe, avec les assets du nœud ;
//     et vers le fichier que rend la boîte d'enregistrement, simulée, comme le fait l'interface.
// `electron/export-node-zip.test.ts` tient les mêmes règles sur le handler.
import { test, expect, _electron as electron } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import AdmZip from "adm-zip";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

test.describe("l'export d'un nœud en .zip, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(180_000);

  test("HORS DES RACINES, RIEN N'EST ÉCRIT, ET SEULS LES ASSETS DU NŒUD SONT EMBALLÉS", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-export-zip-"));
    const profil = join(dossier, "profil");
    const racine = join(dossier, "racine");
    const dehors = join(dossier, "dehors");
    const secrets = join(dossier, "secrets");
    const maison = join(dossier, "maison");
    for (const d of [racine, dehors, secrets, join(maison, ".attic", "nodes", "mon-noeud", "assets")]) mkdirSync(d, { recursive: true });
    writeFileSync(join(maison, ".attic", "nodes", "mon-noeud", "assets", "son.txt"), "ASSET");
    writeFileSync(join(secrets, "secret.txt"), "SECRET");
    writeFileSync(join(dehors, "precieux.txt"), "precieux");
    const app = await electron.launch({
      args: [RACINE, `--user-data-dir=${profil}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1", ATTIC_RACINES: racine },
    });
    try {
      let page = await app.firstWindow();
      if (page.url().includes("journal.html")) page = await app.waitForEvent("window");
      await page.waitForSelector(".attic-app", { timeout: 60_000 });
      // LES NŒUDS INSTALLÉS SE CHERCHENT DANS UN DOSSIER PERSONNEL JETABLE, jamais dans le vrai.
      await app.evaluate(({ app: a }, m) => a.setPath("home", m), maison);

      const r = await page.evaluate(async ({ racine, dehors, secrets }) => {
        const api = (window as unknown as { api: {
          exporterNodeZip: (o: unknown) => Promise<{ ok: boolean; path?: string; erreur?: string }>;
          ecrireFichier: (c: string, d: string) => Promise<string | null>;
        } }).api;
        const j = (...p: string[]) => p.join("\\");
        const node = { manifest: { id: "mon-noeud" }, executerCode: "export default 1;", notice: null, dependencies: [], nodeId: "mon-noeud" };
        return {
          temoinEcrire: await api.ecrireFichier(j(dehors, "temoin.bat"), "x"),
          bat: await api.exporterNodeZip({ ...node, outputPath: j(dehors, "sonde.bat") }),
          ecrase: await api.exporterNodeZip({ ...node, outputPath: j(dehors, "precieux.txt") }),
          neuf: await api.exporterNodeZip({ ...node, outputPath: j(dehors, "neuf", "profond", "x.zip") }),
          dansLaRacine: await api.exporterNodeZip({ ...node, assetsDir: secrets, outputPath: j(racine, "mon-noeud.zip") }),
        };
      }, { racine, dehors, secrets });

      expect(r.temoinEcrire, "fichier:ecrire, en témoin, refuse le même .bat").toBeNull();
      expect(r.bat.ok, "l'export a écrit un .bat hors des racines").toBe(false);
      expect(existsSync(join(dehors, "sonde.bat"))).toBe(false);
      expect(r.ecrase.ok, "l'export a écrasé un fichier hors des racines").toBe(false);
      expect(readFileSync(join(dehors, "precieux.txt"), "utf8")).toBe("precieux");
      expect(r.neuf.ok, "l'export a écrit hors des racines").toBe(false);
      expect(existsSync(join(dehors, "neuf")), "l'export a créé un dossier hors des racines").toBe(false);

      expect(r.dansLaRacine, "TÉMOIN : l'export dans une racine déclarée ne passe plus").toMatchObject({ ok: true });
      const entrees = new AdmZip(join(racine, "mon-noeud.zip")).getEntries().map((e) => e.entryName).sort();
      expect(entrees, "un dossier nommé par la page a été emballé, ou les assets du nœud manquent")
        .toEqual(["assets/son.txt", "dependencies.json", "executer.js", "manifest.json"]);

      // TÉMOIN DU PARCOURS DE L'INTERFACE : la boîte d'enregistrement, simulée dans le processus
      // principal, rend un fichier dans un dossier qui n'était pas une racine ; elle l'accorde, et
      // l'export y passe.
      const choisi = join(dossier, "choisi-dans-la-boite", "mon-noeud.zip");
      mkdirSync(dirname(choisi), { recursive: true });
      await app.evaluate(({ dialog }, c) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: c })) as typeof dialog.showSaveDialog;
      }, choisi);
      const parLaBoite = await page.evaluate(async () => {
        const api = (window as unknown as { api: {
          sauvegarderNodeZip: (o: unknown) => Promise<string | null>;
          exporterNodeZip: (o: unknown) => Promise<{ ok: boolean }>;
        } }).api;
        const outputPath = await api.sauvegarderNodeZip({ defaultPath: "mon-noeud.zip" });
        return { outputPath, rendu: await api.exporterNodeZip({ manifest: { id: "mon-noeud" }, executerCode: "export default 1;", notice: null, dependencies: [], nodeId: "mon-noeud", outputPath }) };
      });
      expect(parLaBoite.outputPath).toBe(choisi);
      expect(parLaBoite.rendu, "TÉMOIN : l'export vers le fichier choisi dans la boîte ne passe plus").toMatchObject({ ok: true });
      expect(existsSync(choisi)).toBe(true);
    } finally {
      await app.close().catch(() => {});
      await effacerProfil(profil);
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
