// plugins/transcription-midi.test.ts — Le choix de modèle du nœud, et ce qui part vers le pont.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeMidi } from "midi-file";

import { ctxDEssai } from "../core/contexte-essai";
import { formaterOctets } from "../ui/etat-modeles";
import { fiches } from "./transcription-midi";

const fiche = fiches.find((f) => f.id === "transcription-midi")!;

function son(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: 1600, sampleRate: 16000 });
  b.getChannelData(0)[0] = 0.1;
  return b;
}

function midiVide(): Uint8Array {
  return new Uint8Array(writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
    tracks: [[{ deltaTime: 0, type: "endOfTrack" }]],
  } as any));
}

function poserPont() {
  const demandes: Record<string, unknown>[] = [];
  vi.stubGlobal("api", {
    muscriptorTranscrire: async (o: Record<string, unknown>) => {
      demandes.push(o);
      return { ok: true, midi: midiVide(), evenements: "[]" };
    },
    muscriptorProgression: () => () => {},
  });
  return demandes;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("le nœud Transcription MIDI et le choix de modèle", () => {
  it("propose Petit et Moyen, avec Petit par défaut", () => {
    const modele = fiche.parametres.find((p) => p.nom === "Modèle")!;
    expect([modele.type, modele.options, modele.optionsEn, modele.optionIds, modele.defaut])
      .toEqual(["choix", ["Petit", "Moyen"], ["Small", "Medium"], ["petit", "moyen"], "Petit"]);
  });

  it("LE CHOIX PART AU PONT : petit par défaut, moyen quand il est choisi", async () => {
    const demandes = poserPont();
    await fiche.executer!(ctxDEssai([son()], {}, { ficheId: fiche.id }) as any);
    await fiche.executer!(ctxDEssai([son()], { "Modèle": "moyen" }, { ficheId: fiche.id }) as any);
    expect(demandes.map((d) => d.modele)).toEqual(["petit", "moyen"]);
    expect(demandes.every((d) => d.audio instanceof Uint8Array)).toBe(true);
  });

  it("N'ANNONCE QUE LE MODÈLE CHOISI, jamais le poids de l'autre", async () => {
    // Le manifeste relie les deux fichiers au même nœud ; sans `ecartes`, choisir le petit ferait
    // annoncer 1,64 Go au lieu de 412 Mo, et l'inverse annoncerait le petit en plus du moyen.
    const etat = {
      complets: 0, total: 2, octetsAPrendre: 0, manquants: [], sansAdresse: [],
      modeles: [
        { id: "muscriptor", nom: "Petit", octets: 411_908_672, complet: false, partiel: false, telechargeable: true, noeuds: ["transcription-midi"] },
        { id: "muscriptor-medium", nom: "Moyen", octets: 1_228_154_944, complet: false, partiel: false, telechargeable: true, noeuds: ["transcription-midi"] },
      ],
    };
    vi.stubGlobal("window", { api: { modelesEtat: async () => etat } });
    const dits = (modele?: string) => {
      const messages: string[] = [];
      const ctx = ctxDEssai([son()], modele ? { "Modèle": modele } : {}, { ficheId: fiche.id, onProgress: (t) => messages.push(t) });
      return fiche.executer!(ctx as any).then(() => messages);
    };
    poserPont();
    const petit = await dits();
    const moyen = await dits("moyen");
    expect(petit.some((t) => t.includes(formaterOctets(411_908_672)))).toBe(true);
    expect(petit.some((t) => t.includes(formaterOctets(1_228_154_944)))).toBe(false);
    expect(moyen.some((t) => t.includes(formaterOctets(1_228_154_944)))).toBe(true);
    expect(moyen.some((t) => t.includes(formaterOctets(411_908_672)))).toBe(false);
  });
});
