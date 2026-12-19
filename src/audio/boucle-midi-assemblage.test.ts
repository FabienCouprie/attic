// audio/boucle-midi-assemblage.test.ts — Les tours d'une boucle MIDI, bout à bout et empilés.
//
// LA MESURE EST À LA LECTURE : `analyserMidi` est ce que tous les rendus de l'application emploient, et
// c'est donc elle qui dit à quelle seconde, sur quel canal et avec quel instrument chaque note se joue.
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { empilerTours, mettreToursBoutABout, RefusDeTour, resolutionCommune } from "./boucle-midi-assemblage";
import { analyserMidi } from "./midi";

type Evt = Record<string, unknown> & { type: string };
/** Un événement à son tick absolu, plus lisible dans un cas que des délais. */
type Absolu = Evt & { tick: number };

const note = (tick: number, duree: number, noteNumber: number, channel = 0, velocity = 100): Absolu[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity },
  { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const tempo = (tick: number, bpm: number): Absolu => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: Math.round(60e6 / bpm) });
const cc = (tick: number, controllerType: number, value: number, channel = 0): Absolu => ({ tick, type: "controller", channel, controllerType, value });
const programme = (tick: number, programNumber: number, channel = 0): Absolu => ({ tick, type: "programChange", channel, programNumber });
const bend = (tick: number, value: number, channel = 0): Absolu => ({ tick, type: "pitchBend", channel, value });
const signature = (tick: number, numerator: number, denominator: number): Absolu =>
  ({ tick, type: "timeSignature", meta: true, numerator, denominator, metronome: 24, thirtyseconds: 8 });

function fichier(pistes: Absolu[][], o: { fin?: number; tpq?: number } = {}): Uint8Array {
  const tracks = pistes.map((piste) => {
    // À tick égal, les fermetures d'abord : c'est l'ordre de `midi-ordre.ts`.
    const tri = piste.map((e, i) => ({ e, i })).sort((a, b) =>
      a.e.tick - b.e.tick || Number(a.e.type === "noteOn") - Number(b.e.type === "noteOn") || a.i - b.i);
    let avant = 0;
    const evts: Evt[] = tri.map(({ e: { tick, ...reste } }) => { const d = { ...reste, deltaTime: tick - avant } as Evt; avant = tick; return d; });
    evts.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, (o.fin ?? avant) - avant) });
    return evts;
  });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: o.tpq ?? 480 }, tracks } as never));
}

const lire = (octets: Uint8Array) => {
  const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
  return notes.sort((a, b) => a.debut - b.debut || a.canal - b.canal || a.note - b.note).map((n) => ({
    note: n.note, debut: Math.round(n.debut * 1000) / 1000, fin: Math.round(n.fin * 1000) / 1000, canal: n.canal,
    ecart: Math.round((n.ecart ?? 0) * 1000) / 1000, programme: (n.instrument ?? canauxInstrument.get(n.canal))?.programme ?? 0,
  }));
};
/** Tous les événements d'un fichier, à leur tick absolu, dans l'ordre des pistes. */
const aPlat = (octets: Uint8Array): Absolu[] => parseMidi(octets).tracks.flatMap((piste) => {
  let tick = 0;
  return piste.map((e) => ({ ...(e as unknown as Evt), tick: (tick += e.deltaTime) }));
});
const sec = { silence: 0, finDeTour: "fichier" as const };

