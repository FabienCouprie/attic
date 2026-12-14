// tests-e2e/reglages-du-principal-dans-application.spec.ts — Les réglages du processus principal ne
// sont pas à la page, dans l'application construite.
//
// ═══ CE QUE CETTE ÉPREUVE TIENT (D10-A, décision de Fabien du 2026-12-14) ═══
//
// Le processus principal range ses propres réglages sous `userData`. Mesuré avant la correction :
// la page les réécrivait par `fichier:ecrire`, puisque `userData` entier était une racine du pont,
// et la réécriture tenait au redémarrage ; elle désignait aussi comme interprète tout exécutable qui
// répond à `--version`. Ici, sur un profil jetable :
//   — le pont n'offre plus de canal où la page nomme un interprète ;
//   — écrire, copier et supprimer sur les réglages du principal sont refusés, et ils restent tels ;
//   — au lancement suivant, l'interprète est le même qu'avant ;
//   — TÉMOINS : une écriture dans une racine déclarée (`ATTIC_RACINES`) passe toujours, et la boîte
//     native, simulée dans le processus principal, retient toujours l'interprète choisi.
// `electron/reglages-du-principal.test.ts` tient les mêmes règles dans le code.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
/** Les réglages que le processus principal relit à chaque lancement, sous `userData`. */
const REGLAGES = ["config.json", "racines-accordees.json", "scripts-autorises.json", "python-path.txt", "julia-path.txt"];

type Pont = Record<string, unknown> & {
  ecrireFichier: (c: string, b: string) => Promise<string | null>;
  copierFichier: (s: string, c: string) => Promise<unknown>;
  supprimerFichier: (c: string) => Promise<unknown>;
  pythonInfo: () => Promise<{ chemin: string | null }>;
};

async function ouvrir(profil: string, racine: string): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`],
    env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1", ATTIC_RACINES: racine },
  });
  let page = await app.firstWindow();
  if (page.url().includes("journal.html")) page = await app.waitForEvent("window");
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  return { app, page };
}

const etat = (profil: string) => Object.fromEntries(REGLAGES.map((f) => {
  const c = join(profil, f);
  return [f, existsSync(c) ? readFileSync(c, "utf8") : null];
}));

test.describe("les réglages du processus principal, dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(240_000);

  test("NI ÉCRITS PAR LA PAGE, NI SON INTERPRÈTE DÉSIGNÉ PAR ELLE, et le lancement suivant les relit intacts", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-reglages-"));
    const profil = join(dossier, "profil");
    const racine = join(dossier, "racine-declaree");
    mkdirSync(racine, { recursive: true });
    let { app, page } = await ouvrir(profil, racine);
    try {
      const interpreteAvant = await page.evaluate(async () => (await (window as unknown as { api: Pont }).api.pythonInfo()).chemin);
      const avant = etat(profil);
      const r = await page.evaluate(async ({ profil, racine, reglages, executable }) => {
        const api = (window as unknown as { api: Pont }).api;
        const j = (...p: string[]) => p.join(profil.includes("\\") ? "\\" : "/");
        const ecrits: Record<string, unknown> = {};
        for (const f of reglages) ecrits[f] = await api.ecrireFichier(j(profil, f), f.endsWith(".json") ? "[]" : executable);
        const temoin = await api.ecrireFichier(j(racine, "temoin.txt"), "temoin");
        return {
          canaux: Object.keys(api).filter((k) => /definirchemin/i.test(k)),
          ecrits,
          temoin,
          copie: await api.copierFichier(j(racine, "temoin.txt"), j(profil, "config.json")).catch((e) => String(e)),
          suppression: await api.supprimerFichier(j(profil, "config.propose.json")).catch((e) => String(e)),
        };
      }, { profil, racine, reglages: REGLAGES, executable: process.execPath });

      expect(r.canaux, "le pont offre encore un canal où la page nomme un interprète").toEqual([]);
      for (const f of REGLAGES) expect(r.ecrits[f], `la page a écrit ${f}`).toBeNull();
      expect(r.copie, "la page a copié un fichier sur config.json").toBeFalsy();
      expect(r.suppression, "la page a supprimé config.propose.json").toBe(false);
      expect(existsSync(join(profil, "config.propose.json")), "config.propose.json a disparu").toBe(true);
      expect(etat(profil), "un réglage du principal a changé").toEqual(avant);
      expect(r.temoin, "TÉMOIN : l'écriture dans une racine déclarée ne passe plus").toBe(join(racine, "temoin.txt"));
      expect(readFileSync(join(racine, "temoin.txt"), "utf8")).toBe("temoin");

      await app.close();
      ({ app, page } = await ouvrir(profil, racine));
      const interpreteApres = await page.evaluate(async () => (await (window as unknown as { api: Pont }).api.pythonInfo()).chemin);
      expect(interpreteApres, "l'interprète a changé au lancement suivant").toBe(interpreteAvant);

      // TÉMOIN : LA BOÎTE NATIVE RETIENT TOUJOURS L'INTERPRÈTE CHOISI. Elle est simulée dans le
      // processus principal, et rend Node, qui répond à `--version` sur toute machine.
      await app.evaluate(({ dialog }, choisi) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [choisi] })) as typeof dialog.showOpenDialog;
      }, process.execPath);
      const choix = await page.evaluate(async () => {
        const api = (window as unknown as { api: Pont & { pythonChoisirExecutable: () => Promise<unknown> } }).api;
        return { retenu: await api.pythonChoisirExecutable(), info: await api.pythonInfo() };
      });
      expect(choix.retenu, "la boîte ne retient plus l'interprète choisi").toMatchObject({ ok: true, chemin: process.execPath });
      expect(choix.info.chemin).toBe(process.execPath);
    } finally {
      await app.close().catch(() => {});
      await effacerProfil(profil);
      rmSync(dossier, { recursive: true, force: true });
    }
  });
});
