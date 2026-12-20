// audio/midi-jointure.test.ts — « Jointure MIDI » et « Boucle MIDI » : chaque morceau garde son tempo, son
// silence de fin et ses réglages, et le chevauchement tombe à la seconde dite.
//
// LA RÉFÉRENCE EST LE MORCEAU JOUÉ SEUL, relu par `analyserMidi`, que tous les rendus de l'application
// emploient : une note du morceau joint doit sonner aux mêmes secondes, à son départ près.
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { RefusDeTour } from "./boucle-midi-assemblage";
import { analyserMidi } from "./midi";
import { joindreMorceaux } from "./midi-jointure";
import { bouclerMidi, joindreMidi } from "./midi-montage";

type Absolu = Record<string, unknown> & { type: string; tick: number };

const note = (tick: number, duree: number, noteNumber: number, channel = 0): Absolu[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity: 100 },
  { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const tempo = (tick: number, bpm: number): Absolu => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: Math.round(60e6 / bpm) });
const cc = (tick: number, controllerType: number, value: number, channel = 0): Absolu => ({ tick, type: "controller", channel, controllerType, value });
const programme = (tick: number, programNumber: number, channel = 0): Absolu => ({ tick, type: "programChange", channel, programNumber });
const signature = (tick: number, numerator: number): Absolu =>
  ({ tick, type: "timeSignature", meta: true, numerator, denominator: 4, metronome: 24, thirtyseconds: 8 });

function fichier(evts: Absolu[], o: { fin?: number; tpq?: number } = {}): Uint8Array {
  let avant = 0;
  const piste: Record<string, unknown>[] = evts.map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.tick - b.e.tick || Number(a.e.type === "noteOn") - Number(b.e.type === "noteOn") || a.i - b.i)
    .map(({ e: { tick, ...reste } }) => { const d = { ...reste, deltaTime: tick - avant }; avant = tick; return d; });
  piste.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, (o.fin ?? avant) - avant) });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: 1, ticksPerBeat: o.tpq ?? 480 }, tracks: [piste] } as never));
}

const arrondi = (x: number) => Math.round(x * 1000) / 1000;
const lire = (octets: Uint8Array) => {
  const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
  return notes.sort((a, b) => a.debut - b.debut || a.note - b.note).map((n) => ({
    note: n.note, debut: arrondi(n.debut), fin: arrondi(n.fin), canal: n.canal,
    programme: (n.instrument ?? canauxInstrument.get(n.canal))?.programme ?? 0,
  }));
};
const instants = (octets: Uint8Array) => lire(octets).map((n) => [n.note, n.debut, n.fin]);
const aPlat = (octets: Uint8Array): Absolu[] => parseMidi(octets).tracks.flatMap((piste) => {
  let tick = 0;
  return piste.map((e) => ({ ...(e as unknown as Absolu), tick: (tick += e.deltaTime) }));
});
/** La durée du fichier, silence de fin compris, quand il tient à un seul tempo. */
const finDe = (octets: Uint8Array, bpm: number) => (aPlat(octets).at(-1)!.tick / parseMidi(octets).header.ticksPerBeat!) * (60 / bpm);

/** Deux noires, à ce tempo. */
const deux = (bpm: number, n: number, fin?: number) => fichier([tempo(0, bpm), ...note(0, 480, n), ...note(480, 480, n + 2)], { fin });
/** Deux noires, la première à 120, la seconde à 60 : une seconde et demie. */
const ralentit = (n: number) => fichier([tempo(0, 120), tempo(480, 60), ...note(0, 480, n), ...note(480, 480, n + 2)]);

