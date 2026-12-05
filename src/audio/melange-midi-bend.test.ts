// audio/melange-midi-bend.test.ts — La transposition au centième du Mélangeur MIDI, par le pitch bend.
//
// Décision de Fabien du 2026-12-05 : la partie entière de « Transposition » va aux notes, le reste au
// pitch bend des canaux rendus de l'entrée. Un canal n'a qu'une molette : deux entrées qui s'y
// retrouvent se la partagent, la plus haute numérotée l'emportant à un même instant, et le bilan le dit.
import "node-web-audio-api/polyfill.js";
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { melangerMidis, type EntreeMelange } from "./melange-midi";
import { analyserMidi } from "./midi";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { picEnCents } from "./pic-en-cents-essai";

/** Une piste d'une note par hauteur, une noire chacune, toutes sur `canal`. */
function partie(hauteurs: number[], canal = 0): Uint8Array {
  const evts = hauteurs.flatMap((h) => [
    { deltaTime: 0, type: "noteOn", channel: canal, noteNumber: h, velocity: 100 },
    { deltaTime: 480, type: "noteOff", channel: canal, noteNumber: h, velocity: 0 },
  ]);
  const piste = [{ deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 }, ...evts, { deltaTime: 0, type: "endOfTrack" }];
  return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}

const entree = (rang: number, octets: Uint8Array, reglage: Partial<EntreeMelange> = {}): EntreeMelange =>
  ({ rang, octets, velocite: 1, transposition: 0, canal: "auto", ...reglage });
const notesDe = (octets: Uint8Array) => analyserMidi(parseMidi(octets) as never).notes;
const PRES = 0.001;

describe("la transposition au centième du mélange", () => {
  it("2,38 : deux demi-tons sur les notes, 0,38 sur la molette du canal rendu", () => {
    const m = melangerMidis([entree(1, partie([60, 64]), { transposition: 2.38 })]);
    const notes = notesDe(m.octets);
    expect(notes.map((n) => [n.note, n.canal])).toEqual([[62, 1], [66, 1]]);
    for (const n of notes) expect(Math.abs((n.ecart ?? 0) - 0.38), `écart ${n.ecart}`).toBeLessThan(PRES);
    expect(m.bilans[0]).toMatchObject({ bend: 0.38, elargis: [] });
    expect(m.partages).toEqual([]);
  });

  it("deux entrées sur un canal se partagent la molette : la plus haute l'emporte, et le bilan le dit", () => {
    const un = (t1: number, t2: number) => melangerMidis([
      entree(0, partie([60]), { canal: 2, transposition: t1 }), entree(1, partie([64]), { canal: 2, transposition: t2 }),
    ]);
    const m = un(0.38, -0.2);
    expect(m.partages).toEqual([{ canal: 2, rangs: [0, 1], reglage: false, molette: true }]);
    for (const n of notesDe(m.octets)) expect(Math.abs((n.ecart ?? 0) + 0.2), `note ${n.note} : ${n.ecart}`).toBeLessThan(PRES);
    // Une seule entrée désaccordée suffit : son bend vaut aussi pour les notes de l'autre.
    expect(un(0.38, 0).partages).toEqual([{ canal: 2, rangs: [0, 1], reglage: false, molette: true }]);
    expect(un(2, -3).partages).toEqual([]);
  });

  it("le canal 10 n'est ni transposé ni désaccordé", () => {
    const m = melangerMidis([entree(0, partie([38], 9), { transposition: 2.38 })]);
    expect(notesDe(m.octets).map((n) => [n.note, n.canal, n.ecart])).toEqual([[38, 9, undefined]]);
    expect(m.bilans[0].bend).toBe(0);
  });

  it("le mélange transposé de 2,38 sonne 238 cents plus haut dans le lecteur, à moins d'un demi-cent", async () => {
    const tenue = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [[
      { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
      { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
      { deltaTime: 1920, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
      { deltaTime: 0, type: "endOfTrack" },
    ]] } as never));
    const son = await rendreMidiDepuisBytes(melangerMidis([entree(0, tenue, { transposition: 2.38 })]).octets, "FM/Oscillateurs", 80);
    const x = son.getChannelData(0).slice(Math.floor(0.5 * son.sampleRate), Math.floor(1.5 * son.sampleRate));
    const mesure = picEnCents(x, son.sampleRate, 440, 180, 300);
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });
});
