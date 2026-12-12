// tests-e2e/palette-sans-glisser.spec.ts — Un composant se pose depuis la palette sans la glisser :
// au double-clic et au clavier, et Ctrl+Z retire la pose seule.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// La revue du programme du 2026-12-06 rangeait parmi les limites déclarées que « la palette ne se
// pose qu'au glisser ». Sans souris ni micro, on ne pouvait donc poser aucun composant : un élément
// de la palette n'avait ni focus, ni rôle, ni rien qui réponde au clic, et les titres qui la déplient
// n'étaient pas atteignables au clavier. Décisions de Fabien du 2026-12-12, D1 à D6, toutes sur la
// recommandation : double-clic, centre de la vue visible avec un escalier de 28 px, un seul arrêt de
// Tab et les flèches dans l'arbre, Entrée seule, focus laissé sur l'élément, une annonce pour le
// lecteur d'écran, et un instantané d'historique avant toute pose.
//
// ═══ CE QU'ELLE TIENT ═══
//
// 1. Un clic simple ne pose rien ; un double-clic pose au centre de la vue, et le suivant se décale
//    d'un pas en diagonale au lieu de recouvrir le premier.
// 2. Au clavier, depuis le champ de recherche : un seul arrêt de Tab pour l'arbre, les flèches qui
//    déplient et descendent, Entrée qui pose sans déplacer le focus, ↓ du champ vers le premier
//    résultat.
// 3. Ctrl+Z retire la pose et rien d'autre, qu'elle vienne d'un glisser ou d'un double-clic. VU ROUGE
//    sur le code d'avant : le glisser ne prenait aucun instantané, et Ctrl+Z rendait le nœud supprimé
//    juste avant, en retirant le nœud posé.
// 4. Le glisser réel, du `dragstart` au `drop`, pose toujours le nœud sous le pointeur.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5303);

const NOM = "Générateur de fréquence";

/** Trois entrées audio en colonne, sans câble : ce qui compte ici, c'est leur présence. */
const TROIS = {
  nodes: ["a", "b", "c"].map((id, i) => ({
    id, type: "atelier", position: { x: 0, y: i * 200 },
    data: { ficheId: "entree-audio", parametres: { Chemin: "" } },
  })),
  edges: [],
};

const ids = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll(".react-flow__node")].map((n) => n.getAttribute("data-id") ?? "").sort());

/**
 * Les nœuds à leur place DANS LE GRAPHE, lue dans le `transform` que React Flow pose sur chacun.
 * Le rectangle à l'écran ne dirait rien : la vue se recadre après un ajout.
 */
const places = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement>(".react-flow__node")].map((n) => {
    const m = new DOMMatrix(getComputedStyle(n).transform);
    return { id: n.getAttribute("data-id") ?? "", x: m.e, y: m.f };
  }));

/** Le centre du canevas, en coordonnées du graphe, avec la transformation de l'instant. */
const centreDuGraphe = (page: Page) => page.evaluate(() => {
  const r = (document.querySelector(".react-flow") as HTMLElement).getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(document.querySelector(".react-flow__viewport") as HTMLElement).transform);
  return { x: (r.width / 2 - m.e) / m.a, y: (r.height / 2 - m.f) / m.a };
});

/** La vue posée, et non seulement les nœuds : elle se recadre encore après leur arrivée. */
async function cadrageStable(page: Page) {
  const transformation = () => page.evaluate(() =>
    (document.querySelector(".react-flow__viewport") as HTMLElement | null)?.style.transform ?? "");
  let avant = "";
  await expect.poll(async () => {
    const maintenant = await transformation();
    const stable = maintenant !== "" && maintenant === avant;
    avant = maintenant;
    return stable;
  }, { timeout: 15000, intervals: [400] }).toBe(true);
}

async function ouvrir(page: Page, graphe: { nodes: unknown[]; edges: unknown[] }) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(([g]: string[]) => { localStorage.setItem("attic-encours", g); }, [JSON.stringify(graphe)]);
  await page.goto(devUrl);
  await page.waitForSelector(".attic-app", { timeout: 20000 });
  await page.waitForSelector(".react-flow__pane", { timeout: 15000 });
  await expect.poll(() => ids(page).then((l) => l.length), { timeout: 15000 }).toBe(graphe.nodes.length);
  await cadrageStable(page);
}

