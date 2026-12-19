// tests-e2e/arret-des-travaux-dans-application.spec.ts — « Arrêter » tue le processus enfant.
//
// ═══ POURQUOI CETTE ÉPREUVE, ET POURQUOI ELLE NE PEUT PAS ÊTRE UNITAIRE ═══
//
// Relevé par une revue le 2026-10-26 : les travaux confiés au processus principal ne s'arrêtaient
// pas. Douze canaux de progression, un seul canal d'annulation — celui des téléchargements —, et
// aucun `.kill(` dans `electron/`. Le nœud s'arrêtait, le binaire continuait : la carte graphique
// restait occupée, et l'ordonnanceur attendait la fin d'un travail que personne n'avait demandé.
//
// LES CAS UNITAIRES TIENNENT LES DEUX MOITIÉS SÉPARÉMENT — le registre dans `electron/travaux.
// test.ts`, l'abonnement au signal dans `src/plugins/arret-des-travaux.test.ts`. Aucun des deux ne
// dit que la chaîne se referme : entre eux il y a `window.api`, un canal IPC et un gestionnaire,
// et c'est précisément là qu'un canal déclaré mais non branché passerait inaperçu — le bouton
// répondrait, et rien ne mourrait.
//
// CE QUI EST MESURÉ ICI EST DONC LE TRAJET ENTIER, dans l'application lancée comme un utilisateur
// la lance : un VRAI processus enfant qui dort une minute, l'appel que le rendu fait au pont, et la
// mort constatée — par le registre, et par la promesse du travail qui se résout au lieu d'attendre.
import { test, expect, _electron as electron, type ElectronApplication } from "@playwright/test";
import { existsSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { effacerProfil } from "./demarrage-electron";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

/**
 * Lance l'application comme un utilisateur la lance, et non en mode développement.
 *
 * SUR UN PROFIL JETABLE : sans `--user-data-dir`, elle démarrerait sur celui de l'application
 * installée et en effacerait les blobs posés sur le disque. Voir `src/docs/contrat-profil-jetable.test.ts`.
 */
function lancer(profil: string): Promise<ElectronApplication> {
  return electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`],
    env: { ...process.env, NODE_ENV: "test" },
  });
}

test.describe("l'arrêt d'un travail, dans l'application qui tourne", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(120000);

  test("LE RENDU DEMANDE, LE PRINCIPAL TUE : un enfant qui dort meurt et sa promesse se résout", async () => {
    const profil = mkdtempSync(join(tmpdir(), "attic-profil-arret-"));
    const app = await lancer(profil);

    try {
      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");

      // ── 1. Un vrai travail, qui ne s'arrêtera que si on le tue ──
      //
      // `process.execPath` EST L'ELECTRON QUI TOURNE : il est toujours là, et son Node sait dormir.
      // Un faux processus n'aurait prouvé que mon faux processus meurt.
      // `process.mainModule.require` ET NON `require` : Playwright évalue dans le processus
      // principal, mais dans un cadre qui n'a pas de `require` à lui. Celui du module principal
      // est le même que celui dont `main.cjs` se sert, donc le MÊME exemplaire du registre — et
      // c'est ce qui compte : un second exemplaire aurait son propre `Set`, vide, et l'épreuve
      // aurait mesuré un registre que le canal ne touche pas.
      //
      // DEUX TRAVAUX, ET C'EST LE SECOND QUI COMPTE AUTANT QUE LE PREMIER. Relevé par une revue le
      // 2026-10-27 : toutes les fenêtres partagent ce processus, et « Arrêter » tuait tout. Le
      // premier travail est lancé AU NOM DE LA FENÊTRE, comme un gestionnaire le fait ; le second au
      // nom d'une autre fenêtre, qui n'existe pas ici mais dont l'identifiant suffit. L'arrêt doit
      // tuer le premier, et laisser vivre le second.
      const lance = await app.evaluate(async ({ app: electronApp, BrowserWindow }) => {
        const prendre = (process.mainModule as { require: (m: string) => unknown }).require;
        const chemin = (prendre("path") as { join: (...p: string[]) => string })
          .join(electronApp.getAppPath(), "electron", "travaux.cjs");
        const registre = prendre(chemin) as {
          lancerTravail: (b: string, a: string[], l: (x: string) => void) => Promise<unknown>;
          travauxEnCours: (p?: number) => number;
          avecProprietaire: <T>(p: number, fn: () => T) => T;
          annulerLesTravaux: (p?: number) => number;
        };
        const fenetre = BrowserWindow.getAllWindows()[0].webContents.id;
        const autre = fenetre + 1000;
        const DORT = ["-e", "setTimeout(() => process.exit(0), 60000)"];
        const etat = (globalThis as Record<string, unknown>);
        etat.__attic_promesse__ = registre.avecProprietaire(fenetre,
          () => registre.lancerTravail(process.execPath, DORT, () => {}))
          .then((r: unknown) => { etat.__attic_fini__ = r; return r; });
        etat.__attic_autre__ = registre.avecProprietaire(autre,
          () => registre.lancerTravail(process.execPath, DORT, () => {}));
        etat.__attic_registre__ = registre;
        etat.__attic_autre_id__ = autre;
        return { enCours: registre.travauxEnCours(fenetre), autre: registre.travauxEnCours(autre) };
      });
      expect(lance.enCours, "le travail doit être inscrit dès son lancement").toBe(1);
      expect(lance.autre, "le travail de l'autre fenêtre doit être inscrit").toBe(1);

      // ── 2. Le rendu demande l'arrêt, par le pont et par le canal, comme un nœud le ferait ──
      const reponse = await page.evaluate(async (): Promise<Record<string, unknown>> => {
        const api = (globalThis as unknown as { api?: { travauxAnnuler?: () => Promise<unknown> } }).api;
        if (!api?.travauxAnnuler) return { manquant: true };
        return { manquant: false, ...(await api.travauxAnnuler() as Record<string, unknown>) };
      });
      expect(reponse.manquant, "« travauxAnnuler » doit être sur le pont").toBe(false);
      expect(reponse.tues, "le canal doit dire ce qu'il a tué, et non « ok »").toBe(1);
      expect(reponse.avant).toBe(1);

      // ── 3. L'enfant est mort, et sa promesse s'est résolue ──
      //
      // LES DEUX COMPTENT. Le registre vidé dit que `close` est bien arrivé ; la promesse résolue
      // dit que l'appelant ne reste pas à attendre une minute un travail déjà mort — c'était la
      // moitié du défaut, puisque l'ordonnanceur attend cette promesse avant la demande suivante.
      const apres = await app.evaluate(async () => {
        const etat = globalThis as Record<string, unknown>;
        const resultat = await Promise.race([
          etat.__attic_promesse__ as Promise<unknown>,
          new Promise((r) => setTimeout(() => r("TROP LONG"), 15000)),
        ]);
        const registre = etat.__attic_registre__ as {
          travauxEnCours: (p?: number) => number; annulerLesTravaux: (p?: number) => number;
        };
        const autre = etat.__attic_autre_id__ as number;
        const autreVivant = registre.travauxEnCours(autre);
        // On range derrière soi : le travail de l'autre fenêtre ne doit pas dormir une minute.
        registre.annulerLesTravaux(autre);
        await (etat.__attic_autre__ as Promise<unknown>);
        return { resultat, enCours: registre.travauxEnCours(), autreVivant };
      });
      expect(apres.resultat, "la promesse du travail tué n'est pas revenue").not.toBe("TROP LONG");
      expect(apres.autreVivant, "« Arrêter » dans une fenêtre a tué le travail d'une autre").toBe(1);
      expect(apres.enCours, "un mort reste au registre").toBe(0);
    } finally {
      await app.close();
      await effacerProfil(profil);
    }
  });

  // LE CÂBLAGE DE `arreterAvecLaPage` DANS `main.cjs`, que `electron/moteur-sans-sa-page.test.ts` ne voit pas.
  test("UNE FENÊTRE SE FERME : son moteur meurt, celui de la fenêtre qui reste continue", async () => {
    const profil = mkdtempSync(join(tmpdir(), "attic-profil-arret-"));
    const app = await lancer(profil);

    try {
      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");
      const attendue = app.waitForEvent("window");
      await page.evaluate(() => (globalThis as unknown as { api: { nouvelleFenetre: () => unknown } }).api.nouvelleFenetre());
      const seconde = await attendue;
      await seconde.waitForLoadState("domcontentloaded");

      /** Lance un moteur qui dort, au nom de cette fenêtre ; rend le numéro de la page. */
      const calculer = async (fenetre: typeof page) => (await app.browserWindow(fenetre)).evaluate(
        ({ webContents }, racine) => {
          const registre = (process.mainModule as unknown as { require: (m: string) => unknown }).require(`${racine}/electron/travaux.cjs`) as {
            lancerTravail: (b: string, a: string[]) => Promise<unknown>; avecProprietaire: (p: number, fn: () => unknown) => void;
            travauxEnCours: (p?: number) => number; annulerLesTravaux: () => number;
          };
          (globalThis as Record<string, unknown>).__attic_registre__ = registre;
          registre.avecProprietaire(webContents.id, () => registre.lancerTravail(process.execPath, ["-e", "setTimeout(() => process.exit(0), 60000)"]));
          return webContents.id;
        }, RACINE);
      const enCours = (id: number) => app.evaluate((_electron, p) =>
        ((globalThis as Record<string, unknown>).__attic_registre__ as { travauxEnCours: (p: number) => number }).travauxEnCours(p), id);

      const [reste, part] = [await calculer(page), await calculer(seconde)];
      expect([await enCours(reste), await enCours(part)]).toEqual([1, 1]);
      await seconde.close();
      await expect.poll(() => enCours(part), { message: "le moteur calcule pour une fenêtre fermée", timeout: 15000 }).toBe(0);
      // Tué en même temps, l'autre pourrait n'être pas encore mort à cet instant.
      await page.waitForTimeout(1500);
      expect(await enCours(reste), "le moteur de la fenêtre qui reste est mort avec").toBe(1);
    } finally {
      await app.evaluate(() => { ((globalThis as Record<string, unknown>).__attic_registre__ as { annulerLesTravaux?: () => number } | undefined)?.annulerLesTravaux?.(); });
      await app.close();
      await effacerProfil(profil);
    }
  });
});
