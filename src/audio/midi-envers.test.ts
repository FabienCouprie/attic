// audio/midi-envers.test.ts — Un fichier MIDI retourné : ses notes, ses réglages, et le retour.
//
// CE QUE CE FICHIER GARDE, sur des octets relus par un lecteur écrit ici, et non par le module :
// - une note [s, e[ devient [T − e, T − s[, avec son canal, sa piste, sa hauteur et sa vélocité ;
// - une frappe du canal 10 se retourne par son attaque ;
// - les tempos, mesures, contrôleurs et bends valent sur le même passage, un programme sur la même note ;
// - chaque note garde son instrument, banque comprise, tel que `analyserMidi` et un synthétiseur le lisent ;
// - l'axe tombe sur une barre, silences compris ;
// - retourner deux fois rend le fichier de départ, sur un morceau construit et sur les huit témoins de
//   SoundHelix, écrits par un autre programme qu'Attic.
// L'épreuve du retour a aussi été passée hors du dépôt sur 790 fichiers réels, neuf sur dix du Lakh MIDI Dataset.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { analyserMidi } from "./midi";
import { retournerMidi } from "./midi-envers";

type Evt = { tick: number; type: string; [k: string]: unknown };
type Note = { piste: number; canal: number; note: number; velocite: number; debut: number; fin: number };

const NOIRE = 480, MESURE = 4 * NOIRE;

const on = (tick: number, channel: number, noteNumber: number, duree: number, velocity = 90): Evt[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity }, { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const cc = (tick: number, channel: number, controllerType: number, value: number): Evt => ({ tick, type: "controller", channel, controllerType, value });
const prog = (tick: number, channel: number, programNumber: number): Evt => ({ tick, type: "programChange", channel, programNumber });
const bend = (tick: number, channel: number, value: number): Evt => ({ tick, type: "pitchBend", channel, value });
const tempo = (tick: number, microsecondsPerBeat: number): Evt => ({ tick, meta: true, type: "setTempo", microsecondsPerBeat });
const mesure = (tick: number, numerator: number, denominator: number): Evt => ({ tick, meta: true, type: "timeSignature", numerator, denominator, metronome: 24, thirtyseconds: 8 });
const texte = (tick: number, type: string, text: string): Evt => ({ tick, meta: true, type, text });

const rang = (e: Evt): number => (e.type === "noteOn" ? 2 : e.type === "noteOff" ? 1 : 0);

/** Un fichier MIDI : une liste d'événements par piste, et la fin de chacune. */
function ecrire(pistes: Evt[][], fin = 0): Uint8Array {
  const tracks = pistes.map((evts) => {
    let avant = 0;
    const ranges = [...evts].sort((a, b) => a.tick - b.tick || rang(a) - rang(b));
    const piste: unknown[] = ranges.map(({ tick, ...e }) => { const deltaTime = tick - avant; avant = tick; return { deltaTime, ...e }; });
    piste.push({ deltaTime: Math.max(0, fin - avant), meta: true, type: "endOfTrack" });
    return piste;
  });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: pistes.length, ticksPerBeat: NOIRE }, tracks } as never));
}

/** Ce qu'un lecteur conforme trouve dans le fichier. `ambigues` compte les notes rejouées sans avoir été relâchées. */
function lire(octets: Uint8Array) {
  const { header, tracks } = parseMidi(octets);
  const notes: Note[] = [], autres: (Evt & { piste: number })[] = [];
  let fin = 0, ambigues = 0;
  tracks.forEach((t, piste) => {
    const ouvertes = new Map<string, Note>();
    let tick = 0;
    for (const brut of t) {
      tick += brut.deltaTime;
      const e = { ...brut, tick } as unknown as Evt;
      const cle = `${e.channel}/${e.noteNumber}`;
      if (e.type === "noteOn" || e.type === "noteOff") {
        const ouverte = ouvertes.get(cle);
        if (ouverte) { ouverte.fin = tick; ouvertes.delete(cle); if (e.type === "noteOn" && Number(e.velocity) > 0) ambigues++; }
        if (e.type === "noteOn" && Number(e.velocity) > 0) {
          const n = { piste, canal: Number(e.channel), note: Number(e.noteNumber), velocite: Number(e.velocity), debut: tick, fin: NaN };
          ouvertes.set(cle, n);
          notes.push(n);
        }
      } else if (e.type !== "endOfTrack") autres.push({ ...e, piste });
    }
    for (const n of ouvertes.values()) n.fin = tick;
    fin = Math.max(fin, tick);
  });
  return { header, notes, autres: autres.sort((a, b) => a.tick - b.tick || a.piste - b.piste), fin, ambigues, pistes: tracks.length };
}
type Lu = ReturnType<typeof lire>;

