// tests-e2e/klein-dans-application.spec.ts — Une image tirée d'un texte ou d'une référence, dans l'application réelle.
//
// CE QUE LES CAS UNITAIRES NE PEUVENT PAS DIRE. `texte-image-klein.test.ts` tient ce qui part vers le
// pont, `electron/sdcpp.test.ts` ce que le pont dit au moteur. Aucun des deux ne lance
// stable-diffusion.cpp avec ses trois fichiers, ni n'écrit le prompt et la référence dans des fichiers
// qu'il relit. Ce spec tient le chemin entier : le premier essai tire une image de 512 × 512 depuis
// le bruit seul, le second branche une image chargée sur l'entrée « Image » et la fait passer au
// moteur par `-r`. Dans les deux cas, il vérifie la taille demandée, l'avancement relayé et l'image
// montrée dans le nœud.
//
// IL NE JUGE PAS L'IMAGE. Il se saute sans le moteur, sans les trois fichiers ou sans build.
import { test, expect, _electron as electron, type ElectronApplication } from "@playwright/test";
import { garderLExecution } from "./execution-gardee";
import { existsSync, mkdtempSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { effacerProfil } from "./demarrage-electron";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { deflateSync } from "zlib";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const MOTEUR = join(RACINE, "bin", "sdcpp", "sd-cli.exe");
const FICHIERS = ["flux-2-klein-4b-q4_0.gguf", "qwen3-4b-q4_k_m.gguf", "flux2-vae.safetensors"]
  .map((f) => join(RACINE, "public", "sdcpp", f));
const ETAPES = 4;

/** Sur un profil jetable : voir `src/docs/contrat-profil-jetable.test.ts`. */
function lancer(profil: string): Promise<ElectronApplication> {
  return electron.launch({
    args: [RACINE, `--user-data-dir=${profil}`], cwd: RACINE, env: { ...process.env, NODE_ENV: "" },
  });
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function morceau(type: string, data: Buffer): Buffer {
  const longueur = Buffer.alloc(4); longueur.writeUInt32BE(data.length);
  const corps = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const controle = Buffer.alloc(4); controle.writeUInt32BE(crc32(corps));
  return Buffer.concat([longueur, corps, controle]);
}

/** Une image PNG de référence, en dégradé, pour le cas d'édition. */
function pngDeReference(cote: number): Buffer {
  const enTete = Buffer.alloc(13);
  enTete.writeUInt32BE(cote, 0); enTete.writeUInt32BE(cote, 4); enTete[8] = 8; enTete[9] = 2;
  const lignes = Buffer.alloc((1 + cote * 3) * cote);
  for (let y = 0; y < cote; y++) {
    const base = y * (1 + cote * 3);
    for (let x = 0; x < cote; x++) {
      const p = base + 1 + x * 3;
      lignes[p] = Math.round(55 + 160 * x / cote);
      lignes[p + 1] = Math.round(30 + 120 * y / cote);
      lignes[p + 2] = 40;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    morceau("IHDR", enTete), morceau("IDAT", deflateSync(lignes)), morceau("IEND", Buffer.alloc(0)),
  ]);
}

test.describe("FLUX.2 [klein] 4B, de bout en bout", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.skip(!existsSync(MOTEUR), "stable-diffusion.cpp absent : « npm run outils ».");
  test.skip(!FICHIERS.every(existsSync), "FLUX.2 [klein] 4B absent : le récupérer depuis le panneau des modèles.");
  test.setTimeout(900000);

  test("UN TEXTE DEVIENT UNE IMAGE DE 512 × 512, et l'avancement arrive pendant", async ({}, info) => {
    const profil = mkdtempSync(join(tmpdir(), "attic-profil-klein-"));
    const app = await lancer(profil);
    try {
      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");
      await page.evaluate(([etapes]) => {
        localStorage.setItem("attic-encours", JSON.stringify({
          nodes: [{ id: "klein", position: { x: 0, y: 0 }, data: { ficheId: "texte-image-klein", parametres: {
            "Prompt": "a brass gramophone in a dusty attic, morning light", "Largeur": 512, "Hauteur": 512,
            "Étapes": etapes, "Guidage": 1, "Graine": 42, "Calcul": "" } } }],
          edges: [],
        }));
      }, [ETAPES] as const);
      await page.reload();
      await page.waitForSelector(".attic-app", { timeout: 60000 });
      await page.locator('[data-id="klein"]').waitFor({ timeout: 60000 });
      await page.evaluate((etapes) => {
        const vues = new Set<string>();
        (window as unknown as { __etapes__: Set<string> }).__etapes__ = vues;
        const noeud = document.querySelector('[data-id="klein"]')!;
        const motif = new RegExp(`(\\d+)\\/${etapes}(?!\\d)`, "g");
        new MutationObserver(() => {
          for (const m of (noeud.textContent ?? "").matchAll(motif)) vues.add(m[1]);
        }).observe(noeud, { subtree: true, childList: true, characterData: true });
      }, ETAPES);
      await garderLExecution(page);
      const debut = Date.now();
      await page.getByRole("button", { name: /Lancer/ }).click();
      await expect(page.locator('[data-id="klein"]')).toContainText(/Graine 42|Seed 42/, { timeout: 840000 });
      const duree = Math.round((Date.now() - debut) / 1000);

      const rendu = await page.evaluate(async () => {
        const r = (globalThis as unknown as { __attic_execution__?: { resultats?: Map<string, unknown[]> } })
          .__attic_execution__?.resultats;
        const image = (r instanceof Map ? r.get("klein")?.[0] : null) as File | null;
        if (!image) return null;
        const bitmap = await createImageBitmap(image);
        return { largeur: bitmap.width, hauteur: bitmap.height, octets: Array.from(new Uint8Array(await image.arrayBuffer())) };
      });
      const etapes = await page.evaluate(() => (window as unknown as { __etapes__: Set<string> }).__etapes__.size);
      expect(rendu, "le composant doit avoir rendu une image").not.toBe(null);
      writeFileSync(info.outputPath("klein-dans-application.png"), Buffer.from(rendu!.octets));
      console.log(`image ${rendu!.largeur} × ${rendu!.hauteur} · ${rendu!.octets.length} octets · ${duree} s · étapes vues ${etapes} sur ${ETAPES}`);

      expect(etapes, "les étapes ne sont pas arrivées une à une sur le nœud").toBeGreaterThanOrEqual(ETAPES - 2);
      expect([rendu!.largeur, rendu!.hauteur]).toEqual([512, 512]);
      const vue = page.locator('[data-id="klein"] img');
      await expect(vue, "le nœud ne montre pas l'image qu'il a rendue").toHaveCount(1, { timeout: 10000 });
      await expect.poll(() => vue.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([512, 512]);
      const place = await vue.evaluate((i: HTMLImageElement) => [i.offsetWidth, i.offsetHeight]);
      await page.locator('[data-id="klein"]').screenshot({ path: info.outputPath("klein-dans-le-noeud.png") });
      console.log(`image dans le nœud : ${place[0]} × ${place[1]} px de mise en page`);
      expect(Math.min(...place), "l'image doit occuper une place dans le nœud").toBeGreaterThanOrEqual(120);
    } finally {
      await app.close();
      await effacerProfil(profil);
    }
  });

  test("UNE IMAGE DE RÉFÉRENCE BRANCHÉE EST ÉDITÉE PAR LE PROMPT", async ({}, info) => {
    const profil = mkdtempSync(join(tmpdir(), "attic-profil-klein-"));
    const app = await lancer(profil);
    try {
      const page = await app.firstWindow();
      await page.waitForLoadState("domcontentloaded");
      await page.evaluate(([etapes]) => {
        localStorage.setItem("attic-encours", JSON.stringify({
          nodes: [
            { id: "ref", position: { x: 0, y: 0 }, data: { ficheId: "entree-image", parametres: { Chemin: "" } } },
            { id: "klein", position: { x: 420, y: 0 }, data: { ficheId: "texte-image-klein", parametres: {
              "Prompt": "turn this image into a blue night scene", "Largeur": 512, "Hauteur": 512,
              "Étapes": etapes, "Guidage": 1, "Graine": 42, "Calcul": "" } } },
          ],
          edges: [{ id: "e1", source: "ref", sourceHandle: "out:0", target: "klein", targetHandle: "in:1" }],
        }));
      }, [ETAPES] as const);
      await page.reload();
      await page.waitForSelector(".attic-app", { timeout: 60000 });
      await page.locator('[data-id="klein"]').waitFor({ timeout: 60000 });
      await page.locator('[data-id="ref"] input[type=file]').first().setInputFiles({
        name: "reference.png", mimeType: "image/png", buffer: pngDeReference(512),
      });
      await garderLExecution(page);
      const debut = Date.now();
      await page.getByRole("button", { name: /Lancer/ }).click();
      await expect(page.locator('[data-id="klein"]')).toContainText(/Graine 42|Seed 42/, { timeout: 840000 });
      const duree = Math.round((Date.now() - debut) / 1000);

      const message = await page.locator('[data-id="klein"]').textContent();
      expect(message ?? "").toMatch(/image de référence|reference image/i);
      const rendu = await page.evaluate(async () => {
        const r = (globalThis as unknown as { __attic_execution__?: { resultats?: Map<string, unknown[]> } })
          .__attic_execution__?.resultats;
        const image = (r instanceof Map ? r.get("klein")?.[0] : null) as File | null;
        if (!image) return null;
        const bitmap = await createImageBitmap(image);
        return { largeur: bitmap.width, hauteur: bitmap.height, octets: Array.from(new Uint8Array(await image.arrayBuffer())) };
      });
      expect(rendu, "le composant doit avoir rendu une image").not.toBe(null);
      writeFileSync(info.outputPath("klein-edition-dans-application.png"), Buffer.from(rendu!.octets));
      console.log(`image éditée ${rendu!.largeur} × ${rendu!.hauteur} · ${rendu!.octets.length} octets · ${duree} s`);
      expect([rendu!.largeur, rendu!.hauteur]).toEqual([512, 512]);
      await expect(page.locator('[data-id="klein"] img')).toHaveCount(1, { timeout: 10000 });
    } finally {
      await app.close();
      await effacerProfil(profil);
    }
  });
});