describe("bout à bout", () => {
  it("CHAQUE TOUR COMMENCE À LA FIN DU PRÉCÉDENT, sans rien changer à ses notes", () => {
    const un = fichier([note(0, 480, 60)]), deux = fichier([note(0, 480, 62)]), trois = fichier([note(0, 960, 64)]);
    const r = mettreToursBoutABout([un, deux, trois], sec);
    expect(lire(r.octets).map((n) => [n.note, n.debut, n.fin])).toEqual([[60, 0, 0.5], [62, 0.5, 1], [64, 1, 2]]);
    expect(r).toMatchObject({ notes: 3, duree: 2, departs: [0, 0.5, 1] });
  });

  it("LE SILENCE DE FIN D'UN TOUR EST GARDÉ, par la fin de sa piste", () => {
    const un = fichier([note(0, 480, 60)], { fin: 1920 });
    const r = mettreToursBoutABout([un, un], sec);
    expect(lire(r.octets).map((n) => n.debut)).toEqual([0, 2]);
    expect(r.duree).toBe(4);
  });

  it("CHAQUE TOUR GARDE SON TEMPO, et un tour sans tempo revient à 120", () => {
    const lent = fichier([[tempo(0, 60), ...note(0, 480, 60)]]);
    const sans = fichier([note(0, 480, 62)]);
    const vif = fichier([[tempo(0, 240), ...note(0, 480, 64)]]);
    const r = mettreToursBoutABout([lent, sans, vif], sec);
    expect(lire(r.octets).map((n) => [n.debut, n.fin])).toEqual([[0, 1], [1, 1.5], [1.5, 1.75]]);
    expect(r.departs).toEqual([0, 1, 1.5]);
  });

  it("UN TOUR QUI CHANGE DE TEMPO EN COURS DE ROUTE repart du sien au tour suivant", () => {
    const un = fichier([[tempo(0, 120), tempo(480, 60), ...note(0, 480, 60), ...note(480, 480, 62)]]);
    const r = mettreToursBoutABout([un, un], sec);
    expect(lire(r.octets).map((n) => [n.note, n.debut, n.fin])).toEqual([[60, 0, 0.5], [62, 0.5, 1.5], [60, 1.5, 2], [62, 2, 3]]);
  });

  it("« Silence » S'AJOUTE ENTRE LES TOURS, en secondes au tempo où le tour finit, et pas après le dernier", () => {
    const un = fichier([[tempo(0, 120), tempo(240, 60), ...note(0, 480, 60)]]);
    const r = mettreToursBoutABout([un, un], { silence: 1.5, finDeTour: "fichier" });
    expect(r.departs).toEqual([0, 2.25]);
    expect(r.duree).toBeCloseTo(3, 6);
  });

  it("LES RÉSOLUTIONS DIFFÉRENTES NE DÉPLACENT RIEN", () => {
    const a = fichier([note(160, 160, 60)], { tpq: 480, fin: 480 });
    const b = fichier([note(128, 128, 62)], { tpq: 384, fin: 384 });
    const r = mettreToursBoutABout([a, b], sec);
    const t = lire(r.octets);
    expect(t[0].debut).toBeCloseTo(1 / 6, 3);
    expect(t[1].debut).toBeCloseTo(0.5 + 1 / 6, 3);
    expect(parseMidi(r.octets).header.ticksPerBeat).toBe(1920);
  });

  it("et quand aucune résolution commune ne tient dans l'en-tête, la plus fine sert", () => {
    expect(resolutionCommune([480, 480])).toBe(480);
    expect(resolutionCommune([480, 960, 120])).toBe(960);
    expect(resolutionCommune([997, 991])).toBe(997);
  });

  it("UN TOUR SEUL RESSORT TEL QU'IL EST ENTRÉ, notes et fin", () => {
    const un = fichier([[tempo(0, 90), programme(0, 40), ...note(0, 480, 60)]], { fin: 960 });
    const r = mettreToursBoutABout([un], sec);
    expect(lire(r.octets)).toEqual(lire(un));
    expect(aPlat(r.octets).at(-1)?.tick).toBe(960);
  });
});

describe("la fin de mesure", () => {
  const mesure = { silence: 0, finDeTour: "mesure" as const };
  it("UN TOUR QUI FINIT AVANT LA BARRE la rejoint", () => {
    expect(mettreToursBoutABout([fichier([note(0, 1440, 60)]), fichier([note(0, 480, 62)])], mesure).departs).toEqual([0, 2]);
  });
  it("un tour qui finit sur la barre n'en gagne pas une", () => {
    const juste = fichier([note(0, 1920, 60)]);
    expect(mettreToursBoutABout([juste, juste], mesure).departs).toEqual([0, 2]);
  });
  it("NI UN TOUR QUI LA DÉBORDE DE QUELQUES TICKS, dont la note est ramenée à la barre", () => {
    const deborde = fichier([note(960, 970, 60)]);
    const r = mettreToursBoutABout([deborde, deborde], mesure);
    expect(r.departs).toEqual([0, 2]);
    expect(lire(r.octets).map((n) => [n.debut, n.fin])).toEqual([[1, 2], [3, 4]]);
  });
  it("LA SIGNATURE DU TOUR EST LUE, changements compris", () => {
    const valse = fichier([[signature(0, 3, 4), ...note(0, 480, 60)]]);
    expect(mettreToursBoutABout([valse, valse], mesure).departs).toEqual([0, 1.5]);
    const change = fichier([[signature(0, 3, 4), signature(1440, 6, 8), ...note(0, 1680, 60)]]);
    expect(mettreToursBoutABout([change, change], mesure).departs).toEqual([0, 3]);
  });
  it("UNE SIGNATURE RÉPÉTÉE EN MILIEU DE MESURE, comme une boucle intérieure l'écrit, ne compte pas", () => {
    const demie = fichier([[signature(0, 4, 4), ...note(0, 960, 60)]]);
    const dedans = mettreToursBoutABout([demie, demie], sec).octets;
    expect(aPlat(dedans).filter((e) => e.type === "timeSignature").map((e) => e.tick)).toEqual([0, 960]);
    expect(mettreToursBoutABout([dedans, dedans], mesure).departs).toEqual([0, 2]);
  });
});

