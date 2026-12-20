// plugins/sequences-rendent-la-main.test.ts — Chaque composant qui joue une séquence rend-il la main, et s'arrête-t-il ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, mesuré dans Electron le 2026-12-20 : « Vitesse MIDI » tenait le fil de la page
// 24,4 s sur une pièce de 5 531 notes, et « Arrêter », demandé au bout de douze secondes, n'y changeait rien.
// Quarante-deux composants passaient par le même rendu, sans compter le port « Audio » des séquences.
//
// CE QUE LE COMPILATEUR TIENT DÉJÀ : `rendreSequence` demande ses options, aucun appel ne peut les oublier. Ce
// fichier tient le reste, que rien d'autre ne verrait : que les options reçues soient celles du nœud, et qu'aucun
// `catch` du composant ne prenne l'arrêt pour un échec.
//
// L'ARRÊT EST DEMANDÉ PAR LE RENDU LUI-MÊME, à son premier avancement. Un composant qui ne le transmet pas ne dit
// rien, n'est donc jamais arrêté, et rend un son : l'essai ne peut pas passer par un arrêt venu d'ailleurs.
// L'horloge est feinte, comme dans `rendu-cooperatif.test.ts` : le rendu cède à chaque regard, et chaque
// avancement se dit.
import "node-web-audio-api/polyfill.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import type { StructureSF2 } from "../audio/soundfont";
import { estAnnulation } from "../core/annulation";
import { ctxDEssai } from "../core/contexte-essai";
import { renduCooperatif } from "./rendu-cooperatif";
import "./catalogue-pret";

// Décoder une image demande un navigateur : quatre bandes de couleur en tiennent lieu.
vi.mock("../audio/pixeltone", async (vrai) => ({
  ...await vrai<typeof import("../audio/pixeltone")>(),
  imageDataDepuisFichier: async () => {
    const cote = 32, bandes = [[220, 40, 40], [40, 200, 60], [50, 60, 220], [240, 220, 40]];
    const data = new Uint8ClampedArray(cote * cote * 4);
    for (let i = 0; i < cote * cote; i++) data.set([...bandes[Math.floor((i % cote) / 8)], 255], i * 4);
    return { width: cote, height: cote, data };
  },
}));

/** Un SoundFont d'un seul preset, qui joue sur toutes les touches un échantillon bouclé. */
function sf2Factice(): StructureSF2 {
  const smpl = new Int16Array(4410).map((_, i) => Math.round(24000 * Math.sin((2 * Math.PI * i * 10) / 4410)));
  return {
    programme: 0, nom: "factice", smpl, bufferOriginal: new ArrayBuffer(0),
    echantillons: [{ nom: "La", debut: 0, fin: 4410, debutBoucle: 0, finBoucle: 4410, taux: 44100, noteOriginale: 60, correction: 0, type: 1 }],
    instruments: [{ nom: "La", zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: 0, boucleActive: true, rootKey: 60 }] }],
    presets: [{ nom: "La", programme: 0, banque: 0, zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, instrumentIdx: 0 }] }],
  };
}

const poserSF2 = (sf: StructureSF2 | null) => { (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = sf; };

const NOTES = Array.from({ length: 24 }, (_, i) => ({ note: 60 + (i % 12), velocite: 110, debut: i / 4, fin: (i + 1) / 4 }));
const MIDI = notesVersFichierMidi(NOTES, 120);
const SEQUENCE = { notes: NOTES, tempo: 120, titre: "essai" };
const IMAGE = new File([new Uint8Array(8)], "bandes.png", { type: "image/png" });
const SON = (() => {
  const b = new AudioBuffer({ numberOfChannels: 1, length: 22050, sampleRate: 44100 });
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / 44100);
  return b;
})();