const cle = (n: Note): string => [n.piste, n.canal, n.note, n.velocite, n.debut, n.fin].join("/");
const triees = (notes: readonly Note[]): string[] => notes.map(cle).sort();
/** Les instants d'un canal, rangés. */
const instants = (f: Lu, canal: number): [number, number][] => f.notes.filter((n) => n.canal === canal).map((n): [number, number] => [n.debut, n.fin]).sort((a, b) => a[0] - b[0]);

/** La dernière valeur posée à `tick` ou avant, ou `depart`. */
function enVigueur(f: Lu, tick: number, choix: (e: Evt) => unknown, depart: unknown): unknown {
  let v = depart;
  for (const e of f.autres) if (e.tick <= tick && choix(e) !== undefined) v = choix(e);
  return v;
}
const duCC = (canal: number, n: number) => (e: Evt) => (e.type === "controller" && e.channel === canal && e.controllerType === n ? e.value : undefined);
const duProgramme = (canal: number) => (e: Evt) => (e.type === "programChange" && e.channel === canal ? e.programNumber : undefined);
const duBend = (canal: number) => (e: Evt) => (e.type === "pitchBend" && e.channel === canal ? e.value : undefined);
const duTempo = (e: Evt) => (e.type === "setTempo" ? e.microsecondsPerBeat : undefined);
const deLaMesure = (e: Evt) => (e.type === "timeSignature" ? `${e.numerator}/${e.denominator}` : undefined);

const retourner = (octets: Uint8Array): Uint8Array => retournerMidi(octets)!.octets;
const envers = (pistes: Evt[][], fin?: number): Lu => lire(retourner(ecrire(pistes, fin)));

/**
 * Un morceau à deux instruments et une batterie : trois pistes nommées, un tempo et une mesure qui
 * changent, deux programmes sur le même canal, un volume qui descend, un bend, une pédale.
 * Cinq mesures de 4/4 (9 600 tics) puis deux de 3/4 (2 880 tics) : la dernière barre est au tic 12 480.
 */
const MORCEAU: Evt[][] = [
  [texte(0, "trackName", "Chef"), tempo(0, 500_000), mesure(0, 4, 4), tempo(2 * MESURE, 750_000), mesure(5 * MESURE, 3, 4), tempo(5 * MESURE + 480, 400_000),
    { tick: 0, meta: true, type: "keySignature", key: 2, scale: 0 }, { tick: 3 * MESURE, meta: true, type: "keySignature", key: -3, scale: 1 }],
  [texte(0, "trackName", "Melodie"), prog(0, 0, 40), cc(0, 0, 7, 110), cc(0, 0, 10, 20), ...on(0, 0, 60, 480, 100), ...on(480, 0, 64, 1200, 70),
    cc(1000, 0, 7, 60), bend(1000, 0, 2048), bend(1680, 0, 0), prog(MESURE, 0, 73), ...on(MESURE, 0, 67, 240, 55), ...on(5 * MESURE, 0, 72, 2400, 99)],
  [texte(0, "trackName", "Basse et batterie"), prog(0, 1, 33), cc(0, 1, 91, 40), ...on(240, 1, 36, 700, 80), cc(480, 1, 64, 127), cc(960, 1, 64, 0), ...on(960, 1, 43, 3000, 81),
    prog(0, 9, 0), ...on(0, 9, 36, 30, 120), ...on(0, 9, 49, 900, 110), ...on(480, 9, 38, 60, 100), ...on(960, 9, 36, 30, 119), ...on(5 * MESURE, 9, 36, 30, 118)],
];
const T = 12_480;