describe("un tour ne déteint pas sur le suivant", () => {
  it("LE PROGRAMME, LE VOLUME ET LA MOLETTE reviennent à leur départ", () => {
    const regle = fichier([[programme(0, 40), cc(0, 7, 30), bend(0, 2048), ...note(0, 480, 60)]]);
    const nu = fichier([note(0, 480, 62)]);
    const r = mettreToursBoutABout([regle, nu], sec);
    expect(lire(r.octets).map((n) => [n.note, n.programme, n.ecart])).toEqual([[60, 40, 0.5], [62, 0, 0]]);
    const auRaccord = aPlat(r.octets).filter((e) => e.tick === 480 && e.type === "controller");
    expect(auRaccord).toContainEqual(expect.objectContaining({ controllerType: 7, value: 100 }));
  });

  it("UN INSTRUMENT CHANGÉ EN COURS DE TOUR repart du premier au tour suivant", () => {
    const change = fichier([[programme(0, 10), programme(480, 20), ...note(0, 480, 60), ...note(480, 480, 60)]]);
    const r = mettreToursBoutABout([change, change], sec);
    expect(lire(r.octets).map((n) => n.programme)).toEqual([10, 20, 10, 20]);
  });

  it("L'ÉTENDUE DE LA MOLETTE, réglée par RPN, revient à deux demi-tons", () => {
    const large = fichier([[cc(0, 101, 0), cc(0, 100, 0), cc(0, 6, 12), bend(0, 4096), ...note(0, 480, 60)]]);
    const etroit = fichier([[bend(0, 4096), ...note(0, 480, 60)]]);
    expect(lire(mettreToursBoutABout([large, etroit], sec).octets).map((n) => n.ecart)).toEqual([6, 1]);
  });

  it("LA PÉDALE TENUE À LA FIN D'UN TOUR Y EST RELÂCHÉE, même devant un silence", () => {
    const tenu = fichier([[cc(0, 64, 127), ...note(0, 480, 60)]]);
    const r = mettreToursBoutABout([tenu, tenu], { silence: 1, finDeTour: "fichier" });
    const pedale = aPlat(r.octets).filter((e) => e.type === "controller" && e.controllerType === 64);
    expect(pedale.map((e) => [e.tick, e.value])).toEqual([[0, 127], [480, 0], [1440, 127], [1920, 0]]);
  });

  it("UN RÉGLAGE POSÉ À LA FIN MÊME D'UN TOUR ne passe pas au suivant, d'une piste à l'autre", () => {
    const un = fichier([[tempo(0, 120)], [cc(0, 64, 0), ...note(0, 480, 60), cc(480, 64, 127), cc(480, 7, 1)]]);
    const r = mettreToursBoutABout([un, un], sec);
    const auRaccord = aPlat(r.octets).filter((e) => e.tick === 480 && e.type === "controller");
    expect(auRaccord.filter((e) => e.controllerType === 7).map((e) => e.value)).toEqual([100]);
    expect(auRaccord.filter((e) => e.controllerType === 64).every((e) => e.value === 0)).toBe(true);
  });

  it("UNE NOTE QUI FINIT AU RACCORD N'EST PAS COUPÉE, et la même hauteur y repart", () => {
    const un = fichier([note(0, 480, 60)]);
    const r = mettreToursBoutABout([un, un], sec);
    expect(lire(r.octets).map((n) => [n.debut, n.fin])).toEqual([[0, 0.5], [0.5, 1]]);
    expect(aPlat(r.octets).filter((e) => e.tick === 480 && e.type.startsWith("note")).map((e) => e.type)).toEqual(["noteOff", "noteOn"]);
  });

  it("UNE NOTE JAMAIS REFERMÉE FINIT AVEC SON TOUR, au lieu de traverser les suivants", () => {
    const ouverte = fichier([[{ tick: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 90 }]], { fin: 480 });
    const r = mettreToursBoutABout([ouverte, fichier([note(0, 480, 64)])], sec);
    expect(lire(r.octets).map((n) => [n.note, n.debut, n.fin])).toEqual([[60, 0, 0.5], [64, 0.5, 1]]);
  });

  it("LA BATTERIE RESTE AU CANAL 10, et les pistes gardent leur rang", () => {
    const un = fichier([note(0, 480, 60, 0), note(0, 480, 36, 9)]);
    const r = mettreToursBoutABout([un, un], sec);
    expect(parseMidi(r.octets).tracks).toHaveLength(2);
    expect(lire(r.octets).map((n) => [n.note, n.canal])).toEqual([[60, 0], [36, 9], [60, 0], [36, 9]]);
  });
});