interface Cas { id: string; entrees?: unknown[]; reglages?: Record<string, string | number>; data?: Record<string, unknown> }
const AVEC_MIDI = [
  "motif-imposer-rythme", "motif-echo-notes", "motif-eclaircir", "motif-retrograde", "motif-repeter-tourner", "markov-midi",
  "temperament", "vitesse-midi", "clavier-apprentissage", "harmonie-negative", "voicings-accords",
];
const SANS_ENTREE = [
  "automate-cellulaire", "billard-sonore", "boite-groove", "camelot", "canon-pavage", "color-looper", "generateur-accords",
  "generateur-fractal", "generateur-musical", "arpege-koch", "l-systeme", "mappeur-mandelbrot", "melodie-aleatoire", "rebond-sonore",
  "reservoir-musical", "sequenceur-accords", "sequenceur-melodique", "serie-dodecaphonique", "serie-infinie", "spirale-quintes",
  "suites-entieres", "tonnetz", "accord-mets-musique", "parfum-motif",
];
const CAS: Cas[] = [
  ...AVEC_MIDI.map((id) => ({ id, entrees: id === "motif-imposer-rythme" ? [MIDI, MIDI] : [MIDI] })),
  ...SANS_ENTREE.map((id) => ({ id })),
  ...["rythme", "melodie", "accords"].map((mode) => ({ id: "cercle-pulsant", reglages: { Mode: mode } })),
  { id: "dessin-sonore", entrees: [IMAGE] },
  { id: "palette-harmonique", entrees: [IMAGE] },
  { id: "clavier-melodie", data: { sequenceNotes: NOTES } },
  { id: "clavier-isomorphe", data: { sequenceNotes: NOTES } },
  { id: "preset-soundfont", entrees: [null, null, SON] },
  { id: "rendu-sequence", entrees: [SEQUENCE] },
  // Le port « Audio » que l'enveloppe ajoute à tout composant à séquence : un seul suffit, elle est commune.
  { id: "transposition-sequence", entrees: [SEQUENCE] },
];

let heure = 0;
beforeEach(() => {
  poserSF2(sf2Factice());
  vi.spyOn(Date, "now").mockImplementation(() => (heure += 200));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); poserSF2(null); });

describe("un composant qui joue une séquence", () => {
  it.each(CAS.map((c) => [`${c.id}${c.reglages ? ` (${Object.values(c.reglages).join()})` : ""}`, c] as const))(
    "%s DIT SON AVANCEMENT, ET S'ARRÊTE AU LIEU D'ALLER AU BOUT", async (_nom, { id, entrees = [], reglages = {}, data }) => {
      const arret = new AbortController();
      const onProgress = (m: string) => { if (/^Rendu audio \d+ %$/.test(m)) arret.abort(); };
      const ctx = ctxDEssai(entrees, reglages, { ficheId: id, signal: arret.signal, onProgress, data, sortieBranchee: () => true });
      const issue = await Promise.resolve(registre.trouverDef(id)!.executer!(ctx as never))
        .then((r) => `rendu : ${r?.message ?? ""}`, (e: unknown) => (estAnnulation(e) ? "arrêté" : `levé : ${String(e)}`));
      expect(issue).toBe("arrêté");
      expect(arret.signal.aborted).toBe(true);
    });
});

describe("la salle d'un rendu", () => {
  class FauxWorker extends EventTarget {
    static crees: FauxWorker[] = [];
    onmessage: ((e: MessageEvent) => void) | null = null;
    postes: { gauche: Float32Array }[] = [];
    termine = false;
    constructor() { super(); FauxWorker.crees.push(this); }
    postMessage(m: { gauche: Float32Array }) { this.postes.push(m); }
    terminate() { this.termine = true; }
  }

  it("SE CALCULE HORS DU FIL, sur le seul son envoyé, et « Arrêter » termine l'ouvrier", async () => {
    FauxWorker.crees = [];
    vi.stubGlobal("Worker", FauxWorker);
    const arret = new AbortController();
    const reserve = new Float32Array(1000).fill(1);
    const p = renduCooperatif({ signal: arret.signal }).reseau!(reserve.subarray(0, 400), { sampleRate: 44100, freqRef: 8000 })
      .then(() => "réglée", (e: unknown) => (estAnnulation(e) ? "arrêté" : String(e)));
    await Promise.resolve();
    const [ouvrier] = FauxWorker.crees;
    expect(ouvrier.postes[0].gauche.buffer.byteLength).toBe(400 * 4);
    expect(ouvrier.termine).toBe(false);
    arret.abort();
    expect(await p).toBe("arrêté");
    expect(ouvrier.termine).toBe(true);
  });

  it("PART DU POINT D'ÉCOUTE MIDI, et de lui seulement quand la salle est ouverte", async () => {
    vi.stubGlobal("Worker", FauxWorker);
    for (const [reverbe, ouvriers] of [[0, 0], [30, 1]]) {
      FauxWorker.crees = [];
      const arret = new AbortController();
      const ctx = ctxDEssai([MIDI], { "Synthèse": "FM/Oscillateurs", "Réverbe": reverbe }, { signal: arret.signal });
      const p = Promise.resolve(registre.trouverDef("point-ecoute-midi")!.executer!(ctx as never)).then(() => "rendu", () => "arrêté");
      await vi.waitFor(async () => {
        if (ouvriers === 0) expect(await p).toBe("rendu");
        else expect(FauxWorker.crees.length).toBe(1);
      }, { timeout: 20_000 });
      expect(FauxWorker.crees.length).toBe(ouvriers);
      arret.abort();
      await p;
    }
  });
});
