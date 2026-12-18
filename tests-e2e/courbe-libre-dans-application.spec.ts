// tests-e2e/courbe-libre-dans-application.spec.ts — La courbe libre, dessinée à la souris dans l'application.
//
// CE QUI NE SE TESTE PAS HORS REACT : le glissé d'un point sur un nœud mis à l'échelle par React
// Flow, le clic qui ajoute un point, le double-clic qui l'enlève, le bouton qui aplatit, et la
// persistance de tout cela dans l'en-cours puis après rechargement. Le calcul de la courbe est tenu
// par `audio/courbe-libre.test.ts` ; ici on vérifie le geste entier.
import { expect, test, type Page } from "@playwright/test";

import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5311);

const POINTS_DEFAUT = "0:0.5;0.25:0.5;0.5:0.5;0.75:0.5;1:0.5";

const graphe = JSON.stringify({
  nodes: [{
    id: "courbe", type: "atelier", position: { x: 80, y: 80 }, width: 300, height: 240,
    data: { ficheId: "courbe-libre", parametres: {} },
  }],
  edges: [],
  metas: [],
  viewport: { x: 0, y: 0, zoom: 1 },
});

async function ouvrir(page: Page) {
  await page.setViewportSize({ width: 1200, height: 800 });
  // La graine est posée par `evaluate` après le premier chargement, et non par `addInitScript` :
  // `addInitScript` se rejouerait au rechargement et écraserait le geste que l'on vérifie.
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 20000 });
  await page.evaluate(([g]) => { localStorage.setItem("attic-encours", g); }, [graphe] as const);
  await page.reload();
  await page.waitForSelector(".attic-app", { timeout: 20000 });
  await page.waitForSelector('[data-id="courbe"] .courbe-libre-zone', { timeout: 15000 });
  // Le journal de session n'écrase jamais un en-cours sans date : on retire la graine, comme dans
  // `zones-midi-dans-application.spec.ts`, pour que le geste soit écrit dans l'en-cours.
  await page.evaluate(() => localStorage.removeItem("attic-encours"));
}

interface EtatCourbe {
  points: { index: string | null; gauche: string; haut: string; etiquette: string | null }[];
  trace: string;
}

const lireEtat = (page: Page): Promise<EtatCourbe> => page.evaluate(() => {
  const zone = document.querySelector('[data-id="courbe"] .courbe-libre-zone');
  const points = [...document.querySelectorAll<HTMLElement>('[data-id="courbe"] .courbe-libre-point')];
  const trace = zone?.querySelector("path.attic-node-courbe-trace")?.getAttribute("d") ?? "";
  return {
    points: points.map((p) => ({
      index: p.dataset.index ?? null, gauche: p.style.left, haut: p.style.top,
      etiquette: p.getAttribute("aria-label"),
    })),
    trace,
  };
});

/** Attend que l'en-cours écrit par le journal porte des points où le point de x = 0,5 dépasse 0,8. */
async function attendrePointsEnregistres(page: Page) {
  await page.waitForFunction(() => {
    try {
      const g = JSON.parse(localStorage.getItem("attic-encours") ?? "") as {
        nodes?: { id?: string; data?: { parametres?: Record<string, unknown> } }[];
      };
      const texte = g.nodes?.find((n) => n.id === "courbe")?.data?.parametres?.Points;
      if (typeof texte !== "string") return false;
      return texte.split(";").some((morceau) => {
        const [x, y] = morceau.split(":").map(Number);
        return Math.abs(x - 0.5) < 0.01 && y > 0.8;
      });
    } catch { return false; }
  }, undefined, { timeout: 10000 });
}

