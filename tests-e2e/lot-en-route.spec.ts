// tests-e2e/lot-en-route.spec.ts — Régler un nœud, ouvrir un outil ou un autre projet pendant un lot.
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Revue du 2026-12-24. Un réglage changé pendant un lot sautait le fichier en cours, sans une ligne au journal.
// Ouvrir un autre projet n'arrêtait pas le lot, que la question posée avant d'ouvrir disait abandonné : les passes
// restantes exécutaient le projet ouvert. Et ouvrir un outil par double-clic leur faisait exécuter son intérieur.
//
// Les règles s'éprouvent sans écran dans `src/plugins/lot-coupe-en-route.test.ts` et
// `src/ui/hooks/lot-et-niveaux.test.ts`. CE QUI NE SE VOIT QUE D'ICI, c'est qu'elles soient BRANCHÉES : la glissière
// de l'inspecteur, le double-clic, l'import par la barre, et le bouton « Arrêter », qui ne doit pas redevenir
// « Lancer » pendant que le lot attend la fin d'un geste.
//
// LE FAUX PONT RETIENT LA LECTURE DU DEUXIÈME FICHIER jusqu'à ce que le geste soit fait : aucune durée ne décide.
import { test, expect, type Page } from "@playwright/test";
import { suivreLaBoite } from "./boite-attic";
import { serveurDeVerification } from "./serveur-de-developpement";

const devUrl = serveurDeVerification(5324);

const PONT = `
(() => {
  const SR = 44100, N = 11025;
  const wav = () => {
    const v = new DataView(new ArrayBuffer(44 + N * 2));
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + N * 2, true); str(8, "WAVE"); str(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true);
    v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, N * 2, true);
    for (let i = 0; i < N; i++) v.setInt16(44 + i * 2, Math.round(16000 * Math.sin(2 * Math.PI * 440 * i / SR)), true);
    return v.buffer;
  };
  /** La crête d'un WAV écrit, en décibels : ce que le gain du moment en a fait. */
  const crete = (octets) => {
    const o = new Uint8Array(octets), v = new DataView(o.buffer, o.byteOffset, o.byteLength);
    let p = 12;
    while (String.fromCharCode(...o.subarray(p, p + 4)) !== "data") p += 8 + v.getUint32(p + 4, true);
    const n = v.getUint32(p + 4, true), pas = v.getUint16(34, true) / 8, flottant = v.getUint16(20, true) === 3;
    let max = 0;
    for (let k = p + 8; k + pas <= p + 8 + n; k += pas) {
      const x = flottant ? v.getFloat32(k, true) : pas === 3 ? (v.getInt8(k + 2) * 65536 + v.getUint16(k, true)) / 8388608 : v.getInt16(k, true) / 32768;
      max = Math.max(max, Math.abs(x));
    }
    return Math.round(20 * Math.log10(max));
  };
  const NOMS = ["a.wav", "b.wav", "c.wav"];
  let retenue = null;
  let dejaRetenue = false;
  window.__ecrits = [];
  /** Vrai quand la lecture de « b.wav » attend. */
  window.__retient = () => retenue !== null;
  window.__liberer = () => { const r = retenue; retenue = null; r && r(); };
  window.api = {
    lireDossier: async (d) => (d.includes("entree") ? NOMS.map((nom) => ({ nom, chemin: d + "\\\\" + nom })) : []),
    lireFichierAudio: async (chemin) => {
      if (chemin.endsWith("b.wav") && !dejaRetenue) { dejaRetenue = true; await new Promise((r) => { retenue = r; }); }
      return { url: URL.createObjectURL(new Blob([wav()], { type: "audio/wav" })) };
    },
    ecrireFichier: async (chemin, octets) => { window.__ecrits.push(chemin.split("\\\\").pop() + " " + crete(octets)); return chemin; },
  };
})();
`;

const noeud = (id: string, x: number, ficheId: string, parametres: Record<string, unknown> = {}) =>
  ({ id, type: "atelier", position: { x, y: 0 }, data: { ficheId, parametres } });
const cable = (source: string, target: string) => ({ id: `${source}-${target}`, source, target, sourceHandle: "out:0", targetHandle: "in:0" });
const lot = (suffixe: string) => ({
  nodes: [noeud("debut", 0, "boucle-collection-debut", { Dossier: "C:\\entree" }), noeud("gain", 380, "amplificateur", { Gain: 0 }),
    noeud("fin", 760, "boucle-collection-fin", { "Dossier sortie": "C:\\sortie", Format: "wav", Suffixe: suffixe })],
  edges: [cable("debut", "gain"), cable("gain", "fin")],
});
const OUTIL = { id: "meta-outil", nom: "Outil d'essai", entrees: [], sorties: [], mapEntrees: [], mapSorties: [], sousNoeuds: [noeud("dedans", 0, "entree-audio")], sousAretes: [] };

const ecrits = (page: Page) => page.evaluate(() => (window as unknown as { __ecrits: string[] }).__ecrits);
const liberer = (page: Page) => page.evaluate(() => (window as unknown as { __liberer: () => void }).__liberer());
const passes = (page: Page) => page.evaluate(() => (window as unknown as { __attic_runs_simultanes__?: number }).__attic_runs_simultanes__ ?? 0);

