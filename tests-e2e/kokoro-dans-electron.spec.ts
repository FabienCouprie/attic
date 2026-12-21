// tests-e2e/kokoro-dans-electron.spec.ts — Le paquet de Kokoro, pris au panneau, sert dans l'application construite.
//
// ═══ POURQUOI CETTE ÉPREUVE, ALORS QUE `kokoro-provenance.spec.ts` EXISTE ═══
//
// Celle-là interroge le serveur de développement, où un chemin enraciné comme `/oonx/…` se résout.
// L'application construite charge sa page depuis `file://`, où il ne désigne rien : le sondage du
// miroir y répondait « absent » pour toujours. RELEVÉ LE 2026-12-21 dans l'application construite :
// le paquet de 121 Mo était à sa place, et les deux nœuds repartaient chez Hugging Face, donc
// échouaient sans réseau. L'épreuve de développement, elle, passait.
//
// HORS LIGNE STRICT, ET C'EST CE QUI PROUVE LA PROVENANCE : rien ne peut venir de l'amont, donc tout
// ce que le moteur ouvre vient du disque.
//
// DEUX CAS PAR NŒUD :
//   — un FAUX paquet, dont le poids n'est que du texte, posé dans un dossier de modèles jetable. Le
//     moteur doit aller jusqu'à l'analyser et échouer dessus. Ce cas ne demande aucun modèle ;
//   — le VRAI paquet, quand `npm run download:kokoro` l'a posé : la synthèse aboutit, donc la voix
//     vient elle aussi du disque. Le faux paquet ne va pas jusque-là.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { effacerProfil } from "./demarrage-electron";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const DEPOT = join("oonx", "kokoro-82m", "onnx-community", "Kokoro-82M-v1.0-ONNX");
const VRAI = join(RACINE, "public", DEPOT, "onnx", "model_quantized.onnx");

const NOEUDS = [
  { ficheId: "tts-kokoro", texte: "Hello.", voix: "af_heart" },
  { ficheId: "tts-francais", texte: "Bonjour.", voix: "ff_siwis" },
];

/** Le dépôt, tel que la bibliothèque le lit, avec un poids qui n'est pas un graphe ONNX. */
function poserFauxPaquet(modeles: string): void {
  const lieu = join(modeles, DEPOT);
  mkdirSync(join(lieu, "onnx"), { recursive: true });
  writeFileSync(join(lieu, "config.json"), JSON.stringify({ model_type: "style_text_to_speech_2" }));
  writeFileSync(join(lieu, "tokenizer_config.json"), JSON.stringify({ model_max_length: 512, pad_token: "$", tokenizer_class: "PreTrainedTokenizer", unk_token: "$" }));
  writeFileSync(join(lieu, "tokenizer.json"), JSON.stringify({
    version: "1.0", truncation: null, padding: null, added_tokens: [], normalizer: null,
    pre_tokenizer: { type: "Split", pattern: { Regex: "" }, behavior: "Isolated", invert: false },
    post_processor: null, decoder: null, model: { type: "WordLevel", vocab: { $: 0, a: 1 } },
  }));
  writeFileSync(join(lieu, "onnx", "model_quantized.onnx"), "pas un modèle ONNX");
}

/** Lance l'application, hors ligne, sur un profil et un dossier de modèles jetables. */
async function lancerApplication(dossier: string): Promise<{ application: ElectronApplication; page: Page }> {
  mkdirSync(join(dossier, "profil"), { recursive: true });
  mkdirSync(join(dossier, "modeles", "oonx"), { recursive: true });
  writeFileSync(join(dossier, "profil", "config.json"), JSON.stringify({ dossierModeles: join(dossier, "modeles") }));
  const application = await electron.launch({
    args: [RACINE, "--lang=fr", `--user-data-dir=${join(dossier, "profil")}`],
    env: { ...process.env, NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" },
  });
  const page = await application.firstWindow();
  await page.waitForSelector(".attic-app", { timeout: 60_000 });
  return { application, page };
}

/** Pose un texte relié à cette synthèse, lance, et rend ce que le nœud en dit. */
async function parler(page: Page, noeud: { ficheId: string; texte: string }, fin: RegExp): Promise<string> {
  const graphe = {
    nodes: [
      { id: "texte", type: "atelier", position: { x: 0, y: 100 }, data: { ficheId: "source-texte", parametres: { Texte: noeud.texte } } },
      { id: "voix", type: "atelier", position: { x: 400, y: 100 }, data: { ficheId: noeud.ficheId, parametres: {} } },
    ],
    edges: [{ id: "e1", source: "texte", target: "voix", sourceHandle: "out:0", targetHandle: "in:0" }],
  };
  await page.evaluate((g) => { localStorage.setItem("attic-encours", g); localStorage.setItem("attic-lang", "fr"); }, JSON.stringify(graphe));
  await page.reload();
  const carte = page.locator('.react-flow__node[data-id="voix"]');
  await carte.waitFor({ timeout: 60_000 });
  await page.locator(".attic-btn-lancer").click();
  await expect(carte.locator(".attic-node-statut-label")).toHaveText(fin, { timeout: 120_000 });
  return ((await carte.textContent()) ?? "").replace(/\s+/g, " ");
}

test.describe("le paquet de Kokoro sert dans l'application construite", () => {
  test.skip(!existsSync(BUILD), "pas de build : `npx vite build` d'abord");
  test.setTimeout(300_000);

  test("LE POIDS EST LU SUR LE DISQUE : un faux paquet fait échouer l'analyseur, et non le réseau", async () => {
    const dossier = mkdtempSync(join(tmpdir(), "attic-kokoro-"));
    poserFauxPaquet(join(dossier, "modeles"));
    const { application, page } = await lancerApplication(dossier);
    try {
      for (const noeud of NOEUDS) {
        const vu = await parler(page, noeud, /Erreur/);
        expect(vu, `${noeud.ficheId} a ouvert le poids du disque`).toMatch(/protobuf parsing failed/i);
      }
    } finally {
      await application.close().catch(() => {});
      await effacerProfil(dossier);
    }
  });

  test("LA VOIX AUSSI : avec le vrai paquet, les deux synthèses aboutissent sans réseau", async () => {
    test.skip(!existsSync(VRAI), "paquet absent : « npm run download:kokoro » le pose");
    const dossier = mkdtempSync(join(tmpdir(), "attic-kokoro-"));
    const { application, page } = await lancerApplication(dossier);
    try {
      for (const noeud of NOEUDS) {
        const vu = await parler(page, noeud, /Terminé|Erreur/);
        expect(vu, noeud.ficheId).toContain(`Kokoro TTS · ${noeud.voix} · `);
      }
    } finally {
      await application.close().catch(() => {});
      await effacerProfil(dossier);
    }
  });
});
