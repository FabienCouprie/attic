// src/plugins/traduction.test.ts — Ce que « Traduction OPUS-MT » demande à son worker, paire par paire.
//
// Deux modèles d'une seule paire ont disparu de Hugging Face (401, relevé le 2026-12-21). Le portugais passe
// par un modèle qui sait plusieurs langues d'arrivée, et qui les mélange si on ne lui dit pas laquelle.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { fiches, VERS_LE_PORTUGAIS } from "./traduction";

type Demande = { text: string; modelId: string; code?: string };
const demandes: Demande[] = [];

/** Un worker qui note la demande et répond aussitôt. */
class WorkerQuiRepond extends EventTarget {
  postMessage(demande: Demande) {
    demandes.push(demande);
    this.dispatchEvent(new MessageEvent("message", { data: { type: "done", text: "traduit" } }));
  }
  terminate() {}
}

beforeEach(() => { demandes.length = 0; vi.stubGlobal("Worker", WorkerQuiRepond); });
afterEach(() => { vi.unstubAllGlobals(); });

const fiche = fiches[0];
const paires = (fiche.parametres.find((p) => p.nom === "Paire") as { optionIds: string[] }).optionIds;

async function demandeDe(paire: string): Promise<Demande> {
  const res = await fiche.executer(ctxDEssai(["Hello"], { Paire: paire }) as never) as { valeurs: unknown[] };
  expect(res.valeurs).toEqual(["traduit"]);
  return demandes.at(-1)!;
}

describe("la traduction par paires", () => {
  it("L'ANGLAIS VERS LE PORTUGAIS PASSE PAR LE MODÈLE ROMAN, AVEC SON CODE DE LANGUE, sous l'identifiant d'avant", async () => {
    expect(paires, "un graphe enregistré porte « en-pt »").toContain("en-pt");
    expect(await demandeDe("en-pt")).toEqual({ text: "Hello", modelId: "Xenova/opus-mt-en-ROMANCE", code: ">>pt<<" });
    expect(VERS_LE_PORTUGAIS.code).toMatch(/^>>\w+<<$/);
  });

  it("L'ANGLAIS VERS LE JAPONAIS PASSE PAR FUGUMT, sous l'identifiant d'avant", async () => {
    expect(paires, "un graphe enregistré porte « en-ja »").toContain("en-ja");
    expect(await demandeDe("en-ja")).toEqual({ text: "Hello", modelId: "Kadonox/fugumt-en-ja-onnx", code: undefined });
  });

  it("LES AUTRES PAIRES ONT LEUR MODÈLE, ET AUCUN CODE", async () => {
    for (const paire of paires.filter((p) => p !== "en-pt" && p !== "en-ja")) {
      expect(await demandeDe(paire), paire).toEqual({ text: "Hello", modelId: `Xenova/opus-mt-${paire}`, code: undefined });
    }
  });
});
