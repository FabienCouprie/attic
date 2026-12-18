// tests-e2e/billard-sonore-dans-application.spec.ts — Le billard sonore dans l'application.
//
// Le cas unitaire tient la simulation et les chocs ; celui-ci exerce le chemin réel dans Chromium :
// le nœud se lance, ses billes colorées et leur animation sont posées dans la vue, le lecteur s'ouvre
// au niveau d'écoute, et changer le nombre de billes par l'inspecteur puis relancer en ajoute une.
import { expect, test } from "@playwright/test";

import { etatDesNoeuds, relancerEtAttendre, semerEtLancer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5315);

const GRAPHE = JSON.stringify({
  nodes: [
    {
      id: "billard", type: "atelier", position: { x: 100, y: 100 },
      data: {
        ficheId: "billard-sonore",
        parametres: { "Billes": 4, "Vitesse": "Aléatoire", "Durée": 10, "Graine": 7 },
      },
    },
  ],
  edges: [],
});

test.describe("le billard sonore dans l'application", () => {
  test.setTimeout(120_000);

  test("rebondit à quatre billes colorées, montre son lecteur, puis suit le nombre de billes", async ({ page }) => {
    await semerEtLancer(page, devUrl, GRAPHE);
    const etat = (await etatDesNoeuds(page)).find((e) => e.id === "billard");
    expect(etat?.statut, etat?.cause ?? etat?.message ?? "").toBe("termine");
    expect(etat?.message).toMatch(/^4 billes · \d+ impacts · 10\.0 s · graine 7$/);

    const svg = page.locator('[data-id="billard"] .attic-node-vue-animation-inner svg');
    await expect(svg).toBeVisible();
    const billes = svg.locator("circle.billard-bille");
    expect(await billes.count()).toBe(4);
    const couleurs = await billes.evaluateAll((els) => els.map((el) => el.getAttribute("fill")));
    expect(new Set(couleurs).size).toBe(4);
    expect(await svg.locator('animate[attributeName="cx"]').count()).toBe(8);
    expect(await svg.locator('animate[attributeName="cx"]').first().getAttribute("dur")).toBe("10.000s");

    const lecteur = page.locator('[data-id="billard"] .attic-node-vue-animation audio');
    await expect(lecteur).toHaveCount(1);
    await expect.poll(() => lecteur.evaluate((el) => (el as HTMLAudioElement).readyState)).toBeGreaterThanOrEqual(1);
    await expect.poll(() => lecteur.evaluate((el) => (el as HTMLAudioElement).volume)).toBe(0.3);

    await page.locator('[data-id="billard"]').dispatchEvent("click");
    const inspecteur = page.locator('.inspecteur[data-noeud="billard"]');
    await inspecteur.waitFor();
    const nombre = inspecteur.locator('.inspecteur-range input[type="range"]').first();
    expect(await nombre.inputValue()).toBe("4");
    expect(await nombre.getAttribute("min")).toBe("2");
    expect(await nombre.getAttribute("max")).toBe("10");
    const vitesse = inspecteur.locator("select").first();
    await expect(vitesse.locator("option")).toHaveText(["Aléatoire", "Décroissante", "Croissante"]);

    await nombre.press("ArrowRight");
    expect(await nombre.inputValue()).toBe("5");
    await relancerEtAttendre(page);
    const etatCinq = (await etatDesNoeuds(page)).find((e) => e.id === "billard");
    expect(etatCinq?.statut, etatCinq?.cause ?? etatCinq?.message ?? "").toBe("termine");
    expect(etatCinq?.message).toMatch(/^5 billes · \d+ impacts · 10\.0 s · graine 7$/);
    expect(await page.locator('[data-id="billard"] .attic-node-vue-animation-inner circle.billard-bille').count()).toBe(5);
  });
});
