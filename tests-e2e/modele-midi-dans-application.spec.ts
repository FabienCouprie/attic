// tests-e2e/modele-midi-dans-application.spec.ts — Entraîner son modèle MIDI, dans Electron.
//
// POURQUOI DANS L'APPLICATION. Les calculs sont tenus par vitest et par `apprentissage-moteur.spec.ts` ; ce
// fichier-ci tient ce qu'ils ne disent pas : la carte graphique rapide est bien celle qu'Electron donne à
// la page, les courbes arrivent PENDANT le calcul, « Arrêter » garde ce qui est appris, le modèle est sur
// le disque et se relit, et le graphe livré, « Mon premier modèle », tient ses promesses.
//
// ELLE SE SAUTE SANS BUILD, ET SANS CARTE GRAPHIQUE : la CI n'en a pas.
import { test, expect, _electron as electron, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

import { effacerProfil } from "./demarrage-electron";
import { etatDesNoeuds, relancerEtAttendre, semer, semerEtLancer, type EtatNoeud } from "./pilote-graphe";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const EXEMPLE = join(RACINE, "exemples", "mon-premier-modele.json");

const noeud = (id: string, ficheId: string, x: number, parametres: Record<string, string | number> = {}) =>
  ({ id, position: { x, y: 0 }, data: { ficheId, parametres } });
const arete = (source: string, s: number, target: string, t: number) =>
  ({ id: `${source}${s}-${target}${t}`, source, target, sourceHandle: `out:${s}`, targetHandle: `in:${t}`, type: "arete-personnalisee" });

/** Ouvre l'application sur un profil jetable, son répertoire de travail posé sur le dossier de l'épreuve. */
async function ouvrir(travail: string, suite: (page: Page) => Promise<void>) {
  // UN PROFIL JETABLE : voir `src/docs/contrat-profil-jetable.test.ts`. Et `ATTIC_RACINES` déclare le
  // dossier de l'épreuve, qu'aucun dialogue n'a accordé.
  const profil = mkdtempSync(join(tmpdir(), "attic-profil-modele-midi-"));
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`, "--lang=fr"], cwd: RACINE, env: { ...process.env, NODE_ENV: "test", ATTIC_RACINES: travail },
  });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState("domcontentloaded");
    await page.evaluate((d) => { localStorage.setItem("attic-lang", "fr"); localStorage.setItem("attic-repertoire", d); }, travail);
    await suite(page);
  } finally {
    await app.close();
    await effacerProfil(profil);
  }
}

/** La carte que la page reçoit, ou `null`. */
const carteDeLaPage = (page: Page) => page.evaluate(async () => {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ info: { vendor: string; architecture: string } } | null> } }).gpu;
  const a = await gpu?.requestAdapter();
  return a ? `${a.info.vendor} ${a.info.architecture}`.trim() : null;
});

const etats = async (page: Page): Promise<Record<string, EtatNoeud>> => {
  const tous = await etatDesNoeuds(page);
  console.log(tous.map((e) => `${e.id} : ${e.statut} ${e.cause ?? ""} ${(e.message ?? "").replace(/\s+/g, " ")}`).join("\n"));
  return Object.fromEntries(tous.map((e) => [e.id, e]));
};

test.describe("entraîner son modèle MIDI, dans l'application", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(900_000);

  let travail = "";
  test.beforeEach(() => { travail = mkdtempSync(join(tmpdir(), "attic-epreuve-modele-midi-")); });
  test.afterEach(() => { rmSync(travail, { recursive: true, force: true }); });

  test("LES COURBES ARRIVENT PENDANT LE CALCUL, « Arrêter » garde ce qui est appris, et Lancer reprend", async () => {
    await ouvrir(travail, async (page) => {
      const carte = await carteDeLaPage(page);
      console.log(`carte graphique : ${carte}`);
      test.skip(carte === null, "Aucune carte graphique : l'apprentissage se calcule sur elle.");

      const graphe = {
        nodes: [
          noeud("exercice", "corpus-exercice", 0, { "Pièces": 200, Graine: 3 }), noeud("partager", "partager-corpus", 400),
          noeud("blanc", "modele-a-blanc", 400, { Taille: "petite" }), noeud("apprendre", "apprentissage", 800, { Nom: "essai", Passes: 60, "Arrêter si la validation remonte": 0 }),
        ],
        edges: [arete("exercice", 0, "partager", 0), arete("blanc", 0, "apprendre", 0), arete("partager", 0, "apprendre", 1), arete("partager", 1, "apprendre", 2)],
      };
      await semer(page, page.url(), JSON.stringify(graphe));
      const vue = page.locator('[data-id="apprendre"] .attic-modele'), courbes = vue.locator("svg path");

      await page.locator("button.attic-btn-lancer").first().click();
      await expect(courbes.first(), "aucune courbe pendant le calcul").toBeVisible({ timeout: 60_000 });
      const avant = (await courbes.first().getAttribute("d"))!.length;
      await expect.poll(async () => (await courbes.first().getAttribute("d"))!.length, { timeout: 60_000, message: "la courbe n'avance pas" }).toBeGreaterThan(avant);
      await expect(vue).toContainText("reste");

      await page.locator(".attic-btn-arreter").click();
      await expect(page.locator(".attic-btn-arreter")).toHaveCount(0, { timeout: 60_000 });
      const dossier = join(travail, "modeles-midi", "essai");
      await expect.poll(() => existsSync(join(dossier, "modele.json")), { timeout: 30_000, message: "rien n'est enregistré après « Arrêter »" }).toBe(true);
      expect(readdirSync(dossier).sort()).toEqual(["modele.json", "poids.bin", "reprise.bin"]);
      const arrete = JSON.parse(readFileSync(join(dossier, "modele.json"), "utf8")).reprise.pas as number;
      expect(arrete).toBeGreaterThan(0);
      await expect(courbes.first(), "les courbes sont parties avec l'arrêt").toBeVisible();

      // LE SECOND LANCER REPREND AU PAS OÙ L'ARRÊT A LAISSÉ : ses courbes commencent là où étaient les autres.
      await relancerEtAttendre(page, { delaiRunMs: 400_000 });
      const e = await etats(page);
      expect(e.apprendre.statut).toBe("termine");
      const fini = JSON.parse(readFileSync(join(dossier, "modele.json"), "utf8")) as { reprise: { pas: number }; appris: { courbe: { pas: number }[] } };
      expect(fini.reprise.pas).toBeGreaterThan(arrete);
      expect(fini.appris.courbe.some((p) => p.pas <= arrete), "les points d'avant l'arrêt sont perdus").toBe(true);
    });
  });

  test("UN TRANSFORMEUR PROBABILISTE apprend le jeu, dit à combien près, et montre la loi de chaque note composée", async () => {
    await ouvrir(travail, async (page) => {
      test.skip(await carteDeLaPage(page) === null, "Aucune carte graphique : l'apprentissage se calcule sur elle.");
      const graphe = {
        nodes: [
          noeud("exercice", "corpus-exercice", 0, { "Pièces": 200, Graine: 1, Jeu: "main" }), noeud("partager", "partager-corpus", 400),
          noeud("blanc", "modele-a-blanc", 400, { Taille: "petite", Transformeur: "probabiliste" }), noeud("apprendre", "apprentissage", 800, { Nom: "jeu", Passes: 6 }),
          noeud("composer", "composer-modele", 1300, { Demande: "une valse lente à la flûte", Graine: 5 }), noeud("fiche", "sortie-texte", 1800),
        ],
        edges: [
          arete("exercice", 0, "partager", 0), arete("blanc", 0, "apprendre", 0), arete("partager", 0, "apprendre", 1), arete("partager", 1, "apprendre", 2),
          arete("apprendre", 0, "composer", 0), arete("composer", 1, "fiche", 0),
        ],
      };
      await semerEtLancer(page, page.url(), JSON.stringify(graphe), { delaiRunMs: 400_000 });
      const e = await etats(page);
      expect(Object.values(e).filter((n) => n.statut !== "termine")).toEqual([]);

      // CE QUE LE MODÈLE SAIT DU JEU se lit sous les courbes. À blanc il s'y trompe de plus de 25 ; après six
      // passes de 160 pièces, relevé le 2026-12-21, de 12.
      const jeu = await page.locator('[data-id="apprendre"] .attic-modele').textContent();
      expect(Number(/force ± (\d+)/.exec(jeu!)![1])).toBeLessThan(18);

      // UN TRAIT ET UN POINT PAR NOTE, dans chacune des deux bandes, et la lecture sous la souris.
      const vue = page.locator('[data-id="composer"] .attic-modele'), bandes = vue.locator("svg");
      const compter = (i: number, quoi: string) => bandes.nth(i).locator(quoi).count();
      const notes = await compter(0, "circle");
      expect(notes).toBeGreaterThan(0);
      expect([await compter(0, "line.attic-modele-loi"), await compter(1, "circle"), await compter(1, "line.attic-modele-loi")]).toEqual([notes, notes, notes]);
      const b = (await bandes.first().boundingBox())!;
      await page.mouse.move(b.x + b.width * 0.4, b.y + b.height / 2);
      await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 4 });
      await expect(vue.locator("h4").first()).toHaveText(/Force, sur 127 \d+ \(\d+ ± \d+\)/);
      expect(await page.locator('[data-id="fiche"] textarea').inputValue()).toMatch(/^jeu : force de \d+ à \d+, placement de /m);
    });
  });

  test("UN TRANSFORMEUR VARIATIONNEL apprend une idée par pièce, montre ce qu'elle porte, et compose d'après une pièce branchée", async () => {
    await ouvrir(travail, async (page) => {
      test.skip(await carteDeLaPage(page) === null, "Aucune carte graphique : l'apprentissage se calcule sur elle.");
      const graphe = {
        nodes: [
          noeud("exercice", "corpus-exercice", 0, { "Pièces": 200, Graine: 1 }), noeud("partager", "partager-corpus", 400),
          noeud("blanc", "modele-a-blanc", 400, { Taille: "petite", Transformeur: "variationnel" }), noeud("apprendre", "apprentissage", 800, { Nom: "idees", Passes: 6 }),
          noeud("premiere", "composer-modele", 1300, { Demande: "une valse lente à la flûte", Graine: 5, "Graine de l'idée": 3 }),
          noeud("seconde", "composer-modele", 1800, { Demande: "une valse lente à la flûte", Graine: 5, "Graine de l'idée": 4 }), noeud("fiche", "sortie-texte", 2300),
        ],
        edges: [
          arete("exercice", 0, "partager", 0), arete("blanc", 0, "apprendre", 0), arete("partager", 0, "apprendre", 1), arete("partager", 1, "apprendre", 2),
          arete("apprendre", 0, "premiere", 0), arete("apprendre", 0, "seconde", 0), arete("premiere", 0, "seconde", 2), arete("seconde", 1, "fiche", 0),
        ],
      };
      await semerEtLancer(page, page.url(), JSON.stringify(graphe), { delaiRunMs: 400_000 });
      const e = await etats(page);
      expect(Object.values(e).filter((n) => n.statut !== "termine")).toEqual([]);
      // LA TROISIÈME COURBE dit ce que l'idée porte. Six passes sur 200 pièces n'en font que peu : on lit qu'elle est dite.
      const courbes = page.locator('[data-id="apprendre"] .attic-modele');
      expect(await courbes.textContent()).toMatch(/Idée -?\d+,\d bits par pièce/);
      expect(await courbes.locator("path.attic-modele-idee").count()).toBe(1);
      expect(await page.locator('[data-id="premiere"] rect.attic-modele-idee').count()).toBe(16);
      expect(await page.locator('[data-id="fiche"] textarea').inputValue()).toMatch(/^idée : de la pièce A$/m);
    });
  });

  test("« MON PREMIER MODÈLE » apprend, s'éprouve, compose, et se relit au lancement suivant", async () => {
    await ouvrir(travail, async (page) => {
      test.skip(await carteDeLaPage(page) === null, "Aucune carte graphique : l'apprentissage se calcule sur elle.");
      const graphe = readFileSync(EXEMPLE, "utf8");
      await semerEtLancer(page, page.url(), graphe, { delaiRunMs: 800_000 });
      const e = await etats(page);
      expect(Object.values(e).filter((n) => n.statut !== "termine" && n.id !== "note")).toEqual([]);

      // LE BILAN SE LIT SUR LA VUE, comme la personne le lit. L'essai du 2026-12-21 en tenait 51 sur 60 ;
      // un modèle qui n'entendrait pas la demande en tiendrait une ou deux.
      const tete = await page.locator('[data-id="eprouver"] .attic-modele-tete b').textContent();
      const [tenues, sur] = tete!.split("/").map(Number);
      expect(sur).toBe(60);
      expect(tenues, "le modèle n'entend pas la demande").toBeGreaterThan(30);
      await expect(page.locator('[data-id="ecoute"] audio[src]')).toHaveCount(1);

      // UNE AUTRE SÉANCE, LE MÊME DOSSIER : le modèle est relu, et rien ne se recalcule.
      await semerEtLancer(page, page.url(), graphe, { delaiRunMs: 200_000 });
      expect((await etats(page)).apprendre.message).toContain("déjà appris");
    });
  });
});
