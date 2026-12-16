// tests-e2e/meta-survol-theme.spec.ts — Les actions des méta-composants prennent la couleur de survol du thème.
//
// Le libellé seul change de couleur : le fond reste celui du bouton survolé. En plan technique
// (data-theme="black") le texte passe au jaune #f2d600 ; en thème violet, qui est le mode sombre
// par défaut, il passe à l'orange #ff9f43 de l'onde, comme les noms du catalogue.
import { expect, test } from "@playwright/test";

import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5312);

async function verifierSurvol(page: import("@playwright/test").Page, attendu: string) {
  const boutons = page.locator(".attic-meta-actions button");
  expect(await boutons.count(), "les trois actions des méta-composants doivent être là").toBe(3);
  for (let i = 0; i < 3; i++) {
    const bouton = boutons.nth(i);
    await bouton.hover();
    await expect.poll(() => bouton.evaluate((e) => getComputedStyle(e).color)).toBe(attendu);
  }
  // Les icônes de la barre du haut suivent la même règle : le trait de l'icône prend la couleur.
  const icone = page.locator(".attic-barre-outils .attic-btn-icon").first();
  expect(await icone.count(), "la barre du haut doit porter des icônes").toBe(1);
  await icone.hover();
  await expect.poll(() => icone.locator("svg").evaluate((e) => getComputedStyle(e).color)).toBe(attendu);
}

test("les actions des méta-composants et les icônes de la barre du haut passent au jaune ou à l'orange au survol", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(devUrl, { timeout: 90_000 });
  await page.waitForSelector(".attic-meta-actions button", { timeout: 20_000 });

  // Plan technique : le thème que l'application pose au premier lancement.
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("black");
  await verifierSurvol(page, "rgb(242, 214, 0)");

  // Le bouton de thème bascule vers le mode sombre violet.
  await page.locator('button[aria-label^="Changer de thème"]').click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme ?? "")).toBe("");
  await verifierSurvol(page, "rgb(255, 159, 67)");
});