describe("bout à bout", () => {
  it("LE SECOND GARDE SON TEMPO, plus lent ou plus vif que le premier", () => {
    expect(instants(joindreMorceaux([deux(120, 60), deux(60, 72)], 0))).toEqual([[60, 0, 0.5], [62, 0.5, 1], [72, 1, 2], [74, 2, 3]]);
    expect(instants(joindreMorceaux([deux(60, 60), deux(120, 72)], 0))).toEqual([[60, 0, 1], [62, 1, 2], [72, 2, 2.5], [74, 2.5, 3]]);
  });

  it("UN CHANGEMENT DE TEMPO EN ROUTE reste dans son morceau, et le tour suivant repart du premier", () => {
    expect(instants(joindreMorceaux([ralentit(60), ralentit(60)], 0)))
      .toEqual([[60, 0, 0.5], [62, 0.5, 1.5], [60, 1.5, 2], [62, 2, 3]]);
  });

  it("UN MORCEAU QUI N'ÉCRIT AUCUN TEMPO se joue à 120, quel que soit celui d'avant", () => {
    expect(instants(joindreMorceaux([deux(60, 60), fichier(note(0, 480, 72))], 0)).at(-1)).toEqual([72, 2, 2.5]);
  });

  it("LE SILENCE DE FIN EST GARDÉ, entre deux morceaux comme après le dernier", () => {
    const r = joindreMorceaux([deux(120, 60, 1920), deux(120, 72, 1920)], 0);
    expect(instants(r)).toEqual([[60, 0, 0.5], [62, 0.5, 1], [72, 2, 2.5], [74, 2.5, 3]]);
    expect(finDe(r, 120)).toBe(4);
  });

  it("L'INSTRUMENT ET LE VOLUME REVIENNENT À LEUR DÉPART", () => {
    const regle = fichier([programme(0, 40), ...note(0, 480, 60), cc(480, 7, 5), ...note(480, 480, 62)]);
    const r = joindreMorceaux([regle, fichier(note(0, 480, 72))], 0);
    expect(lire(r).map((n) => n.programme)).toEqual([40, 40, 0]);
    const volumes = aPlat(r).filter((e) => e.type === "controller" && e.controllerType === 7).map((e) => [e.tick, e.value]);
    expect(volumes).toEqual([[480, 5], [960, 100]]);
  });

  it("MAIS UN CANAL OÙ LE SECOND NE JOUE PAS garde l'instrument qu'il annonce", () => {
    const basse = fichier([programme(0, 35, 1), ...note(0, 480, 36, 1)]), chant = fichier([programme(0, 73, 2), ...note(0, 480, 72, 2)]);
    const { canauxInstrument } = analyserMidi(parseMidi(joindreMorceaux([basse, chant], 0)));
    expect([1, 2].map((c) => canauxInstrument.get(c)?.programme)).toEqual([35, 73]);
  });

  it("UNE SEULE PISTE, et des ticks de 480 à la noire au moins, sans rien déplacer", () => {
    const tiers = fichier([tempo(0, 60), ...note(32, 32, 60)], { tpq: 96, fin: 96 });
    for (const suite of [tiers, deux(120, 72)]) {
      const r = joindreMorceaux([tiers, suite], 0);
      expect(parseMidi(r).tracks).toHaveLength(1);
      expect(parseMidi(r).header.ticksPerBeat).toBe(480);
      expect(instants(r)).toEqual([[60, 0.333, 0.667], ...instants(suite).map(([n, d, f]) => [n, arrondi(d + 1), arrondi(f + 1)])]);
    }
  });
});