test("une courbe libre part plate, se déforme au glissé, survit au rechargement et se réinitialise", async ({ page }) => {
  test.setTimeout(120_000);
  await ouvrir(page);

  // ── Départ : cinq points sur une ligne plate à 0,5, et le tracé plat. ──
  const initial = await lireEtat(page);
  expect(initial.points).toHaveLength(5);
  expect(initial.points.map((p) => p.gauche)).toEqual(["0%", "25%", "50%", "75%", "100%"]);
  expect(initial.points.every((p) => p.haut === "50%")).toBe(true);
  expect(initial.trace.length).toBeGreaterThan(100);

  // ── On tire le point du milieu vers le haut du tracé. ──
  const zone = await page.locator('[data-id="courbe"] .courbe-libre-zone').boundingBox();
  if (!zone) throw new Error("la zone de tracé n'est pas affichée");
  const point = await page.locator('[data-id="courbe"] .courbe-libre-point[data-index="2"]').boundingBox();
  if (!point) throw new Error("le point du milieu n'est pas affiché");
  await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
  await page.mouse.down();
  await page.mouse.move(point.x + point.width / 2, zone.y + zone.height * 0.1, { steps: 6 });
  await page.mouse.up();

  const deforme = await lireEtat(page);
  expect(deforme.points).toHaveLength(5);
  const hautMilieu = parseFloat(deforme.points[2].haut);
  expect(hautMilieu).toBeLessThan(15);
  expect(hautMilieu).toBeGreaterThan(5);
  expect(deforme.trace).not.toBe(initial.trace);
  expect(deforme.points[0].haut).toBe("50%");
  expect(deforme.points[4].haut).toBe("50%");

  // ── Le geste est écrit dans l'en-cours, puis relu après rechargement. ──
  await attendrePointsEnregistres(page);
  const brut = await page.evaluate(() => JSON.parse(localStorage.getItem("attic-encours") ?? "{}") as {
    nodes?: { id?: string; data?: { parametres?: Record<string, unknown> } }[];
  });
  const texte = String(brut.nodes?.find((n) => n.id === "courbe")?.data?.parametres?.Points ?? "");
  expect(texte).not.toBe(POINTS_DEFAUT);
  expect(texte).toContain("0.5:");
  await page.reload();
  await page.waitForSelector('[data-id="courbe"] .courbe-libre-zone', { timeout: 15000 });
  const relu = await lireEtat(page);
  expect(relu.points).toHaveLength(5);
  expect(parseFloat(relu.points[2].haut)).toBeLessThan(15);
  expect(relu.trace).not.toBe(initial.trace);

  // ── Un clic sur le tracé ajoute un point intérieur, un double-clic l'enlève. ──
  const zoneApres = await page.locator('[data-id="courbe"] .courbe-libre-zone').boundingBox();
  if (!zoneApres) throw new Error("la zone de tracé a disparu après rechargement");
  await page.mouse.click(zoneApres.x + zoneApres.width * 0.375, zoneApres.y + zoneApres.height / 2);
  const ajoute = await lireEtat(page);
  expect(ajoute.points).toHaveLength(6);
  expect(Math.abs(parseFloat(ajoute.points[2].gauche) - 37.5)).toBeLessThan(1);
  await page.locator('[data-id="courbe"] .courbe-libre-point[data-index="2"]').dblclick();
  const retire = await lireEtat(page);
  expect(retire.points).toHaveLength(5);

  // ── Le bouton de remise à plat rend les cinq points à 0,5 et la ligne plate. ──
  await page.locator('[data-id="courbe"] .courbe-libre-aplatir').click();
  const plat = await lireEtat(page);
  expect(plat.points).toHaveLength(5);
  expect(plat.points.every((p) => p.haut === "50%")).toBe(true);
  expect(plat.trace).toBe(initial.trace);

  // ── Le nœud s'exécute dans l'application : il termine et annonce sa courbe plate. ──
  await page.locator("button.attic-btn-lancer").first().click({ timeout: 15000 });
  await page.waitForSelector('[data-id="courbe"] .attic-node-statut-puce.termine', { timeout: 30000 });
  const message = await page.locator('[data-id="courbe"] .attic-node-message').innerText();
  expect(message).toContain("2000 valeurs");
  expect(message).toContain("10.0 s");
});
