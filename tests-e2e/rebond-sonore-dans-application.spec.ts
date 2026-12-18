// tests-e2e/rebond-sonore-dans-application.spec.ts — Le rebond sonore dans l'application.
//
// Le cas unitaire tient la trajectoire, les fréquences et la séquence ; celui-ci exerce le chemin réel
// dans Chromium : le nœud se lance, l'animation SVG est posée dans sa vue, le lecteur de l'audio
// s'ouvre au niveau d'écoute, et changer la vitesse puis relancer change le tracé affiché.
import { expect, test } from "@playwright/test";

import { etatDesNoeuds, relancerEtAttendre, semerEtLancer } from "./pilote-graphe";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5314);

const GRAPHE = JSON.stringify({
  nodes: [
    {
      id: "rebond", type: "atelier", position: { x: 100, y: 100 },
      data: {
        ficheId: "rebond-sonore",
        parametres: { "Vitesse": "Aléatoire", "Durée": 10, "Graine": 7 },
      },
    },
  ],
  edges: [],
});

test.describe("le rebond sonore dans l'application", () => {
  test.setTimeout(120_000);

  test("rebondit, montre son animation et son lecteur, puis suit un changement de vitesse", async ({ page }) => {
    await semerEtLancer(page, devUrl, GRAPHE);
    const etat = (await etatDesNoeuds(page)).find((e) => e.id === "rebond");
    expect(etat?.statut, etat?.cause ?? etat?.message ?? "").toBe("termine");
    expect(etat?.message).toMatch(/^\d+ rebonds · 10\.0 s · graine 7$/);

    const svg = page.locator('[data-id="rebond"] .attic-node-vue-animation-inner svg');
    await expect(svg).toBeVisible();
    expect(await svg.locator("rect").count()).toBe(2);
    const cx = svg.locator('animate[attributeName="cx"]');
    expect(await cx.count()).toBe(2);
    expect(await cx.first().getAttribute("dur")).toBe("10.000s");
    const keyTimes = (await cx.first().getAttribute("keyTimes") ?? "").split(";");
    expect(keyTimes.length).toBeGreaterThan(2);
    expect(keyTimes[0]).toBe("0.000000");
    expect(keyTimes[keyTimes.length - 1]).toBe("1.000000");
    const avant = await cx.first().getAttribute("values");

    const lecteur = page.locator('[data-id="rebond"] .attic-node-vue-animation audio');
    await expect(lecteur).toHaveCount(1);
    await expect.poll(() => lecteur.evaluate((el) => (el as HTMLAudioElement).readyState)).toBeGreaterThanOrEqual(1);
    await expect.poll(() => lecteur.evaluate((el) => (el as HTMLAudioElement).volume)).toBe(0.3);

    await page.locator('[data-id="rebond"]').dispatchEvent("click");
    const inspecteur = page.locator('.inspecteur[data-noeud="rebond"]');
    await inspecteur.waitFor();
    const vitesse = inspecteur.locator("select").first();
    await expect(vitesse.locator("option")).toHaveText(["Aléatoire", "Décroissante", "Croissante"]);
    const duree = inspecteur.locator('.inspecteur-range input[type="range"]').first();
    expect(await duree.inputValue()).toBe("10");
    expect(await duree.getAttribute("min")).toBe("10");
    expect(await duree.getAttribute("max")).toBe("60");

    await vitesse.selectOption({ label: "Décroissante" });
    await relancerEtAttendre(page);
    const apresEtat = (await etatDesNoeuds(page)).find((e) => e.id === "rebond");
    expect(apresEtat?.statut, apresEtat?.cause ?? apresEtat?.message ?? "").toBe("termine");
    const apres = await page.locator('[data-id="rebond"] .attic-node-vue-animation-inner svg animate[attributeName="cx"]').first().getAttribute("values");
    expect(apres).not.toBe(avant);
  });
});
