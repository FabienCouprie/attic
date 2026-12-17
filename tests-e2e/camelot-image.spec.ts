// tests-e2e/camelot-image.spec.ts — La roue de Camelot montre son image dans le nœud.
//
// La sortie du nœud est `[Audio, MIDI, Image]`. Le MIDI est un File placé avant l'image, et le
// correctif ne regardait que le premier File de la liste : l'image restait introuvable, le nœud
// n'affichait plus la roue. Ce cas mène le nœud dans l'application réelle et mesure l'image rendue.
import { test, expect } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";
import { etatDesNoeuds, semerEtLancer } from "./pilote-graphe";

const devUrl = serveurDeVerification(5305);

test("Roue de Camelot : la roue s'affiche dans le nœud après le run", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  const graphe = {
    nodes: [{ id: "camelot", position: { x: 200, y: 100 }, data: { ficheId: "camelot", parametres: {} } }],
    edges: [],
  };
  await semerEtLancer(page, devUrl, JSON.stringify(graphe));

  const etats = await etatDesNoeuds(page);
  expect(etats).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: "camelot", statut: "termine" }),
  ]));

  const image = page.locator('.react-flow__node[data-id="camelot"] .attic-node-songsee img');
  await expect(image).toHaveCount(1);
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  expect(await image.getAttribute("src")).toMatch(/^blob:/);
});
