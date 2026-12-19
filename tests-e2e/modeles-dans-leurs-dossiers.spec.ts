// tests-e2e/modeles-dans-leurs-dossiers.spec.ts — Un modèle ne se prend que dans les dossiers de modèles (D16-A).
//
// ═══ POURQUOI CETTE ÉPREUVE ═══
//
// Trois canaux du principal ouvraient avec onnxruntime-node, qui analyse en natif, le chemin de
// modèle que donnait la page. Le premier, `sdxs-image:generer`, le prenait du réglage « Chemin
// modèle » de « Texte vers image », qu'un graphe reçu pose. MESURÉ LE 2026-12-15 dans l'application
// construite : un dossier de faux fichiers ONNX, nommé par ce réglage, faisait échouer le moteur sur
// « Protobuf parsing failed ». Le parseur avait lu nos octets.
//
// La règle (`electron/chemin-de-modele.cjs`) n'admet qu'un paquet rangé sous `oonx/`, dans le dossier des
// modèles, nommé ou choisi. Les cas vitest tiennent la fonction et les trois canaux ; ICI,
// on tient la chaîne entière : un graphe, son réglage, le moteur, et ce que le nœud en dit.
//
// LE TÉMOIN EST LE MÊME PAQUET, RANGÉ DANS LE DOSSIER DES MODÈLES : il s'ouvre et fait échouer
// le parseur. Sans lui, un moteur qui n'aurait rien ouvert du tout passerait l'épreuve.
//
// RIEN NE SORT DE LA MACHINE : hors ligne strict, profil jetable, et un dossier des modèles jetable
// posé par `config.json`.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");

let dossier = "";
let ailleurs = "";
let application: ElectronApplication;
let page: Page;

/** Un paquet SDXS dont le tokenizer est vrai et les graphes ONNX ne sont que du texte. */
function fauxPaquet(lieu: string): void {
  mkdirSync(join(lieu, "tokenizer"), { recursive: true });
  mkdirSync(join(lieu, "onnx"), { recursive: true });
  for (const f of ["tokenizer.json", "tokenizer_config.json"]) copyFileSync(join(RACINE, "public", "oonx", "whisper-base-en", f), join(lieu, "tokenizer", f));
  for (const f of ["text_encoder_int8.onnx", "unet_int8.onnx", "vae_decoder.onnx"]) writeFileSync(join(lieu, "onnx", f), "pas un modèle ONNX");
}

/** Pose un graphe d'un seul « Texte vers image » réglé sur `chemin`, le lance, et rend ce qu'en dit le nœud. */
async function lancerAvec(chemin: string): Promise<{ statut: string; texte: string }> {
  const graphe = { nodes: [{ id: "img", type: "atelier", position: { x: 100, y: 100 }, data: { ficheId: "texte-image", parametres: { "Chemin modèle": chemin, Prompt: "x", Graine: 1 } } }], edges: [] };
  await page.evaluate((g) => { localStorage.setItem("attic-encours", g); localStorage.setItem("attic-lang", "fr"); }, JSON.stringify(graphe));
  await page.reload();
  await page.waitForSelector(".attic-app", { timeout: 60000 });
  await page.waitForSelector('.react-flow__node[data-id="img"]', { timeout: 30000 });
  await page.locator(".attic-btn-lancer").click();
  const statut = page.locator('.react-flow__node[data-id="img"] .attic-node-statut-label');
  await expect(statut, "le nœud doit aller jusqu'à l'erreur").toHaveText(/Erreur/, { timeout: 90000 });
  return {
    statut: (await statut.textContent()) ?? "",
    texte: ((await page.locator('.react-flow__node[data-id="img"]').textContent()) ?? "").replace(/\s+/g, " "),
  };
}

test.describe.serial("un modèle ne se prend que dans les dossiers de modèles (D16-A)", () => {
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(240000);

  test.beforeAll(async () => {
    dossier = mkdtempSync(join(tmpdir(), "attic-modeles-dossiers-"));
    const modeles = join(dossier, "modeles");
    ailleurs = join(dossier, "ailleurs", "faux-sdxs");
    fauxPaquet(join(modeles, "oonx", "faux-sdxs"));
    fauxPaquet(ailleurs);
    mkdirSync(join(dossier, "profil"), { recursive: true });
    writeFileSync(join(dossier, "profil", "config.json"), JSON.stringify({ dossierModeles: modeles }));
    // LE REFUS EST ÉCRIT PAR LE PRINCIPAL, DANS LA LANGUE DU SYSTÈME, et non dans celle de la page : sans
    // « --lang », l'épreuve passait sur un Windows français et tombait sur celui de la CI, anglais.
    application = await electron.launch({
      args: [RACINE, "--lang=fr", `--user-data-dir=${join(dossier, "profil")}`],
      env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
    });
    page = await application.firstWindow();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
  });

  test.afterAll(async () => {
    await application?.close().catch(() => {});
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  test("TÉMOIN : un paquet du dossier des modèles s'ouvre, nommé ou choisi, et le parseur lit ses octets", async () => {
    for (const chemin of ["faux-sdxs", join(dossier, "modeles", "oonx", "faux-sdxs")]) {
      const vu = await lancerAvec(chemin);
      expect(vu.texte, `le faux paquet a été ouvert : ${chemin}`).toContain("Protobuf parsing failed");
    }
  });

  test("un dossier pris ailleurs, posé par un graphe, est refusé sans rien ouvrir", async () => {
    const vu = await lancerAvec(ailleurs);
    expect(vu.texte).toContain("hors du dossier des modèles");
    expect(vu.texte, "rien n'a été ouvert").not.toContain("Protobuf");
  });

  test("une remontée hors du dossier des modèles est refusée sans rien ouvrir", async () => {
    const vu = await lancerAvec("../../ailleurs/faux-sdxs");
    expect(vu.texte).toContain("il remonte par");
    expect(vu.texte, "rien n'a été ouvert").not.toContain("Protobuf");
  });

  test("par le pont, Demucs ignore le chemin que donne la page", async () => {
    const faux = join(dossier, "ailleurs", "faux-demucs.onnx");
    writeFileSync(faux, "pas un modèle ONNX");
    const rendu = await page.evaluate(async (f) => {
      const api = (window as unknown as { api: { separerDemucs: (o: unknown) => Promise<{ ok: boolean; erreur?: string }> } }).api;
      return api.separerDemucs({ modelePath: f, canaux: [new Float32Array(8), new Float32Array(8)] });
    }, faux);
    expect(rendu.ok).toBe(false);
    expect(rendu.erreur).toContain("Modèle de séparation introuvable");
    expect(rendu.erreur, "le fichier de la page n'a pas été ouvert").not.toContain("faux-demucs");
    expect(rendu.erreur).not.toContain("Protobuf");
  });
});
