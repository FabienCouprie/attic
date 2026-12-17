// plugins/qwen3-asr.test.ts — La fiche « Qwen3-ASR », son port texte et le pont.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ctxDEssai } from "../core/contexte-essai";
import { traduire } from "../i18n";
import { fiches } from "./qwen3-asr";

const fiche = fiches[0];
const SR = 8000;

function son(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: Math.round(SR * 0.1), sampleRate: SR });
  b.getChannelData(0)[0] = 0.25;
  return b;
}

function lancer(entrees: unknown[], reglages: Record<string, number | string> = {}) {
  return fiche.executer!(ctxDEssai(entrees, reglages, { ficheId: fiche.id }) as never) as Promise<{
    valeurs: unknown[]; message?: string; erreur?: boolean;
  }>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Qwen3-ASR", () => {
  it("porte le nom du modèle, une entrée Audio, une sortie Texte et le réglage Calcul", () => {
    expect(fiche.id).toBe("qwen3-asr");
    expect(fiche.nom).toBe("Qwen3-ASR");
    expect(fiche.nomEn).toBe("Qwen3-ASR");
    expect(fiche.famille).toBe("Speech to Text");
    expect(fiche.entrees.map((e) => [e.nom, e.type])).toEqual([["Audio", "audio"]]);
    expect(fiche.sorties.map((s) => [s.nom, s.nomEn, s.type])).toEqual([["Texte", "Text", "texte"]]);
    const calcul = fiche.parametres.find((p) => p.nom === "Calcul");
    expect(calcul?.type).toBe("choix");
    expect(calcul?.defaut).toBe("Automatique");
  });

  it("refuse hors de l'application de bureau avant de demander un modèle", async () => {
    const r = await lancer([son()]);
    expect(r.erreur).toBe(true);
    expect(r.message).toBe(traduire("msg.n_cessite_electron"));
    expect(r.valeurs).toEqual([null]);
  });

  it("transmet le son en WAV au pont, avec le calcul choisi, et rend son texte", async () => {
    const appels: { audio?: Uint8Array; calcul?: string }[] = [];
    vi.stubGlobal("api", {
      qwen3AsrTranscrire: async (options: { audio?: Uint8Array; calcul?: string }) => {
        appels.push(options);
        return { ok: true, texte: "  Bonjour le monde.  ", releves: { rtf: 0.12 } };
      },
    });
    const r = await lancer([son()], { Calcul: "CPU" });
    expect(r.erreur).toBeUndefined();
    expect(r.valeurs).toEqual(["Bonjour le monde."]);
    expect(r.message).toBe(traduire("msg.transcrit_var_0_var_1", "Bonjour le monde.", ""));
    expect(appels).toHaveLength(1);
    expect(appels[0].calcul).toBe("CPU");
    expect(appels[0].audio).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(appels[0].audio!.slice(0, 4))).toBe("RIFF");
    expect(appels[0].audio!.length).toBeGreaterThan(44);
  });

  it("porte les refus du pont : sans son, modèle absent, texte vide", async () => {
    vi.stubGlobal("api", {
      qwen3AsrTranscrire: async () => ({ ok: false, journal: "Modèle absent : /tmp/modele.gguf" }),
    });
    const sansSon = await lancer([]);
    expect(sansSon.erreur).toBe(true);
    expect(sansSon.message).toBe(traduire("msg.aucune_entr_e_audio"));

    const absent = await lancer([son()]);
    expect(absent.erreur).toBe(true);
    expect(absent.valeurs).toEqual([null]);
    expect(absent.message).toBe("Modèle absent : /tmp/modele.gguf");

    vi.stubGlobal("api", { qwen3AsrTranscrire: async () => ({ ok: true, texte: "   " }) });
    const vide = await lancer([son()]);
    expect(vide.erreur).toBe(true);
    expect(vide.message).toBe(traduire("msg.dater.rienEntendu"));
    expect(vide.valeurs).toEqual([null]);
  });

  it("traduit l'échec d'un canal disparu, et laisse passer une autre erreur", async () => {
    vi.stubGlobal("api", {
      qwen3AsrTranscrire: async () => {
        throw new Error("Error invoking remote method 'qwen3asr:transcrire': No handler registered for 'qwen3asr:transcrire'");
      },
    });
    const redemarrer = await lancer([son()]);
    expect(redemarrer.erreur).toBe(true);
    expect(redemarrer.message).toBe(traduire("msg.pont.redemarrer"));

    vi.stubGlobal("api", {
      qwen3AsrTranscrire: async () => { throw new Error("panne quelconque"); },
    });
    const brute = await lancer([son()]);
    expect(brute.erreur).toBe(true);
    expect(brute.message).toBe("panne quelconque");
  });
});
