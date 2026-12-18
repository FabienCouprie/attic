// `window.api`, le pont que le préchargement expose. ICI, et non dans un `tsconfig` : les specs et les cas
// de `scripts/` compilent aussi des fichiers de `src/`, et lisent ce fichier-ci pour cette raison.
/// <reference path="../types/pont-principal.ts" />

// Déclarations d'ambiance pour les modules sans types fournis.
declare module "lamejs";
declare module "lamejs/src/js/*";
declare module "soundtouchjs";
declare module "resonance-audio";

// Injecté par vite.config.ts (define) depuis la version de package.json.
declare const __APP_VERSION__: string;

// Verovio : le module WebAssembly et son enveloppe ESM n apportent pas de types.
declare module "verovio/wasm";
declare module "verovio/wasm-hum";
declare module "verovio/esm";

// jsdom, que la passe de croisement charge pour donner aux graveurs le `DOMParser` d'un navigateur.
declare module "jsdom";
