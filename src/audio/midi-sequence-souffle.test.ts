// audio/midi-sequence-souffle.test.ts — Une séquence rendue par tranches est-elle celle qu'on rendait d'un seul tenant ?
//
// LA RÉFÉRENCE NE CONNAÎT PAS LES TRANCHES. Sans options, la synthèse FM passe par les mêmes tranches qu'avec
// elles : comparer les deux ne montrerait pas un bord mal coupé, faute des deux côtés. La boucle d'avant, d'un seul
// tenant, est donc réécrite ici. La voie SoundFont a la sienne dans le dépôt, `rendreAvecSF2`, qui n'en a pas.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { CANAL_PERCUSSION } from "./batterie-midi";
import { frequenceDeNoteMidi } from "./commun";
import { enveloppeDeNote } from "./enveloppe-de-note";
import { frequenceDeTravail } from "./frequence-de-travail";
import { gainDeNote, rendreSequence } from "./midi-sequence";
import type { Note } from "./note";
import { melangerTampons } from "./sequence-percussion";
import { SouffleDeRendu, type RenduCoopératif } from "./souffle-de-rendu";
import type { StructureSF2 } from "./soundfont";

const poserSF2 = (sf: StructureSF2 | null) => { (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = sf; };
afterEach(() => poserSF2(null));

/** Un SoundFont d'un preset mélodique et d'un kit, sur un même échantillon bouclé. */
function sf2Factice(): StructureSF2 {
  const smpl = new Int16Array(4410).map((_, i) => Math.round(24000 * Math.sin((2 * Math.PI * i * 10) / 4410)));
  const zones = [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, instrumentIdx: 0 }];
  return {
    programme: 0, nom: "factice", smpl, bufferOriginal: new ArrayBuffer(0),
    echantillons: [{ nom: "La", debut: 0, fin: 4410, debutBoucle: 0, finBoucle: 4410, taux: 44100, noteOriginale: 60, correction: 0, type: 1 }],
    instruments: [{ nom: "La", zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: 0, boucleActive: true, rootKey: 60 }] }],
    presets: [{ nom: "La", programme: 0, banque: 0, zones }, { nom: "Kit", programme: 0, banque: 128, zones }],
  };
}

/** Des options qui cèdent à chaque regard, et ce qu'elles ont vu passer. */
function quiCede() {
  const vu = { pauses: 0, avancements: [] as number[], totaux: new Set<number>() };
  const options: RenduCoopératif = {
    respirer: async () => { vu.pauses++; }, delaiMs: 0,
    progres: (faites, total) => { vu.avancements.push(faites); vu.totaux.add(total); },
  };
  return { vu, options };
}

// Quatre secondes tenues et trois notes brèves : la première fait plus de cinq tranches à la fréquence double.
const NOTES: Note[] = [
  { note: 57, velocite: 100, debut: 0, fin: 4 },
  { note: 64, velocite: 80, debut: 0.31, fin: 1.1 },
  { note: 69.5, velocite: 127, debut: 1.5, fin: 1.9 },
  { note: 72, velocite: 60, debut: 3.2, fin: 4.2 },
];
const FRAPPES: Note[] = [0, 1, 2].map((i) => ({ note: 36, velocite: 110, debut: i, fin: i + 0.2, canal: CANAL_PERCUSSION }));

/** La synthèse FM d'avant les tranches, au réglage d'origine : deux boucles d'un seul tenant. */
function fmDUnTenant(notes: Note[], volume: number): Float32Array {
  const sr = 2 * frequenceDeTravail(), duree = Math.max(...notes.map((n) => n.fin));
  const interne = new Float32Array(Math.ceil(duree * sr));
  for (const n of notes) {
    const d = n.fin - n.debut, freq = frequenceDeNoteMidi(n.note), gain = gainDeNote(n.velocite, volume);
    const env = enveloppeDeNote(d, { a: 0.005, d: 0.08, sVal: 0.7, r: 0.04 });
    const de = Math.floor(n.debut * sr), a = Math.min(de + Math.ceil(d * sr), interne.length);
    for (let i = de; i < a; i++) {
      const t = (i - de) / sr;
      const val = Math.sin(2 * Math.PI * freq * t + 3 * Math.sin(2 * Math.PI * freq * 2 * t)) * gain * env(t);
      interne[i] += val;
    }
  }
  const finale = new Float32Array(Math.ceil(duree * frequenceDeTravail()));
  for (let i = 0; i < finale.length; i++) finale[i] = (interne[2 * i] + (2 * i + 1 < interne.length ? interne[2 * i + 1] : interne[2 * i])) / 2;
  return finale;
}

const memesOctets = (a: Float32Array, b: Float32Array) =>
  a.length === b.length && Buffer.from(a.slice().buffer).equals(Buffer.from(b.slice().buffer));