describe("retourner un fichier MIDI : les notes", () => {
  const avant = lire(ecrire(MORCEAU)), apres = envers(MORCEAU);

  it("une note tenue [s, e[ occupe [T − e, T − s[, et garde sa piste, son canal, sa hauteur et sa vélocité", () => {
    const tenues = (f: Lu) => f.notes.filter((n) => n.canal !== 9);
    expect(tenues(avant)).toHaveLength(6);
    expect(triees(tenues(apres))).toEqual(triees(tenues(avant).map((n) => ({ ...n, debut: T - n.fin, fin: T - n.debut }))));
  });

  it("une frappe du canal 10 tombe en T − s : deux frappes parties ensemble le restent, et chacune garde sa durée", () => {
    const frappes = (f: Lu) => f.notes.filter((n) => n.canal === 9);
    expect(frappes(avant)).toHaveLength(5);
    expect(triees(frappes(apres))).toEqual(triees(frappes(avant).map((n) => ({ ...n, debut: T - n.debut, fin: T - n.debut + n.fin - n.debut }))));
    expect(frappes(apres).filter((n) => n.debut === T).map((n) => n.note).sort()).toEqual([36, 49]);
  });

  it("les pistes, leurs noms et l'en-tête du fichier restent", () => {
    expect(apres.pistes).toBe(3);
    expect(apres.autres.filter((e) => e.type === "trackName").map((e) => [e.piste, e.tick, e.text])).toEqual([[0, 0, "Chef"], [1, 0, "Melodie"], [2, 0, "Basse et batterie"]]);
    expect([apres.header.format, apres.header.ticksPerBeat]).toEqual([avant.header.format, avant.header.ticksPerBeat]);
  });

  it("une hauteur rejouée avant d'être relâchée est lue comme un synthétiseur la joue, et les deux attaques restent", () => {
    // Le second note-on referme la première note à 480 ; le premier note-off éteint la seconde à 720.
    const f = envers([[...on(0, 0, 60, 720), ...on(480, 0, 60, 720)]]);
    expect(instants(f, 0)).toEqual([[MESURE - 720, MESURE - 480], [MESURE - 480, MESURE]]);
  });

  it("une note sans durée en reçoit une d'un tic, et une note jamais fermée s'arrête à la fin de sa piste", () => {
    expect(instants(envers([[...on(480, 0, 60, 0)]]), 0)).toEqual([[MESURE - 481, MESURE - 480]]);
    expect(instants(envers([[on(480, 0, 60, 0)[0]]], 1440), 0)).toEqual([[MESURE - 1440, MESURE - 480]]);
  });

  it("deux attaques d'une hauteur au même tic n'en font qu'une, la dernière", () => {
    const f = envers([[on(480, 0, 60, 0, 50)[0], ...on(480, 0, 60, 480, 80)]]);
    expect(f.notes.map((n) => [n.debut, n.fin, n.velocite])).toEqual([[MESURE - 960, MESURE - 480, 80]]);
  });

  it("deux frappes du même instrument ne se recouvrent pas, même quand la seconde durait plus que leur écart", () => {
    const f = envers([[...on(0, 9, 42, 100), ...on(120, 9, 42, 400)]]);
    expect([instants(f, 9), f.ambigues]).toEqual([[[MESURE - 120, MESURE], [MESURE, MESURE + 100]], 0]);
  });

  it("un fichier sans note rend null, et un fichier qui n'est pas un MIDI lève", () => {
    expect(retournerMidi(ecrire([[tempo(0, 500_000)]]))).toBeNull();
    expect(() => retournerMidi(new Uint8Array([1, 2, 3, 4]))).toThrow();
  });
});

