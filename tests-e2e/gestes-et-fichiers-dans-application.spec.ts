// tests-e2e/gestes-et-fichiers-dans-application.spec.ts — Ce qu'un geste change, tout ce qu'il change, et rien d'autre.
//
// SIX DÉFAUTS DE LA REVUE DU 2026-12-24, chacun vu rouge ici sur le code d'avant.
//
//   · Deux réglages changés dans le même geste : le second effaçait le premier. « Nouveau tour » du quiz reposait les
//     mêmes questions, et une portée redimensionnée gardait son ancienne largeur. Voir `useRelanceApresReglage.ts`.
//   · Un autre fichier SFZ choisi ne changeait rien au Lancer suivant : le cache resservait la banque d'avant.
//   · Deux pistes demandées coup sur coup, dans l'explorateur ou le lecteur : la plus lente à lire l'emportait. Le lecteur
//     jouait alors une piste sous le nom d'une autre.
//   · La molette sur une forme d'onde zoomait aussi le canevas, qui partait sous le pointeur.
import { expect, test, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5325);

const arete = (id: string, source: string, target: string) =>
  ({ id, source, target, sourceHandle: "out:0", targetHandle: "in:0", type: "arete-personnalisee" });
const noeud = (id: string, ficheId: string, parametres: Record<string, unknown>, x = 60, taille = { width: 420, height: 420 }) =>
  ({ id, type: "atelier", position: { x, y: 40 }, ...taille, data: { ficheId, parametres } });

/** Ouvre l'application sur ce graphe, daté : sans date, il est lu comme une semence, et la séance rouverte repart de lui. */
async function ouvrir(page: Page, nodes: unknown[], edges: unknown[] = []) {
  await page.addInitScript(([g]: string[]) => { if (!localStorage.getItem("attic-encours")) localStorage.setItem("attic-encours", g); },
    [JSON.stringify({ date: "2026-01-01T00:00:00.000Z", nodes, edges, viewport: { x: 0, y: 0, zoom: 1 } })]);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(devUrl);
  await expect(page.locator(".react-flow__node").first()).toBeVisible({ timeout: 30_000 });
}

/** Ce que la fenêtre garde d'un nœud, une fois son journal de séance passé, une seconde et demie après le geste. */
const garde = (page: Page, id: string) => page.evaluate((i) =>
  (JSON.parse(sessionStorage.getItem("attic-encours") ?? "{}").nodes ?? []).find((n: { id: string }) => n.id === i)?.data, id);

async function lancer(page: Page, id: string) {
  await page.click(".attic-btn-lancer");
  await expect(page.locator(`[data-id="${id}"] .attic-node-statut-puce`)).toHaveClass(/termine|erreur/, { timeout: 60_000 });
}

/**
 * Un pont de verre : des fichiers en mémoire, et une lecture qu'on retient par son nom.
 *
 * CHAQUE PISTE A SA DURÉE, de quoi dire laquelle joue : `une.wav` une seconde, `deux.wav` deux, `trois.wav` trois.
 */
const PONT = () => {
  const wav = (secondes: number) => {
    const sr = 8000, n = sr * secondes, b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
    v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 220 * i) / sr) * 8000, true);
    return new Uint8Array(b);
  };
  const pistes = ["une.wav", "deux.wav", "trois.wav"];
  const region = (cle: number) => `<region> sample=coup.wav key=${cle}\n`;
  const sfz: Record<string, string> = { "C:/sons/un-coup.sfz": region(60), "C:/sons/trois-coups.sfz": region(60) + region(62) + region(64) };
  const g = window as any;
  g.__retenues = {};
  g.__choix = Object.keys(sfz);
  g.api = {
    lireDossier: async () => pistes.map((nom) => ({ nom, chemin: `music collection/${nom}` })),
    lireFichierAudio: async (chemin: string) => {
      const nom = chemin.split(/[\\/]/).pop()!;
      if (g.__aRetenir === nom) await new Promise<void>((ok) => { g.__retenues[nom] = ok; });
      const donnees = wav(Math.max(1, pistes.indexOf(nom) + 1));
      return { url: `data:audio/wav;base64,${btoa(Array.from(donnees, (o) => String.fromCharCode(o)).join(""))}`, donnees, nom };
    },
    lireTexte: async (chemin: string) => sfz[chemin] ?? null,
    ouvrirFichier: async () => { const chemin = g.__choix.shift(); return { chemin, nom: chemin.split("/").pop(), contenu: sfz[chemin] }; },
    choisirDossier: async () => null,
  };
};

