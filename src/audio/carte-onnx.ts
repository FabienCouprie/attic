// audio/carte-onnx.ts — Une session d'onnxruntime-web sur la carte graphique, et ce qui se passe
// quand la carte lâche (D16-C, décision de Fabien du 2026-12-12).
//
// CE QUI SE PASSAIT, MESURÉ CE JOUR-LÀ DANS ELECTRON. Le processus GPU de Chromium tombe : un WebGPU
// neuf remarche, mais la session MDX-Net que le worker ONNX garde d'un run à l'autre appartient à un
// appareil perdu. Le run suivant échouait (« createBuffer failed … too large for the implementation »),
// et celui d'après RESTAIT BLOQUÉ, sans avancement ni fin, jusqu'à « Arrêter ». Un worker neuf, lui,
// séparait de nouveau. onnxruntime-web n'initialise son appareil qu'une fois par module : recréer la
// session dans le même worker ne suffit pas, c'est le worker qu'il faut quitter.
//
// DEUX SIGNAUX, UN SEUL MESSAGE. La perte de l'appareil, que WebGPU annonce par `device.lost` (D16-B),
// et l'erreur levée par une session qui calcule sur la carte (D16-A), le filet si la perte n'est pas
// annoncée. Les deux appellent `signaler`, que le worker branche sur un message à la page ; la page
// abandonne alors le worker (`plugins/onnx-hors-fil.ts`). Sans worker, en test, rien n'est branché.
//
// UNE SESSION EST SUR LA CARTE quand on l'a demandée avec « webgpu » ET qu'onnxruntime-web a bien créé
// son appareil : `env.webgpu.device` n'existe qu'à partir de là. Une session repliée sur le wasm n'est
// pas sur la carte, et une erreur qu'elle lève n'a rien à voir avec elle.
import * as ort from "onnxruntime-web";

/** Ce qu'il faut de `GPUDevice` ici, les types de WebGPU n'étant pas ceux du projet. */
interface AppareilGpu {
  lost: Promise<{ message: string; reason: string }>;
}

let signaler: ((raison: string) => void) | null = null;
const surLaCarte = new WeakSet<object>();
const veilles = new WeakSet<object>();

/** Ce que fait la carte qui lâche ; `null` débranche. Le worker y met son message à la page. */
export function quandLaCarteLache(rappel: ((raison: string) => void) | null): void {
  signaler = rappel;
}

/** L'appareil WebGPU d'onnxruntime-web, s'il en a créé un. */
function appareil(): AppareilGpu | null {
  const d = (ort.env.webgpu as { device?: unknown }).device;
  return d && typeof d === "object" && "lost" in d ? (d as AppareilGpu) : null;
}

/**
 * Note qu'une session vient d'être créée avec `fournisseurs`, et veille sur son appareil (D16-B). La
 * perte n'est écoutée qu'une fois par appareil, quel que soit le nombre de sessions qui le partagent.
 */
export function noterSession(session: object, fournisseurs: readonly string[]): void {
  if (!fournisseurs.includes("webgpu")) return;
  const d = appareil();
  if (!d) return;
  surLaCarte.add(session);
  if (veilles.has(d)) return;
  veilles.add(d);
  void d.lost.then((info) => signaler?.(info.message || info.reason || "appareil perdu"));
}

/** Vrai si `session` calcule sur la carte. */
export function estSurLaCarte(session: object): boolean {
  return surLaCarte.has(session);
}

/** Une session sur la carte a levé (D16-A) : la carte est tenue pour perdue, `raison` est l'erreur. */
export function carteEnPanne(raison: string): void {
  signaler?.(raison);
}
