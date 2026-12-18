// plugins/chanter-melodie.test.ts — Le composant sur un faux pont OpenUtau.
//
// La conversion de la séquence en score et la mise en forme du rapport tournent pour de vrai ;
// seul le pont est remplacé par un WAV de quelques échantillons et un rapport de phonèmes.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { PHONEMISEURS } from "../audio/openutau/partition";
import { fiches } from "./chanter-melodie";

const fiche = fiches.find((f) => f.id === "chanter-melodie") as unknown as FicheLancable;

function wavPcm16(samples: number[], sampleRate = 44100): Uint8Array {
  const octets = new Uint8Array(44 + samples.length * 2);
  const vue = new DataView(octets.buffer);
  const ascii = (o: number, s: string) => { for (let i = 0; i < s.length; i++) octets[o + i] = s.charCodeAt(i); };
  ascii(0, "RIFF"); vue.setUint32(4, 36 + samples.length * 2, true); ascii(8, "WAVE");
  ascii(12, "fmt "); vue.setUint32(16, 16, true); vue.setUint16(20, 1, true); vue.setUint16(22, 1, true);
  vue.setUint32(24, sampleRate, true); vue.setUint32(28, sampleRate * 2, true);
  vue.setUint16(32, 2, true); vue.setUint16(34, 16, true);
  ascii(36, "data"); vue.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => vue.setInt16(44 + i * 2, s, true));
  return octets;
}

const sequence = {
  tempo: 100,
  notes: [
    { note: 60, velocite: 90, debut: 0, fin: 0.6 },
    { note: 64, velocite: 90, debut: 0.6, fin: 1.2 },
  ],
};

function poserPont(rapport: Record<string, unknown> = {}) {
  const appels: Record<string, unknown>[] = [];
  (globalThis as unknown as { window: unknown }).window = {
    api: {
      openutauRendre: async (options: Record<string, unknown>) => {
        appels.push(options);
        return {
          ok: true,
          nom: "chant.wav",
          donnees: wavPcm16([1000, -1000, 500, -500]),
          rapport: {
            singerName: "CHiAKi v1.8.1",
            phonemes: [
              { phoneme: "fr/b", ms: 0, endMs: 50, note: 0 },
              { phoneme: "fr/on", ms: 50, endMs: 500, note: 0 },
            ],
            notes: [
              { lyric: "bonjour", tone: 60, toneName: "C4", ms: 0, endMs: 600 },
              { lyric: "tout", tone: 64, toneName: "E4", ms: 600, endMs: 1200 },
            ],
            ...rapport,
          },
        };
      },
    },
  };
  return appels;
}

afterEach(() => { delete (globalThis as unknown as { window?: unknown }).window; });

