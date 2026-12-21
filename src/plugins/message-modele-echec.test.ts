// plugins/message-modele-echec.test.ts — Un nœud qui échoue faute de modèle dit par où le prendre.
//
// LE DÉFAUT (2026-12-21) : la note d'avancement promettait un téléchargement à cinquante-quatre nœuds, et
// ceux dont le modèle manquait échouaient ensuite sur « Modèle absent : C:\… », « Modèle MDX non disponible. » ou l'erreur
// d'un worker. Le renvoi à l'icône « Récupérer les modèles IA » manquait à la plupart de ces messages.
//
// CHAQUE NŒUD DU MANIFESTE EST LANCÉ, avec les sémantiques du moteur (`lancerFiche`), sur un inventaire où
// rien n'est pris et un pont qui rend l'échec qu'un moteur rend. Un nœud neuf entre donc dans l'épreuve
// en entrant au manifeste, sans qu'on l'y inscrive.
import "node-web-audio-api/polyfill.js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import "../audio/adaptateur";
import { entreesDEssai, lancerFiche, sonDEssai } from "../audio/lancer-fiche";
import { ctxDEssai } from "../core/contexte-essai";
import { formaterOctets } from "../ui/etat-modeles";
import { toutesLesFiches } from "./catalogue-pret";
import { annoncerModele, ouvrirRecueilDuModele, PRENNENT_LEUR_PAQUET, SE_RABATTENT_SUR_HUGGING_FACE } from "./message-modele";

interface Paquet { id: string; nom: string; noeuds: string[]; octets: number }
const PAQUETS = (JSON.parse(readFileSync("scripts/modeles-manifest.json", "utf8")) as { modeles: Paquet[] }).modeles;
const NOEUDS = [...new Set(PAQUETS.flatMap((p) => p.noeuds))].sort();
const ICONE = "« Récupérer les modèles IA »";
const taille = (id: string) => formaterOctets(PAQUETS.find((p) => p.id === id)!.octets);

/** L'inventaire où ces paquets sont pris, et aucun autre. */
const etatAvec = (pris: readonly string[] = []) => ({
  complets: pris.length, total: PAQUETS.length, octetsAPrendre: 0, manquants: [], sansAdresse: [],
  modeles: PAQUETS.map((p) => ({ ...p, complet: pris.includes(p.id), partiel: false, telechargeable: true })),
});

/** Un worker qui meurt à la première demande : ce que devient celui dont le modèle ne se charge pas. */
class WorkerQuiMeurt extends EventTarget {
  onmessage = null;
  onerror = null;
  postMessage() { queueMicrotask(() => this.dispatchEvent(new Event("error"))); }
  terminate() {}
}

/** Un pont dont chaque canal rend l'échec d'un moteur sans modèle, et l'inventaire donné. */
function poserPont(etat = etatAvec()) {
  const echec = async () => ({ ok: false, erreur: "Modèle absent : C:\\modeles\\x", journal: "Modèle absent : C:\\modeles\\x" });
  const api = new Proxy({ modelesEtat: async () => etat } as Record<string, unknown>, {
    get: (cible, nom: string) => cible[nom] ?? (/^(on|sur)[A-Z]/.test(nom) ? () => () => {} : echec),
  });
  // LES NŒUDS LISENT LE PONT DE DEUX FAÇONS, `window.api` et `globalThis.api` : la page n'a qu'un objet global.
  vi.stubGlobal("window", { api });
  vi.stubGlobal("api", api);
  vi.stubGlobal("Worker", WorkerQuiMeurt);
}

const parler = (langue: "fr" | "en") =>
  vi.stubGlobal("localStorage", { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} });

const fiche = (id: string) => toutesLesFiches.find((f) => f.id === id)!;

/** Ce que le nœud montre à la fin, qu'il l'ait rendu ou levé. */
async function dernierMot(id: string, entrees?: unknown[]) {
  const f = fiche(id);
  const l = await lancerFiche(f as never, {}, { entrees: entrees ?? entreesDEssai(f as never) });
  return l.levee ?? l.message;
}