describe("retourner un fichier MIDI : ce qui vaut à partir d'un instant", () => {
  const avant = lire(ecrire(MORCEAU)), apres = envers(MORCEAU);

  it("chaque tempo et chaque mesure valent sur le même passage", () => {
    for (let t = 0; t < T; t += 60) {
      expect(enVigueur(apres, T - t - 60, duTempo, 500_000), `tempo du passage ${t}`).toBe(enVigueur(avant, t, duTempo, 500_000));
      expect(enVigueur(apres, T - t - 60, deLaMesure, "4/4"), `mesure du passage ${t}`).toBe(enVigueur(avant, t, deLaMesure, "4/4"));
    }
    expect(apres.autres.filter((e) => e.type === "setTempo").map((e) => [e.tick, e.microsecondsPerBeat]))
      .toEqual([[0, 400_000], [T - 5 * MESURE - 480, 750_000], [T - 2 * MESURE, 500_000]]);
    expect(apres.autres.filter((e) => e.type === "keySignature").map((e) => [e.tick, e.key, e.scale])).toEqual([[0, -3, 1], [T - 3 * MESURE, 2, 0]]);
  });

  it("un tempo absent du début du fichier y vaut 120 à la noire, et le retourné l'écrit", () => {
    const f = envers([[tempo(MESURE, 300_000), ...on(0, 0, 60, 480), ...on(MESURE, 0, 62, 480)]]);
    expect(f.autres.filter((e) => e.type === "setTempo").map((e) => [e.tick, e.microsecondsPerBeat])).toEqual([[0, 300_000], [MESURE, 500_000]]);
  });

  it("chaque note garde le programme et la banque de son attaque, même si le canal en change sous elle", () => {
    const f = envers([[prog(0, 0, 40), ...on(0, 0, 60, 900), cc(480, 0, 0, 8), prog(480, 0, 73), ...on(960, 0, 62, 480), ...on(1440, 0, 64, 480)]]);
    const instrument = (debut: number) => [enVigueur(f, debut, duCC(0, 0), 0), enVigueur(f, debut, duProgramme(0), 0)];
    expect(instants(f, 0).map(([debut]) => [debut, ...instrument(debut)])).toEqual([[0, 8, 73], [480, 8, 73], [MESURE - 900, 0, 40]]);
    expect(f.autres.filter((e) => e.type === "programChange").map((e) => e.programNumber)).toEqual([73, 40]);
  });

  it("le volume, le panoramique et le bend valent aux mêmes endroits d'une note qui en change", () => {
    // Le mi va de 480 à 1 680 ; le volume descend et le bend monte à 1 000.
    for (const [t, volume, valeur] of [[480, 110, 0], [999, 110, 0], [1000, 60, 2048], [1679, 60, 2048]]) {
      expect([enVigueur(apres, T - t - 1, duCC(0, 7), 100), enVigueur(apres, T - t - 1, duBend(0), 0)], `instant ${t}`).toEqual([volume, valeur]);
    }
    expect(enVigueur(apres, 0, duCC(0, 7), 100)).toBe(60);
    expect(enVigueur(apres, 0, duCC(0, 10), 64)).toBe(20);
    expect(enVigueur(apres, T, duCC(1, 91), 0)).toBe(40);
  });

  it("un réglage posé avant la première note n'est pas défait à la fin : sa valeur d'avant n'a jamais sonné", () => {
    const f = envers([[cc(0, 0, 7, 110), cc(240, 0, 7, 90), prog(240, 0, 40), ...on(480, 0, 60, 480)]]);
    expect(f.autres.filter((e) => e.type === "controller" || e.type === "programChange").map((e) => [e.tick, e.value ?? e.programNumber])).toEqual([[0, 40], [0, 90]]);
  });

  it("la pédale est enfoncée sur le même passage, et jamais laissée enfoncée à la fin", () => {
    const pedale = (f: Lu) => f.autres.filter((e) => duCC(1, 64)(e) !== undefined).map((e) => [e.tick, e.value]);
    expect(pedale(apres)).toEqual([[0, 0], [T - 960, 127], [T - 480, 0]]);
    expect(pedale(envers([[cc(0, 1, 64, 127), ...on(0, 1, 60, 480)]]))).toEqual([[0, 127], [MESURE, 0]]);
  });

  it("l'étendue du bend, écrite par un paramètre RPN, est rétablie avec sa sélection puis refermée", () => {
    const etendue = (tick: number, demiTons: number) => [cc(tick, 0, 101, 0), cc(tick, 0, 100, 0), cc(tick, 0, 6, demiTons)];
    const f = envers([[...etendue(0, 12), ...on(0, 0, 60, 480), ...etendue(480, 7), ...on(480, 0, 62, 480)]]);
    const suite = f.autres.filter((e) => e.type === "controller").map((e) => [e.tick, e.controllerType, e.value]);
    const ecrite = (tick: number, v: number) => [[tick, 101, 0], [tick, 100, 0], [tick, 6, v]];
    const refermee = (tick: number) => [[tick, 101, 127], [tick, 100, 127]];
    expect(suite.slice(0, 3)).toEqual(ecrite(0, 7));
    expect(suite.filter(([t]) => t === MESURE - 480)).toEqual([...ecrite(MESURE - 480, 12), ...refermee(MESURE - 480)]);
  });

  it("la pression d'une touche repart de zéro, et un contrôleur dont le départ est inconnu n'en reçoit pas d'inventé", () => {
    const pression = (tick: number, amount: number): Evt => ({ tick, type: "noteAftertouch", channel: 0, noteNumber: 60, amount });
    const f = envers([[...on(0, 0, 60, 960), pression(240, 70), pression(480, 0), cc(240, 0, 74, 30)]]);
    expect(f.autres.filter((e) => e.type === "noteAftertouch").map((e) => [e.tick, e.amount])).toEqual([[0, 0], [MESURE - 480, 70], [MESURE - 240, 0]]);
    expect(f.autres.filter((e) => e.type === "controller").map((e) => [e.tick, e.value])).toEqual([[0, 30]]);
  });

  it("chaque frappe reçoit les réglages de son attaque", () => {
    const f = envers([[cc(0, 9, 7, 100), ...on(0, 9, 36, 30), cc(480, 9, 7, 40), ...on(480, 9, 38, 30), ...on(960, 9, 36, 30)]]);
    expect(instants(f, 9).map(([debut]) => [debut, enVigueur(f, debut, duCC(9, 7), 100)])).toEqual([[MESURE - 960, 40], [MESURE - 480, 40], [MESURE, 100]]);
  });

  it("les paroles suivent leur note, les repères leur passage, les messages exclusifs de tête restent et les autres partent", () => {
    const exclusif = (tick: number, octet: number): Evt => ({ tick, type: "sysEx", data: [126, 127, 9, octet, 247] });
    const r = retournerMidi(ecrire([[exclusif(0, 1), exclusif(700, 2), texte(0, "marker", "A"), texte(MESURE, "marker", "B"), texte(0, "lyrics", "la"), texte(480, "lyrics", "lo"),
      ...on(0, 0, 60, 480), ...on(480, 0, 62, 240), ...on(MESURE, 0, 64, 480)]]))!;
    const f = lire(r.octets);
    const de = (type: string) => f.autres.filter((e) => e.type === type).map((e) => [e.tick, e.text ?? (e.data as number[])[3]]);
    expect([de("lyrics"), de("marker"), de("sysEx"), r.exclusifs]).toEqual([[[2 * MESURE - 720, "lo"], [2 * MESURE - 480, "la"]], [[0, "B"], [MESURE, "A"]], [[0, 1]], 1]);
  });
});

