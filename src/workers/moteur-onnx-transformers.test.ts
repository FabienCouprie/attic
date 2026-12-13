// src/workers/moteur-onnx-transformers.test.ts — Le code des moteurs d'inférence vient du paquet.
//
// Mesuré le 2026-12-13 dans l'application construite, réseau coupé : Whisper, SpeechT5 et MMS-TTS
// importaient le moteur ONNX de Transformers.js depuis jsdelivr et échouaient hors ligne, et l'OCR
// importait l'ouvrier de Tesseract du même CDN. Ces cas tiennent les trois conditions du remède :
// chaque worker qui importe Transformers.js pose le moteur du paquet ; ce moteur existe et c'est la
// version que la bibliothèque déclare ; l'OCR nomme son ouvrier et son cœur, et ils existent.
// L'épreuve dans l'application est `tests-e2e/moteurs-du-paquet-dans-application.spec.ts`.
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MOTEUR_ONNX_TRANSFORMERS } from "./moteur-onnx-transformers.js";

const ICI = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(ICI, "..");
const RACINE = resolve(SRC, "..");

/** Les fichiers de code de `src/`, hors cas de test. */
function sources(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return sources(chemin);
    return /\.(ts|tsx|js|mjs)$/.test(e.name) && !/\.test\.(ts|tsx|js)$/.test(e.name) ? [chemin] : [];
  });
}

const IMPORTE_TRANSFORMERS = /from\s+["']@huggingface\/transformers["']|import\(\s*["']@huggingface\/transformers["']\s*\)/;

describe("le moteur ONNX de Transformers.js vient du paquet", () => {
  const importeurs = sources(SRC).filter((f) => IMPORTE_TRANSFORMERS.test(readFileSync(f, "utf8")));

  it("LE BALAYAGE TROUVE LES WORKERS QUI IMPORTENT LA BIBLIOTHÈQUE (témoin de l'instrument)", () => {
    const noms = importeurs.map((f) => relative(SRC, f).replace(/\\/g, "/"));
    expect(noms).toEqual(expect.arrayContaining(["workers/asr-worker.js", "workers/tts-worker.js"]));
  });

  it("CHAQUE FICHIER QUI IMPORTE TRANSFORMERS.JS POSE LE MOTEUR DU PAQUET, juste après l'import", () => {
    const sansMoteur = importeurs
      .filter((f) => !/^\s*poserMoteurOnnxLocal\(env\);/m.test(readFileSync(f, "utf8")))
      .map((f) => relative(SRC, f));
    expect(sansMoteur, "ces fichiers prendraient le moteur sur jsdelivr").toEqual([]);
  });

  it("LES DEUX FICHIERS DU MOTEUR EXISTENT, et ce sont ceux de la même variante", () => {
    const mjs = fileURLToPath(MOTEUR_ONNX_TRANSFORMERS.mjs);
    const wasm = fileURLToPath(MOTEUR_ONNX_TRANSFORMERS.wasm);
    expect(existsSync(mjs), mjs).toBe(true);
    expect(existsSync(wasm), wasm).toBe(true);
    expect(mjs.replace(/\.mjs$/, "")).toBe(wasm.replace(/\.wasm$/, ""));
  });

  it("LE MOTEUR EST LA VERSION QUE TRANSFORMERS.JS DÉCLARE", () => {
    const transformers = JSON.parse(readFileSync(join(RACINE, "node_modules/@huggingface/transformers/package.json"), "utf8"));
    const paquetDuMoteur = resolve(dirname(fileURLToPath(MOTEUR_ONNX_TRANSFORMERS.mjs)), "..", "package.json");
    const moteur = JSON.parse(readFileSync(paquetDuMoteur, "utf8"));
    expect(moteur.name).toBe("onnxruntime-web");
    expect(moteur.version, "le code de liaison ne serait pas celui que la bibliothèque appelle")
      .toBe(transformers.dependencies["onnxruntime-web"]);
  });
});

describe("le code de Tesseract vient du paquet", () => {
  const ocr = readFileSync(join(SRC, "plugins/ocr.ts"), "utf8");
  /** Le chemin littéral d'un `new URL(…, import.meta.url)` nommé dans `ocr.ts`, résolu sur le disque. */
  const chemin = (nom: string): string => {
    const m = new RegExp(`const ${nom} = new URL\\(\\s*"([^"]+)",\\s*import\\.meta\\.url,?\\s*\\)\\.href`).exec(ocr);
    expect(m, `${nom} n'est plus un new URL(…, import.meta.url) littéral`).not.toBeNull();
    return resolve(SRC, "plugins", m![1]);
  };

  it("L'OUVRIER ET LE CŒUR SONT NOMMÉS, PASSÉS À `createWorker`, ET EXISTENT", () => {
    const ouvrier = chemin("OUVRIER_TESSERACT");
    const coeur = chemin("COEUR_TESSERACT");
    expect(existsSync(ouvrier), ouvrier).toBe(true);
    expect(existsSync(coeur), coeur).toBe(true);
    expect(ocr).toMatch(/workerPath: OUVRIER_TESSERACT,/);
    expect(ocr).toMatch(/corePath: COEUR_TESSERACT,/);
    expect(ocr).toMatch(/workerBlobURL: false,/);
  });

  it("LE CŒUR PORTE SON WASM EN LUI : il ne demande aucun `.wasm` à côté de lui", () => {
    const coeur = readFileSync(chemin("COEUR_TESSERACT"), "utf8");
    expect(chemin("COEUR_TESSERACT")).toMatch(/\.wasm\.js$/);
    expect(coeur, "ce cœur irait chercher un .wasm sous un nom que Vite a haché").not.toMatch(/tesseract-core[\w-]*\.wasm["']/);
  });
});