describe("empilés", () => {
  it("TOUS PARTENT À ZÉRO, un canal et une piste par tour", () => {
    const r = empilerTours([60, 64, 67].map((n) => fichier([note(0, 480, n)])), "automatique");
    expect(lire(r.octets).map((n) => [n.note, n.debut, n.canal])).toEqual([[60, 0, 0], [64, 0, 1], [67, 0, 2]]);
    expect(r).toMatchObject({ notes: 3, partages: false });
  });

  it("LES INSTANTS SONT TENUS EN SECONDES quand les tempos diffèrent", () => {
    const lent = fichier([[tempo(0, 60), ...note(0, 480, 60), ...note(480, 480, 62)]]);
    const vif = fichier([[tempo(0, 120), ...note(0, 480, 72), ...note(480, 480, 74)]]);
    const t = lire(empilerTours([lent, vif], "automatique").octets);
    expect(t.map((n) => [n.note, n.debut])).toEqual([[60, 0], [72, 0], [74, 0.5], [62, 1]]);
  });

  it("CHAQUE TOUR GARDE SON INSTRUMENT, même écrits tous sur le canal 1", () => {
    const r = empilerTours([10, 20].map((p) => fichier([[programme(0, p), ...note(0, 480, 60)]])), "automatique");
    expect(lire(r.octets).map((n) => [n.canal, n.programme])).toEqual([[0, 10], [1, 20]]);
  });

  it("SEIZE TOURS PASSENT LE CANAL 10, et le dernier reprend le premier canal", () => {
    const r = empilerTours(Array.from({ length: 16 }, (_, k) => fichier([note(0, 480, 40 + k)])), "automatique");
    expect(lire(r.octets).sort((a, b) => a.note - b.note).map((n) => n.canal)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 0]);
    expect(r.partages).toBe(true);
  });

  it("LA BATTERIE GARDE LE CANAL 10, et un tour à plusieurs canaux garde les siens", () => {
    const batterie = fichier([note(0, 480, 36, 9)]);
    const arrangement = fichier([note(0, 480, 50, 3), note(0, 480, 38, 9)]);
    const seul = fichier([note(0, 480, 60, 5)]);
    const t = lire(empilerTours([batterie, arrangement, seul], "automatique").octets);
    expect(t.map((n) => [n.note, n.canal]).sort((a, b) => a[0] - b[0])).toEqual([[36, 9], [38, 9], [50, 3], [60, 0]]);
  });

  it("DEUX TOURS SUR UN MÊME CANAL SE DISENT, sauf sur celui de la batterie", () => {
    const deux = fichier([note(0, 480, 50, 3), note(0, 480, 38, 9)]), large = fichier([note(0, 480, 50, 3), note(0, 480, 53, 4)]);
    const batterie = fichier([note(0, 480, 36, 9)]);
    expect(empilerTours([batterie, batterie], "automatique").partages).toBe(false);
    expect(empilerTours([batterie, deux], "automatique").partages).toBe(false);
    expect(empilerTours([large, large], "automatique").partages).toBe(true);
  });

  it("« Gardés » NE DÉPLACE RIEN", () => {
    const r = empilerTours([fichier([note(0, 480, 60, 4)]), fichier([note(0, 480, 64, 4)])], "gardes");
    expect(lire(r.octets).map((n) => n.canal)).toEqual([4, 4]);
    expect(r.partages).toBe(true);
  });
});

describe("ce qui ne se lit pas", () => {
  const bon = fichier([note(0, 480, 60)]);
  const refus = (f: () => unknown) => { try { f(); } catch (e) { return e; } return null; };
  it.each([
    ["bout à bout", (t: Uint8Array[]) => mettreToursBoutABout(t, sec)],
    ["empilés", (t: Uint8Array[]) => empilerTours(t, "automatique")],
  ])("%s, LE TOUR EN CAUSE EST NOMMÉ", (_, reunir) => {
    expect(refus(() => reunir([bon, new Uint8Array([1, 2, 3])]))).toMatchObject({ raison: "illisible", rang: 1 });
    const smpte = fichier([note(0, 480, 60)]);
    smpte[12] = 0xe8; smpte[13] = 0x28; // vingt-quatre images par seconde, quarante divisions
    expect(refus(() => reunir([bon, bon, smpte]))).toBeInstanceOf(RefusDeTour);
    expect(refus(() => reunir([bon, bon, smpte]))).toMatchObject({ raison: "smpte", rang: 2 });
  });

  it("UN TOUR SANS NOTE N'EMPÊCHE RIEN : il tient sa durée", () => {
    const vide = fichier([[]], { fin: 960 });
    const r = mettreToursBoutABout([bon, vide, bon], sec);
    expect(lire(r.octets).map((n) => n.debut)).toEqual([0, 1.5]);
    expect(empilerTours([vide, bon], "automatique").notes).toBe(1);
  });
});
