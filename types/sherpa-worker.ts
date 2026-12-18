// types/sherpa-worker.ts — Ce que `public/sherpa-asr-worker.js` trouve dans sa portée globale.
//
// CE WORKER EST UN SCRIPT CLASSIQUE : il charge Sherpa-ONNX par `importScripts`, et ses bibliothèques
// posent leurs noms sur `self`. Rien ne les déclarait. Ne sont écrites ici que les parties dont le
// worker se sert, relevées dans `sherpa-onnx-core.js` et `sherpa-onnx-asr.js`, les fichiers que
// `scripts/download-sherpa-wasm.cjs` épingle par leur empreinte.
//
// UN FICHIER SANS `import` NI `export` : ce sont des déclarations globales, et `tsconfig.public-worker.json`
// est le seul projet qui les lise. Oxlint, qui lit un fichier à la fois, prend pour inutilisées les deux
// que le worker est seul à employer : la règle est levée sur chacune.

/** Un fichier du modèle : d'où il vient, et où l'écrire dans le système de fichiers du WASM. */
interface FichierSherpa {
  url: string;
  fsPath: string;
}

/** Ce que la page (`src/plugins/sherpa-asr.ts`) demande au worker. */
// eslint-disable-next-line no-unused-vars -- employé par le JSDoc de `public/sherpa-asr-worker.js`.
type DemandeAuWorkerSherpa =
  | { type: "init"; requestId: string; config: ConfigurationSherpa }
  | { type: "transcribe"; requestId: string; sampleRate: number; samples: ArrayBuffer }
  | { type: "clearCache"; requestId: string };

interface ConfigurationSherpa {
  files: FichierSherpa[];
  debug: number;
  recognizerConfig: object;
}

interface SystemeDeFichiersSherpa {
  mkdir(chemin: string): void;
}

/** Le runtime Emscripten. Le worker lui donne les trois premiers champs avant son chargement. */
interface ModuleSherpa {
  locateFile(chemin: string): string;
  print(): void;
  printErr(): void;
  /** Posé par la colle WASM une fois prête. */
  FS?: SystemeDeFichiersSherpa;
}

interface ProgressionSherpa {
  filename?: string;
  percent?: number;
  loaded?: number;
  total?: number;
}

declare class OfflineStream {
  acceptWaveform(frequence: number, echantillons: Float32Array): void;
  free(): void;
}

declare class OfflineRecognizer {
  constructor(configuration: object, module: ModuleSherpa);
  /** Le pointeur du reconnaisseur, 0 quand le WASM n'a pas pu le créer. */
  handle: number;
  createStream(): OfflineStream;
  decode(flux: OfflineStream): void;
  getResult(flux: OfflineStream): { text?: string };
  free(): void;
}

// eslint-disable-next-line no-unused-vars -- complète l'interface du même nom dans la bibliothèque `WebWorker`.
interface WorkerGlobalScope {
  Module: ModuleSherpa;
  global: WorkerGlobalScope;
  /** Appelé par `sherpa-onnx-core.js` quand le runtime est prêt, s'il est posé. */
  onModuleReady: (() => void) | undefined;
  OfflineRecognizer: typeof OfflineRecognizer;
  OfflineStream: typeof OfflineStream;
  SherpaOnnx: {
    FileSystem: {
      safeCreateDirectory(chemin: string, debug?: boolean): unknown;
      /** `false` en cas d'échec ; sa propre documentation annonce un booléen dans les deux cas. */
      safeLoadFile(url: string, chemin: string, debug?: boolean | number): Promise<false | { success: true; path: string }>;
    };
    Cache: { clear(): Promise<void> };
    onDownloadProgress: ((info: ProgressionSherpa) => void) | null;
  };
}
