// audio/sf2-controleurs-rendu.test.ts — Le volume (CC 7) et l'expression (CC 11) d'un canal se
// rendent-ils comme FluidSynth les rend ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-11-28 : le rendu SoundFont ignorait les deux
// contrôleurs. Un canal écrit à CC 7 = 60 sonnait à plein niveau ; FluidSynth le rend 13,0 dB plus
// bas, et un canal qui n'écrit rien part chez lui à CC 7 = 100, soit 4,15 dB sous un canal ouvert. Sur
// les fichiers MIDI importés par Fabien, 14 sur 23 écrivent CC 7, de 8 à 127, et l'un d'eux le change
// 1 315 fois pendant que ses notes sonnent.
//
// Chaque rapport compare deux rendus de la même note, qui ne diffèrent que par leur gain : il est exact
// sur toute fenêtre, prise dans le palier.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { GAIN_GENERAL_SF2, rendreAvecSF2 } from "./midi-soundfont";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(1.2), taux: SR, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0]]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));

type Changement = { instant: number; controleur: number; valeur: number };
const rendre = (controleurs?: Changement[]) =>
  rendreAvecSF2(SF2, [{ note: 69, velocite: 127, debut: 0, fin: 0.9 }], 100, 0, 0, controleurs);
const efficace = (b: AudioBuffer, debut: number, fin: number) => {
  const c = b.getChannelData(0).subarray(Math.round(debut * b.sampleRate), Math.round(fin * b.sampleRate));
  return Math.sqrt(c.reduce((s, x) => s + x * x, 0) / c.length);
};
const crete = (b: AudioBuffer, debut: number, fin: number) =>
  b.getChannelData(0).subarray(Math.round(debut * b.sampleRate), Math.round(fin * b.sampleRate)).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const ecartDb = (a: AudioBuffer, b: AudioBuffer) => 20 * Math.log10(efficace(a, 0.1, 0.35) / efficace(b, 0.1, 0.35));
const OUVERT: Changement = { instant: 0, controleur: 7, valeur: 127 };

describe("le volume et l'expression d'un canal SoundFont", () => {
  it("UN CANAL QUI N'ÉCRIT RIEN PART À CC 7 = 100, comme chez FluidSynth : 41,52 cB, une amplitude × (100 / 127)²", () => {
    // Le sinus au quart de la pleine échelle, au gain général, au centre.
    expect(crete(rendre(), 0.1, 0.35)).toBeCloseTo(0.25 * GAIN_GENERAL_SF2 * Math.SQRT1_2 * (100 / 127) ** 2, 3);
    expect(ecartDb(rendre(), rendre([OUVERT]))).toBeCloseTo(-4.152, 2);
  });

  it("LE VOLUME ÉCRIT S'APPLIQUE en courbe concave : CC 7 = 60, −13,03 dB sous un canal ouvert", () => {
    expect(ecartDb(rendre([{ instant: 0, controleur: 7, valeur: 60 }]), rendre([OUVERT]))).toBeCloseTo(-13.026, 2);
  });

  it("L'EXPRESSION S'Y AJOUTE : CC 11 = 64, −11,90 dB de plus", () => {
    expect(ecartDb(rendre([OUVERT, { instant: 0, controleur: 11, valeur: 64 }]), rendre([OUVERT]))).toBeCloseTo(-11.905, 2);
  });

  it("UN CHANGEMENT PENDANT LA NOTE LA SUIT, et pas avant son instant", () => {
    const b = rendre([OUVERT, { instant: 0.5, controleur: 7, valeur: 64 }]);
    expect(20 * Math.log10(efficace(b, 0.55, 0.8) / efficace(b, 0.1, 0.35))).toBeCloseTo(-11.905, 2);
    // Jusqu'à l'instant du changement, le niveau du canal ouvert ; deux blocs après, le nouveau.
    expect(crete(b, 0.4, 0.5)).toBeCloseTo(crete(b, 0.1, 0.35), 3);
    expect(crete(b, 0.5 + 128 / b.sampleRate, 0.6)).toBeCloseTo(crete(b, 0.1, 0.35) * (64 / 127) ** 2, 3);
  });

  it("UNE REMISE À ZÉRO (CC 121) RAMÈNE L'EXPRESSION À 127 ET GARDE LE VOLUME", () => {
    const remis = rendre([{ instant: 0, controleur: 7, valeur: 60 }, { instant: 0, controleur: 11, valeur: 30 }, { instant: 0.05, controleur: 121, valeur: 0 }]);
    expect(ecartDb(remis, rendre([{ instant: 0, controleur: 7, valeur: 60 }]))).toBeCloseTo(0, 2);
  });

  it("LE VOLUME D'UN FICHIER MIDI ARRIVE AU RENDU : un canal écrit à CC 7 = 60 sonne 8,87 dB sous celui qui n'écrit rien", async () => {
    (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = SF2;
    const fichier = (cc7?: number) => {
      const piste = [
        ...(cc7 === undefined ? [] : [{ deltaTime: 0, type: "controller", channel: 0, controllerType: 7, value: cc7 }]),
        { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 127 },
        { deltaTime: 864, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
        { deltaTime: 0, type: "endOfTrack", meta: true },
      ];
      return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
    };
    const ecrit = await rendreMidiDepuisBytes(fichier(60), "SoundFont", 100);
    const rien = await rendreMidiDepuisBytes(fichier(), "SoundFont", 100);
    // 400 · log10(127 / 60) − 400 · log10(127 / 100) = 130,261 − 41,521 = 88,740 centibels.
    expect(ecartDb(ecrit, rien)).toBeCloseTo(-8.874, 2);
  });
});
