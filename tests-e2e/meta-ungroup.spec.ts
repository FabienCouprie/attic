import { test, expect, type Page } from "@playwright/test";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5219);

test.describe("Meta ungroup", () => {
  test("ungroup places inner nodes under the meta node", async ({ page }) => {
    const meta = {
      id: "meta-test",
      nom: "Test Meta",
      entrees: [],
      sorties: [],
      mapEntrees: [],
      mapSorties: [],
      sousNoeuds: [
        { id: "n1", position: { x: 100, y: 100 }, width: 230, height: 200, data: { ficheId: "entree-audio", parametres: {} } },
        { id: "n2", position: { x: 200, y: 200 }, width: 230, height: 200, data: { ficheId: "sortie-audio", parametres: {} } },
      ],
      sousAretes: [],
    };
    const graph = {
      nodes: [{ id: "nm", position: { x: 300, y: 300 }, width: 230, height: 200, data: { ficheId: "meta-test", parametres: {} } }],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    await page.addInitScript((payload: string) => {
      const { meta, graph } = JSON.parse(payload);
      localStorage.setItem("attic-metas", JSON.stringify([meta]));
      localStorage.setItem("attic-encours", JSON.stringify(graph));
    }, JSON.stringify({ meta, graph }));

    await page.goto(devUrl);
    await page.waitForSelector('.react-flow__node[data-id="nm"]', { timeout: 10000 });

    // Select the meta node and click the "Dégrouper" button (second button).
    await page.click('.react-flow__node[data-id="nm"]');
    await page.waitForSelector('.react-flow__node[data-id="nm"].selected', { timeout: 3000 });
    await page.click('.attic-meta-actions button:nth-child(2)');

    // Inner nodes should appear under the meta node, not at their original (100,100)/(200,200).
    await page.waitForSelector('.react-flow__node[data-id="nm::n1"]', { timeout: 3000 });
    await page.waitForSelector('.react-flow__node[data-id="nm::n2"]', { timeout: 3000 });

    const positions = await page.evaluate(() => {
      const getPos = (id: string) => {
        const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
        if (!el) return null;
        const transform = (el as HTMLElement).style.transform;
        const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(transform);
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
      };
      return { n1: getPos("nm::n1"), n2: getPos("nm::n2"), nm: getPos("nm") };
    });

    expect(positions.n1).not.toBeNull();
    expect(positions.n2).not.toBeNull();
    // Barycentre of (100,100) and (200,200) is (150,150); meta is at (300,300)
    // so the translated inner nodes should be at (250,250) and (350,350).
    expect(positions.n1!.x).toBeCloseTo(250, 0);
    expect(positions.n1!.y).toBeCloseTo(250, 0);
    expect(positions.n2!.x).toBeCloseTo(350, 0);
    expect(positions.n2!.y).toBeCloseTo(350, 0);
  });
});

test.describe("Copy / paste", () => {
  test("copies and pastes multiple selected nodes", async ({ page }) => {
    const graph = {
      nodes: [
        { id: "a", position: { x: 100, y: 100 }, width: 230, height: 200, data: { ficheId: "entree-audio", parametres: {} } },
        { id: "b", position: { x: 300, y: 100 }, width: 230, height: 200, data: { ficheId: "sortie-audio", parametres: {} } },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    await page.addInitScript((g: string) => {
      localStorage.setItem("attic-encours", g);
    }, JSON.stringify(graph));

    await page.goto(devUrl);
    await page.waitForSelector('.react-flow__node[data-id="a"]', { timeout: 10000 });
    await page.waitForSelector('.react-flow__node[data-id="b"]', { timeout: 10000 });

    // Select the first node, then Control-click the second to multi-select.
    // Click the node HEADER, not the node itself: the centre of an audio input node is the button
    // that opens the file picker, and a click there opens a dialog that swallows the keyboard.
    await page.click('.react-flow__node[data-id="a"] .attic-node-nom');
    await page.click('.react-flow__node[data-id="b"] .attic-node-nom', { modifiers: ["Control"] });

    // Copy then paste.
    await page.keyboard.press("Control+c");
    await page.click('.react-flow__pane');
    await page.keyboard.press("Control+v");

    await page.waitForTimeout(300);

    // There should now be 4 nodes.
    const nodeIds = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.react-flow__node')).map((el) => el.getAttribute("data-id"))
    );
    expect(nodeIds.length).toBe(4);
    const pastedIds = nodeIds.filter((id) => id !== "a" && id !== "b");
    expect(pastedIds.length).toBe(2);

    // The pasted nodes should keep their relative spacing: (100,100) and (300,100)
    // are pasted at barycentre (200,100) + 40, so (240,140) and (440,140).
    const positions = await page.evaluate(() => {
      const getPos = (id: string | null) => {
        const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
        if (!el) return null;
        const transform = (el as HTMLElement).style.transform;
        const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(transform);
        return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]) } : null;
      };
      const ids = Array.from(document.querySelectorAll('.react-flow__node')).map((el) => el.getAttribute("data-id"));
      const pasted = ids.filter((id) => id !== "a" && id !== "b");
      return { pasted: pasted.map((id) => ({ id, pos: getPos(id) })) };
    });

    expect(positions.pasted.length).toBe(2);
    const xs = positions.pasted.map((p) => p.pos!.x).sort((a, b) => a - b);
    const ys = positions.pasted.map((p) => p.pos!.y);
    expect(xs[0]).toBeCloseTo(240, 0);
    expect(xs[1]).toBeCloseTo(440, 0);
    expect(ys[0]).toBeCloseTo(140, 0);
    expect(ys[1]).toBeCloseTo(140, 0);
  });
});