describe("retourner un fichier MIDI : l'axe", () => {
  const premiere = (pistes: Evt[][], fin?: number) => instants(envers(pistes, fin), 0)[0][0];

  it("l'axe ferme la mesure où la musique finit", () => {
    expect(premiere([[...on(0, 0, 60, MESURE)]])).toBe(0);
    expect(premiere([[...on(0, 0, 60, 480)]])).toBe(MESURE - 480);
    expect(premiere([[mesure(0, 3, 4), ...on(0, 0, 60, 480)]])).toBe(3 * NOIRE - 480);
  });

  it("un silence de fin passe en tête, par mesures entières, et un silence de tête passe à la fin", () => {
    expect(premiere([[...on(0, 0, 60, MESURE)]], 3 * MESURE + 100)).toBe(2 * MESURE);
    const f = envers([[...on(2 * MESURE, 0, 60, MESURE)]]);
    expect([instants(f, 0), f.fin]).toEqual([[[0, MESURE]], 3 * MESURE]);
  });

  it("une signature écrite à trois tics d'une barre est sur cette barre", () => {
    expect(premiere([[mesure(3, 4, 4), ...on(0, 0, 60, MESURE)]])).toBe(0);
  });

  it("la queue d'une frappe n'ajoute pas de mesure, même plus longue qu'une mesure", () => {
    const long = ecrire([[...on(480, 9, 49, 4 * MESURE), ...on(960, 0, 60, 480)]], MESURE);
    const un = lire(retourner(long)), deux = lire(retourner(retourner(long)));
    expect(instants(un, 9)[0][0]).toBe(4 * MESURE - 480);
    expect(deux.notes.map((n) => n.debut)).toEqual(lire(long).notes.map((n) => n.debut));
  });
});

/**
 * L'instrument de chaque touche d'un canal, « banque.programme », tel que la lecture de l'application le donne.
 * Comparer les réglages écrits ne suffisait pas : une banque réémise sans programme y était, et n'agissait pas.
 */
