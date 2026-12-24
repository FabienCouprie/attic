// tests-e2e/annuler-a-chaque-niveau.spec.ts — Ctrl+Z défait une action là où elle a été faite, dans
// l'atelier ou dans un outil, et chaque geste a son pas.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Revue du 2026-12-24, trois constats de la même famille. Un instantané ne disait pas de quel niveau de
// méta-composant il venait : Ctrl+Z juste après avoir ouvert un outil posait l'atelier DANS l'outil, dont le
// contenu était perdu à la sauvegarde suivante. Un câble supprimé seul, une note, un cadre et un dégroupage
// ne prenaient pas d'instantané : Ctrl+Z emportait l'action d'avant avec eux. Et supprimer un outil de la
// palette laissait des nœuds sans outil dans l'atelier, quand on était dans un autre.
//
// Les règles s'éprouvent sans écran dans `ui/hooks/annuler-entre-les-niveaux.test.ts` et
// `ui/hooks/supprimer-un-outil.test.ts`. CE QUI NE SE VOIT QUE D'ICI, c'est qu'elles soient BRANCHÉES : le
// double-clic qui ouvre un outil, le fil d'Ariane, la touche Suppr sur un câble, que React Flow retire
// lui-même, et la définition de l'outil telle qu'elle est écrite dans le stockage.
import { test, expect, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5323);

const noeud = (id: string, y: number, ficheId = "entree-audio") =>
  ({ id, type: "atelier", position: { x: 0, y }, data: { ficheId, parametres: {} } });
const outil = (id: string, nom: string, ...sousNoeuds: ReturnType<typeof noeud>[]) =>
  ({ id, nom, entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds, sousAretes: [] });

const METAS = [
  outil("meta-outil", "Outil d'essai", noeud("dedans-1", 0), noeud("dedans-2", 220)),
  outil("meta-autre", "Autre outil", noeud("coeur", 0)),
];
/** Deux outils, une source et une sortie câblées l'une à l'autre. */
const GRAPHE = {
  nodes: [noeud("o", 0, "meta-outil"), noeud("p", 160, "meta-autre"), noeud("source", 320), noeud("sortie", 620, "sortie-audio")],
  edges: [{ id: "cable", source: "source", target: "sortie", sourceHandle: "out:0", targetHandle: "in:0" }],
};
const RACINE = ["o", "p", "sortie", "source"];

const ids = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll(".react-flow__node")].map((n) => n.getAttribute("data-id")).sort());
const cables = (page: Page) => page.locator(".react-flow__edge").count();
/** Le fil d'Ariane, vide dans l'atelier. */
const fil = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll(".attic-filariane button")].slice(1).map((b) => b.textContent));
/** Les nœuds que la définition de l'outil porte dans le stockage, celle que le démarrage suivant relira. */
const auCatalogue = (page: Page, id: string) => page.evaluate((cle) => {
  const m = JSON.parse(localStorage.getItem(cle) ?? "null") as { sousNoeuds: { id: string }[] } | null;
  return m && m.sousNoeuds.map((n) => n.id).sort();
}, `attic-meta:${id}`);

/** Attend que la vue ne bouge plus : un clic visé pendant le recadrage tombe à côté. */
async function cadrageStable(page: Page) {
  let avant = "";
  await expect.poll(async () => {
    const maintenant = await page.evaluate(() =>
      (document.querySelector(".react-flow__viewport") as HTMLElement | null)?.style.transform ?? "");
    const stable = maintenant !== "" && maintenant === avant;
    avant = maintenant;
    return stable;
  }, { timeout: 15000, intervals: [400] }).toBe(true);
}

async function ouvrir(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(([g, m]: string[]) => {
    localStorage.setItem("attic-encours", g);
    for (const meta of JSON.parse(m)) localStorage.setItem(`attic-meta:${meta.id}`, JSON.stringify(meta));
  }, [JSON.stringify(GRAPHE), JSON.stringify(METAS)]);
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 20000 });
  await expect.poll(() => ids(page), { timeout: 15000 }).toEqual(RACINE);
  await cadrageStable(page);
}

