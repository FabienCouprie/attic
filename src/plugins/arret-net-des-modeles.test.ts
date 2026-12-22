// plugins/arret-net-des-modeles.test.ts — « Arrêter » arrête le modèle, et pas seulement la passe (D74-A).
//
// CE QUI ÉTAIT FAUX. La passe n'attend plus un nœud arrêté (`jusquALArret`), mais le worker d'un nœud à
// modèle n'en savait rien : il calculait jusqu'à sa fin, et la demande suivante faisait la queue
// derrière lui. Décision de Fabien du 2026-12-19 : l'arrêter net, au prix d'un modèle rechargé.
//
// CHAQUE NŒUD EST LANCÉ PUIS ARRÊTÉ, par sa vraie fiche, devant un double de worker qui ne répond que ce
// qu'on lui fait dire. Quatre choses sont tenues : le worker est terminé, le nœud rend une ANNULATION et
// non une erreur, aucune étape suivante ne part, et le lancement d'après trouve un worker neuf.
//
// LE DERNIER CAS LIT LA SOURCE : un nœud à worker gardé qu'on ajouterait sans l'arrêter y tombe.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { estAnnulation } from "../core/annulation";
import { ctxDEssai } from "../core/contexte-essai";
import { installerGardeWorker, terminerSurArret } from "./garde-worker";

type Poste = Record<string, unknown>;

class FauxWorker extends EventTarget {
  static tous: FauxWorker[] = [];
  static repondre: ((m: Poste, w: FauxWorker) => void) | null = null;
  postes: Poste[] = [];
  termine = 0;
  url: string;
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(url: unknown) { super(); this.url = String(url); FauxWorker.tous.push(this); }
  postMessage(m: Poste) { this.postes.push(m); FauxWorker.repondre?.(m, this); }
  terminate() { this.termine += 1; }
  dire(data: Poste) { this.dispatchEvent(new MessageEvent("message", { data })); }
}

// Tesseract choisit son ouvrier selon l'environnement, et celui de Node n'est pas un `Worker` : son
// `createWorker` est donc doublé, en gardant ce qui compte ici, un `new Worker` avant toute attente.
const tesseract = vi.hoisted(() => ({ pret: false }));
vi.mock("tesseract.js", () => ({
  PSM: { AUTO: "3" },
  createWorker: async () => {
    const w = new Worker("tesseract/worker.min.js") as unknown as FauxWorker;
    if (!tesseract.pret) await new Promise(() => {});
    return {
      setParameters: async () => {},
      recognize: () => { w.postes.push({ action: "recognize" }); return new Promise(() => {}); },
      terminate: async () => { w.terminate(); },
    };
  },
}));

const texte = "un texte à dire";
const son = () => new AudioBuffer({ numberOfChannels: 1, length: 16000, sampleRate: 16000 });
const image = () => new File([new Uint8Array(4)], "image.png", { type: "image/png" });
const anglaisRendu = (m: Poste, w: FauxWorker) => {
  if (m.prompt !== undefined) w.dire({ requestId: m.requestId, type: "done", text: "once upon a rainy love" });
};

interface Cas {
  nom: string; module: () => Promise<{ fiches: unknown }>; id: string; entree?: () => unknown; reglages?: Record<string, string>;
  /** Les entrées après la première, pour un nœud qui en exige plusieurs. */
  suite?: unknown[];
  /** Le worker attendu, s'il n'est pas le premier créé ; et ce qu'il faut répondre pour l'atteindre. */
  worker?: string; repondre?: (m: Poste, w: FauxWorker) => void; pret?: boolean;
  /** Ce que le worker a reçu quand le nœud est là où on veut l'arrêter ; sa première demande, sinon. */
  la?: (w: FauxWorker) => boolean;
}