function instruments(octets: Uint8Array, canal = 0): Record<number, string> {
  const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
  return Object.fromEntries(notes.filter((n) => n.canal === canal).map((n) => {
    const { banque, programme } = n.instrument ?? canauxInstrument.get(canal)!;
    return [n.note, `${banque}.${programme}`];
  }));
}

/** La même chose chez un synthétiseur conforme : tic, puis piste ; un programme prend la banque reçue avant lui. */
function instrumentsStricts(octets: Uint8Array, canal = 0): Record<number, string> {
  const f = lire(octets);
  return Object.fromEntries(f.notes.filter((n) => n.canal === canal).map((n) => {
    let banque = 0, joue = "0.0";
    for (const e of f.autres) {
      if (e.channel !== canal || e.tick > n.debut || (e.tick === n.debut && e.piste > n.piste)) continue;
      if (e.type === "controller" && e.controllerType === 0) banque = Number(e.value);
      if (e.type === "programChange") joue = `${banque}.${e.programNumber}`;
    }
    return [n.note, joue];
  }));
}

describe("retourner un fichier MIDI : l'instrument de chaque note", () => {
  const programmes = (f: Lu, canal = 0) => f.autres.filter((e) => e.channel === canal && e.type === "programChange").map((e) => [e.tick, e.programNumber]);

  it("deux passages au même programme et à deux banques gardent chacun la leur", () => {
    const depart = ecrire([[cc(0, 0, 0, 8), prog(0, 0, 5), ...on(0, 0, 60, 480), cc(480, 0, 0, 0), prog(480, 0, 5), ...on(480, 0, 62, 480)]]);
    const attendu = { 60: "8.5", 62: "0.5" };
    expect([instruments(depart), instrumentsStricts(depart)]).toEqual([attendu, attendu]);
    const r = retourner(depart);
    expect([instruments(r), instrumentsStricts(r)]).toEqual([attendu, attendu]);
    // Le programme n'a pas changé, et il est pourtant écrit deux fois : une banque seule n'agit pas.
    expect(programmes(lire(r))).toEqual([[0, 5], [MESURE - 480, 5]]);
  });

  it("l'octet faible de la banque, CC 32, se garde comme l'octet fort", () => {
    const depart = ecrire([[cc(0, 0, 32, 64), prog(0, 0, 5), ...on(0, 0, 60, 480), cc(480, 0, 32, 0), prog(480, 0, 5), ...on(480, 0, 62, 480)]]);
    const r = retourner(depart);
    expect([instruments(depart), instruments(r)]).toEqual([{ 60: "64.5", 62: "0.5" }, { 60: "64.5", 62: "0.5" }]);
    expect(lire(r).autres.filter((e) => e.type === "controller").map((e) => [e.tick, e.controllerType, e.value])).toEqual([[0, 32, 0], [MESURE - 480, 32, 64]]);
  });

  it("les notes d'avant le premier programme jouent ce premier programme, et non le piano", () => {
    const depart = ecrire([[...on(0, 0, 60, 480), prog(480, 0, 40), ...on(480, 0, 62, 480), prog(960, 0, 73), ...on(960, 0, 64, 480)]]);
    const attendu = { 60: "0.40", 62: "0.40", 64: "0.73" };
    expect([instruments(depart), instruments(retourner(depart))]).toEqual([attendu, attendu]);
    expect(programmes(lire(retourner(depart)))).toEqual([[0, 73], [MESURE - 960, 40]]);
  });

  it("une banque écrite après le dernier programme s'applique à lui, qu'il soit seul ou non", () => {
    const seul = ecrire([[prog(0, 0, 29), ...on(0, 0, 60, 480), cc(480, 0, 0, 100), ...on(480, 0, 62, 480), cc(960, 0, 0, 8), ...on(960, 0, 64, 480)]]);
    const suivi = ecrire([[prog(0, 0, 10), ...on(0, 0, 60, 480), prog(480, 0, 29), ...on(480, 0, 62, 480), cc(960, 0, 0, 8), ...on(960, 0, 64, 480)]]);
    expect([instruments(seul), instruments(retourner(seul))]).toEqual([{ 60: "8.29", 62: "8.29", 64: "8.29" }, { 60: "8.29", 62: "8.29", 64: "8.29" }]);
    expect([instruments(suivi), instruments(retourner(suivi))]).toEqual([{ 60: "0.10", 62: "8.29", 64: "8.29" }, { 60: "0.10", 62: "8.29", 64: "8.29" }]);
  });

  it("à un seul programme, la banque est la dernière que la lecture rencontre, piste après piste", () => {
    const depart = ecrire([[prog(0, 0, 5), ...on(0, 0, 60, 480), cc(960, 0, 0, 8)], [cc(480, 0, 0, 16), ...on(480, 0, 62, 480)]]);
    expect([instruments(depart), instruments(retourner(depart))]).toEqual([{ 60: "16.5", 62: "16.5" }, { 60: "16.5", 62: "16.5" }]);
  });

  it("une banque qui attend encore son programme ne change pas les notes jouées entre les deux", () => {
    const depart = ecrire([[prog(0, 0, 5), ...on(0, 0, 60, 480), cc(480, 0, 0, 8), ...on(480, 0, 62, 480), prog(960, 0, 5), ...on(960, 0, 64, 480)]]);
    const attendu = { 60: "0.5", 62: "0.5", 64: "8.5" }, r = retourner(depart);
    expect([instruments(depart), instruments(r), instrumentsStricts(r)]).toEqual([attendu, attendu, attendu]);
  });

  it("des notes qui finissaient ensemble avec deux instruments jouent le plus demandé, et les suivantes le leur", () => {
    // 60 à l'instrument 10, sur la seconde piste ; 72 et 74 à l'instrument 40 ; les trois finissent à 960.
    const depart = ecrire([
      [prog(0, 0, 10), ...on(0, 0, 50, 240), prog(480, 0, 40), ...on(480, 0, 72, 480), ...on(480, 0, 74, 480)],
      [...on(240, 0, 60, 720), ...on(MESURE, 0, 80, 480)],
    ]);
    expect(instruments(depart)).toEqual({ 50: "0.10", 60: "0.10", 72: "0.40", 74: "0.40", 80: "0.40" });
    const r = retourner(depart), attendu = { 50: "0.10", 60: "0.40", 72: "0.40", 74: "0.40", 80: "0.40" };
    expect([instruments(r), instrumentsStricts(r)]).toEqual([attendu, attendu]);
    expect(programmes(lire(r))).toEqual([[0, 40], [2 * MESURE - 240, 10]]);
  });

  it("l'instrument s'écrit sur la première piste qui joue à son tic : un lecteur piste après piste le reçoit à temps", () => {
    const depart = ecrire([[...on(0, 0, 60, 480)], [prog(0, 0, 10), ...on(0, 0, 61, 480), prog(480, 0, 40), ...on(480, 0, 62, 480)]]);
    const attendu = { 60: "0.10", 61: "0.10", 62: "0.40" }, r = retourner(depart);
    expect([instruments(depart), instruments(r), instrumentsStricts(r)]).toEqual([attendu, attendu, attendu]);
  });

  it("le kit de la batterie suit chaque frappe, banque comprise, et les autres réglages aussi", () => {
    const depart = ecrire([[cc(0, 9, 0, 1), prog(0, 9, 0), cc(0, 9, 7, 100), ...on(0, 9, 36, 30), cc(480, 9, 0, 0), prog(480, 9, 0), cc(480, 9, 7, 40), ...on(480, 9, 38, 30)]]);
    const r = retourner(depart);
    expect([instruments(depart, 9), instruments(r, 9)]).toEqual([{ 36: "128.0", 38: "0.0" }, { 36: "128.0", 38: "0.0" }]);
    expect(instants(lire(r), 9).map(([debut]) => enVigueur(lire(r), debut, duCC(9, 7), 100))).toEqual([40, 100]);
    expect(programmes(lire(r), 9)).toEqual([[0, 0], [MESURE, 0]]);
  });

  it("un canal sans programme n'en reçoit pas, et un canal qui n'en change pas ne le reçoit qu'une fois", () => {
    const f = envers([[...on(0, 0, 60, 480), cc(0, 1, 0, 8), ...on(0, 1, 60, 480), prog(0, 2, 5), ...on(0, 2, 60, 480), prog(480, 2, 5), ...on(480, 2, 62, 480)]]);
    expect([programmes(f, 0), programmes(f, 1), programmes(f, 2)]).toEqual([[], [], [[0, 5]]]);
    expect(f.autres.filter((e) => e.type === "controller").map((e) => [e.tick, e.channel, e.controllerType, e.value])).toEqual([[0, 1, 0, 8]]);
  });
});