const nom = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] .attic-node-nom`);

async function supprimer(page: Page, id: string) {
  await nom(page, id).click();
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await page.keyboard.press("Delete");
  await expect.poll(() => ids(page)).not.toContain(id);
}

/** Double-clic sur un nœud d'outil : le canevas montre son intérieur. */
async function entrer(page: Page, id: string, titre: string) {
  await nom(page, id).dblclick();
  await expect.poll(() => fil(page)).toEqual([titre]);
  await cadrageStable(page);
}

async function remonter(page: Page) {
  await page.locator(".attic-filariane button").first().click();
  await expect.poll(() => fil(page)).toEqual([]);
  await cadrageStable(page);
}

test.describe("Ctrl+Z d'un niveau à l'autre", () => {
  test.setTimeout(120000);

  test("JUSTE APRÈS AVOIR OUVERT UN OUTIL, il défait dans l'atelier, et l'outil garde son contenu", async ({ page }) => {
    await ouvrir(page);
    await supprimer(page, "source");
    await entrer(page, "o", "Outil d'essai");
    expect(await ids(page)).toEqual(["dedans-1", "dedans-2"]);

    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page), { message: "l'atelier revient avec le nœud supprimé" }).toEqual(RACINE);
    expect(await fil(page), "l'atelier s'affichait DANS l'outil").toEqual([]);
    // L'aller-retour range le canevas à sa place : c'est lui qui écrasait l'outil.
    await cadrageStable(page);
    await entrer(page, "o", "Outil d'essai");
    expect(await ids(page), "le contenu de l'outil a été écrasé").toEqual(["dedans-1", "dedans-2"]);
    await remonter(page);
    expect(await auCatalogue(page, "meta-outil")).toEqual(["dedans-1", "dedans-2"]);
  });

  test("APRÈS ÊTRE SORTI D'UN OUTIL, il y retourne, l'atelier reste entier, et Ctrl+Y refait", async ({ page }) => {
    await ouvrir(page);
    await entrer(page, "o", "Outil d'essai");
    await supprimer(page, "dedans-2");
    await remonter(page);
    expect(await auCatalogue(page, "meta-outil")).toEqual(["dedans-1"]);

    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page)).toEqual(["dedans-1", "dedans-2"]);
    expect(await fil(page), "l'intérieur de l'outil remplaçait l'atelier").toEqual(["Outil d'essai"]);
    await cadrageStable(page);
    await remonter(page);
    expect(await ids(page)).toEqual(RACINE);
    expect(await auCatalogue(page, "meta-outil")).toEqual(["dedans-1", "dedans-2"]);

    await page.keyboard.press("Control+y");
    await expect.poll(() => ids(page)).toEqual(["dedans-1"]);
    expect(await fil(page)).toEqual(["Outil d'essai"]);
  });
});

test.describe("chaque geste a son pas", () => {
  test.setTimeout(120000);

  test("UN CÂBLE SUPPRIMÉ SEUL REVIENT SEUL : le nœud supprimé avant lui reste supprimé", async ({ page }) => {
    await ouvrir(page);
    await supprimer(page, "p");
    // Le milieu du tracé, par la géométrie de l'arête : c'est là qu'un clic la sélectionne.
    const milieu = await page.evaluate(() => {
      const trace = document.querySelector(".react-flow__edge-path") as SVGPathElement;
      const p = trace.getPointAtLength(trace.getTotalLength() / 2);
      const ecran = p.matrixTransform(trace.getScreenCTM()!);
      return { x: ecran.x, y: ecran.y };
    });
    await page.mouse.click(milieu.x, milieu.y);
    await expect(page.locator(".react-flow__edge.selected")).toHaveCount(1);
    await page.keyboard.press("Delete");
    await expect.poll(() => cables(page)).toBe(0);

    await page.keyboard.press("Control+z");
    await expect.poll(() => cables(page), { message: "Ctrl+Z rend le câble" }).toBe(1);
    expect(await ids(page), "l'annulation a emporté l'action d'avant").toEqual(["o", "sortie", "source"]);
    await page.keyboard.press("Control+y");
    await expect.poll(() => cables(page)).toBe(0);
    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page)).toEqual(RACINE);
  });

  test("UNE NOTE S'ANNULE SEULE, et la touche Suppr sans sélection ne prend aucun pas", async ({ page }) => {
    await ouvrir(page);
    await supprimer(page, "p");
    await page.locator('.attic-barre-outils button[title^="Ajouter une note"]').first().click();
    await expect(page.locator(".attic-canevas-pending")).toHaveCount(1);
    await page.mouse.click(1300, 900);
    await expect.poll(async () => (await ids(page)).length).toBe(4);
    await page.locator(".react-flow__pane").click({ position: { x: 900, y: 40 } });
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);
    await page.keyboard.press("Delete");

    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page), { message: "la note part, et elle seule" }).toEqual(["o", "sortie", "source"]);
  });

  test("DÉGROUPER S'ANNULE : l'outil revient, et le nœud supprimé avant reste supprimé", async ({ page }) => {
    await ouvrir(page);
    await supprimer(page, "p");
    await nom(page, "o").click();
    await expect(page.locator('.react-flow__node[data-id="o"].selected')).toHaveCount(1);
    await page.locator(".attic-meta-actions button").nth(1).click();
    await expect.poll(() => ids(page)).toEqual(["o::dedans-1", "o::dedans-2", "sortie", "source"]);
    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page)).toEqual(["o", "sortie", "source"]);
  });
});

test("UN OUTIL DE L'ATELIER NE SE SUPPRIME PAS DEPUIS L'INTÉRIEUR D'UN AUTRE, et le refus dit où il est", async ({ page }) => {
  test.setTimeout(120000);
  await ouvrir(page);
  await entrer(page, "o", "Outil d'essai");
  await page.locator(".palette-recherche").fill("Autre outil");
  await page.locator('[data-fiche="meta-autre"] .palette-composant-suppr').click();
  const boite = page.getByRole("alertdialog").or(page.getByRole("dialog")).first();
  await expect(boite).toContainText("« Autre outil » est employé hors de ce canevas : dans l'atelier.");
  await page.keyboard.press("Enter");
  expect(await auCatalogue(page, "meta-autre")).toEqual(["coeur"]);
});
