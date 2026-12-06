// tests-e2e/ouverture-sans-reecriture.spec.ts — Ouvrir un projet ne l'écrit pas : ni le battement de la
// sauvegarde automatique ni la fermeture ne réécrivent un fichier que personne n'a touché.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE DU DÉPÔT LE 2026-12-06 ═══
//
// La sauvegarde automatique compare ce qu'elle écrirait à ce qu'elle a écrit en dernier, et l'import
// ne lui disait rien de ce qu'il venait d'ouvrir. Trente secondes après l'ouverture, ou à la
// fermeture de la fenêtre, elle réécrivait donc le fichier, tel que cette version d'Attic le comprend :
//
//   · un projet d'un format plus récent y perdait ce que cette version ne lit pas, alors que le
//     rapport de chargement venait de dire « Enregistrer par-dessus l'effacerait définitivement » ;
//   · et un fichier illisible devenait le fichier courant AVANT d'être analysé : le projet resté à
//     l'écran, celui d'avant, s'écrivait dedans.
//
// L'OUVERTURE CORRIGÉE, LA PERTE N'ÉTAIT QUE REPORTÉE : la séance reprise au lancement suivant
// revenait avec son fichier, et le premier battement l'écrivait. Mesuré ici même, sur le cas 2.
//
// ═══ CE QUE CETTE ÉPREUVE TIENT, dans l'application construite, profil et dossier jetables ═══
//
// 1. Un projet ouvert par le dialogue reste, octet pour octet, ce qu'il était après un battement
//    entier. Puis un nœud est déplacé, et la sauvegarde automatique l'écrit : elle n'est pas coupée.
// 2. Un projet d'un format futur garde ce qu'Attic n'a pas compris, après un battement, après la
//    fermeture de la fenêtre, et un battement après le lancement suivant, sur le même profil.
// 3. Un fichier illisible ouvert par-dessus un projet ne reçoit rien à la fermeture, et le projet
//    ouvert garde son fichier.
// 4. Les exemples livrés, ouverts tour à tour depuis une copie, restent ce qu'ils étaient.
//
// LES FICHIERS SONT ÉCRITS SUR UNE LIGNE, comme Attic ne les écrit jamais : toute réécriture se voit
// aux octets, même celle qui ne changerait rien au sens.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { PERIODE_SAUVEGARDE_MS } from "../src/ui/sauvegarde-auto";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const EXEMPLE = join(RACINE, "exemples", "un-synthe-et-sa-bulle-d-effets.json");
const BOUTON_IMPORTER = 'button[aria-label^="Importer un projet"], button[aria-label^="Import a project"]';
/** Un battement entier de la sauvegarde automatique, et de quoi laisser son écriture finir. */
const UN_BATTEMENT = PERIODE_SAUVEGARDE_MS + 5_000;

type Noeud = { id: string; position: { x: number; y: number }; data: Record<string, unknown> };
type Projet = Record<string, unknown> & { nodes: Noeud[]; viewport?: unknown };

/** Un exemple livré, sous une vue qui laisse « ecoute » à l'écran : c'est lui que le cas 1 déplace. */
function projet(): Projet {
  const g = JSON.parse(readFileSync(EXEMPLE, "utf8")) as Projet;
  g.viewport = { x: -200, y: 40, zoom: 0.55 };
  return g;
}

