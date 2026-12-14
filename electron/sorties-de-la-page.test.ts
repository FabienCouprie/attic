// electron/sorties-de-la-page.test.ts — Ce que la page, ses cadres et ses workers joignent hors de la
// machine, et comment (D13-A).
//
// ═══ LE DÉFAUT, MESURÉ LE 2026-12-14 DANS L'APPLICATION CONSTRUITE ═══
//
// `connect-src` admettait tout seau de `storage.googleapis.com`, Kaggle, googleusercontent et tfhub,
// dont la page ne se sert plus, et toute méthode : un POST vers l'API de Hugging Face partait. Un
// worker servi par fichier, qui ne reçoit aucune politique, joignait n'importe quel hôte.
//
// ═══ CE QUE CES CAS TIENNENT ═══
//
// Une liste, la même dans `connect-src` et dans le filtre de la session ; GET, HEAD et OPTIONS seuls
// hors de la machine ; et `telecharger:url` qui ne part que d'un point de contrôle publié.
// `tests-e2e/sorties-de-la-page-dans-application.spec.ts` tient la même règle dans l'application
// construite, workers compris.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require_ = createRequire(import.meta.url);
const hl = require_("./hors-ligne.cjs");
const { SORTIES, sourcesConnect, sortieAdmise, refusDeSortie } = require_("./sorties-de-la-page.cjs");
const { CSP_DOCUMENT, CSP_CADRE, CSP_TRAVAILLEUR_VOSK } = require_("./politique-securite.cjs");
const { armerRequetesDeLaSession } = require_("./requetes-de-la-session.cjs");
const { departDeTelechargementAutorise, hoteDeTelechargementAutorise } = require_("./hotes-telechargement.cjs");

afterEach(() => hl.poserHorsLigne(false));