describe("le chevauchement, en secondes", () => {
  it("SE COMPTE AU TEMPO OÙ LE PREMIER FINIT, et non à celui où il commence", () => {
    // Le premier dure 1,5 s, dont la dernière à 60 : une seconde de chevauchement fait partir le second à
    // 0,5 s. Compté à 120, il partait à zéro.
    expect(instants(joindreMorceaux([ralentit(60), deux(120, 72)], 1)))
      .toEqual([[60, 0, 0.5], [62, 0.5, 1.5], [72, 0.5, 1], [74, 1, 1.5]]);
  });

  it("CHACUN GARDE SES SECONDES PENDANT QU'ILS SONNENT ENSEMBLE, quel que soit le plus lent", () => {
    for (const [a, b] of [[120, 60], [60, 120], [90, 137], [200, 43]]) {
      const un = deux(a, 60), autre = deux(b, 72), depart = 120 / a - 0.5;
      const attendu = [...instants(un), ...instants(autre).map(([n, d, f]) => [n, d + depart, f + depart])];
      const rendu = instants(joindreMorceaux([un, autre], 0.5));
      expect(rendu).toHaveLength(4);
      for (const [n, d, f] of attendu) {
        const r = rendu.find((x) => x[0] === n)!;
        // Un demi-tick au plus, au tempo le plus lent des deux, et l'arrondi de lecture.
        const tolerance = 30 / Math.min(a, b) / 480 + 0.0011;
        expect(Math.abs(r[1] - d), `${a} puis ${b}, début de ${n}`).toBeLessThan(tolerance);
        expect(Math.abs(r[2] - f), `${a} puis ${b}, fin de ${n}`).toBeLessThan(tolerance);
      }
    }
  });

  it("SE MESURE DEPUIS LA FIN DU SILENCE, qui fait partie du premier", () => {
    expect(instants(joindreMorceaux([deux(120, 60, 1920), deux(120, 72)], 0.5)).slice(2)).toEqual([[72, 1.5, 2], [74, 2, 2.5]]);
  });

  it("LE PREMIER PEUT FINIR APRÈS LE SECOND, changements de tempo compris", () => {
    // Quatre noires, 120 puis 60 : 0, 0,5, 1 et 2 s, jusqu'à 3 s. Le second, à 240, joue de 0,5 à 1 s.
    const long = fichier([tempo(0, 120), tempo(960, 60), ...[0, 1, 2, 3].flatMap((k) => note(k * 480, 480, 60 + k))]);
    const r = joindreMorceaux([long, deux(240, 72)], 2.5);
    expect(instants(r)).toEqual([[60, 0, 0.5], [61, 0.5, 1], [72, 0.5, 0.75], [74, 0.75, 1], [62, 1, 2], [63, 2, 3]]);
  });

  it("ET UN TROISIÈME SE COMPTE ALORS DEPUIS LA FIN DU PREMIER, silence compris", () => {
    // Le premier dure 3 s, dont 2 de silence ; le second, à 240, joue de 1 à 1,5 s.
    const r = joindreMorceaux([deux(120, 60, 2880), deux(240, 72), deux(120, 80)], 2);
    expect(instants(r)).toEqual([[60, 0, 0.5], [62, 0.5, 1], [72, 1, 1.25], [80, 1, 1.5], [74, 1.25, 1.5], [82, 1.5, 2]]);
    const suite = joindreMorceaux([deux(120, 60, 2880), deux(240, 72), deux(120, 80)], 1);
    expect(instants(suite).slice(2)).toEqual([[72, 2, 2.25], [80, 2, 2.5], [74, 2.25, 2.5], [82, 2.5, 3]]);
    expect(finDe(joindreMorceaux([deux(120, 60, 2880), deux(120, 72)], 2), 120)).toBe(3);
  });

  it("LA SIGNATURE SUIT LE MORCEAU QUI ENTRE, celle que le précédent changeait ensuite étant écartée", () => {
    const valse = fichier([signature(0, 3), signature(720, 5), ...note(0, 960, 60)]);
    const r = joindreMorceaux([valse, fichier([signature(0, 4), ...note(0, 480, 72)])], 0.5);
    expect(aPlat(r).filter((e) => e.type === "timeSignature").map((e) => [e.tick, e.numerator])).toEqual([[0, 3], [480, 4]]);
  });

  it("DEUX NOTES DE MÊME HAUTEUR QUI SE RECOUVRENT ONT CHACUNE LEUR ATTAQUE, et la seconde sa durée", () => {
    const une = fichier(note(0, 960, 60));
    expect(instants(joindreMorceaux([une, une], 0.5))).toEqual([[60, 0, 0.5], [60, 0.5, 1.5]]);
  });

  it("LA NOTE LA PLUS BRÈVE NE SE PERD PAS DANS L'ARRONDI d'un tempo bien plus lent", () => {
    const breve = fichier([tempo(0, 240), ...note(0, 480, 60), ...note(720, 1, 62)], { fin: 960 });
    const r = joindreMorceaux([breve, deux(20, 72)], 0.25);
    const n = lire(r).find((x) => x.note === 62)!;
    expect(n.fin).toBeGreaterThan(n.debut);
    expect(n.fin - n.debut).toBeLessThan(0.02);
  });
});