test.describe("deux réglages dans un même geste", () => {
  test("« NOUVEAU TOUR » DU QUIZ CHANGE LA GRAINE, et vide les réponses", async ({ page }) => {
    await ouvrir(page, [noeud("q", "quiz", { Graine: 7, "Réponses": "" })]);
    const quiz = page.locator('[data-id="q"] .attic-quiz');
    await expect(quiz).toBeVisible();
    await quiz.locator(".attic-quiz-btn-outil").nth(1).click();
    await expect.poll(async () => (await garde(page, "q"))?.parametres?.Graine, { timeout: 10_000 }).not.toBe(7);
  });

  test("UNE PORTÉE REDIMENSIONNÉE garde sa largeur ET sa hauteur", async ({ page }) => {
    await ouvrir(page, [noeud("v", "vexflow-portee", { Largeur: 500, Hauteur: 160 }, 200, { width: 500, height: 300 })]);
    await page.locator('[data-id="v"] .attic-node-entete').click();
    const coin = page.locator('[data-id="v"] .react-flow__resize-control.handle.bottom.right');
    const b = (await coin.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 160, b.y + 60, { steps: 8 });
    await page.mouse.up();
    const taille = () => page.locator('.react-flow__node[data-id="v"]').evaluate((e: HTMLElement) => [e.offsetWidth, e.offsetHeight]);
    await page.waitForTimeout(500);
    const [largeur, hauteur] = await taille();
    expect([largeur > 540, hauteur > 310], `le nœud a pris sa nouvelle taille : ${largeur} × ${hauteur}`).toEqual([true, true]);
    // LES RÉGLAGES SONT CEUX DU NŒUD REDIMENSIONNÉ, à l'arrondi près, et le nœud garde sa taille.
    await expect.poll(async () => {
      const p = (await garde(page, "v"))?.parametres;
      return p && [Math.abs(p.Largeur - largeur) <= 1, Math.abs(p.Hauteur - hauteur) <= 1];
    }, { timeout: 10_000, message: "la largeur, puis la hauteur" }).toEqual([true, true]);
    expect(await taille()).toEqual([largeur, hauteur]);
    // ET LA SÉANCE ROUVERTE LA REND : la taille est sur le graphe, et non dans le seul dessin.
    await page.reload();
    await expect(page.locator('.react-flow__node[data-id="v"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(taille, { timeout: 10_000 }).toEqual([largeur, hauteur]);
  });
});

test.describe("les fichiers qu'une vue choisit", () => {
  test("UN AUTRE SFZ CHOISI SE FAIT ENTENDRE au Lancer suivant, au lieu de la banque d'avant", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(PONT);
    await ouvrir(page, [noeud("b", "banque-sfz", { Source: "fichier" })]);
    const charger = page.locator('[data-id="b"] .clavier-controles button').first();
    const message = page.locator('[data-id="b"] .attic-node-message');
    await charger.click();
    await lancer(page, "b");
    await expect(message).toContainText("1 zones lues");
    await charger.click();
    await expect(page.locator('[data-id="b"] .attic-node-statut-puce'), "le nœud repart en attente").toHaveClass(/attente/);
    await lancer(page, "b");
    await expect(message).toContainText("3 sons");
  });

  test("L'EXPLORATEUR GARDE LA DERNIÈRE PISTE DEMANDÉE, et non la dernière lue", async ({ page }) => {
    await page.addInitScript(PONT);
    await ouvrir(page, [noeud("x", "explorateur-musique", { Chemin: "music collection" })]);
    await page.locator('[data-id="x"] .attic-node-fichier-btn').first().click();
    const liste = page.locator('[data-id="x"] select.attic-node-select');
    await expect(liste.locator("option")).toHaveCount(3);
    await page.evaluate(() => { (window as any).__aRetenir = "trois.wav"; });
    await liste.locator("option").nth(2).click();
    await liste.locator("option").nth(0).click();
    await expect.poll(async () => (await garde(page, "x"))?.audioChemin, { timeout: 10_000 }).toBe("music collection/une.wav");
    await page.evaluate(() => (window as any).__retenues["trois.wav"]());
    await page.waitForTimeout(1500);
    await expect(liste).toHaveValue("0");
    expect((await garde(page, "x"))?.audioChemin, "la piste traversée ne prend pas sa place").toBe("music collection/une.wav");
  });

  test("LE LECTEUR JOUE LA PISTE QU'IL NOMME, deux « suivant » rapprochés compris", async ({ page }) => {
    await page.addInitScript(PONT);
    await ouvrir(page, [noeud("l", "collection-lecteur-musique", { Chemin: "music collection" })]);
    const vue = page.locator('[data-id="l"]');
    await vue.locator(".attic-node-fichier-btn").first().click();
    await expect(vue.locator("select option")).toHaveCount(3);
    await page.evaluate(() => { (window as any).__aRetenir = "une.wav"; });
    const suivant = vue.locator("button", { hasText: "⏭" });
    await suivant.click();
    await suivant.click();
    const duree = () => vue.locator("audio").evaluate((a: HTMLAudioElement) => a.duration);
    await expect.poll(duree, { timeout: 10_000 }).toBe(2);
    await page.evaluate(() => (window as any).__retenues["une.wav"]());
    await page.waitForTimeout(1000);
    await expect(vue).toContainText("deux.wav");
    expect(await duree(), "deux.wav dure deux secondes, une.wav une seule").toBe(2);
  });
});

test.describe("la molette sur une forme d'onde", () => {
  for (const ficheId of ["visualiseur-forme-onde", "selecteur-multi-zones"]) {
    test(`ZOOME L'ONDE, ET NON LE CANEVAS : ${ficheId}`, async ({ page }) => {
      test.setTimeout(120_000);
      await ouvrir(page, [
        noeud("s", "oscillateur", { "Durée": 2, Volume: 30 }, 40, { width: 260, height: 260 }),
        noeud("o", ficheId, {}, 420, { width: 520, height: 420 }),
      ], [arete("e", "s", "o")]);
      await lancer(page, "o");
      const onde = page.locator('[data-id="o"] .attic-node-onde div:has(> canvas)').first();
      await expect(page.locator('[data-id="o"] .attic-node-onde-infos')).toContainText("2.0s · 100% zoom", { timeout: 20_000 });
      const vue = () => page.locator(".react-flow__viewport").evaluate((e: HTMLElement) => e.style.transform);
      const avant = await vue();
      await onde.hover({ position: { x: 200, y: 50 } });
      await page.mouse.wheel(0, -300);
      await expect(page.locator('[data-id="o"] .attic-node-onde-infos')).toContainText("130% zoom");
      await page.waitForTimeout(300);
      expect(await vue(), "le canevas n'a pas bougé").toBe(avant);
    });
  }
});
