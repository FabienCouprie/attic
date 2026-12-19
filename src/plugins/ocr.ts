// plugins/ocr.ts — Nœud « OCR » : reconnaissance optique de caractères multi-alphabets
// en local via Tesseract.js (WASM). Reçoit une image, retourne le texte reconnu.
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { createWorker, PSM, type Worker as TesseractWorker } from "tesseract.js";
import { estAnnulation, jusquALArret } from "../core/annulation";

// ═══ LE CODE DE TESSERACT VIENT DU PAQUET, JAMAIS D'UN CDN ═══
//
// Sans ces deux chemins, Tesseract.js 7 prend sur jsdelivr son ouvrier (`worker.min.js`) puis son
// cœur. Mesuré le 2026-12-13 dans l'application construite, réseau coupé : le nœud tombait sur
// `importScripts` de `cdn.jsdelivr.net/npm/tesseract.js@v7.0.0/dist/worker.min.js`.
// - LE CŒUR EST LE FICHIER `.wasm.js`, qui porte son wasm en lui. Le `.js` du même nom irait
//   chercher un `.wasm` à côté de lui, sous un nom que Vite aura haché. Un chemin qui finit par `js`
//   est pris tel quel ; un dossier ferait choisir la variante, donc un fichier que rien n'émet.
// - `workerBlobURL: false` : l'ouvrier se lance de son fichier même, comme les autres workers de
//   l'application, au lieu d'un `blob:` qui ferait `importScripts` de ce fichier.
// - LES LANGUES, elles, restent téléchargées au premier emploi (`@tesseract.js-data` sur jsdelivr),
//   comme le dit la notice. Ce sont des données lues par le cœur, pas du code.
// `moteur-onnx-transformers.test.ts` garde les deux chemins.
const OUVRIER_TESSERACT = new URL("../../node_modules/tesseract.js/dist/worker.min.js", import.meta.url).href;
const COEUR_TESSERACT = new URL(
  "../../node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  import.meta.url,
).href;

/**
 * Crée l'ouvrier de Tesseract, et rejette si son chargement échoue.
 *
 * TESSERACT.JS 7 NE REJETTE PAS `createWorker` QUAND UNE LANGUE NE VIENT PAS. Seul l'échec de
 * l'action `load` rejette sa promesse, et sa chaîne de chargement avale le reste
 * (`.catch(() => {})` de `createWorker.js`). Mesuré le 2026-12-13, réseau coupé : l'ouvrier venu du
 * paquet chargeait, puis le nœud restait figé sur « loading language traineddata 0% », et l'erreur
 * remontait à la page comme une exception non rattrapée. Quand l'ouvrier venait de jsdelivr, c'est
 * `load` qui échouait, et le nœud tombait aussitôt.
 * - `errorHandler` reçoit l'échec, et fait rejeter la création.
 * - La bibliothèque ne rend l'ouvrier qu'en cas de succès. On relève donc celui qu'elle crée, par
 *   `new Worker` au tout début de `createWorker`, avant toute attente, pour l'arrêter au lieu de le
 *   laisser ouvert. L'arrêt de la passe prend le même chemin (D74-A).
 */
async function creerOuvrierTesseract(langues: string, onProgress: (msg: string) => void, signal?: AbortSignal): Promise<TesseractWorker> {
  let echouer: (e: Error) => void = () => {};
  const echec = new Promise<never>((_, rejeter) => { echouer = rejeter; });
  const Natif = globalThis.Worker;
  const crees: Worker[] = [];
  globalThis.Worker = class extends Natif {
    constructor(...args: ConstructorParameters<typeof Worker>) { super(...args); crees.push(this); }
  };
  let creation: Promise<TesseractWorker>;
  try {
    creation = createWorker(langues, undefined, {
      workerPath: OUVRIER_TESSERACT,
      corePath: COEUR_TESSERACT,
      workerBlobURL: false,
      errorHandler: (e) => echouer(new Error(String(e))),
      logger: (m) => {
        if (m?.status && m?.progress != null) {
          onProgress(`${traduire("progress.ocr")} ${m.status} ${Math.round(m.progress * 100)}%`);
        }
      },
    });
  } finally {
    globalThis.Worker = Natif;
  }
  try {
    return await jusquALArret(() => Promise.race([creation, echec]), signal);
  } catch (e) {
    for (const w of crees) w.terminate();
    throw e;
  }
}

