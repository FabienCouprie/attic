// src/workers/moteur-onnx-transformers.js — Le moteur ONNX de Transformers.js, pris dans le paquet de
// l'application et jamais sur un CDN.
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-13 DANS L'APPLICATION CONSTRUITE, RÉSEAU COUPÉ ═══
//
// Transformers.js 4.2.0, à son import, pose `wasmPaths` sur
// `https://cdn.jsdelivr.net/npm/onnxruntime-web@<sa version>/dist/` si personne ne l'a fait avant lui.
// Au premier modèle chargé, le worker importait donc le code du moteur depuis ce CDN, script et wasm.
// Whisper, SpeechT5 et MMS-TTS échouaient alors hors ligne sur « no available backend found », alors
// que leur modèle est livré avec l'application. En ligne, le worker exécutait un script venu d'un
// tiers.
//
// ═══ LA VERSION EST CELLE QUE TRANSFORMERS.JS DÉCLARE ═══
//
// npm installe cette version sous `@huggingface/transformers/node_modules/onnxruntime-web`, parce que
// la racine en porte une autre : celle d'`audio/ia.ts`. Le code de liaison et le wasm doivent être
// ceux que la bibliothèque appelle. `moteur-onnx-transformers.test.ts` tient la version égale à
// celle que Transformers.js déclare. La variante `asyncify` est celle que le moteur demandait au CDN.
//
// Le procédé est celui de `kokoro-tts-worker.js` : `new URL(…, import.meta.url)` avec un chemin
// littéral. Vite en fait un fichier du paquet à la construction, et le sert tel quel en
// développement. Le chemin doit rester littéral, sinon Vite ne le voit pas.

/** Les deux fichiers du moteur, par adresse exacte : le code de liaison et son wasm. */
export const MOTEUR_ONNX_TRANSFORMERS = {
  mjs: new URL(
    "../../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs",
    import.meta.url,
  ).href,
  wasm: new URL(
    "../../node_modules/@huggingface/transformers/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm",
    import.meta.url,
  ).href,
};

/**
 * Pose le moteur du paquet sur l'`env` de Transformers.js. Elle s'appelle juste après l'import, avant
 * tout modèle : elle remplace l'adresse du CDN que la bibliothèque vient de poser.
 */
export function poserMoteurOnnxLocal(env) {
  env.backends.onnx.wasm.wasmPaths = MOTEUR_ONNX_TRANSFORMERS;
}
