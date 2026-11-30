// audio/sf2-controleurs.test.ts — La courbe du volume et de l'expression d'un canal, et le gain par
// blocs qui la suit, contre ce que FluidSynth fait (commit 5500b607). Leur rendu est gardé par
// `sf2-controleurs-rendu.test.ts`.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { analyserMidi } from "./midi";
import { BLOC, CourbeControleurs, GainParBlocs, attenuationDesControleurs } from "./sf2-controleurs";

describe("la courbe des contrôleurs d'un canal", () => {
  it("PART DE CC 7 = 100 ET CC 11 = 127 : 41,52 centibels", () => {
    expect(new CourbeControleurs().attenuationA(0)).toBeCloseTo(41.521, 2);
    expect(attenuationDesControleurs(127, 127)).toBe(0);
    expect(attenuationDesControleurs(60, 127)).toBeCloseTo(130.261, 2);
    expect(attenuationDesControleurs(127, 64)).toBeCloseTo(119.049, 2);
  });

  it("TIENT CHAQUE VALEUR JUSQU'AU CHANGEMENT SUIVANT, et la remise à zéro ne rend que l'expression", () => {
    const c = new CourbeControleurs([
      { instant: 1, controleur: 7, valeur: 60 },
      { instant: 2, controleur: 11, valeur: 64 },
      { instant: 3, controleur: 121, valeur: 0 },
      { instant: 4, controleur: 10, valeur: 0 },
    ]);
    expect(c.attenuationA(0.5)).toBeCloseTo(41.521, 2);
    expect(c.attenuationA(1)).toBeCloseTo(130.261, 2);
    expect(c.attenuationA(2.5)).toBeCloseTo(130.261 + 119.049, 2);
    expect(c.attenuationA(3.5)).toBeCloseTo(130.261, 2);
    expect(c.constanteEntre(1.2, 1.9)).toBe(true);
    expect(c.constanteEntre(1.2, 2)).toBe(false);
    expect(c.constanteEntre(3.5, 99)).toBe(true);
  });
});

describe("le gain par blocs", () => {
  it("SE RECALCULE AU DÉBUT D'UN BLOC ET GLISSE JUSQU'À SA CIBLE SUR LE BLOC", () => {
    // 6 400 échantillons par seconde : un bloc de 64 dure 10 ms ; le gain tombe de 1 à 0,5 à 50 ms.
    const sr = 6400;
    const g = new GainParBlocs((t) => (t < 0.05 ? 1 : 0.5), 10, sr, 10 / sr);
    const lus: number[] = [];
    for (let i = 10; i < 450; i++) lus.push(g.suivant());
    const a = (position: number) => lus[position - 10];
    expect(BLOC).toBe(64);
    expect(a(319)).toBe(1);
    expect(a(320)).toBe(1);
    expect(a(352)).toBeCloseTo(0.75, 9);
    expect(a(384)).toBeCloseTo(0.5, 9);
    expect(a(449)).toBeCloseTo(0.5, 9);
  });

  it("RESTE EXACTEMENT CONSTANT QUAND RIEN NE CHANGE", () => {
    const g = new GainParBlocs(() => 0.3, 5, 48000, 0);
    for (let i = 0; i < 1000; i++) expect(g.suivant()).toBe(0.3);
  });
});

describe("la lecture d'un fichier MIDI", () => {
  it("REND LE VOLUME, LE PANORAMIQUE, L'EXPRESSION ET LA REMISE À ZÉRO DE CHAQUE CANAL, À LEUR INSTANT", () => {
    const pistes = [[
      { deltaTime: 0, type: "controller", channel: 0, controllerType: 0, value: 1 },
      { deltaTime: 0, type: "controller", channel: 0, controllerType: 7, value: 90 },
      { deltaTime: 480, type: "controller", channel: 0, controllerType: 11, value: 64 },
      { deltaTime: 0, type: "controller", channel: 2, controllerType: 7, value: 30 },
      { deltaTime: 480, type: "controller", channel: 0, controllerType: 121, value: 0 },
      { deltaTime: 0, type: "controller", channel: 0, controllerType: 10, value: 20 },
      { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 100 },
      { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
      { deltaTime: 0, type: "endOfTrack", meta: true },
    ]];
    const octets = writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: pistes } as never);
    const { controleurs, canauxInstrument } = analyserMidi(parseMidi(new Uint8Array(octets)));
    // 120 BPM par défaut : une noire, une demi-seconde. La banque (CC 0) n'y est pas.
    expect(controleurs.get(0)).toEqual([
      { instant: 0, controleur: 7, valeur: 90 },
      { instant: 0.5, controleur: 11, valeur: 64 },
      { instant: 1, controleur: 121, valeur: 0 },
      { instant: 1, controleur: 10, valeur: 20 },
    ]);
    expect(controleurs.get(2)).toEqual([{ instant: 0.5, controleur: 7, valeur: 30 }]);
    expect(canauxInstrument.get(0)?.banque).toBe(128);
  });
});