async function ocrImage(fichier: File, langues: string, onProgress: (msg: string) => void, signal?: AbortSignal): Promise<string> {
  const codes = languesToArray(langues);
  const languesString = codes.length > 0 ? codes.join("+") : "eng";
  console.log("[ocr] langues brutes:", JSON.stringify(langues), "codes:", codes, "string:", languesString);
  const worker = await creerOuvrierTesseract(languesString, onProgress, signal);
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
    });
    // L'ARRÊT N'ATTEND PAS LA LECTURE : il mène droit au `finally`, qui termine l'ouvrier (D74-A).
    const result = await jusquALArret(() => worker.recognize(fichier), signal);
    return result.data.text?.trim() ?? "";
  } finally {
    await worker.terminate();
  }
}

const LANGUES_DEFAUT = "eng+fra+deu+spa+rus+ell+ara";

function isControlChar(code: number): boolean {
  return (code <= 0x1f) || code === 0x7f;
}

export function normaliserLangues(valeur: string): string {
  const nettoyee = Array.from(valeur)
    .filter((c) => !isControlChar(c.charCodeAt(0)) && !/\s/.test(c))
    .join("");
  return nettoyee || LANGUES_DEFAUT;
}

function languesToArray(langues: string): string[] {
  return langues
    .split("+")
    .map((l) => l.trim())
    .filter((l) => /^[a-zA-Z]{2,4}$/.test(l));
}

const ocrPlugins: FicheAudio[] = [
  fiche({
    id: "ocr",
    nom: "OCR",
    nomEn: "OCR",
    univers: "Traitement",
    famille: "Image",
    resume: "Reconnaît le texte dans une image avec Tesseract.js (multi-alphabets).",
    resumeEn: "Recognizes text in an image using Tesseract.js (multi-alphabet).",
    entrees: [{ nom: "Image", type: "image" }],
    sorties: [{ nom: "Texte", nomEn: "Text", type: "texte" }],
    parametres: [
      {
        nom: "Langues",
        nomEn: "Languages",
        type: "texte",
        defaut: "eng+fra+deu+spa+rus+ell+ara",
        defautEn: "eng+fra+deu+spa+rus+ell+ara",
        doc: "Codes de langues Tesseract séparés par « + » (ex: eng+fra+rus). Par défaut : latin, cyrillique, grec, arabe. Chaque langue télécharge son modèle (~2-10 Mo) depuis le CDN Tesseract.",
        docEn: "Tesseract language codes separated by « + » (e.g. eng+fra+rus). Default: Latin, Cyrillic, Greek, Arabic. Each language downloads its model (~2-10 MB) from the Tesseract CDN.",
      },
    ],
    async executer(ctx) {
      const fichier = ctx.entree(0) as File | null;
      if (!(fichier instanceof File)) {
        return { valeurs: [null], message: traduire("msg.connecter.image") };
      }
      try {
        const langues = normaliserLangues(ctx.paramTexte("Langues", LANGUES_DEFAUT));
        const texte = await ocrImage(fichier, langues, (msg) => ctx.onProgress(msg), ctx.signal);
        return {
          valeurs: [texte],
          message: texte ? `${texte.length} caractères` : traduire("msg.ocr.vide"),
        };
      } catch (e: any) {
        // Une annulation n'est pas un échec de ce composant. Voir `core/annulation.ts`.
        if (estAnnulation(e)) throw e;
        console.error("[ocr]", e);
        const detail = e?.message || String(e);
        return {
          valeurs: [null],
          erreur: true,
          message: `${traduire("msg.ocr.erreur")} ${detail}`,
        };
      }
    },
  }),
];

export const fiches: FicheAudio[] = ocrPlugins.map(avecDoc) as FicheAudio[];
