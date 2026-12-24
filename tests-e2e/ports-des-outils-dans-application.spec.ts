// tests-e2e/ports-des-outils-dans-application.spec.ts — Retirer une entrée d'un outil, revenir à l'atelier : les autres câbles
// n'ont pas bougé.
//
// Seconde revue du 2026-12-24. Les câbles de l'atelier nomment les ports d'un outil par leur rang, et un port retiré faisait
// descendre tous les suivants. Les règles s'éprouvent dans `src/ui/ports-des-outils.test.ts`. CE QUI NE SE VOIT QUE D'ICI : le
// câble dessiné arrive bien sur la poignée du port qu'il nourrit, et non là où elle était avant.
import { expect, test, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5326);

const effet = (id: string, x: number, y: number) =>
  ({ id, type: "atelier", position: { x, y }, data: { ficheId: "reverberation", parametres: {} } });
const source = (id: string, y: number) =>
  ({ id, type: "atelier", position: { x: 0, y }, width: 220, height: 150, data: { ficheId: "oscillateur", parametres: {} } });
const cable = (id: string, s: string, c: string, sortie = 0, entree = 0) =>
  ({ id, source: s, target: c, sourceHandle: `out:${sortie}`, targetHandle: `in:${entree}`, type: "arete-personnalisee" });
const OUTIL = {
  id: "meta-trois", nom: "Trois voies", entrees: ["In 1", "In 2", "In 3"].map((nom) => ({ nom, type: "audio" })), sorties: [], mapSorties: [],
  mapEntrees: ["a", "b", "c"].map((noeudInterne) => ({ noeudInterne, portIndex: 0 })),
  sousNoeuds: ["a", "b", "c"].map((id, i) => effet(id, 0, i * 420)), sousAretes: [],
};

async function ouvrir(page: Page) {
  await page.addInitScript(([metas, encours]) => {
    if (localStorage.getItem("attic-encours")) return;
    localStorage.setItem("attic-metas", metas);
    localStorage.setItem("attic-encours", encours);
  }, [JSON.stringify([OUTIL]), JSON.stringify({
    date: "2026-01-01T00:00:00.000Z", viewport: { x: 60, y: 60, zoom: 1 }, metas: [OUTIL],
    nodes: [source("s1", 0), source("s2", 200), source("s3", 400), { id: "m", type: "atelier", position: { x: 500, y: 120 }, data: { ficheId: "meta-trois", parametres: {} } }],
    edges: [cable("e1", "s1", "m", 0, 0), cable("e2", "s2", "m", 0, 1), cable("e3", "s3", "m", 0, 2)],
  })]);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(devUrl);
  await expect(page.locator('.react-flow__node[data-id="m"]')).toBeVisible({ timeout: 30_000 });
}

/** Chaque câble, et le nom du port dont la poignée est au bout de son tracé, à quelques points près. */
const arrivees = (page: Page) => page.evaluate(() => {
  const ports = [...document.querySelectorAll('[data-id="m"] .attic-node-port')].map((p) => {
    const b = p.querySelector(".react-flow__handle")!.getBoundingClientRect();
    return { nom: p.querySelector(".attic-node-port-label")!.textContent, x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  return [...document.querySelectorAll<SVGGElement>(".react-flow__edge")].map((g) => {
    const trace = g.querySelector<SVGPathElement>("path.react-flow__edge-path")!;
    const bout = trace.getPointAtLength(trace.getTotalLength()).matrixTransform(trace.getScreenCTM()!);
    const proche = ports.reduce((a, b) => (Math.hypot(b.x - bout.x, b.y - bout.y) < Math.hypot(a.x - bout.x, a.y - bout.y) ? b : a));
    return `${g.getAttribute("data-id")} → ${proche.nom}${Math.hypot(proche.x - bout.x, proche.y - bout.y) > 12 ? " (de loin)" : ""}`;
  }).sort();
});

test("RETIRER UNE ENTRÉE D'UN OUTIL LAISSE LES AUTRES CÂBLES SUR LEUR PORT", async ({ page }) => {
  test.setTimeout(120_000);
  await ouvrir(page);
  await expect.poll(() => arrivees(page)).toEqual(["e1 → In 1", "e2 → In 2", "e3 → In 3"]);

  await page.locator('.react-flow__node[data-id="m"] .attic-node-nom').dblclick();
  await expect(page.locator('.react-flow__node[data-id="__fe-0"]')).toBeVisible();
  await page.locator('.react-flow__node[data-id="__fe-0"]').click({ position: { x: 12, y: 12 } });
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await page.keyboard.press("Delete");
  await expect(page.locator('.react-flow__node[data-id="__fe-0"]')).toHaveCount(0);
  // LE JOURNAL RANGE LE CANEVAS UNE SECONDE ET DEMIE APRÈS LE GESTE : l'outil se range donc une fois avant qu'on en sorte.
  await page.waitForTimeout(2000);

  await page.locator(".attic-filariane button").first().click();
  await expect(page.locator('.react-flow__node[data-id="m"]')).toBeVisible();
  await expect.poll(() => arrivees(page), { message: "le câble de l'entrée retirée part, les autres gardent leur port" })
    .toEqual(["e2 → In 2", "e3 → In 3"]);
  await expect(page.locator('[data-id="m"] .attic-node-port-label')).toHaveText(["In 2", "In 3"]);

  // ET LA SÉANCE ROUVERTE LES REND ENCORE, l'outil compris.
  await page.waitForTimeout(2000);
  await page.reload();
  await expect(page.locator('.react-flow__node[data-id="m"]')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => arrivees(page)).toEqual(["e2 → In 2", "e3 → In 3"]);
});