const memes = (a: AudioBuffer, b: AudioBuffer) => [0, 1].every((c) => memesOctets(a.getChannelData(c), b.getChannelData(c)));

describe("une séquence rendue par tranches", () => {
  it("EN FM, EST LA SYNTHÈSE D'UN SEUL TENANT, au bit près", async () => {
    const { vu, options } = quiCede();
    const coupe = await rendreSequence(NOTES, "FM/Oscillateurs", 80, options);
    const entiere = fmDUnTenant(NOTES, 80);
    expect(entiere.some((v) => Math.abs(v) > 0.1)).toBe(true);
    expect(memesOctets(coupe.getChannelData(0), entiere)).toBe(true);
    expect(memesOctets(coupe.getChannelData(1), entiere)).toBe(true);
    // La note tenue seule fait six tranches, et la décimation trois : aucune ne tient le fil jusqu'au bout.
    expect(vu.pauses).toBeGreaterThanOrEqual(9);
  });

  it("AU SOUNDFONT, EST LE RENDU D'UN SEUL TENANT, au bit près, kit et queue coupée compris", async () => {
    poserSF2(sf2Factice());
    for (const notes of [NOTES, FRAPPES, [...NOTES, ...FRAPPES]]) {
      const { vu, options } = quiCede();
      const coupe = await rendreSequence(notes, "SoundFont", 100, options);
      const entiere = await rendreSequence(notes, "SoundFont", 100, undefined);
      expect(entiere.getChannelData(0).some((v) => Math.abs(v) > 0.1)).toBe(true);
      expect(memes(coupe, entiere)).toBe(true);
      expect(vu.pauses).toBeGreaterThan(notes.length);
    }
  });

  it.each(["SoundFont", "FM/Oscillateurs"] as const)("L'AVANCEMENT COMPTE TOUTES LES NOTES, batterie et hauteurs, sans jamais revenir en arrière, en %s", async (mode) => {
    poserSF2(sf2Factice());
    const { vu, options } = quiCede();
    await rendreSequence([...NOTES, ...FRAPPES], mode, 80, options);
    const total = NOTES.length + FRAPPES.length;
    expect([...vu.totaux]).toEqual([total]);
    expect(vu.avancements).toEqual([...vu.avancements].sort((a, b) => a - b));
    expect(vu.avancements.at(-1)).toBe(total);
    expect(vu.avancements).toContain(FRAPPES.length);
  });

  it.each(["SoundFont", "FM/Oscillateurs"] as const)("S'ARRÊTE PENDANT UNE PAUSE, en %s", async (mode) => {
    poserSF2(sf2Factice());
    let pauses = 0;
    const options: RenduCoopératif = {
      respirer: async () => { pauses++; }, delaiMs: 0, verifier: () => { if (pauses >= 2) throw new Error("arrêt"); },
    };
    await expect(rendreSequence(NOTES, mode, 80, options)).rejects.toThrow("arrêt");
    expect(pauses).toBe(2);
  });

  it("UNE BATTERIE AU SYNTHÉTISEUR S'ARRÊTE AUSSI, avant le mélange", async () => {
    let arrete = false;
    const options: RenduCoopératif = {
      respirer: async () => {}, progres: () => { arrete = true; }, verifier: () => { if (arrete) throw new Error("arrêt"); },
    };
    await expect(rendreSequence(FRAPPES, "FM/Oscillateurs", 80, options)).rejects.toThrow("arrêt");
  });
});

describe("le mélange des deux moitiés, par tranches", () => {
  const rampe = (longueur: number, pas: number, canaux = 2) => {
    const b = new AudioBuffer({ numberOfChannels: canaux, length: longueur, sampleRate: 44100 });
    for (let c = 0; c < canaux; c++) b.copyToChannel(Float32Array.from({ length: longueur }, (_, i) => (c + 1) * Math.sin(i * pas)), c);
    return b;
  };

  it("ADDITIONNE CHAQUE ÉCHANTILLON UNE FOIS, au-delà d'une tranche, une moitié mono servant les deux voies", async () => {
    const a = rampe(150_000, 0.013), b = rampe(90_000, 0.029, 1), longueur = 140_000;
    const m = await melangerTampons(a, b, longueur / 44100, new SouffleDeRendu(quiCede().options));
    for (const c of [0, 1]) {
      // Les canaux lus une fois : sous `node-web-audio-api`, chaque `getChannelData` rend un tableau neuf et coûte
      // 17 µs, et l'appeler à chaque échantillon faisait durer ce cas 11 s seul, plus de 60 s dans la passe complète.
      const voieA = a.getChannelData(c), voieB = b.getChannelData(0);
      const attendu = new Float32Array(longueur);
      for (let i = 0; i < longueur; i++) attendu[i] += voieA[i];
      for (let i = 0; i < 90_000; i++) attendu[i] += voieB[i];
      expect(memesOctets(m.getChannelData(c), attendu)).toBe(true);
    }
  });
});