const CAS: Cas[] = [
  { nom: "DistilGPT-2", module: () => import("./textgen"), id: "gpt2-paroles" },
  { nom: "Qwen", module: () => import("./textgen"), id: "qwen2.5-lyrics" },
  { nom: "Paroles multilingues, pendant l'anglais", module: () => import("./textgen"), id: "nllb-paroles" },
  { nom: "Paroles multilingues, pendant la traduction", module: () => import("./textgen"), id: "nllb-paroles",
    worker: "opus-worker", repondre: anglaisRendu },
  { nom: "Traduction OPUS-MT", module: () => import("./traduction"), id: "traduction-opus", entree: () => texte },
  { nom: "SpeechT5", module: () => import("./tts"), id: "tts-speecht5", entree: () => texte },
  { nom: "MMS", module: () => import("./tts"), id: "tts-mms", entree: () => texte },
  { nom: "Kokoro", module: () => import("./tts-kokoro"), id: "tts-kokoro", entree: () => texte },
  { nom: "Kokoro français", module: () => import("./tts-francais"), id: "tts-francais", entree: () => texte },
  { nom: "Dire une mélodie", module: () => import("./dire-melodie"), id: "dire-melodie",
    entree: () => ({ notes: [{ note: 55, velocite: 80, debut: 0, fin: 1 }] }), suite: [texte] },
  { nom: "Piper", module: () => import("./tts-piper"), id: "tts-piper", entree: () => texte },
  { nom: "Whisper", module: () => import("./speech-to-text"), id: "whisper-en", entree: son },
  { nom: "Légende d'image", module: () => import("./legende-image"), id: "legende-image", entree: image },
  { nom: "Couleur vers Suno", module: () => import("./couleur-suno-ia"), id: "couleur-suno-ia" },
  { nom: "Sherpa, pendant le vidage du cache", module: () => import("./sherpa-asr"), id: "sherpa-asr", entree: son,
    reglages: { "Cache modèle": "Vider et re-télécharger" }, la: (w) => w.postes[0]?.type === "clearCache" },
  { nom: "Sherpa, pendant le chargement", module: () => import("./sherpa-asr"), id: "sherpa-asr", entree: son },
  { nom: "Sherpa, pendant la transcription", module: () => import("./sherpa-asr"), id: "sherpa-asr", entree: son,
    repondre: (m, w) => { if (m.type === "init") w.dire({ requestId: m.requestId, type: "ready" }); },
    la: (w) => w.postes.some((m) => m.type === "transcribe") },
  { nom: "OCR, pendant le chargement", module: () => import("./ocr"), id: "ocr", entree: image, worker: "tesseract", la: () => true },
  { nom: "OCR, pendant la lecture", module: () => import("./ocr"), id: "ocr", entree: image, worker: "tesseract", pret: true },
];

/**
 * UN MORT NE RÉPOND PAS. Le garde-fou ferme les demandes en vol au moment où le worker meurt ; un nœud qui
 * tient son worker pendant qu'il attend l'inventaire des modèles n'en a encore aucune, et lui parle après sa
 * mort : il resterait « en cours » pour toujours, et la file avec lui. Relevé à la lecture le 2026-12-21.
 */
describe("un worker mort pendant que le nœud attend l'inventaire", () => {
  it.each(CAS.filter((c) => !c.repondre && !c.la && c.worker !== "tesseract"))("$nom parle à un worker vivant", async (cas) => {
    const morts = new Set<FauxWorker>();
    const tuer = async () => {
      for (const w of FauxWorker.tous) { morts.add(w); w.dispatchEvent(new Event("error")); }
      return null;
    };
    vi.stubGlobal("window", { api: { modelesEtat: tuer } });
    await cas.module();
    const arret = new AbortController();
    const issue = lancer(cas, arret.signal).catch(() => {});
    const w = await vi.waitFor(() => {
      const x = FauxWorker.tous.find((y) => y.postes.length > 0);
      if (!x) throw new Error("aucun worker n'a reçu de demande");
      return x;
    }, { timeout: 30000, interval: 5 });
    expect(morts.has(w), "la demande est partie vers un mort").toBe(false);
    arret.abort();
    await issue;
  });
});

/** Le worker du cas, une fois le nœud arrivé là où on veut l'arrêter. ATTENDU PAR SON ÉTAT, jamais par un délai. */
const arrive = (cas: Cas, sauf: ReadonlySet<FauxWorker> = new Set()) => vi.waitFor(() => {
  const w = FauxWorker.tous.find((x) => !sauf.has(x) && (!cas.worker || x.url.includes(cas.worker)));
  if (!w || !(cas.la ?? ((x) => x.postes.length > 0))(w)) throw new Error("le modèle n'a pas été lancé");
  return w;
}, { timeout: 30000, interval: 5 });

async function lancer(cas: Cas, signal: AbortSignal, journal: string[] = []) {
  const fiches = (await cas.module()).fiches as { id: string; executer(ctx: unknown): Promise<unknown> }[];
  const fiche = fiches.find((f) => f.id === cas.id);
  if (!fiche) throw new Error(`fiche introuvable : ${cas.id}`);
  const entrees = cas.entree ? [cas.entree(), ...(cas.suite ?? [])] : [null];
  return Promise.resolve(fiche.executer(ctxDEssai(entrees, cas.reglages ?? {}, { signal, onProgress: (m) => journal.push(m) })));
}

