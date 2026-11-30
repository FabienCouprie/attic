// audio/sf2-panoramique-rendu.test.ts — Le panoramique (CC 10) d'un canal place-t-il ses voix comme
// FluidSynth les place ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-11-30 : le rendu SoundFont ignorait le panoramique du
// canal. Un fichier MIDI qui place ses voix dans l'espace sonnait au centre, et les seize styles de
// « Composer à la SoundHelix » n'avaient de largeur que celle des échantillons stéréo du SoundFont.
//
// La zone d'essai est mono et au centre : sa place n'est que celle du canal. Les rapports comparent les
// deux côtés d'un même rendu, exacts sur toute fenêtre prise dans le palier.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { rendreAvecSF2 } from "./midi-soundfont";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { modulationDePanoramique } from "./sf2-controleurs";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const essai = (pan?: number) => analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(1.2), taux: SR, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0], ...(pan === undefined ? [] : [[17, pan] as [number, number]])]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));
const SF2 = essai();

type Changement = { instant: number; controleur: number; valeur: number };
const rendre = (controleurs?: Changement[], sf2 = SF2) =>
  rendreAvecSF2(sf2, [{ note: 69, velocite: 127, debut: 0, fin: 0.9 }], 100, 0, 0, controleurs);
const efficace = (b: AudioBuffer, canal: number, debut: number, fin: number) => {
  const c = b.getChannelData(canal).subarray(Math.round(debut * b.sampleRate), Math.round(fin * b.sampleRate));
  return Math.sqrt(c.reduce((s, x) => s + x * x, 0) / c.length);
};
/** La droite sous la gauche, en décibels, sur une fenêtre. */
const ecartDb = (b: AudioBuffer, debut = 0.1, fin = 0.35) => 20 * Math.log10(efficace(b, 1, debut, fin) / efficace(b, 0, debut, fin));
const pan = (valeur: number, instant = 0): Changement => ({ instant, controleur: 10, valeur });
/** L'écart attendu par la loi du rendu, √((1 ∓ p) / 2), pour une place p de −1 à 1. */
const attendu = (p: number) => 10 * Math.log10((1 + p) / (1 - p));

describe("le panoramique d'un canal SoundFont", () => {
  it("LA SOURCE SE LIT COMME CHEZ FLUIDSYNTH : −500 à 0, 64 au centre, 127 à 496,1 dixièmes de pour cent", () => {
    expect(modulationDePanoramique(0)).toBe(-500);
    expect(modulationDePanoramique(32)).toBe(-250);
    expect(modulationDePanoramique(64)).toBe(0);
    expect(modulationDePanoramique(96)).toBe(250);
    expect(modulationDePanoramique(127)).toBeCloseTo(496.09375, 6);
  });

  it("UN CANAL QUI N'ÉCRIT RIEN EST AU CENTRE, et son rendu est celui d'un canal écrit à 64", () => {
    const rien = rendre();
    expect(ecartDb(rien)).toBeCloseTo(0, 6);
    expect(Array.from(rendre([pan(64)]).getChannelData(0))).toEqual(Array.from(rien.getChannelData(0)));
  });

  it("LE PANORAMIQUE ÉCRIT PLACE LA VOIX : 0 tout à gauche, 32 et 96 à mi-course, 127 presque à droite", () => {
    expect(efficace(rendre([pan(0)]), 1, 0.1, 0.35)).toBe(0);
    expect(ecartDb(rendre([pan(32)]))).toBeCloseTo(attendu(-0.5), 3);
    expect(ecartDb(rendre([pan(96)]))).toBeCloseTo(attendu(0.5), 3);
    expect(ecartDb(rendre([pan(127)]))).toBeCloseTo(attendu(496.09375 / 500), 2);
  });

  it("IL S'AJOUTE AU PANORAMIQUE DE LA ZONE, et la somme est bornée à ±500", () => {
    const aDroite = essai(250);
    expect(ecartDb(rendre([], aDroite))).toBeCloseTo(attendu(0.5), 3);
    expect(ecartDb(rendre([pan(32)], aDroite))).toBeCloseTo(0, 3);
    expect(efficace(rendre([pan(127)], aDroite), 0, 0.1, 0.35)).toBe(0);
  });

  it("UN CHANGEMENT PENDANT LA NOTE LA DÉPLACE, et pas avant son instant", () => {
    const b = rendre([pan(32), pan(96, 0.5)]);
    expect(ecartDb(b, 0.1, 0.45)).toBeCloseTo(attendu(-0.5), 3);
    expect(ecartDb(b, 0.5 + 128 / b.sampleRate, 0.8)).toBeCloseTo(attendu(0.5), 3);
  });

  it("LA REMISE À ZÉRO (CC 121) GARDE LE PANORAMIQUE, comme chez FluidSynth", () => {
    expect(ecartDb(rendre([pan(32), { instant: 0.05, controleur: 121, valeur: 0 }]), 0.1, 0.35)).toBeCloseTo(attendu(-0.5), 3);
  });

  it("LE PANORAMIQUE D'UN FICHIER MIDI ARRIVE AU RENDU", async () => {
    (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = SF2;
    const fichier = (cc10?: number) => {
      const piste = [
        ...(cc10 === undefined ? [] : [{ deltaTime: 0, type: "controller", channel: 0, controllerType: 10, value: cc10 }]),
        { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 127 },
        { deltaTime: 864, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
        { deltaTime: 0, type: "endOfTrack", meta: true },
      ];
      return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
    };
    expect(ecartDb(await rendreMidiDepuisBytes(fichier(), "SoundFont", 100))).toBeCloseTo(0, 6);
    expect(ecartDb(await rendreMidiDepuisBytes(fichier(32), "SoundFont", 100))).toBeCloseTo(attendu(-0.5), 3);
  });
});