describe("la liste des sorties", () => {
  it("admet ce que la page emploie : Hugging Face et ses fichiers, les langues de Tesseract", () => {
    for (const a of [
      "https://huggingface.co/Xenova/speecht5_tts/resolve/main/config.json",
      "https://cdn-lfs.huggingface.co/repos/x", "https://cas-bridge.xethub.hf.co/xet-bridge-us/x",
      "https://a.xet-bridge-us.hf.co/x", "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    ]) expect(sortieAdmise(a), a).toBe(true);
  });

  it("refuse ce dont la page ne se sert plus, ce qui imite un hôte admis, et le clair", () => {
    for (const a of [
      "https://storage.googleapis.com/seau/x", "https://seau.storage.googleapis.com/x", "https://tfhub.dev/x",
      "https://www.kaggle.com/api/v1/x", "https://x.googleusercontent.com/", "https://cdn.jsdelivr.net/npm/autre/x",
      "https://cdn.jsdelivr.net/gh/qui/depot/x", "https://huggingface.co.sonde.invalid/", "https://sondehf.co/",
      "http://huggingface.co/x", "https://u:p@huggingface.co/x", "https://x.hf.space/", "wss://huggingface.co/x",
    ]) expect(sortieAdmise(a), a).toBe(false);
  });

  it("refusDeSortie : seuls GET, HEAD et OPTIONS sortent, même vers un hôte admis ; le local n'est pas regardé", () => {
    expect(refusDeSortie("https://huggingface.co/x", "GET")).toBeNull();
    expect(refusDeSortie("https://huggingface.co/x", "HEAD")).toBeNull();
    expect(refusDeSortie("https://huggingface.co/x", "OPTIONS")).toBeNull();
    expect(refusDeSortie("https://huggingface.co/api/repos/create", "POST")).toMatchObject({ raison: "methode", methode: "POST" });
    expect(refusDeSortie("https://storage.googleapis.com/seau/objet", "PUT")).toMatchObject({ raison: "methode" });
    expect(refusDeSortie("https://sonde.invalid/?d=CANARI", "GET")).toEqual({ raison: "adresse", origine: "https://sonde.invalid" });
    expect(refusDeSortie("http://127.0.0.1:11434/api/generate", "POST")).toBeNull();
    expect(refusDeSortie("file:///C:/attic/dist/index.html", "GET")).toBeNull();
    expect(refusDeSortie("attic-res://oonx/vosk-model-small-fr-0.22.tar.gz", "GET")).toBeNull();
  });

  it("connect-src dit la même liste, pour le document, le cadre et Vosk, et plus aucun hôte retiré", () => {
    const connect = (csp: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("connect-src"))!;
    for (const csp of [CSP_DOCUMENT, CSP_CADRE, CSP_TRAVAILLEUR_VOSK]) {
      const c = connect(csp);
      expect(c).toContain(sourcesConnect());
      expect(c).not.toMatch(/googleapis|tfhub|kaggle|googleusercontent|jsdelivr\.net(?!\/npm\/@tesseract\.js-data\/)/);
    }
    expect(sourcesConnect().split(" ")).toHaveLength(SORTIES.length);
  });
});

describe("le filtre de la session tient la liste, toujours armé", () => {
  function session() {
    let ecouteur: ((d: { url: string; method?: string; resourceType?: string }, r: (x: { cancel?: boolean }) => void) => void) | null = null;
    return {
      webRequest: { onBeforeRequest: (f: typeof ecouteur) => { ecouteur = f; } },
      repondre: (url: string, method = "GET") => {
        let rendu: { cancel?: boolean } | null = null;
        ecouteur!({ url, method, resourceType: "xhr" }, (x) => { rendu = x; });
        return rendu;
      },
    };
  }
  const DIST = { dossierDist: "C:\\attic\\dist", plateforme: "win32" };

  it("hors de la liste ou par une autre méthode, coupé et nommé une fois par l'origine seule ; le reste passe", () => {
    const s = session();
    const journal: string[] = [];
    armerRequetesDeLaSession(s, { ...DIST, journal: (l: string) => journal.push(l) });
    expect(s.repondre("https://sonde.invalid/chemin?d=CANARI")).toEqual({ cancel: true });
    expect(s.repondre("https://sonde.invalid/autre?d=CANARI")).toEqual({ cancel: true });
    expect(s.repondre("https://huggingface.co/api/repos/create", "POST")).toEqual({ cancel: true });
    expect(s.repondre("https://huggingface.co/x/resolve/main/a.onnx")).toEqual({});
    expect(s.repondre("http://127.0.0.1:11434/api/generate", "POST")).toEqual({});
    expect(journal).toEqual([
      "[attic] sortie refusée vers https://sonde.invalid : adresse hors de la liste des sorties",
      "[attic] sortie refusée vers https://huggingface.co : méthode POST (seuls GET, HEAD et OPTIONS sortent)",
    ]);
    expect(journal.join("\n")).not.toMatch(/CANARI|chemin/);
  });

  it("AVANT LE HORS-LIGNE : une sortie refusée l'est par sa règle, et une sortie admise par le hors-ligne", () => {
    hl.poserHorsLigne(true);
    const s = session();
    const journal: string[] = [];
    armerRequetesDeLaSession(s, { ...DIST, journal: (l: string) => journal.push(l) });
    expect(s.repondre("https://storage.googleapis.com/seau/x")).toEqual({ cancel: true });
    expect(s.repondre("https://huggingface.co/x")).toEqual({ cancel: true });
    expect(journal).toEqual([
      "[attic] sortie refusée vers https://storage.googleapis.com : adresse hors de la liste des sorties",
      "[attic] hors ligne strict : requête vers https://huggingface.co coupée",
    ]);
  });
});

describe("telecharger:url ne part que d'un point de contrôle publié", () => {
  const depart = (a: string) => departDeTelechargementAutorise(new URL(a));

  it("TF Hub, Kaggle et le seau de Magenta partent ; tout autre seau, googleusercontent ou un sous-domaine non", () => {
    expect(depart("https://tfhub.dev/google/model/1")).toBe(true);
    expect(depart("https://www.kaggle.com/models/x")).toBe(true);
    expect(depart("https://kaggle.com/models/x")).toBe(true);
    expect(depart("https://storage.googleapis.com/magentadata/js/checkpoints/ddsp/violin/model.json")).toBe(true);
    for (const a of [
      "https://storage.googleapis.com/sonde-seau/x?d=CANARI", "https://sonde-seau.storage.googleapis.com/x",
      "https://storage.googleapis.com/magentadata-sonde/x", "https://x.googleusercontent.com/x", "https://sonde.kaggle.com/x",
      "https://kagglesdsdata.blob.core.windows.net/x", "http://tfhub.dev/x", "https://u@tfhub.dev/x",
    ]) expect(depart(a), a).toBe(false);
  });

  it("les redirections gardent la liste entière : un seau ou googleusercontent restent admis après le départ", () => {
    expect(hoteDeTelechargementAutorise(new URL("https://storage.googleapis.com/kaggle-models-data/x"))).toBe(true);
    expect(hoteDeTelechargementAutorise(new URL("https://x.googleusercontent.com/x"))).toBe(true);
  });

  it("LE CANAL VÉRIFIE LE DÉPART AVANT TOUTE CONNEXION", () => {
    const source = readFileSync(join(__dirname, "ipc-modeles.cjs"), "utf8");
    const canal = source.slice(source.indexOf('ipcMain.handle("telecharger:url"'));
    const verif = canal.indexOf("if (!departDeTelechargementAutorise(url))");
    expect(verif, "le canal ne vérifie plus son départ").toBeGreaterThan(0);
    expect(verif).toBeLessThan(canal.indexOf("telechargerRedirections(url, 0)"));
  });
});