/** L'application, ses dialogues d'ouverture servis dans l'ordre, ses alertes recueillies. */
async function lancer(profil: string, ouvrir: string[]) {
  const app = await electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`],
    env: { ...process.env, NODE_ENV: "test", ATTIC_SANS_MAJ: "1" },
  });
  await app.evaluate(({ dialog }, fichiers) => {
    const aOuvrir = [...fichiers];
    const d = dialog as unknown as Record<string, unknown>;
    d.showOpenDialog = async () => {
      const p = aOuvrir.shift();
      return p ? { canceled: false, filePaths: [p] } : { canceled: true, filePaths: [] };
    };
    // AUCUN DIALOGUE D'ENREGISTREMENT NE DOIT S'OUVRIR : annulé, il n'écrit rien.
    d.showSaveDialog = async () => ({ canceled: true });
  }, ouvrir);
  const page = await app.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  // LES ALERTES SONT RECUEILLIES ET NON AFFICHÉES : une boîte modale arrêterait l'épreuve.
  await page.evaluate(() => {
    const w = window as unknown as { __alertes__: string[]; alert: (m: unknown) => void };
    w.__alertes__ = [];
    w.alert = (m) => { w.__alertes__.push(String(m)); };
  });
  return { app, page };
}

const alertes = (page: Page) => page.evaluate(() => (window as unknown as { __alertes__: string[] }).__alertes__);
const fichierCourant = (page: Page) => page.evaluate(() => sessionStorage.getItem("attic-current-file-path"));

/** Ouvre par le bouton de la barre, donc par le dialogue du processus principal. */
const ouvrir = (page: Page) => page.locator(BOUTON_IMPORTER).first().click();

/** Ouvre un projet et attend qu'il soit posé. */
async function ouvrirLeProjet(page: Page) {
  await ouvrir(page);
  await page.waitForSelector('.react-flow__node[data-id="ecoute"]', { timeout: 30_000 });
  await page.waitForTimeout(1000);
}

/**
 * Ferme la fenêtre comme on la ferme, et attend qu'elle soit partie.
 *
 * C'EST LA FERMETURE QUI SAUVEGARDE : le processus principal l'interrompt, demande l'écriture, puis
 * détruit la fenêtre. Voir `electron/fermeture-sauvegarde.cjs`.
 */
async function fermerLaFenetre(app: ElectronApplication, page: Page) {
  const partie = page.waitForEvent("close", { timeout: 20_000 });
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.close(); });
  await partie;
  await app.close().catch(() => { /* la dernière fenêtre fermée a déjà fait quitter l'application */ });
}

/** Ce qu'un fichier relu porte encore, en une ligne de journal. */
function dit(texte: string): string {
  try {
    const p = JSON.parse(texte) as Projet;
    return `format ${String(p.formatVersion)}, ${p.nodes.length} nœuds, champ du futur ${"champDuFutur" in p ? "gardé" : "absent"}`;
  } catch { return "illisible"; }
}

const retirer = (...dossiers: string[]) => {
  for (const d of dossiers) {
    try { rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* retiré plus tard */ }
  }
};

/**
 * La demande que le processus principal envoie à la fermeture, sans fermer : elle appelle ce que le
 * battement appelle, et permet d'éprouver beaucoup de fichiers sans attendre trente secondes chacun.
 */
const demanderLaSauvegarde = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.webContents.send("fermeture:sauvegarder"); });

const REECRIT = [
  "",
  "LA SAUVEGARDE AUTOMATIQUE A RÉÉCRIT UN FICHIER QUE PERSONNE N'A TOUCHÉ.",
  "",
  "L'import doit lui dire ce qu'il vient d'ouvrir (`ouvertureANoterRef` de `ui/hooks/usePersistance.ts`),",
  "et ce que l'affichage pose de lui-même après l'ouverture, la vue et la taille des nœuds, ne doit pas",
  "passer pour une modification (`contenuEtRendu` de `ui/sauvegarde-auto.ts`). Au lancement suivant,",
  "c'est l'en-cours qui dit que son fichier le porte déjà (`enCoursMarque`, lu par `ui/hooks/useEnCours.ts`).",
  "",
].join("\n");

test.describe("ouvrir un projet ne l'écrit pas", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(240_000);

  test("UN PROJET OUVERT RESTE CE QU'IL ÉTAIT APRÈS UN BATTEMENT, et la sauvegarde écrit dès qu'on y touche", async () => {
    const d = mkdtempSync(join(tmpdir(), "attic-ouverture-"));
    const profil = mkdtempSync(join(tmpdir(), "attic-ouverture-profil-"));
    const fichier = join(d, "projet.json");
    const avant = JSON.stringify(projet());
    writeFileSync(fichier, avant, "utf8");
    const { app, page } = await lancer(profil, [fichier]);
    try {
      await ouvrirLeProjet(page);
      expect(await fichierCourant(page), "le projet ouvert par le dialogue a son fichier").toBe(fichier);
      await page.waitForTimeout(UN_BATTEMENT);
      expect(readFileSync(fichier, "utf8") === avant, REECRIT).toBe(true);

      // ── ET ELLE N'EST PAS COUPÉE : un nœud déplacé s'écrit au battement suivant. ──
      const entete = page.locator('.react-flow__node[data-id="ecoute"] .attic-node-entete');
      const b = (await entete.boundingBox())!;
      // LA CONDITION DU GESTE, et de quoi la lire quand elle manque : ce qui est sous la souris, et la
      // taille de la fenêtre. Un point hors de la fenêtre ne rend aucun élément.
      const dessous = await page.evaluate(([x, y]) => {
        const e = document.elementFromPoint(x, y);
        return {
          noeud: e?.closest(".react-flow__node")?.getAttribute("data-id") ?? null,
          element: e ? `${e.tagName.toLowerCase()}.${String(e.className)}` : "aucun élément",
          fenetre: `${innerWidth} × ${innerHeight}`,
        };
      }, [b.x + 12, b.y + b.height / 2]);
      expect(dessous.noeud, [
        "le nœud à déplacer n'est pas sous la souris :",
        `en-tête en (${Math.round(b.x)}, ${Math.round(b.y)}), ${Math.round(b.width)} × ${Math.round(b.height)} ;`,
        `sous le point, ${dessous.element} ; fenêtre de ${dessous.fenetre}`,
      ].join(" ")).toBe("ecoute");
      await page.mouse.move(b.x + 12, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 72, b.y + b.height / 2 + 40, { steps: 8 });
      await page.mouse.up();
      let apres = avant;
      await expect.poll(() => {
        const t = readFileSync(fichier, "utf8");
        try { JSON.parse(t); apres = t; } catch { /* écriture en cours */ }
        return apres !== avant;
      }, { timeout: 50_000, message: "la sauvegarde automatique n'a pas écrit le nœud déplacé" }).toBe(true);
      const position = (texte: string) => (JSON.parse(texte) as Projet).nodes.find((n) => n.id === "ecoute")!.position;
      expect(position(apres), "le fichier écrit ne porte pas le déplacement").not.toEqual(position(avant));
      expect(await alertes(page), "une alerte a paru").toEqual([]);
    } finally {
      await app.close().catch(() => {});
      retirer(d, profil);
    }
  });

  test("UN PROJET D'UN FORMAT FUTUR GARDE CE QU'ATTIC N'A PAS COMPRIS, après un battement, après la fermeture et au lancement suivant", async () => {
    const d = mkdtempSync(join(tmpdir(), "attic-ouverture-futur-"));
    const profil = mkdtempSync(join(tmpdir(), "attic-ouverture-futur-profil-"));
    const fichier = join(d, "futur.json");
    const g = projet();
    g.formatVersion = 99;
    g.champDuFutur = { garde: "ce que cette version ne lit pas" };
    g.nodes[0].data.champDuFutur = "ni ceci";
    const avant = JSON.stringify(g);
    writeFileSync(fichier, avant, "utf8");
    const { app, page } = await lancer(profil, [fichier]);
    try {
      await ouvrirLeProjet(page);
      // LA CONDITION DU CAS : le rapport de chargement a dit le format, donc la perte est réelle.
      expect((await alertes(page)).join("\n"), "le rapport de chargement n'a pas dit le format futur").toContain("99");
      await page.waitForTimeout(UN_BATTEMENT);
      const battu = readFileSync(fichier, "utf8");
      console.log(`format futur, après un battement : ${dit(battu)}`);
      expect.soft(battu === avant, REECRIT).toBe(true);
      await fermerLaFenetre(app, page);
      const ferme = readFileSync(fichier, "utf8");
      console.log(`format futur, après la fermeture : ${dit(ferme)}`);
      expect(ferme === avant, `À LA FERMETURE.\n${REECRIT}`).toBe(true);

      // ── ET AU LANCEMENT SUIVANT : la séance reprise retrouve son fichier, et ne l'écrit pas non plus. ──
      const suite = await lancer(profil, []);
      try {
        await suite.page.waitForSelector('.react-flow__node[data-id="ecoute"]', { timeout: 30_000 });
        expect(await fichierCourant(suite.page), "la séance reprise n'a pas retrouvé son fichier : le cas ne prouverait rien").toBe(fichier);
        await suite.page.waitForTimeout(UN_BATTEMENT);
        const repris = readFileSync(fichier, "utf8");
        console.log(`format futur, un battement après le lancement suivant : ${dit(repris)}`);
        expect(repris === avant, `AU LANCEMENT SUIVANT.\n${REECRIT}`).toBe(true);
      } finally {
        await suite.app.close().catch(() => {});
      }
    } finally {
      await app.close().catch(() => {});
      retirer(d, profil);
    }
  });

  test("UN FICHIER ILLISIBLE NE DEVIENT PAS LE FICHIER COURANT : le projet ouvert ne s'écrit pas dedans", async () => {
    const d = mkdtempSync(join(tmpdir(), "attic-ouverture-casse-"));
    const profil = mkdtempSync(join(tmpdir(), "attic-ouverture-casse-profil-"));
    const fichier = join(d, "projet.json");
    const casse = join(d, "casse.json");
    const avant = JSON.stringify(projet());
    const illisible = '{"nodes": [ ceci n\'est pas du JSON';
    writeFileSync(fichier, avant, "utf8");
    writeFileSync(casse, illisible, "utf8");
    const { app, page } = await lancer(profil, [fichier, casse]);
    try {
      await ouvrirLeProjet(page);
      await ouvrir(page);
      await expect.poll(() => alertes(page), { timeout: 15_000, message: "le fichier illisible n'a pas été refusé" }).toHaveLength(1);
      expect(await page.locator('.react-flow__node[data-id="ecoute"]').count(), "le projet ouvert a quitté l'écran").toBe(1);
      await page.waitForTimeout(1000);
      expect.soft(await fichierCourant(page), "le fichier illisible est devenu le fichier courant").toBe(fichier);
      await fermerLaFenetre(app, page);
      const recu = readFileSync(casse, "utf8");
      console.log(`fichier illisible, après la fermeture : ${recu === illisible ? "intact" : `${recu.length} caractères, ${dit(recu)}`}`);
      expect(recu, [
        "",
        "LE PROJET RESTÉ À L'ÉCRAN S'EST ÉCRIT DANS LE FICHIER QU'ATTIC VENAIT DE REFUSER.",
        "",
        "Le fichier courant ne change qu'avec le graphe, jamais avant l'analyse : voir",
        "`ui/hooks/useImportProjet.ts`.",
        "",
      ].join("\n")).toBe(illisible);
      expect(readFileSync(fichier, "utf8") === avant, REECRIT).toBe(true);
    } finally {
      await app.close().catch(() => {});
      retirer(d, profil);
    }
  });

  // ═══ ET SUR TOUS LES EXEMPLES LIVRÉS, parce qu'un seul graphe ne dit rien des autres fiches ═══
  //
  // Ce qui fait réécrire un fichier ouvert, c'est tout ce qu'un nœud change de lui-même une fois
  // rendu. La taille mesurée en était un cas, trouvé par une sonde ; une fiche qui normaliserait un
  // champ enregistré à son montage en serait un autre, et ce balayage est ce qui le verrait.
  test("LES EXEMPLES LIVRÉS, OUVERTS TOUR À TOUR DEPUIS UNE COPIE, NE SONT PAS RÉÉCRITS", async () => {
    test.setTimeout(900_000);
    const d = mkdtempSync(join(tmpdir(), "attic-ouverture-exemples-"));
    const profil = mkdtempSync(join(tmpdir(), "attic-ouverture-exemples-profil-"));
    const noms = readdirSync(join(RACINE, "exemples")).filter((f) => f.endsWith(".json")).sort();
    expect(noms.length, "le dossier des exemples est vide : le cas ne prouverait rien").toBeGreaterThan(10);
    const copies = noms.map((nom) => {
      const copie = join(d, nom);
      writeFileSync(copie, readFileSync(join(RACINE, "exemples", nom)));
      return copie;
    });
    const { app, page } = await lancer(profil, copies);
    const reecrits: string[] = [];
    try {
      for (const [i, copie] of copies.entries()) {
        const avant = readFileSync(copie);
        await ouvrir(page);
        await expect.poll(() => fichierCourant(page), { timeout: 60_000, message: `${noms[i]} ne s'est pas ouvert` }).toBe(copie);
        // LE TEMPS QUE L'AFFICHAGE SE POSE : la vue, soixante millisecondes puis une animation, et la
        // taille de chaque nœud. Puis deux demandes : la première relève ce que l'affichage a posé.
        await page.waitForTimeout(1500);
        for (let k = 0; k < 2; k++) {
          await demanderLaSauvegarde(app);
          await page.waitForTimeout(600);
        }
        if (!readFileSync(copie).equals(avant)) reecrits.push(noms[i]);
      }
      console.log(`${noms.length} exemples ouverts, ${reecrits.length} réécrits${reecrits.length ? ` : ${reecrits.join(", ")}` : ""}`);
      expect(reecrits, REECRIT).toEqual([]);
    } finally {
      await app.close().catch(() => {});
      retirer(d, profil);
    }
  });
});
