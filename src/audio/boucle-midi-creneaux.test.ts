// audio/boucle-midi-creneaux.test.ts — Des passes MIDI posées chacune à son créneau.
//
// LA MESURE EST À LA LECTURE : `analyserMidi` est ce que tous les rendus de l'application emploient, et
// c'est donc elle qui dit à quelle seconde, sur quel canal et avec quel instrument chaque note se joue.
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { RefusDeTour } from "./boucle-midi-assemblage";
import { reunirCreneauxMidi, type OptionsDesCreneaux, type PasseDeCreneau } from "./boucle-midi-creneaux";
import { analyserMidi } from "./midi";

type Absolu = Record<string, unknown> & { type: string; tick: number };

const note = (tick: number, duree: number, noteNumber: number, channel = 0): Absolu[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity: 100 },
  { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const tempo = (tick: number, bpm: number): Absolu => ({ tick, type: "setTempo", meta: true, microsecondsPerBeat: Math.round(60e6 / bpm) });
const programme = (tick: number, programNumber: number, channel = 0): Absolu => ({ tick, type: "programChange", channel, programNumber });
const cc = (tick: number, controllerType: number, value: number, channel = 0): Absolu => ({ tick, type: "controller", channel, controllerType, value });
const nom = (text: string): Absolu => ({ tick: 0, type: "trackName", meta: true, text });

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
const arrondi = (x: number) => Math.round(x * 1000) / 1000;
/** [hauteur, début, fin, canal, programme] de chaque note. */
const lire = (octets: Uint8Array) => {
  const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
  return notes.sort((a, b) => a.debut - b.debut || a.canal - b.canal || a.note - b.note)
    .map((n) => [n.note, arrondi(n.debut), arrondi(n.fin), n.canal, (n.instrument ?? canauxInstrument.get(n.canal))?.programme ?? 0]);
};
const instants = (octets: Uint8Array) => lire(octets).map((x) => x.slice(0, 3));
const aPlat = (octets: Uint8Array): Absolu[] => parseMidi(octets).tracks.flatMap((piste) => {
  let tick = 0;
  return piste.map((e) => ({ ...(e as unknown as Absolu), tick: (tick += e.deltaTime) }));
});

const DEFAUT: OptionsDesCreneaux = { plier: false, depart: "automatique", nomDePiste: null };
const reunir = (passes: PasseDeCreneau[], o: Partial<OptionsDesCreneaux> = {}) => reunirCreneauxMidi(passes, { ...DEFAUT, ...o })!;
/** Une noire à 120, une demi-seconde, posée sur un créneau de deux secondes. */
const noire = (hauteur: number, debut: number, o: { largeur?: number; canal?: number; programme?: number } = {}): PasseDeCreneau => ({
  octets: fichier([[programme(0, o.programme ?? 0, o.canal ?? 0), ...note(0, 480, hauteur, o.canal ?? 0)]]), debut, largeur: o.largeur ?? 2,
});

describe("où chaque passe se pose", () => {
  it("AU DÉBUT DE SON CRÉNEAU, à sa durée propre quand rien ne la plie", () => {
    const r = reunir([noire(60, 0), noire(62, 2), noire(64, 5)]);
    expect(instants(r.octets)).toEqual([[60, 0, 0.5], [62, 2, 2.5], [64, 5, 5.5]]);
    expect(r).toMatchObject({ notes: 3, plies: 0, depuisLaPiece: false, vides: [], partages: false });
    expect(r.duree).toBeCloseTo(5.5, 3);
  });

  it("PLIÉE, ELLE OCCUPE EXACTEMENT SON CRÉNEAU, silences et contrôleurs dans le même rapport", () => {
    const phrase = { octets: fichier([[...note(0, 240, 60), cc(240, 1, 99), ...note(480, 240, 62)]], { fin: 960 }), debut: 1, largeur: 3 };
    const r = reunir([phrase], { plier: true, depart: "creneau" });
    expect(instants(r.octets)).toEqual([[60, 1, 1.75], [62, 2.5, 3.25]]);
    expect(r).toMatchObject({ plies: 1 });
    expect(r.duree).toBeCloseTo(4, 3);
    const molette = aPlat(r.octets).find((e) => e.type === "controller" && e.value === 99)!;
    // À 120 et 480 ticks par noire, une seconde vaut 960 ticks.
    expect(molette.tick / 960).toBeCloseTo(1.75, 2);
  });

  it("UNE CHAÎNE QUI JOUE DÉJÀ À L'INSTANT DU CRÉNEAU N'EST PAS DÉCALÉE UNE SECONDE FOIS", () => {
    // Ce que rend une chaîne branchée sur la sortie « Créneau » : le silence, puis la note à sa place.
    const aSaPlace = [0, 2, 4, 6].map((debut, i): PasseDeCreneau => ({ octets: fichier([note(debut * 960, 1920, 60 + i)]), debut, largeur: 2 }));
    for (const plier of [false, true]) {
      const r = reunir(aSaPlace, { plier });
      expect(instants(r.octets)).toEqual([[60, 0, 2], [61, 2, 4], [62, 4, 6], [63, 6, 8]]);
      expect(r).toMatchObject({ depuisLaPiece: true, plies: 0 });
    }
    expect(instants(reunir(aSaPlace, { depart: "creneau" }).octets).map((x) => x[1])).toEqual([0, 4, 8, 12]);
  });

  it("UNE SEULE PASSE QUI JOUE AVANT SON CRÉNEAU SUFFIT À DIRE QUE TOUTES COMPTENT DEPUIS LEUR CRÉNEAU", () => {
    const avecSilence = { octets: fichier([note(1920, 480, 60)]), debut: 2, largeur: 2 };
    const r = reunir([avecSilence, noire(62, 4)]);
    expect(r.depuisLaPiece).toBe(false);
    expect(instants(r.octets).map((x) => x[1])).toEqual([4, 4]);
  });

  it("UNE ATTAQUE UN PEU EN AVANCE garde son avance, et son instrument part avec elle", () => {
    const passe = { octets: fichier([[programme(0, 40), ...note(1920 - 20, 480, 60)]]), debut: 2, largeur: 2 };
    const r = reunir([noire(50, 0, { programme: 10 }), passe]);
    expect(r.depuisLaPiece).toBe(true);
    const [, seconde] = lire(r.octets);
    expect(seconde[1]).toBeCloseTo(2 - 20 / 960, 2);
    expect(seconde[4]).toBe(40);
  });

  it("LES PASSES SE POSENT DANS L'ORDRE DU TEMPS, que les créneaux y soient ou non", () => {
    const r = reunir([noire(60, 4, { programme: 5 }), noire(62, 0, { programme: 6 }), noire(64, 2, { programme: 7 })], { plier: true });
    expect(lire(r.octets).map((x) => [x[0], x[1], x[4]])).toEqual([[62, 0, 6], [64, 2, 7], [60, 4, 5]]);
    // La première passe, sans instrument, joue APRÈS la seconde : c'est ce que celle-ci a réglé qu'il faut remettre.
    const nue = { octets: fichier([note(0, 480, 70)]), debut: 4, largeur: 2 };
    expect(lire(reunir([nue, noire(62, 0, { programme: 40 })]).octets).map((x) => [x[0], x[4]])).toEqual([[62, 40], [70, 0]]);
  });
});

describe("ce qu'une passe règle", () => {
  it("N'ATTEINT PAS LA SUIVANTE : l'instrument et le volume reviennent à leur départ, la pédale est relâchée", () => {
    const reglee = { octets: fichier([[programme(0, 40), cc(0, 7, 10), cc(0, 64, 127), ...note(0, 480, 60)]]), debut: 0, largeur: 2 };
    const nue = { octets: fichier([note(0, 480, 62)]), debut: 2, largeur: 2 };
    const r = reunir([reglee, nue]);
    expect(lire(r.octets).map((x) => x[4])).toEqual([40, 0]);
    const volumes = aPlat(r.octets).filter((e) => e.controllerType === 7).map((e) => [e.tick / 960, e.value]);
    expect(volumes).toEqual([[0, 10], [2, 100]]);
    const pedale = aPlat(r.octets).filter((e) => e.controllerType === 64).map((e) => [e.tick / 960, e.value]);
    expect(pedale[0]).toEqual([0, 127]);
    expect(pedale[1]).toEqual([0.5, 0]);
  });

  it("LE FICHIER N'A QU'UN TEMPO, celui de la première passe, et chaque note garde sa seconde", () => {
    const lente = { octets: fichier([[tempo(0, 60), ...note(0, 480, 60)]]), debut: 0, largeur: 2 };
    const changeante = { octets: fichier([[tempo(0, 120), tempo(480, 30), ...note(0, 480, 62), ...note(480, 480, 64)]]), debut: 2, largeur: 3 };
    const r = reunir([lente, changeante]);
    expect(aPlat(r.octets).filter((e) => e.type === "setTempo").map((e) => [e.tick, e.microsecondsPerBeat])).toEqual([[0, 1e6]]);
    expect(instants(r.octets)).toEqual([[60, 0, 1], [62, 2, 2.5], [64, 2.5, 4.5]]);
  });

  it("LE TEMPO RETENU EST CELUI QUI A COURS À L'ORIGINE de la première passe, quand elle compte depuis la pièce", () => {
    // Un changement de tempo pendant le silence qui précède le créneau : c'est le second qui joue.
    const passe = { octets: fichier([[tempo(0, 120), tempo(960, 60), ...note(1440, 480, 60)]]), debut: 2, largeur: 2 };
    const r = reunir([passe]);
    expect(r.depuisLaPiece).toBe(true);
    expect(aPlat(r.octets).filter((e) => e.type === "setTempo").map((e) => e.microsecondsPerBeat)).toEqual([1e6]);
    expect(instants(r.octets)).toEqual([[60, 2, 3]]);
  });
});

describe("pistes et canaux", () => {
  it("« UNE PISTE PAR CRÉNEAU » donne à chacun sa piste, son nom et son canal, la batterie au 10", () => {
    const passes = [noire(60, 0, { programme: 1 }), noire(36, 0, { canal: 9 }), noire(64, 1, { programme: 2 })];
    const r = reunir(passes, { nomDePiste: (i) => `Créneau ${i + 1}` });
    expect(lire(r.octets).map((x) => [x[0], x[3]])).toEqual([[60, 0], [36, 9], [64, 1]]);
    expect(parseMidi(r.octets).tracks.map((p) => p.filter((e) => e.type === "trackName").map((e) => (e as unknown as Absolu).text)))
      .toEqual([["Créneau 1"], ["Créneau 2"], ["Créneau 3"]]);
    expect(r.partages).toBe(false);
  });

  it("DEUX CRÉNEAUX QUI SE RECOUVRENT SUR UN MÊME CANAL LE DISENT ; à la suite, ou sur la batterie, non", () => {
    const longue = (hauteur: number, debut: number, canal = 0): PasseDeCreneau => ({ octets: fichier([note(0, 2880, hauteur, canal)]), debut, largeur: 2 });
    expect(reunir([longue(60, 0), longue(62, 2)]).partages).toBe(true);
    expect(reunir([longue(60, 0), longue(62, 3)]).partages).toBe(false);
    expect(reunir([longue(60, 0), longue(62, 2)], { plier: true }).partages).toBe(false);
    expect(reunir([longue(36, 0, 9), longue(38, 2, 9)]).partages).toBe(false);
    expect(reunir([longue(60, 0), longue(62, 2)], { nomDePiste: String }).partages).toBe(false);
  });

  it("UNE PISTE PARTAGÉE, QUE CHAQUE PASSE NOMME PAREIL, ne se nomme qu'une fois", () => {
    const passe = (debut: number): PasseDeCreneau => ({ octets: fichier([[nom("Piano"), ...note(0, 480, 60)]]), debut, largeur: 2 });
    expect(aPlat(reunir([passe(0), passe(2), passe(4)]).octets).filter((e) => e.type === "trackName")).toHaveLength(1);
  });

  it("SEIZE CRÉNEAUX MÉLODIQUES : quinze canaux, puis le premier ressert, et le message le saura s'ils se recouvrent", () => {
    const tous = Array.from({ length: 16 }, (_, i) => noire(60 + i, 0));
    const r = reunir(tous, { nomDePiste: String });
    expect(new Set(lire(r.octets).map((x) => x[3]))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]));
    expect(r.partages).toBe(true);
  });
});

describe("les passes sans musique", () => {
  it("UNE PASSE VIDE LAISSE SON CRÉNEAU VIDE, toutes vides ne rendent rien, une illisible est nommée", () => {
    const vide = { octets: fichier([[tempo(0, 33)]], { fin: 4800 }), debut: 0, largeur: 2 };
    const r = reunir([vide, noire(60, 2)]);
    expect(instants(r.octets)).toEqual([[60, 2, 2.5]]);
    expect(r.vides).toEqual([0]);
    expect(reunirCreneauxMidi([vide], DEFAUT)).toBeNull();
    let refus: unknown;
    try { reunir([noire(60, 0), { octets: new Uint8Array(4), debut: 1, largeur: 1 }]); } catch (e) { refus = e; }
    expect(refus).toBeInstanceOf(RefusDeTour);
    expect(refus).toMatchObject({ rang: 1 });
  });
});
