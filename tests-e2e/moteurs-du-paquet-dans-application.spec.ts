// tests-e2e/moteurs-du-paquet-dans-application.spec.ts — Le code des moteurs d'inférence vient du
// paquet, dans l'application construite, réseau coupé.
//
// CE QUE CETTE ÉPREUVE GARDE. Mesuré le 2026-12-13 sur l'application construite : Whisper, SpeechT5
// et MMS-TTS importaient le moteur ONNX de Transformers.js depuis jsdelivr, et l'OCR y prenait
// l'ouvrier de Tesseract. Hors ligne, les quatre nœuds échouaient, ceux dont le modèle est livré
// compris. En ligne, leur worker exécutait un script venu d'un tiers. Le remède :
// `src/workers/moteur-onnx-transformers.js` et les deux chemins de `src/plugins/ocr.ts`. Le garde
// sous Node (`moteur-onnx-transformers.test.ts`) tient le code ; cette épreuve tient ce que
// l'application demande vraiment, et ce que la politique de sécurité laisse passer.
//
// L'INSTRUMENT. `ATTIC_HORS_LIGNE=1` coupe tout dès le lancement. Ensuite, le processus principal
// reçoit un `onBeforeRequest` qui fait la même coupe ET relève chaque adresse coupée ; il voit la
// page, ses workers et ses cadres. Il se pose APRÈS l'ouverture de la fenêtre : le mode hors ligne
// pose son propre écouteur au démarrage, et le dernier posé remplace l'autre. Posé avant elle, la
// sonde du 2026-12-13 ne relevait rien, pas même son témoin.
//
// LE TÉMOIN EST L'OCR. Son modèle de langue vient du réseau, et c'est une donnée. Il ne peut le
// demander qu'une fois son ouvrier et son cœur chargés : la demande coupée d'une langue prouve
// donc que le code est venu du paquet, et que l'instrument voit les workers.
import { test, expect, _electron as electron, type ElectronApplication, type Page } from "@playwright/test";
import { garderLExecution } from "./execution-gardee";
import { existsSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = join(RACINE, "dist", "index.html");
const WHISPER = join(RACINE, "public", "oonx", "whisper-base-en");

/** Une adresse qui porte du CODE de moteur : celui de Transformers.js ou celui de Tesseract. */
const CODE_DE_MOTEUR = /onnxruntime|ort-wasm|tesseract\.js@|tesseract\.js-core|tesseract-core|worker\.min\.js/;

type Noeud = { id: string; position: { x: number; y: number }; data: { ficheId: string; parametres: Record<string, unknown> } };
const noeud = (id: string, ficheId: string, x: number, parametres: Record<string, unknown> = {}): Noeud =>
  ({ id, position: { x, y: 0 }, data: { ficheId, parametres } });

type Releve = { rendu: unknown; texte: string; coupees: string[]; erreurs: string[]; tesseract: { ouverts: number; fermes: number } };

/** Lance l'application hors ligne, sème `source → cible`, presse Lancer, et rend ce qui a été coupé. */
async function lancerHorsLigne(source: Noeud, cible: Noeud): Promise<Releve> {
  const profil = mkdtempSync(join(tmpdir(), "attic-moteurs-"));
  const env: Record<string, string> = { ...(process.env as Record<string, string>), NODE_ENV: "test", ATTIC_HORS_LIGNE: "1" };
  for (const cle of ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS"]) delete env[cle];
  let app: ElectronApplication | null = null;
  try {
    app = await electron.launch({ args: [RACINE, `--user-data-dir=${profil}`], env });
    const page: Page = await app.firstWindow();
    const erreurs: string[] = [];
    const tesseract = { ouverts: 0, fermes: 0 };
    page.on("pageerror", (e) => erreurs.push(String(e)));
    page.on("worker", (w) => {
      if (!/worker\.min/.test(w.url())) return;
      tesseract.ouverts += 1;
      w.on("close", () => { tesseract.fermes += 1; });
    });
    await page.waitForLoadState("domcontentloaded");
    await app.evaluate(({ session }) => {
      const g = globalThis as unknown as { __coupees: string[] };
      g.__coupees = [];
      const local = (u: string) => /^(file|data|blob|about|devtools|chrome|chrome-extension|attic-res|attic-fichier):/.test(u)
        || /^(https?|wss?):\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//.test(u);
      session.defaultSession.webRequest.onBeforeRequest((d, rappel) => {
        if (local(d.url)) return rappel({});
        g.__coupees.push(d.url);
        rappel({ cancel: true });
      });
    });
    await page.evaluate((g) => localStorage.setItem("attic-encours", JSON.stringify(g)), {
      nodes: [source, cible],
      edges: [{ id: "e1", source: source.id, target: cible.id, sourceHandle: "out:0", targetHandle: "in:0" }],
    });
    await page.reload();
    await page.waitForSelector(".attic-app", { timeout: 60000 });
    await page.locator(`[data-id="${cible.id}"]`).waitFor({ timeout: 60000 });
    await garderLExecution(page);
    await page.getByRole("button", { name: /Lancer|Run/ }).click();
    await page.waitForFunction((id) => {
      const r = (globalThis as unknown as { __attic_execution__?: { resultats?: Map<string, unknown> } })
        .__attic_execution__?.resultats;
      return r instanceof Map && r.has(id);
    }, cible.id, { timeout: 240000 });
    await page.waitForTimeout(1500);
    const rendu = await page.evaluate((id) => {
      const v = (globalThis as unknown as { __attic_execution__: { resultats: Map<string, unknown> } })
        .__attic_execution__.resultats.get(id);
      const premier = Array.isArray(v) ? v[0] : v;
      return typeof premier === "string" ? premier : premier === null || premier === undefined ? null : "autre";
    }, cible.id);
    const texte = (await page.locator(`[data-id="${cible.id}"]`).innerText()).replace(/\s+/g, " ");
    const coupees = await app.evaluate(() => (globalThis as unknown as { __coupees: string[] }).__coupees);
    console.log(`\n${cible.data.ficheId} : rendu ${JSON.stringify(rendu)} ; ouvriers de Tesseract ${JSON.stringify(tesseract)} ; `
      + `erreurs ${JSON.stringify(erreurs)} ; coupées (${coupees.length}) :${coupees.map((u) => `\n  ${u}`).join("")}\n`);
    return { rendu, texte, coupees, erreurs, tesseract };
  } finally {
    await app?.close().catch(() => {});
    rmSync(profil, { recursive: true, force: true });
  }
}

test.describe("le code des moteurs d'inférence vient du paquet, dans l'application", () => {
  test.skip(!existsSync(BUILD), "Aucun build : lancer « npm run build » avant cette épreuve.");
  test.setTimeout(300000);

  test("L'OCR CHARGE SON OUVRIER ET SON CŒUR DU PAQUET : seule sa langue, une donnée, est demandée au réseau", async () => {
    const { texte, coupees, erreurs, tesseract } = await lancerHorsLigne(noeud("src", "generateur-pochette", 0), noeud("ocr", "ocr", 360));
    expect(coupees.filter((u) => CODE_DE_MOTEUR.test(u)), "du code de Tesseract vient du réseau").toEqual([]);
    expect(texte, "l'ouvrier ou le cœur de Tesseract n'a pas chargé").not.toMatch(/importScripts|TesseractCore/);
    expect(coupees.some((u) => /traineddata/.test(u)), `l'OCR n'a pas atteint ses langues : ${texte}`).toBe(true);
    // SANS SA LANGUE, LE NŒUD TOMBE, au lieu de rester figé sur « loading language traineddata » :
    // la passe a rendu son résultat (attendu plus haut), sans exception non rattrapée, et l'ouvrier
    // que Tesseract.js ne rend jamais dans ce cas est arrêté.
    expect(erreurs, "l'échec de la langue est remonté à la page sans être rattrapé").toEqual([]);
    expect(tesseract.ouverts, "aucun ouvrier de Tesseract ne s'est ouvert").toBeGreaterThan(0);
    expect(tesseract.fermes, "un ouvrier de Tesseract reste ouvert après l'échec").toBe(tesseract.ouverts);
  });

  test("WHISPER TRANSCRIT HORS LIGNE : son modèle est livré, et le moteur vient du paquet", async () => {
    test.skip(!existsSync(WHISPER), "Modèle absent de public/oonx : whisper-base-en.");
    const { rendu, texte, coupees } = await lancerHorsLigne(
      noeud("src", "metronome", 0, { "Tempo": 120, "Durée": 4 }), noeud("asr", "whisper-en", 360));
    expect(coupees.filter((u) => CODE_DE_MOTEUR.test(u)), "un fichier du moteur ONNX vient du réseau").toEqual([]);
    expect(typeof rendu, `Whisper n'a pas rendu de texte : ${texte}`).toBe("string");
  });
});