/** Les paquets que le nœud annonce, lus à la taille de la première note qu'il dit. */
async function annonce(id: string, reglages: Record<string, string | number>, data: Record<string, unknown> = {}) {
  const f = fiche(id);
  let premier = "";
  const ctx = ctxDEssai(entreesDEssai(f as never), reglages, { ficheId: id, data, onProgress: (t) => { premier ||= t; throw new Error("assez"); } });
  await Promise.resolve(f.executer(ctx as never)).catch(() => {});
  return premier;
}

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
beforeEach(() => { parler("fr"); poserPont(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("un nœud dont le modèle manque renvoie à l'icône dans son échec", () => {
  /** Le classificateur se passe de son modèle et rend une classification heuristique, qu'il nomme. */
  const SE_PASSE_DE_SON_MODELE = "classificateur-genre";

  it.each(NOEUDS.filter((id) => !PRENNENT_LEUR_PAQUET.has(id) && id !== SE_PASSE_DE_SON_MODELE))("%s", async (id) => {
    const dit = await dernierMot(id);
    expect(dit).toContain(ICONE);
    expect(dit.split(ICONE), "le renvoi ne se dit qu'une fois").toHaveLength(2);
  });

  it("SAUF LE CLASSIFICATEUR DE GENRE, qui aboutit sans son modèle et le dit", async () => {
    expect(await dernierMot(SE_PASSE_DE_SON_MODELE, [sonDEssai(0.3)])).toContain("heuristique");
  });

  it("EN ANGLAIS AUSSI", async () => {
    parler("en");
    expect(await dernierMot("isoler-voix")).toContain("« Fetch the AI models »");
  });

  it("MAIS PAS QUAND LE MODÈLE EST LÀ : l'échec a une autre cause", async () => {
    poserPont(etatAvec(PAQUETS.map((p) => p.id)));
    expect(await dernierMot("isoler-voix")).not.toContain(ICONE);
  });

  it("NI QUAND C'EST UNE ENTRÉE QUI MANQUE : aucun nœud n'accuse son modèle avant d'avoir lu ses entrées", async () => {
    const fautifs: string[] = [];
    for (const id of NOEUDS) {
      const f = fiche(id);
      if (!f.entrees.some((e) => e.type === "audio" && e.requis !== false)) continue;
      if ((await dernierMot(id, f.entrees.map(() => null))).includes(ICONE)) fautifs.push(id);
    }
    expect(fautifs).toEqual([]);
  });
});

describe("la note d'avancement dit ce qui va se passer", () => {
  it.each(NOEUDS)("%s", async (id) => {
    const notes: string[] = [];
    await annoncerModele({ onProgress: (t) => notes.push(t) }, id, "");
    expect(notes).toHaveLength(1);
    const promet = notes[0].includes("est récupéré d'abord");
    expect(promet, "seul un moteur qui prend son paquet peut le promettre").toBe(PRENNENT_LEUR_PAQUET.has(id));
    expect(notes[0].includes(ICONE), "les autres nomment l'icône").toBe(!promet);
    expect(notes[0].includes("Hugging Face")).toBe(SE_RABATTENT_SUR_HUGGING_FACE.has(id));
  });
});

describe("le recueil du nœud qui tourne", () => {
  const muet = { onProgress: () => {} };

  it("ne dit rien d'un nœud qui a réussi, ni d'un moteur qui prend son paquet, ni d'un message qui le dit déjà", async () => {
    const reussi = ouvrirRecueilDuModele();
    await annoncerModele(muet, "tts-kokoro", "");
    expect(reussi()).toBeUndefined();
    const prend = ouvrirRecueilDuModele();
    await annoncerModele(muet, "bruitage-ia", "");
    expect(prend({ message: "échec" })).toBeUndefined();
    const deja = ouvrirRecueilDuModele();
    await annoncerModele(muet, "debruitage-ia", "");
    expect(deja({ message: `Modèle GTCRN absent : prenez-le par l'icône ${ICONE}.` })).toBeUndefined();
  });

  it("SE FERME : le nœud d'après n'hérite pas du manque de celui d'avant", async () => {
    const avant = ouvrirRecueilDuModele();
    await annoncerModele(muet, "isoler-voix", "");
    expect(avant({ message: "échec" })).toContain(ICONE);
    expect(ouvrirRecueilDuModele()({ message: "échec" })).toBeUndefined();
  });

  it("UNE ANNONCE QUI REVIENT APRÈS L'ARRÊT DU NŒUD ne se note pas chez le suivant", async () => {
    let rendre = (_: unknown) => {};
    vi.stubGlobal("window", { api: { modelesEtat: () => new Promise((r) => { rendre = r; }) } });
    const arrete = ouvrirRecueilDuModele();
    const enVol = annoncerModele(muet, "isoler-voix", "");
    arrete();
    const suivant = ouvrirRecueilDuModele();
    rendre(etatAvec());
    await enVol;
    expect(suivant({ message: "échec" })).toBeUndefined();
  });
});

describe("un nœud n'annonce que le paquet que ses réglages emploient", () => {
  it.each([
    ["separateur-ia", { "Modèle": "Demucs 6s" }, "htdemucs-6s"],
    ["separateur-ia", { "Modèle": "Demucs (HT)" }, "htdemucs-fp16"],
    ["separateur-ia", { "Modèle": "MDX-Net" }, "separation-mdx"],
    ["vosk-asr", { Langue: "fr" }, "vosk-fr"],
    ["vosk-asr", { Langue: "en" }, "vosk-en"],
    ["sous-titres-srt", { Langue: "en" }, "vosk-en"],
    ["parole-vers-sequence", { Langue: "en" }, "vosk-en"],
    ["couper-aux-mots", { Langue: "en" }, "vosk-en"],
    ["classificateur-genre", { Mode: "ai" }, "genre"],
    ["texte-image", {}, "sdxs-512"],
  ] as [string, Record<string, string>, string][])("%s, %o : %s", async (id, reglages, paquet) => {
    expect(await annonce(id, reglages)).toContain(`(${taille(paquet)})`);
  });

  it.each([
    ["separateur-ia", { "Modèle": "MDX-Net", "URL du modèle": "https://exemple.invalide/m.onnx" }, {}],
    ["separateur-ia", { "Modèle": "MDX-Net" }, { modeleFichier: new File(["x"], "m.onnx") }],
    ["classificateur-genre", { Mode: "ai" }, { modeleFichier: new File(["x"], "m.onnx") }],
    ["classificateur-genre", { Mode: "heuristic" }, {}],
    ["texte-image", { "Chemin modèle": "mon-paquet" }, {}],
  ] as [string, Record<string, string>, Record<string, unknown>][])("%s, %o : aucun, le sien ne sert pas", async (id, reglages, data) => {
    expect(await annonce(id, reglages, data)).not.toContain(ICONE);
  });
});
