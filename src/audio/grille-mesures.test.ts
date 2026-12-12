// audio/grille-mesures.test.ts — Les barres et les temps d'un fichier MIDI, en secondes, et l'aimant.
//
// CE QUE CE FICHIER GARDE (lot 2 du sélecteur multi-zones MIDI, D2 et D3, 2026-12-12) :
// - les mesures et les temps à 4/4 par défaut, à 3/4 sous un autre tempo, à 6/8 à la croche ;
// - une signature changée en cours de fichier, qui ouvre une mesure neuve à son tick ;
// - la signature d'une autre piste, et la dernière posée à un même tick ;
// - la borne du nombre de temps ;
// - l'aimant aux temps, aux mesures, libre, et la fin du fichier comme point d'aimant ;
// - la position « mesure.temps » d'un instant ;
// - le rouleau désigné : une voix par canal, et la durée qui garde le silence final.
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { aimanter, grilleDesMesures, positionMusicale, rouleauDuMidi, TEMPS_MAX } from "./grille-mesures";

type Evt = { deltaTime: number; type: string; [k: string]: unknown };
type Abs = Omit<Evt, "deltaTime"> & { tick: number };

/** Une piste écrite en ticks absolus, rendue en délais, close à `fin`. */
function piste(evts: Abs[], fin: number): Evt[] {
  const tries = [...evts].sort((a, b) => a.tick - b.tick);
  let avant = 0;
  const out = tries.map(({ tick, ...e }) => { const d = tick - avant; avant = tick; return { ...e, deltaTime: d } as Evt; });
  return [...out, { deltaTime: Math.max(0, fin - avant), meta: true, type: "endOfTrack" }];
}
const lire = (tracks: Evt[][], tpm = 480) =>
  parseMidi(new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: tpm }, tracks } as never)));

const signature = (tick: number, num: number, den: number): Abs =>
  ({ tick, type: "timeSignature", meta: true, numerator: num, denominator: den, metronome: 24, thirtyseconds: 8 });
const tempo = (tick: number, us: number): Abs => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: us });
const note = (s: number, e: number, h: number, canal = 0): Abs[] => [
  { tick: s, type: "noteOn", channel: canal, noteNumber: h, velocity: 90 },
  { tick: e, type: "noteOff", channel: canal, noteNumber: h, velocity: 0 },
];
const pas = (debut: number, n: number, p: number) => Array.from({ length: n }, (_, k) => debut + k * p);

describe("grilleDesMesures", () => {
  it("4/4 par défaut, à 120 : une barre toutes les deux secondes, un temps toutes les demi-secondes", () => {
    const g = grilleDesMesures(lire([piste([], 4 * 1920)]));
    expect(g.mesures).toEqual([0, 2, 4, 6]);
    expect(g.temps).toEqual(pas(0, 16, 0.5));
    expect(g.duree).toBe(8);
  });

  it("3/4 à 60 : trois secondes la mesure", () => {
    const g = grilleDesMesures(lire([piste([signature(0, 3, 4), tempo(0, 1_000_000)], 2 * 1440)]));
    expect(g.mesures).toEqual([0, 3]);
    expect(g.temps).toEqual([0, 1, 2, 3, 4, 5]);
    expect(g.duree).toBe(6);
  });

  it("6/8 compte les croches : six temps d'un quart de seconde par mesure, à 120", () => {
    const g = grilleDesMesures(lire([piste([signature(0, 6, 8)], 2 * 1440)]));
    expect(g.mesures).toEqual([0, 1.5]);
    expect(g.temps).toEqual(pas(0, 12, 0.25));
  });

  it("une signature changée ouvre une mesure à son tick, même au milieu d'une mesure", () => {
    // Une mesure de 4/4, puis 3/4 posé au deuxième temps de la suivante : la barre tombe là.
    const g = grilleDesMesures(lire([piste([signature(1920 + 480, 3, 4)], 1920 + 480 + 2 * 1440)]));
    expect(g.mesures).toEqual([0, 2, 2.5, 4]);
    expect(g.temps).toEqual(pas(0, 11, 0.5));
  });

  it("une signature d'une autre piste compte, et la dernière posée à un tick l'emporte", () => {
    // Deux mesures de 3/4 : à 4/4 ou à 2/4, la deuxième barre tomberait à 2 s ou à 1 s.
    const g = grilleDesMesures(lire([
      piste([tempo(0, 500_000)], 2880),
      piste([signature(0, 2, 4), signature(0, 3, 4)], 2880),
    ]));
    expect(g.mesures).toEqual([0, 1.5]);
    expect(g.temps).toEqual(pas(0, 6, 0.5));
  });

  it("le tempo changé en cours de mesure déplace les temps qui suivent", () => {
    const g = grilleDesMesures(lire([piste([tempo(960, 1_000_000)], 1920)]));
    expect(g.temps).toEqual([0, 0.5, 1, 2]);
    expect(g.duree).toBe(3);
  });

  it("le nombre de temps est borné", () => {
    const g = grilleDesMesures(lire([piste([], 1_000_000)], 24));
    expect(g.temps.length).toBe(TEMPS_MAX);
    expect(g.mesures.length).toBe(TEMPS_MAX / 4);
  });

  it("un fichier vide garde une première barre", () => {
    const g = grilleDesMesures(lire([piste([], 0)]));
    expect(g).toEqual({ mesures: [0], temps: [0], duree: 0 });
  });
});