test.describe("Global reset", () => {
  test("resets all nodes from the top bar button", async ({ page }) => {
    const graph = {
      nodes: [
        { id: "a", position: { x: 100, y: 100 }, width: 230, height: 200, data: { ficheId: "entree-audio", parametres: {} } },
        { id: "b", position: { x: 300, y: 100 }, width: 230, height: 200, data: { ficheId: "sortie-audio", parametres: {} } },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    await page.addInitScript((g: string) => {
      localStorage.setItem("attic-encours", g);
    }, JSON.stringify(graph));

    await page.goto(devUrl);
    await page.waitForSelector('.react-flow__node[data-id="a"]', { timeout: 10000 });
    await page.waitForSelector('.react-flow__node[data-id="b"]', { timeout: 10000 });

    // Make entree-audio runnable without a file so we can get a real "terminé" state.
    await page.evaluate(async () => {
      const mod = await import("/src/audio/adaptateur.ts");
      const def = mod.registre.trouverDef("entree-audio");
      if (!def) throw new Error("entree-audio not found in registry");
      (def as any).executer = async () => {
        const audio = new AudioBuffer({ numberOfChannels: 1, length: 4410, sampleRate: 44100 });
        const data = new Float32Array(4410).fill(0.1);
        audio.copyToChannel(data, 0);
        return { valeurs: [audio], message: "Terminé" };
      };
    });

    // Run node a and wait for it to finish.
    await page.click('.react-flow__node[data-id="a"] .attic-node-btn-prio');
    await page.waitForSelector('.react-flow__node[data-id="a"] .attic-node-statut-puce.termine', { timeout: 10000 });

    // Click the global reset button in the top bar.
    await page.click('.attic-barre-outils button[title^="Réinitialiser"]');

    // All nodes should return to the waiting state.
    await page.waitForSelector('.react-flow__node[data-id="a"] .attic-node-statut-puce.attente', { timeout: 3000 });
    await page.waitForSelector('.react-flow__node[data-id="b"] .attic-node-statut-puce.attente', { timeout: 3000 });

    const textes = await page.evaluate(() => {
      const lire = (id: string) => {
        const node = document.querySelector(`.react-flow__node[data-id="${id}"]`);
        if (!node) return null;
        const label = node.querySelector(".attic-node-statut");
        return label ? label.textContent : null;
      };
      return { a: lire("a"), b: lire("b") };
    });

    expect(textes.a).toContain("En attente");
    expect(textes.b).toContain("En attente");
  });

  test("undo restores nodes and keeps their callbacks functional", async ({ page }) => {
    const graph = {
      nodes: [
        { id: "a", position: { x: 100, y: 100 }, width: 230, height: 200, data: { ficheId: "entree-audio", parametres: {} } },
        { id: "b", position: { x: 300, y: 100 }, width: 230, height: 200, data: { ficheId: "sortie-audio", parametres: {} } },
      ],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    };

    await page.addInitScript((g: string) => {
      localStorage.setItem("attic-encours", g);
    }, JSON.stringify(graph));

    await page.goto(devUrl);
    await page.waitForSelector('.react-flow__node[data-id="a"]', { timeout: 10000 });

    // Make entree-audio runnable without a file.
    await page.evaluate(async () => {
      const mod = await import("/src/audio/adaptateur.ts");
      const def = mod.registre.trouverDef("entree-audio");
      if (!def) throw new Error("entree-audio not found in registry");
      (def as any).executer = async () => {
        const audio = new AudioBuffer({ numberOfChannels: 1, length: 4410, sampleRate: 44100 });
        const data = new Float32Array(4410).fill(0.1);
        audio.copyToChannel(data, 0);
        return { valeurs: [audio], message: "Terminé" };
      };
    });

    // Run node a to finish it.
    await page.click('.react-flow__node[data-id="a"] .attic-node-btn-prio');
    await page.waitForSelector('.react-flow__node[data-id="a"] .attic-node-statut-puce.termine', { timeout: 10000 });

    // Delete node a, then undo. Again by its name: the centre of the node opens the file picker.
    await page.click('.react-flow__node[data-id="a"] .attic-node-nom');
    await page.keyboard.press("Delete");
    await page.waitForSelector('.react-flow__node[data-id="a"]', { state: "detached", timeout: 3000 });

    await page.keyboard.press("Control+z");
    await page.waitForSelector('.react-flow__node[data-id="a"]', { timeout: 3000 });

    // Run node a again: this proves the callbacks re-attached by undo still work.
    await page.click('.react-flow__node[data-id="a"] .attic-node-btn-prio');
    await page.waitForSelector('.react-flow__node[data-id="a"] .attic-node-statut-puce.termine', { timeout: 10000 });

    // Click the global reset button.
    await page.click('.attic-barre-outils button[title^="Réinitialiser"]');
    await page.waitForSelector('.react-flow__node[data-id="a"] .attic-node-statut-puce.attente', { timeout: 3000 });

    const texte = await page.evaluate(() => {
      const node = document.querySelector('.react-flow__node[data-id="a"]');
      const label = node?.querySelector(".attic-node-statut");
      return label?.textContent ?? null;
    });
    expect(texte).toContain("En attente");
  });
});

// CE QU'UN NŒUD EMPORTE DANS UN OUTIL. La liste de `nettoyerNoeud` était écrite à la main et gardait
// le nom d'une image sans son fichier : MESURÉ, une « Entrée image » groupée en outil faisait tomber
// l'outil en erreur, et dégroupée elle montrait encore « pixel.png » mais tombait au run. La liste
// vient désormais de `core/saisies.ts`.
test.describe("grouper puis dégrouper", () => {
  // Un PNG d'un pixel.
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const ids = (page: Page) => page.evaluate(() =>
    [...document.querySelectorAll(".react-flow__node")].map((n) => n.getAttribute("data-id")!).sort());
  /** Un clic sur un point du nœud que rien ne recouvre, ni champ, ni bouton, ni image. */
  async function cliquer(page: Page, id: string, ajouter = false) {
    const p = await page.evaluate((id) => {
      const r = document.querySelector(`.react-flow__node[data-id="${id}"]`)!.getBoundingClientRect();
      for (let fy = 0.05; fy < 1; fy += 0.05) for (let fx = 0.03; fx < 1; fx += 0.05) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const el = document.elementFromPoint(x, y);
        if (el?.closest(".react-flow__node")?.getAttribute("data-id") === id
          && !el.closest("input,textarea,select,button,label,canvas,audio,video,img,.react-flow__handle,.nodrag")) return { x, y };
      }
      return null;
    }, id);
    expect(p, `aucun point libre sur ${id}`).not.toBeNull();
    if (ajouter) await page.keyboard.down("Control");
    await page.mouse.click(p!.x, p!.y);
    if (ajouter) await page.keyboard.up("Control");
  }
  /** Lance, et rend le statut de chaque nœud une fois tous finis. */
  async function lancer(page: Page): Promise<Record<string, string>> {
    await page.click(".attic-btn-lancer");
    await page.waitForFunction(() => {
      const noeuds = [...document.querySelectorAll(".react-flow__node")];
      return noeuds.length > 0 && noeuds.every((n) => n.querySelector(".attic-node-statut-puce.termine, .attic-node-statut-puce.erreur"));
    }, null, { timeout: 30000 });
    return page.evaluate(() => Object.fromEntries([...document.querySelectorAll(".react-flow__node")].map((n) =>
      [n.getAttribute("data-id")!, n.querySelector(".attic-node-statut-puce.termine") ? "termine" : "erreur"])));
  }

  test("UNE ENTRÉE IMAGE GARDE SON FICHIER : l'outil se lance, et dégroupée elle se lance encore", async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1600, height: 900 });
    const graphe = { nodes: [
      { id: "img", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "entree-image", parametres: { Chemin: "" } } },
      { id: "courbe", type: "atelier", position: { x: 400, y: 0 }, data: { ficheId: "generateur-courbe", parametres: {} } },
    ], edges: [] };
    await page.addInitScript((g: string) => { localStorage.setItem("attic-encours", g); }, JSON.stringify(graphe));
    await page.goto(devUrl);
    await page.waitForSelector(".attic-app", { timeout: 20000 });
    await expect.poll(() => ids(page), { timeout: 15000 }).toEqual(["courbe", "img"]);
    await page.locator('.react-flow__node[data-id="img"] input[type=file]').first()
      .setInputFiles({ name: "pixel.png", mimeType: "image/png", buffer: PNG });
    expect(await lancer(page), "avant de grouper, les deux se lancent").toEqual({ courbe: "termine", img: "termine" });

    await cliquer(page, "img");
    await cliquer(page, "courbe", true);
    await page.getByRole("button", { name: /Grouper en outil|Group into tool/ }).click();
    await expect.poll(async () => (await ids(page)).length, { timeout: 5000 }).toBe(1);
    const outil = (await ids(page))[0];
    expect(await lancer(page), "l'outil se lance").toEqual({ [outil]: "termine" });

    await cliquer(page, outil);
    await page.click(".attic-meta-actions button:nth-child(2)");
    await expect.poll(async () => (await ids(page)).length, { timeout: 5000 }).toBe(2);
    const rendue = (await ids(page)).find((id) => id.endsWith("img"))!;
    const statuts = await lancer(page);
    expect(statuts[rendue], "dégroupée, l'image se lance encore").toBe("termine");
  });
});