describe("retourner deux fois rend le morceau de départ", () => {
  /** Les réglages en vigueur à l'attaque de chaque note : ce qu'elle joue. */
  const jeu = (f: Lu) => f.notes.map((n) => [cle(n), enVigueur(f, n.debut, duTempo, 500_000), enVigueur(f, n.debut, deLaMesure, "4/4"), enVigueur(f, n.debut, duProgramme(n.canal), 0),
    ...[7, 10, 11, 64].map((k) => enVigueur(f, n.debut, duCC(n.canal, k), { 7: 100, 10: 64, 11: 127, 64: 0 }[k])), enVigueur(f, n.debut, duBend(n.canal), 0)].join(" ")).sort();

  it("le morceau construit : mêmes notes, mêmes instants, mêmes tempos, mêmes réglages", () => {
    const depart = ecrire(MORCEAU), retour = lire(retourner(retourner(depart)));
    expect(jeu(retour)).toEqual(jeu(lire(depart)));
    expect(retour.autres.filter((e) => e.type === "setTempo")).toEqual(lire(depart).autres.filter((e) => e.type === "setTempo"));
    // Le premier retournement change bien quelque chose : sans cela, l'identité passerait aussi.
    expect(jeu(envers(MORCEAU))).not.toEqual(jeu(lire(depart)));
  });

  /** Chaque note à son départ, avec l'instrument que la lecture de l'application lui donne. */
  const jouees = (octets: Uint8Array): string[] => {
    const { notes, canauxInstrument } = analyserMidi(parseMidi(octets));
    return [...new Set(notes.map((n) => { const i = n.instrument ?? canauxInstrument.get(n.canal)!; return `${n.canal}/${n.note}/${n.debut.toFixed(4)}/${i.banque}.${i.programme}`; }))].sort();
  };

  it("un canal qui change de banque et de programme : chaque note retrouve son instrument", () => {
    const depart = ecrire([[...on(0, 0, 60, 480), cc(480, 0, 0, 8), prog(480, 0, 5), ...on(480, 0, 62, 240), cc(960, 0, 0, 0), prog(960, 0, 5), ...on(960, 0, 64, 240),
      cc(1440, 0, 0, 16), ...on(1440, 0, 65, 240), prog(MESURE, 0, 33), ...on(MESURE, 0, 67, 480), cc(MESURE + 960, 0, 0, 24)]]);
    const attendu = { 60: "8.5", 62: "8.5", 64: "0.5", 65: "0.5", 67: "24.33" };
    expect([instruments(depart), instruments(retourner(depart)), instruments(retourner(retourner(depart)))]).toEqual([attendu, attendu, attendu]);
    expect(jouees(retourner(retourner(depart)))).toEqual(jouees(depart));
  });

  const DOSSIER = new URL("./temoins-soundhelix/", import.meta.url);
  const temoins = readdirSync(DOSSIER).filter((f) => f.endsWith(".mid"));
  it("les témoins sont là, une batterie parmi eux", () => {
    expect(temoins).toHaveLength(8);
    expect(lire(new Uint8Array(readFileSync(new URL("batterie.mid", DOSSIER)))).notes.filter((n) => n.canal === 9).length).toBeGreaterThan(400);
  });
  for (const nom of temoins) {
    it(`${nom} : chaque note revient à sa place, avec son jeu`, () => {
      const depart = new Uint8Array(readFileSync(new URL(nom, DOSSIER)));
      const a = lire(depart), c = lire(retourner(retourner(depart)));
      // Une note sans durée en a reçu une d'un tic, et une frappe s'arrête à la suivante du même tambour.
      const tenues = (f: Lu): Lu => ({ ...f, notes: f.notes.filter((n) => n.canal !== 9).map((n) => ({ ...n, fin: Math.max(n.fin, n.debut + 1) })) });
      expect(jeu(tenues(c))).toEqual(jeu(tenues(a)));
      const frappes = (f: Lu) => f.notes.filter((n) => n.canal === 9).map((n) => `${n.debut}/${n.note}/${n.velocite}`).sort();
      expect(frappes(c)).toEqual(frappes(a));
      expect(jouees(retourner(retourner(depart)))).toEqual(jouees(depart));
    });
  }
});