describe("aimanter et positionMusicale", () => {
  // Quatre mesures de 4/4 à 120, puis un dixième de seconde de plus : la fin ne tombe sur aucun temps.
  const g = grilleDesMesures(lire([piste([], 4 * 1920 + 96)]));

  it("ramène au temps, à la barre, ou nulle part", () => {
    expect(g.duree).toBeCloseTo(8.1, 9);
    expect(aimanter(2.7, g, "temps")).toBe(2.5);
    expect(aimanter(2.8, g, "temps")).toBe(3);
    expect(aimanter(2.7, g, "mesure")).toBe(2);
    expect(aimanter(3.2, g, "mesure")).toBe(4);
    expect(aimanter(2.7, g, "libre")).toBe(2.7);
  });

  it("la fin du fichier est un point d'aimant, et rien ne sort du fichier", () => {
    expect(aimanter(8.06, g, "temps")).toBeCloseTo(8.1, 9);
    // Une barre s'ouvre à 8 s, avant la fin : 7,9 y va, 8,07 va à la fin.
    expect(aimanter(7.9, g, "mesure")).toBe(8);
    expect(aimanter(8.07, g, "mesure")).toBeCloseTo(8.1, 9);
    expect(aimanter(50, g, "libre")).toBeCloseTo(8.1, 9);
    expect(aimanter(-3, g, "temps")).toBe(0);
    expect(aimanter(Number.NaN, g, "temps")).toBe(0);
  });

  it("dit la mesure et le temps, à partir de un", () => {
    expect(positionMusicale(0, g)).toEqual({ mesure: 1, temps: 1 });
    expect(positionMusicale(2.6, g)).toEqual({ mesure: 2, temps: 2 });
    expect(positionMusicale(2 - 1e-9, g)).toEqual({ mesure: 2, temps: 1 });
    expect(positionMusicale(7.99, g)).toEqual({ mesure: 4, temps: 4 });
  });
});

describe("rouleauDuMidi", () => {
  it("une voix par canal, et la durée garde le silence qui suit la dernière note", () => {
    const r = rouleauDuMidi(lire([piste([...note(0, 480, 60, 0), ...note(480, 960, 64, 3)], 3840)]));
    expect(r.sequence.notes.map((n) => [n.note, n.voix, n.debut, n.fin])).toEqual([[60, 0, 0, 0.5], [64, 3, 0.5, 1]]);
    expect(r.sequence.duree).toBe(4);
    expect(r.grille.duree).toBe(4);
  });
});
