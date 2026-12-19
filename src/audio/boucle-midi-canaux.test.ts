// audio/boucle-midi-canaux.test.ts — Un fichier MIDI séparé en canaux, puis réuni.
//
// LA RÈGLE QUI FAIT LE MODULE : séparer puis réunir sans rien changer rend le même morceau. Elle se mesure à
// la lecture, par `analyserMidi`, que tous les rendus de l'application emploient, et sur les événements que
// la lecture ignore : paroles, noms, messages système.
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { RefusDeTour } from "./boucle-midi-assemblage";
import { reunirCanaux, separerCanaux } from "./boucle-midi-canaux";
import { analyserMidi } from "./midi";

type Absolu = Record<string, unknown> & { type: string; tick: number };

const note = (tick: number, duree: number, noteNumber: number, channel = 0): Absolu[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity: 100 },
  { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const tempo = (tick: number, bpm: number): Absolu => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: Math.round(60e6 / bpm) });
const programme = (tick: number, programNumber: number, channel = 0): Absolu => ({ tick, type: "programChange", channel, programNumber });
const cc = (tick: number, controllerType: number, value: number, channel = 0): Absolu => ({ tick, type: "controller", channel, controllerType, value });
const texte = (tick: number, type: string, text: string): Absolu => ({ tick, type, meta: true, text });

function fichier(pistes: Absolu[][], o: { fin?: number; tpq?: number } = {}): Uint8Array {
  const tracks = pistes.map((piste) => {
    let avant = 0;
    const evts: object[] = [...piste].sort((a, b) => a.tick - b.tick || Number(a.type === "noteOn") - Number(b.type === "noteOn"))
      .map(({ tick, ...reste }) => { const d = { ...reste, deltaTime: tick - avant }; avant = tick; return d; });
    evts.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, (o.fin ?? avant) - avant) });
    return evts;
  });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: o.tpq ?? 480 }, tracks } as never));
}
/** [hauteur, début, canal, programme] de chaque note. */
const lire = (octets: Uint8Array) => {
  const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
  return notes.sort((a, b) => a.debut - b.debut || a.canal - b.canal || a.note - b.note)
    .map((n) => [n.note, Math.round(n.debut * 1000) / 1000, n.canal, (n.instrument ?? canauxInstrument.get(n.canal))?.programme ?? 0]);
};
const aPlat = (octets: Uint8Array): Absolu[] => parseMidi(octets).tracks.flatMap((piste) => {
  let tick = 0;
  return piste.map((e) => ({ ...(e as unknown as Absolu), tick: (tick += e.deltaTime) }));
});
const combien = (octets: Uint8Array, type: string) => aPlat(octets).filter((e) => e.type === type).length;

/** Un piano à deux mains, une basse et une batterie, avec des paroles, deux tempos et une pédale. */
const MORCEAU = fichier([
  [tempo(0, 120), tempo(960, 60), texte(0, "trackName", "Le morceau")],
  [texte(0, "trackName", "Piano"), programme(0, 4), cc(0, 64, 127), texte(480, "lyrics", "la"), ...note(480, 480, 72)],
  [...note(0, 960, 48)],
  [texte(0, "trackName", "Basse"), programme(0, 33, 1), ...note(0, 480, 36, 1), programme(960, 34, 1), ...note(960, 480, 38, 1)],
  [...note(0, 240, 42, 9), ...note(1440, 240, 38, 9)],
], { fin: 1920 });

describe("séparer", () => {
  it("UN FICHIER PAR CANAL QUI JOUE, dans l'ordre, chacun avec ses notes, son instrument et le tempo", () => {
    const s = separerCanaux(MORCEAU);
    expect(s.map((c) => [c.canal, c.notes])).toEqual([[0, 2], [1, 2], [9, 2]]);
    // Le tempo tombe de moitié à une seconde : la seconde note de la basse y est, et celle de la batterie à deux.
    expect(lire(s[0].octets)).toEqual([[48, 0, 0, 4], [72, 0.5, 0, 4]]);
    expect(lire(s[1].octets)).toEqual([[36, 0, 1, 33], [38, 1, 1, 34]]);
    expect(lire(s[2].octets).map((x) => x.slice(0, 3))).toEqual([[42, 0, 9], [38, 2, 9]]);
    for (const c of s) expect(combien(c.octets, "setTempo")).toBe(2);
  });

  it("CE QUI SE LIT NE SUIT QU'UN CANAL, celui de sa piste, ou le premier quand elle ne joue pas", () => {
    const textes = separerCanaux(MORCEAU).map((c) => aPlat(c.octets).filter((e) => "text" in e).map((e) => e.text));
    expect(textes).toEqual([["Le morceau", "Piano", "la"], ["Basse"], []]);
  });

  it("UN CANAL SANS NOTE N'A PAS DE FICHIER, et un fichier sans note n'en a aucun", () => {
    expect(separerCanaux(fichier([[programme(0, 5, 3), ...note(0, 480, 60, 2)]])).map((c) => c.canal)).toEqual([2]);
    expect(separerCanaux(fichier([[programme(0, 5, 3)]]))).toEqual([]);
  });
});