beforeEach(() => {
  FauxWorker.tous = [];
  FauxWorker.repondre = null;
  tesseract.pret = false;
  vi.stubGlobal("Worker", FauxWorker);
  vi.stubGlobal("document", { baseURI: "http://localhost/" });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.resetModules();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("« Arrêter » termine le modèle de chaque nœud", () => {
  it.each(CAS)("$nom", async (cas) => {
    FauxWorker.repondre = cas.repondre ?? null;
    tesseract.pret = cas.pret ?? false;
    // LE MODULE SE CHARGE AVANT L'ATTENTE : à froid et sous charge, il prend à lui seul plus de cinq secondes.
    await cas.module();
    const arret = new AbortController();
    const issue = lancer(cas, arret.signal).then((v) => ({ rendu: v }), (e: unknown) => ({ erreur: e }));
    const w = await arrive(cas);
    const avant = FauxWorker.tous.reduce((n, x) => n + x.postes.length, 0);
    expect(w.termine, "terminé avant l'arrêt").toBe(0);

    arret.abort();
    const fin = await issue;
    expect(w.termine, "le modèle calcule encore").toBeGreaterThan(0);
    expect("erreur" in fin && estAnnulation(fin.erreur), `rendu au lieu d'annulé : ${JSON.stringify(fin)}`).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(FauxWorker.tous.reduce((n, x) => n + x.postes.length, 0), "une étape suivante est partie").toBe(avant);

    // LE LANCEMENT D'APRÈS : un worker neuf, jamais celui qu'on vient de terminer.
    const anciens = new Set(FauxWorker.tous);
    const suite = new AbortController();
    const seconde = lancer(cas, suite.signal).catch(() => {});
    const neuf = await arrive(cas, anciens);
    expect(neuf.termine).toBe(0);
    suite.abort();
    await seconde;
  });

  it("UN MODÈLE QUI A FINI N'EST PAS TERMINÉ par un arrêt tardif : il reste prêt", async () => {
    FauxWorker.repondre = anglaisRendu;
    const arret = new AbortController();
    await lancer(CAS[0], arret.signal);
    arret.abort();
    expect(FauxWorker.tous).toHaveLength(1);
    expect(FauxWorker.tous[0].termine).toBe(0);
    await lancer(CAS[0], new AbortController().signal);
    expect(FauxWorker.tous, "le modèle s'est rechargé pour rien").toHaveLength(1);
  });

  it("SHERPA RECHARGE SON MODÈLE après un arrêt : sa configuration partait avec le worker terminé", async () => {
    const pendantLaTranscription = CAS.find((c) => c.nom === "Sherpa, pendant la transcription")!;
    FauxWorker.repondre = pendantLaTranscription.repondre!;
    const arret = new AbortController();
    const p = lancer(pendantLaTranscription, arret.signal).catch(() => {});
    const ancien = await arrive(pendantLaTranscription);
    arret.abort();
    await p;
    void lancer(pendantLaTranscription, new AbortController().signal);
    expect((await arrive(pendantLaTranscription, new Set([ancien]))).postes.map((m) => m.type)).toEqual(["init", "transcribe"]);
  });
});

describe("terminerSurArret", () => {
  it("une passe DÉJÀ arrêtée ne lance rien", async () => {
    const w = installerGardeWorker(new FauxWorker("x"));
    const travail = vi.fn(async () => "fait");
    const arret = new AbortController();
    arret.abort();
    await expect(terminerSurArret(w, arret.signal, travail)).rejects.toSatisfy(estAnnulation);
    expect(travail).not.toHaveBeenCalled();
  });

  it("sans signal, il attend le travail et n'y touche pas", async () => {
    const w = installerGardeWorker(new FauxWorker("x"));
    expect(await terminerSurArret(w, undefined, async () => 3)).toBe(3);
    expect(w.termine).toBe(0);
  });

  it("DEUX NŒUDS DE LA MÊME PASSE SUR UN SEUL WORKER sont annulés tous les deux", async () => {
    const oublier = vi.fn();
    const w = installerGardeWorker(new FauxWorker("x"), oublier);
    const arret = new AbortController();
    const demande = (id: string) => terminerSurArret(w, arret.signal, () => new Promise((resolve) => {
      w.addEventListener("message", (e) => { if ((e as MessageEvent).data.requestId === id) resolve((e as MessageEvent).data); });
      w.postMessage({ requestId: id });
    })).then(() => "rendu", (e: unknown) => estAnnulation(e));
    const deux = [demande("a"), demande("b")];
    arret.abort();
    expect(await Promise.all(deux)).toEqual([true, true]);
    expect(oublier).toHaveBeenCalled();
  });
});

describe("aucun nœud à worker gardé n'oublie l'arrêt", () => {
  // Ceux qui terminent leur worker par leur propre chemin, lu et éprouvé dans leurs cas.
  const PAR_LEUR_CHEMIN = ["hors-fil.ts", "hors-lot.ts", "magenta.ts", "mener-apprentissage.ts", "onnx-hors-fil.ts"];

  it("chaque fichier qui pose le garde-fou termine aussi son worker", () => {
    const dossier = "src/plugins";
    const fautifs = readdirSync(dossier)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "garde-worker.ts")
      .filter((f) => {
        const source = readFileSync(`${dossier}/${f}`, "utf-8");
        if (!/installerGardeWorker\(/.test(source)) return false;
        if (PAR_LEUR_CHEMIN.includes(f)) return !/addEventListener\("abort"/.test(source) || !/terminate\(\)/.test(source);
        return !/terminerSurArret\(\w+, ctx\.signal,/.test(source);
      });
    expect(fautifs, "« Arrêter » laisserait leur modèle calculer").toEqual([]);
  });
});
