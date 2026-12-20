// plugins/ollama-arret.test.ts — « Arrêter » coupe le modèle de langue, dans chacun des nœuds qui l'emploient.
//
// LE DÉFAUT, MESURÉ DANS ELECTRON LE 2026-12-19 : le nœud s'arrêtait à l'écran, et Ollama générait toujours,
// la carte graphique prise. Aucun des quatre nœuds ne demandait l'arrêt de sa demande au processus principal.
//
// `arret-des-travaux.test.ts` LIT le code de chaque nœud, et le relais d'avancement de « Texte → image (MOSS) »
// lui suffit : il ne couvre pourtant que l'image, et non la mise en page rédigée avant elle. Ici, les quatre
// nœuds sont exécutés pour de bon.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";

const AIR = `X:1\nT:Essai\nM:4/4\nL:1/8\nK:G\n"G"GABG DGBG|"C"cBcd "G"efge|"D"dcBA GFGA|"G"BGAF "D"G4|]`;

const NOEUDS: [string, unknown[], Record<string, string | number>][] = [
  ["ollama-llm", ["bonjour"], {}],
  ["edition-abc-llm", [AIR, null], {}],
  ["prompt-vers-graphe", ["un delay puis la sortie"], { "Méthode": "ollama" }],
  ["texte-image-moss", ["a poster", null], { "Réécriture": "mise-en-page" }],
];

/** Le pont : Ollama ne répond qu'une fois lâché, et l'arrêt des travaux se compte. */
function poserPont() {
  const etat = { arrets: 0, demandes: 0, repondre: (_r: { reponse?: string; erreur?: string }) => {} };
  const api = {
    ollamaGenerer: () => { etat.demandes += 1; return new Promise((r) => { etat.repondre = r; }); },
    travauxAnnuler: async () => { etat.arrets += 1; return { ok: true, tues: 1 }; },
    sdcppMoss: async () => ({ ok: false, journal: "arrêt du cas" }),
    sdcppProgression: () => () => {},
  };
  vi.stubGlobal("window", { api });
  vi.stubGlobal("api", api);
  return etat;
}
afterEach(() => { vi.unstubAllGlobals(); });

describe("un nœud qui fait parler Ollama", () => {
  it.each(NOEUDS)("%s : « Arrêter » coupe la demande en cours, et n'en lance pas d'autre", async (id, entrees, params) => {
    const pont = poserPont();
    const c = new AbortController();
    const rendu = Promise.resolve(registre.trouverDef(id)!.executer(ctxDEssai(entrees, params, { signal: c.signal }) as never)).catch(() => null);
    await vi.waitFor(() => expect(pont.demandes).toBe(1), { timeout: 10_000 });
    expect(pont.arrets).toBe(0);
    c.abort();
    expect(pont.arrets, "Ollama génère encore").toBe(1);
    pont.repondre({ erreur: "Demande arrêtée." });
    await rendu;
    expect(pont.demandes, "un second appel est parti après l'arrêt").toBe(1);
  }, 20_000);

  it.each(NOEUDS)("%s : la demande finie, un arrêt plus tard ne tue pas le travail suivant", async (id, entrees, params) => {
    const pont = poserPont();
    const c = new AbortController();
    const rendu = Promise.resolve(registre.trouverDef(id)!.executer(ctxDEssai(entrees, params, { signal: c.signal }) as never)).catch(() => null);
    await vi.waitFor(() => expect(pont.demandes).toBe(1), { timeout: 10_000 });
    pont.repondre({ erreur: "Serveur Ollama injoignable" });
    await rendu;
    c.abort();
    expect(pont.arrets).toBe(0);
  }, 20_000);
});