/** L'élément de la palette qui porte exactement ce nom, la recherche faite. */
async function element(page: Page, nom: string): Promise<Locator> {
  await page.locator(".palette-recherche").fill(nom);
  const el = page.locator(".palette-composant")
    .filter({ has: page.locator(".palette-composant-nom", { hasText: new RegExp(`^${nom}$`) }) }).first();
  await expect(el).toBeVisible({ timeout: 10000 });
  return el;
}

/** Ce qui a le focus : son rôle, son niveau dans l'arbre, et le nom qu'il porte. */
const focus = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  return {
    role: el?.getAttribute("role") ?? "", niveau: el?.getAttribute("aria-level") ?? "",
    nom: el?.querySelector(".palette-composant-nom")?.textContent ?? el?.getAttribute("aria-label") ?? "",
    deplie: el?.getAttribute("aria-expanded") ?? "",
  };
});

/** Supprime un nœud comme à la main : un clic sur un point libre de son en-tête, puis Suppr. */
async function supprimer(page: Page, id: string) {
  const p = await page.evaluate((id) => {
    const noeud = document.querySelector(`.react-flow__node[data-id="${id}"]`);
    if (!noeud) return null;
    const r = noeud.getBoundingClientRect();
    for (let fy = 0.05; fy < 1; fy += 0.05) for (let fx = 0.03; fx < 1; fx += 0.05) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      const el = document.elementFromPoint(x, y);
      if (el?.closest(".react-flow__node")?.getAttribute("data-id") === id
        && !el.closest("input,textarea,select,button,label,canvas,.react-flow__handle,.nodrag")) return { x, y };
    }
    return null;
  }, id);
  expect(p, `aucun point libre sur ${id}`).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
  await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
  await page.keyboard.press("Delete");
  await expect.poll(() => ids(page)).not.toContain(id);
}