/** Ouvre le graphe, le lance, et rend la main quand le lot lit son deuxième fichier. */
async function lancerJusquAuDeuxieme(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(PONT);
  const graphe = lot("");
  graphe.nodes.push({ ...noeud("o", 380, "meta-outil"), position: { x: 380, y: 420 } });
  await page.addInitScript(([g, m]: string[]) => {
    localStorage.setItem("attic-encours", g);
    localStorage.setItem("attic-meta:meta-outil", m);
  }, [JSON.stringify(graphe), JSON.stringify(OUTIL)]);
  await page.goto(devUrl);
  await page.waitForFunction(() => document.querySelectorAll(".react-flow__node").length === 4, undefined, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator(".attic-btn-lancer").first().click();
  await page.waitForFunction(() => (window as unknown as { __retient: () => boolean }).__retient(), undefined, { timeout: 60000 });
  expect(await ecrits(page)).toEqual(["a.wav -6"]);
}
const attendreLaFin = async (page: Page) => {
  await expect.poll(() => passes(page), { timeout: 60000 }).toBe(0);
  await expect(page.locator(".attic-btn-lancer").first()).not.toHaveClass(/attic-btn-arreter/);
};

test.describe("un lot qu'on touche en route", () => {
  test("UN RÉGLAGE TRAÎNÉ PENDANT LE DEUXIÈME FICHIER : il se rejoue avec le nouveau gain, et « Arrêter » reste", async ({ page }) => {
    await lancerJusquAuDeuxieme(page);
    // CE QUE LE BOUTON MONTRE, IMAGE PAR IMAGE, de l'instant du geste à la fin du lot. Et non à chaque écriture du
    // DOM : la fin de la passe coupée et le lot qui attend se suivent dans le même tour, et rien ne se peint entre.
    await page.evaluate(() => {
      const b = document.querySelector(".attic-btn-lancer")!;
      const vus: boolean[] = [];
      (window as unknown as { __bouton: boolean[] }).__bouton = vus;
      const voir = () => {
        const arreter = b.classList.contains("attic-btn-arreter");
        if (vus.at(-1) !== arreter) vus.push(arreter);
        requestAnimationFrame(voir);
      };
      voir();
    });
    await page.locator('.react-flow__node[data-id="gain"]').dispatchEvent("click");
    const glissiere = page.locator('.inspecteur[data-noeud="gain"] .inspecteur-range input[type="range"]').first();
    await glissiere.waitFor();
    // Douze crans, un toutes les 60 ms : le lot ne doit repartir qu'après le dernier.
    for (let k = 0; k < 12; k++) { await glissiere.press("ArrowLeft"); await page.waitForTimeout(60); }
    const regle = Number(await glissiere.inputValue());
    expect(regle).toBeLessThan(0);
    await liberer(page);
    await attendreLaFin(page);
    expect(await ecrits(page), "le fichier coupé a été sauté").toEqual(["a.wav -6", `b.wav ${-6 + regle}`, `c.wav ${-6 + regle}`]);
    expect(await page.evaluate(() => (window as unknown as { __bouton: boolean[] }).__bouton), "« Arrêter » est redevenu « Lancer » avant la fin du lot").toEqual([true, false]);
  });

  test("UN OUTIL OUVERT PENDANT LE DEUXIÈME FICHIER : le lot finit dans l'atelier", async ({ page }) => {
    await lancerJusquAuDeuxieme(page);
    await page.locator('.react-flow__node[data-id="o"] .attic-node-nom').dblclick();
    await expect(page.locator('.react-flow__node[data-id="dedans"]')).toBeVisible();
    await liberer(page);
    await attendreLaFin(page);
    expect(await ecrits(page), "les fichiers restants ont tourné dans l'outil ouvert").toEqual(["a.wav -6", "b.wav -6", "c.wav -6"]);
    await expect(page.locator('.react-flow__node[data-id="dedans"]')).toBeVisible();
  });

  test("UN AUTRE PROJET OUVERT PENDANT LE DEUXIÈME FICHIER : le lot s'arrête, et le projet ouvert ne part pas", async ({ page }) => {
    await lancerJusquAuDeuxieme(page);
    const questions = await suivreLaBoite(page);
    await page.setInputFiles('input[type="file"][accept=".json,.attic"]', {
      name: "autre.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lot("-autre")), "utf8"),
    });
    await page.waitForFunction(() => document.querySelectorAll(".react-flow__node").length === 3, undefined, { timeout: 15000 });
    expect(questions.join(" ")).toContain("Ouvrir un autre projet l'abandonne");
    await liberer(page);
    await attendreLaFin(page);
    // LE FICHIER EN COURS SE TERMINE : arrêter la passe elle-même reste une décision à part.
    expect(await ecrits(page), "le projet ouvert a tourné à la place de l'ancien").toEqual(["a.wav -6", "b.wav -6"]);
  });
});