describe("les réglages pendant le chevauchement", () => {
  it("UN CANAL QUE LE SECOND N'EMPLOIE PAS garde ceux du premier jusqu'à sa dernière note", () => {
    const basse = fichier([programme(0, 33, 1), cc(0, 7, 60, 1), ...[0, 1, 2, 3].flatMap((k) => note(k * 480, 480, 36 + k, 1))]);
    // Le second règle aussi ce canal-là, comme un fichier General MIDI le fait de tous, sans y jouer.
    const chant = fichier([programme(0, 73, 0), programme(0, 5, 1), cc(0, 7, 10, 1), ...note(0, 960, 72, 0)]);
    const r = joindreMorceaux([basse, chant], 1);
    expect(lire(r).filter((n) => n.canal === 1).map((n) => n.programme)).toEqual([33, 33, 33, 33]);
    expect(lire(r).filter((n) => n.canal === 0).map((n) => n.programme)).toEqual([73]);
    expect(aPlat(r).filter((e) => e.type === "controller" && e.controllerType === 7).map((e) => e.value)).toEqual([60]);
  });

  it("UN CANAL QU'ILS PARTAGENT SUIT LE SECOND dès son départ, sans que la queue du premier y revienne", () => {
    const un = fichier([programme(0, 40), ...note(0, 960, 60), programme(720, 41), cc(720, 7, 3), ...note(960, 480, 62)]);
    const autre = fichier([programme(0, 10), ...note(0, 480, 72), ...note(480, 480, 74)]);
    const r = joindreMorceaux([un, autre], 1);
    expect(lire(r).filter((n) => n.note >= 72).map((n) => n.programme)).toEqual([10, 10]);
    const volumes = aPlat(r).filter((e) => e.type === "controller" && e.controllerType === 7);
    expect(volumes.every((e) => e.value === 100)).toBe(true);
  });

  it("LA PÉDALE TENUE SUR UN AUTRE CANAL se relâche à la fin du premier, et non au départ du second", () => {
    const tenu = fichier([cc(0, 64, 127, 1), ...note(0, 240, 40, 1)], { fin: 960 });
    const r = joindreMorceaux([tenu, fichier(note(0, 960, 72, 0))], 0.5);
    expect(aPlat(r).filter((e) => e.controllerType === 64).map((e) => [e.tick, e.value, e.channel])).toEqual([[0, 127, 1], [960, 0, 1]]);
    // ELLE FAIT SONNER LE CANAL AUTANT QU'UNE NOTE : un réglage que le second y pose sans jouer est écarté.
    const regle = joindreMorceaux([tenu, fichier([programme(0, 5, 1), ...note(0, 960, 72, 0)])], 0.5);
    expect(aPlat(regle).filter((e) => e.type === "programChange")).toEqual([]);
  });

  it("UN TROISIÈME MORCEAU RETROUVE À LEUR DÉPART les réglages qu'une queue avait gardés", () => {
    const basse = fichier([programme(0, 33, 1), ...note(0, 960, 36, 1)]);
    const r = joindreMorceaux([basse, fichier(note(0, 960, 72, 0)), fichier(note(0, 480, 38, 1))], 0.5);
    expect(lire(r).filter((n) => n.canal === 1).map((n) => n.programme)).toEqual([33, 0]);
  });
});

describe("« Boucle MIDI »", () => {
  const enFichier = (o: Uint8Array) => new File([o as BlobPart], "x.mid", { type: "audio/midi" });
  const octets = async (f: File) => new Uint8Array(await f.arrayBuffer());

  it("CHAQUE RÉPÉTITION SONNE COMME LA PREMIÈRE, tempo, silence et fondu compris", async () => {
    const un = fichier([tempo(0, 120), tempo(480, 60), ...note(0, 480, 60), ...note(480, 480, 62)], { fin: 1440 });
    // 0,5 s à 120, puis deux temps à 60, dont un de silence : 2,5 s par tour, moins le fondu.
    const r = await octets(await bouclerMidi(enFichier(un), 3, 500));
    expect(instants(r)).toEqual([0, 2, 4].flatMap((d) => [[60, d, d + 0.5], [62, d + 0.5, d + 1.5]]));
  });

  it("L'ARRONDI D'UN DÉPART NE S'AJOUTE PAS À CHAQUE TOUR : le trente-deuxième est à sa place", async () => {
    const un = fichier([tempo(0, 97), ...note(0, 480, 60)], { fin: 500 });
    const tour = (500 / 480) * (Math.round(60e6 / 97) / 1e6) - 0.0333;
    const debuts = lire(await octets(await bouclerMidi(enFichier(un), 32, 33.3))).map((n) => n.debut);
    expect(debuts).toHaveLength(32);
    debuts.forEach((d, k) => expect(Math.abs(d - k * tour), `tour ${k + 1}`).toBeLessThan(0.0013));
  });

  it("UN FICHIER ILLISIBLE EST NOMMÉ PAR SON RANG", async () => {
    const bon = enFichier(deux(120, 60)), mauvais = enFichier(new Uint8Array([1, 2, 3]));
    const refus = await joindreMidi(bon, mauvais, 0).catch((e: unknown) => e);
    expect(refus).toBeInstanceOf(RefusDeTour);
    expect(refus).toMatchObject({ raison: "illisible", rang: 1 });
  });
});