test.describe("poser depuis la palette sans glisser", () => {
  test("UN CLIC SIMPLE NE POSE RIEN ; UN DOUBLE-CLIC POSE AU CENTRE DE LA VUE, ET LE SUIVANT NE S'EMPILE PAS", async ({ page }) => {
    test.setTimeout(120000);
    await ouvrir(page, { nodes: [], edges: [] });
    const el = await element(page, NOM);

    await el.click();
    await page.waitForTimeout(500);
    expect(await ids(page), "un clic simple ne pose rien").toEqual([]);

    const centre = await centreDuGraphe(page);
    await el.dblclick();
    await expect.poll(() => ids(page).then((l) => l.length), { message: "le double-clic n'a rien posé" }).toBe(1);
    const [premier] = await places(page);
    // CENTRÉ SUR LA TAILLE QU'IL A EN NAISSANT, et non sur celle qu'il prend une fois peint : la
    // première est une estimation (`tailleDefaut`), que le nœud corrige en se mesurant. Relevé le
    // 2026-12-12 sur « Générateur de fréquence » : 118 px estimés, 101 px rendus, soit un centre
    // rendu à 8,5 px du centre de la vue. C'est la taille estimée que la pose connaît.
    const taille = await page.evaluate(async () => {
      const { tailleDefaut } = await import("/src/ui/tailles-noeuds.ts");
      const { registreUI } = await import("/src/ui/registre-actif.ts");
      return tailleDefaut(registreUI().trouverDef("generateur-frequence")!);
    });
    expect(Math.abs(premier.x + taille.width / 2 - centre.x), "centré en x sur la vue").toBeLessThanOrEqual(1);
    expect(Math.abs(premier.y + taille.height / 2 - centre.y), "centré en y sur la vue").toBeLessThanOrEqual(1);
    await expect(page.locator(".palette [role=status]"), "l'annonce du lecteur d'écran").toContainText(`${NOM} posé`);

    await el.dblclick();
    await expect.poll(() => ids(page).then((l) => l.length)).toBe(2);
    const second = (await places(page)).find((p) => p.id !== premier.id)!;
    expect(+(second.x - premier.x).toFixed(1), "décalé d'un pas en x").toBe(28);
    expect(+(second.y - premier.y).toFixed(1), "décalé d'un pas en y").toBe(28);
  });

  test("AU CLAVIER : UN SEUL ARRÊT DE TAB, LES FLÈCHES DÉPLIENT, ENTRÉE POSE ET LE FOCUS RESTE", async ({ page }) => {
    test.setTimeout(120000);
    await ouvrir(page, { nodes: [], edges: [] });
    const arbre = page.locator(".palette [role=tree]");
    await expect(arbre, "l'arbre de la palette").toHaveCount(1);
    await expect(arbre.locator('[tabindex="0"]'), "un seul arrêt de Tab dans l'arbre").toHaveCount(1);

    await page.locator(".palette-recherche").focus();
    await page.keyboard.press("Tab");
    expect(await focus(page), "Tab entre dans l'arbre, sur le premier univers").toMatchObject({ role: "treeitem", niveau: "1", deplie: "false" });
    await page.keyboard.press("ArrowRight");
    expect((await focus(page)).deplie, "→ déplie l'univers").toBe("true");
    // Seuls les univers naissent repliés : ouvrir l'un montre ses familles déjà dépliées.
    await page.keyboard.press("ArrowRight");
    expect(await focus(page), "→ descend à la première famille").toMatchObject({ niveau: "2", deplie: "true" });
    await page.keyboard.press("ArrowRight");
    const choisi = await focus(page);
    expect(choisi.niveau, "→ descend au premier composant de la famille").toBe("3");

    await page.keyboard.press("Enter");
    await expect.poll(() => ids(page).then((l) => l.length), { message: "Entrée n'a rien posé" }).toBe(1);
    expect((await focus(page)).nom, "le focus reste sur l'élément posé").toBe(choisi.nom);
    await expect(page.locator(".palette [role=status]")).toContainText(`${choisi.nom} posé`);
    await page.keyboard.press("Enter");
    await expect.poll(() => ids(page).then((l) => l.length), { message: "une seconde Entrée pose encore" }).toBe(2);

    await page.keyboard.press("ArrowLeft");
    expect((await focus(page)).niveau, "← remonte à la famille").toBe("2");
    await page.keyboard.press("ArrowLeft");
    expect((await focus(page)).deplie, "← replie la famille").toBe("false");

    await page.locator(".palette-recherche").fill(NOM);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    expect((await ids(page)).length, "Entrée dans le champ ne pose rien").toBe(2);
    await page.keyboard.press("ArrowDown");
    expect((await focus(page)).nom, "↓ du champ va au premier résultat").toBe(NOM);
    await page.keyboard.press("Enter");
    await expect.poll(() => ids(page).then((l) => l.length)).toBe(3);
  });

  test("CTRL+Z RETIRE LA POSE ET RIEN D'AUTRE, qu'elle vienne d'un glisser ou d'un double-clic", async ({ page }) => {
    test.setTimeout(120000);
    await ouvrir(page, TROIS);
    await supprimer(page, "c");
    expect(await ids(page)).toEqual(["a", "b"]);

    const el = await element(page, NOM);
    const pane = page.locator(".react-flow__pane");
    const boite = (await pane.boundingBox())!;
    await el.dragTo(pane, { targetPosition: { x: boite.width * 0.7, y: boite.height * 0.3 } });
    await expect.poll(() => ids(page).then((l) => l.length), { message: "le glisser n'a rien posé" }).toBe(3);
    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page), { message: "Ctrl+Z après un glisser" }).toEqual(["a", "b"]);

    await el.dblclick();
    await expect.poll(() => ids(page).then((l) => l.length)).toBe(3);
    await page.keyboard.press("Control+z");
    await expect.poll(() => ids(page), { message: "Ctrl+Z après un double-clic" }).toEqual(["a", "b"]);
  });

  test("LE GLISSER RÉEL POSE TOUJOURS LE NŒUD SOUS LE POINTEUR", async ({ page }) => {
    test.setTimeout(120000);
    await ouvrir(page, { nodes: [], edges: [] });
    const el = await element(page, NOM);
    const pane = page.locator(".react-flow__pane");
    const boite = (await pane.boundingBox())!;
    // Un point décalé des deux axes : un décalage réel ne passe pas pour une symétrie heureuse.
    const cible = { x: Math.round(boite.width * 0.62), y: Math.round(boite.height * 0.38) };
    const attendu = await page.evaluate((c) => {
      const m = new DOMMatrix(getComputedStyle(document.querySelector(".react-flow__viewport") as HTMLElement).transform);
      return { x: (c.x - m.e) / m.a, y: (c.y - m.f) / m.a };
    }, cible);
    await el.dragTo(pane, { targetPosition: cible });
    await expect.poll(() => ids(page).then((l) => l.length), { message: "le glisser n'a rien posé" }).toBe(1);
    const [pose] = await places(page);
    expect(Math.abs(pose.x - attendu.x), `posé à ${pose.x - attendu.x} px en x du pointeur`).toBeLessThanOrEqual(1);
    expect(Math.abs(pose.y - attendu.y), `posé à ${pose.y - attendu.y} px en y du pointeur`).toBeLessThanOrEqual(1);
  });
});