describe("Chanter une mélodie", () => {
  it("demande l'application de bureau sans lever", async () => {
    const r = await lancerFiche(fiche, {}, { entrees: [sequence, "bonjour tout"] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("Electron");
  });

  it("transmet la partition, les réglages et la graine au pont, et rend l'audio et les phonèmes", async () => {
    const appels = poserPont();
    const r = await lancerFiche(fiche, {
      Langue: "en", "Étapes acoustiques": 12, "Étapes de variance": 30, "Étapes de hauteur": 8,
      "Charger la hauteur chantée": 0, Graine: 42,
    }, { entrees: [sequence, "bonjour"] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(false);
    expect(appels).toHaveLength(1);
    const o = appels[0];
    expect(o.langue).toBe("en");
    expect(o.pas).toBe(12);
    expect(o.pasVariance).toBe(30);
    expect(o.pasHauteur).toBe(8);
    expect(o.chargerHauteur).toBe(false);
    expect(o.graine).toBe(42);
    const partition = o.partition as { phonemizer: string; notes: unknown[]; paroles: string[] };
    expect(partition.phonemizer).toBe(PHONEMISEURS.en);
    expect(partition.notes).toEqual([[60, 480], [64, 480]]);
    expect(partition.paroles).toEqual(["bonjour"]);
    expect(r.message).not.toContain("sans parole");
    const audio = r.valeurs[0] as AudioBuffer;
    expect(audio.sampleRate).toBe(44100);
    expect(audio.duration).toBeCloseTo(4 / 44100, 6);
    expect(String(r.valeurs[1])).toContain("fr/b");
    expect(String(r.valeurs[1])).toContain("note 0");
    expect(r.message).toContain("2 notes");
    expect(r.message).toContain("graine 42");
    expect(r.message).toContain("CHiAKi v1.8.1");
  });

  it("affiche en anglais les sorties et le message quand l'interface est anglaise", async () => {
    const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (cle: string) => (cle.includes("lang") || cle.includes("Lang") ? "en" : null), setItem: () => {} },
    });
    try {
      poserPont();
      const r = await lancerFiche(fiche, { Graine: 7 }, { entrees: [sequence, "bonjour tout"], graine: 7 });
      expect(r.erreurRendue).toBe(false);
      expect(r.message).toContain("seed 7");
      expect(String(r.valeurs[1])).toContain("phonemes ·");
    } finally {
      if (avant) Object.defineProperty(globalThis, "localStorage", avant);
      else delete (globalThis as unknown as Record<string, unknown>).localStorage;
    }
  });

  it("refuse une séquence absente, plusieurs voix, un chevauchement ou trop de paroles, sans appeler le pont", async () => {
    const appels = poserPont();
    const trop = await lancerFiche(fiche, {}, { entrees: [sequence, "a b c"] });
    expect(trop.erreurRendue).toBe(true);
    expect(trop.message).toContain("3 paroles pour 2 notes");
    const chevauchement = await lancerFiche(fiche, {}, {
      entrees: [{
        notes: [
          { note: 60, velocite: 90, debut: 0, fin: 1 },
          { note: 64, velocite: 90, debut: 0.5, fin: 1.5 },
        ],
      }, "la li"],
    });
    expect(chevauchement.erreurRendue).toBe(true);
    expect(chevauchement.message).toContain("chevauchent");
    const deuxVoix = await lancerFiche(fiche, {}, {
      entrees: [{
        notes: [
          { note: 60, velocite: 90, debut: 0, fin: 0.5, voix: 0 },
          { note: 64, velocite: 90, debut: 0.5, fin: 1, voix: 1 },
        ],
      }, "la li"],
    });
    expect(deuxVoix.erreurRendue).toBe(true);
    expect(deuxVoix.message).toContain("plusieurs voix");
    const vide = await lancerFiche(fiche, {}, { entrees: [sequence, "  "] });
    expect(vide.erreurRendue).toBe(true);
    expect(vide.message).toContain("parole");
    expect(appels).toHaveLength(0);
  });

  it("dit combien de notes n'ont pas reçu de parole", async () => {
    poserPont({ sansParole: 3 });
    const trois = await lancerFiche(fiche, {}, { entrees: [sequence, "la"] });
    expect(trois.message).toContain("3 notes sans parole, sur la dernière voyelle");
    poserPont({ sansParole: 1 });
    const une = await lancerFiche(fiche, {}, { entrees: [sequence, "la"] });
    expect(une.message).toContain("1 note sans parole, sur la dernière voyelle");
  });

  it("refuse un + en tête des paroles, sans appeler le pont", async () => {
    const appels = poserPont();
    const r = await lancerFiche(fiche, {}, { entrees: [sequence, "+ la"] });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("commencent par « + »");
    expect(appels).toHaveLength(0);
  });

  it("coupe un long journal au début d'une ligne, et le dit", async () => {
    const lignes = Array.from({ length: 40 }, (_, i) => `ligne numéro ${i}`);
    (globalThis as unknown as { window: unknown }).window = {
      api: { openutauRendre: async () => ({ ok: false, journal: `${lignes.join("\n")}\n` }) },
    };
    const r = await lancerFiche(fiche, {}, { entrees: [sequence, "bonjour tout"] });
    expect(r.message).toMatch(/^… ligne numéro \d+\n/);
    expect(r.message).toContain("ligne numéro 39");
    expect(String(r.message).length).toBeLessThanOrEqual(242);
  });

  it("rend le refus du pont plutôt que de lever", async () => {
    (globalThis as unknown as { window: unknown }).window = {
      api: { openutauRendre: async () => ({ ok: false, journal: "Outil OpenUtau.Cli absent" }) },
    };
    const r = await lancerFiche(fiche, {}, { entrees: [sequence, "bonjour tout"] });
    expect(r.levee).toBe(null);
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("OpenUtau.Cli absent");
  });
});
