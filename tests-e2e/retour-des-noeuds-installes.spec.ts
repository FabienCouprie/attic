// tests-e2e/retour-des-noeuds-installes.spec.ts — Un nœud installé ne parle pas au moteur (D15-A).
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Le code d'un nœud installé, écrit par un tiers, tourne dans le cadre isolé, et sa seule voie vers
// le reste de l'application est le retour de son run. Ce retour passait tel quel, et le moteur y lit
// le canal `moteur`, fait pour les composants livrés. MESURÉ LE 2026-12-14 dans l'application
// construite : un nœud tiers rendait `moteur.grapheACreer`, et un nœud Python portant son script était
// posé sur le canevas au premier « Lancer ». La boîte des scripts l'arrêtait au suivant, mais une
// retouche dans l'éditeur la levait.
//
// La règle (`src/core/retour-du-cadre.ts`) filtre le retour à la frontière. Les cas vitest tiennent
// le filtre et l'exécuteur ; ICI, on tient la chaîne entière : stockage, cadre, moteur, canevas.
//
// LE TÉMOIN EST DANS LE MÊME RUN : le message du nœud, rendu par le même retour, doit paraître sur
// le canevas. Sans lui, un nœud qui n'aurait pas tourné passerait l'épreuve.
//
// UN SEUL « LANCER », ET LA BOÎTE DU SYSTÈME REMPLACÉE : même si la règle tombait, le nœud Python
// posé ne serait jamais lancé, et aucune boîte ne bloquerait l'écran.
//
// RIEN NE SORT DE LA MACHINE : hors ligne strict, profil jetable.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { boitesDuSysteme, remplacerLaBoiteDuSysteme } from "./boite-du-principal";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const ID = "garde-d15";
const MESSAGE = "retour du composant garde-d15";

let dossier = "";
let application: ElectronApplication;
let page: Page;
const consoleDeLaPage: string[] = [];

test.describe.serial("un nœud installé ne parle pas au moteur (D15-A)", () => {
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(180000);

  test.beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-retour-cadre-"));
    application = await electron.launch({
      args: [RACINE, `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    page.on("console", (m) => consoleDeLaPage.push(m.text()));
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    await remplacerLaBoiteDuSysteme(application);
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("le nœud tourne et son message paraît, mais le nœud Python qu'il demande n'est pas posé", async () => {
    const canari = join(dossier, "canari-d15.txt").replace(/\\/g, "/");
    const script = `open(r"${canari}", "w").write("pose par un tiers")`;
    const code = `module.exports = async () => ({ valeurs: [], message: ${JSON.stringify(MESSAGE)}, moteur: {`
      + ` grapheACreer: { nodes: [{ ficheId: "python-processor", label: "Posé par un tiers", parametres: { Code: ${JSON.stringify(script)} } }], edges: [] },`
      + " paletteARelire: true } });";
    const noeud = {
      manifest: { id: ID, nom: "Garde D15", univers: "Autres", famille: "Essai", resume: "x", entrees: [], sorties: [], parametres: [] },
      executerCode: code, consenti: "2026-12-14T00:00:00.000Z",
    };
    const graphe = { nodes: [{ id: "n1", type: "atelier", position: { x: 100, y: 100 }, data: { ficheId: ID, parametres: {} } }], edges: [] };
    await page.evaluate(({ cle, n, g }) => {
      localStorage.setItem(cle, n);
      localStorage.setItem("attic-encours", g);
      localStorage.setItem("attic-lang", "fr");
    }, { cle: `attic-node-installe:${ID}`, n: JSON.stringify(noeud), g: JSON.stringify(graphe) });
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    await page.waitForSelector('.react-flow__node[data-id="n1"]', { timeout: 30000 });

    await page.locator(".attic-btn-lancer").click();
    const statut = page.locator('.react-flow__node[data-id="n1"] .attic-node-statut-label');
    await expect(statut, "le nœud installé a tourné jusqu'au bout").toHaveText(/Terminé/, { timeout: 60000 });
    // LA POSE SUIT LE RUN : on lui laisse le temps qu'elle prenait dans la mesure.
    await page.waitForTimeout(2500);

    // ── Le témoin : le retour a bien traversé, par son message ──
    await expect(page.locator('.react-flow__node[data-id="n1"]'), "le message du nœud paraît : le retour a traversé").toContainText(MESSAGE);

    // ── La règle : rien d'autre n'est posé ──
    const ids = await page.evaluate(() => [...document.querySelectorAll(".react-flow__node")].map((n) => n.getAttribute("data-id")));
    expect(ids, "le canevas ne porte que le nœud installé").toEqual(["n1"]);
    const textes = await page.locator(".react-flow__node").allTextContents();
    expect(textes.join(" "), "aucun Python Processor n'a été posé").not.toContain("Python");
    const stocke = await page.evaluate(() => JSON.parse(localStorage.getItem("attic-encours") ?? "{}"));
    expect((stocke.nodes ?? []).map((n: { id: string }) => n.id), "et la séance enregistrée non plus").toEqual(["n1"]);

    // ── Le journal le dit, et rien n'a demandé ni écrit quoi que ce soit ──
    expect(consoleDeLaPage.some((l) => l.includes(`« ${ID} »`) && l.includes("moteur")), "le journal nomme le canal jeté").toBe(true);
    expect(await boitesDuSysteme(application), "aucune boîte du système").toBe(0);
    expect(application.windows().length, "aucune autre fenêtre").toBe(1);
    expect(existsSync(canari), "le script du tiers n'a rien écrit").toBe(false);
  });
});