describe("réunir", () => {
  const passes = (octets: Uint8Array) => separerCanaux(octets).map(({ canal, octets: o }) => ({ canal, octets: o }));

  it("SÉPARER PUIS RÉUNIR SANS RIEN CHANGER REND LE MÊME MORCEAU, dans les deux réglages", () => {
    for (const canaux of ["automatique", "gardes"] as const) {
      const r = reunirCanaux(passes(MORCEAU), canaux)!;
      expect(lire(r.octets)).toEqual(lire(MORCEAU));
      expect(r).toMatchObject({ notes: 6, vides: [], partages: false });
      for (const type of ["setTempo", "lyrics", "trackName", "programChange", "controller"]) {
        expect(combien(r.octets, type), type).toBe(combien(MORCEAU, type));
      }
      // 960 ticks à 120, puis 960 à 60.
      expect(r.duree).toBeCloseTo(3, 6);
    }
  });

  it("LES DEUX MAINS D'UN PIANO RESTENT SUR LEURS DEUX PISTES", () => {
    const r = reunirCanaux(passes(MORCEAU), "automatique")!;
    const pistes = parseMidi(r.octets).tracks.map((p) => p.filter((e) => e.type === "noteOn").length);
    expect(pistes).toEqual([0, 1, 1, 2, 2]);
  });

  it("EN « AUTOMATIQUE », CE QUE LA CHAÎNE ÉCRIT SUR LE CANAL 1 REVIENT SUR CELUI DE LA PASSE", () => {
    const refaite = (canal: number) => ({ canal, octets: fichier([[programme(0, 10 + canal), ...note(0, 480, 60 + canal)]]) });
    const r = reunirCanaux([refaite(0), refaite(3), refaite(5)], "automatique")!;
    expect(lire(r.octets)).toEqual([[60, 0, 0, 10], [63, 0, 3, 13], [65, 0, 5, 15]]);
    expect(r.partages).toBe(false);
    const g = reunirCanaux([refaite(0), refaite(3), refaite(5)], "gardes")!;
    expect(lire(g.octets).map((x) => x[2])).toEqual([0, 0, 0]);
    expect(g.partages).toBe(true);
  });

  it("LA BATTERIE RESTE AU CANAL 10, d'où que vienne la passe, et n'est pas un partage", () => {
    const tambour = (canal: number) => ({ canal, octets: fichier([note(0, 240, 36 + canal, 9)]) });
    const r = reunirCanaux([tambour(0), tambour(9)], "automatique")!;
    expect(lire(r.octets).map((x) => x[2])).toEqual([9, 9]);
    expect(r.partages).toBe(false);
  });

  it("UNE PASSE À PLUSIEURS CANAUX LES GARDE, et le partage avec une autre passe est dit", () => {
    const deux = { canal: 4, octets: fichier([[...note(0, 480, 60, 0), ...note(0, 480, 64, 2)]]) };
    const r = reunirCanaux([{ canal: 2, octets: fichier([note(0, 480, 50)]) }, deux], "automatique")!;
    expect(lire(r.octets).map((x) => [x[0], x[2]])).toEqual([[60, 0], [50, 2], [64, 2]]);
    expect(r.partages).toBe(true);
  });

  it("UN RÉGLAGE POSÉ SUR UN AUTRE CANAL QUE CELUI QUI JOUE ne change pas l'instrument d'une autre passe", () => {
    const basse = { canal: 1, octets: fichier([[programme(0, 33), ...note(0, 480, 36)]]) };
    const bavard = { canal: 2, octets: fichier([[programme(0, 80, 1), programme(0, 12), ...note(0, 480, 60)]]) };
    expect(lire(reunirCanaux([basse, bavard], "automatique")!.octets)).toEqual([[36, 0, 1, 33], [60, 0, 2, 12]]);
  });

  it("UNE PASSE À UN AUTRE TEMPO, ou dans une autre résolution, garde ses notes à la même seconde", () => {
    const lente = { canal: 0, octets: fichier([[tempo(0, 60), ...note(480, 480, 60)]]) };
    const vive = { canal: 1, octets: fichier([[tempo(0, 240), ...note(0, 96, 70), ...note(384, 96, 72)]], { tpq: 96 }) };
    const r = reunirCanaux([lente, vive], "automatique")!;
    expect(lire(r.octets).map((x) => x.slice(0, 3))).toEqual([[70, 0, 1], [60, 1, 0], [72, 1, 1]]);
    expect(combien(r.octets, "setTempo")).toBe(1);
    expect(r.duree).toBeCloseTo(2, 6);
  });

  it("UNE PASSE SANS NOTE LAISSE SON CANAL DEHORS ; toutes vides, il n'y a rien à rendre", () => {
    const vide = { canal: 0, octets: fichier([[tempo(0, 33), programme(0, 9)]], { fin: 9600 }) };
    const r = reunirCanaux([vide, { canal: 1, octets: fichier([note(0, 480, 60)]) }], "automatique")!;
    expect(lire(r.octets)).toEqual([[60, 0, 1, 0]]);
    expect(r).toMatchObject({ vides: [0], duree: 0.5 });
    expect(reunirCanaux([vide, vide], "automatique")).toBeNull();
  });

  it("UNE PASSE ILLISIBLE EST NOMMÉE", () => {
    const ok = { canal: 0, octets: fichier([note(0, 480, 60)]) };
    let refus: unknown;
    try { reunirCanaux([ok, { canal: 1, octets: new Uint8Array([1, 2, 3]) }], "automatique"); } catch (e) { refus = e; }
    expect(refus).toBeInstanceOf(RefusDeTour);
    expect(refus).toMatchObject({ raison: "illisible", rang: 1 });
  });

  it("UN MESSAGE SYSTÈME EXCLUSIF, que chaque passe porte, ne revient qu'une fois", () => {
    const sysex: Absolu = { tick: 0, type: "sysEx", data: [0x7e, 0x7f, 0x09, 0x01, 0xf7] };
    const f = fichier([[sysex, ...note(0, 480, 60), ...note(0, 480, 64, 1)]]);
    expect(separerCanaux(f).map((c) => combien(c.octets, "sysEx"))).toEqual([1, 1]);
    expect(combien(reunirCanaux(passes(f), "automatique")!.octets, "sysEx")).toBe(1);
  });
});
