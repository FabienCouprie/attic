// audio/midi-programmes.test.ts — Un canal qui change d'instrument en route change-t-il de son ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-19 : une « Jointure MIDI » d'un piano et d'un violon
// sonnait tout entière au violon. La lecture ne gardait qu'un programme par canal, le dernier lu.
//
// COMMENT IL ENTEND QUEL PRESET A JOUÉ. Le SoundFont est factice et chaque preset y joue un échantillon
// CONSTANT, d'une valeur qui n'appartient qu'à lui, comme dans `midi-canal-percussion.test.ts` : le
// niveau d'une note dit donc son preset.
import "node-web-audio-api/polyfill.js";
import { beforeEach, describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";

import { analyserMidi } from "./midi";
import { notesVersFichierMidi } from "./midi-ecriture";
import { joindreMidi, rendreMidiDepuisBytes } from "./midi-montage";
import { rendreSequence } from "./midi-sequence";
import { ouvrirRecueilDesRangs } from "./sf2-repli";
import type { StructureSF2 } from "./soundfont";
import { GAIN_GENERAL_SF2 } from "./midi-soundfont";

const VOLUME = 80;
const VELOCITE = 100;
/** Ticks par noire ; à 120 à la noire, une noire dure une demi-seconde. */
const NOIRE = 480;

const PIANO = { nom: "Piano", programme: 0, banque: 0, valeur: 1000 };
const VIOLON = { nom: "Violon", programme: 40, banque: 0, valeur: -8000 };
const SAXO = { nom: "Saxophone", programme: 65, banque: 0, valeur: 16000 };
const SAXO_8 = { nom: "Saxophone, banque 8", programme: 65, banque: 8, valeur: -12000 };
const STANDARD = { nom: "Standard", programme: 0, banque: 128, valeur: 5000 };
const JAZZ = { nom: "Jazz", programme: 32, banque: 128, valeur: -24000 };
const HORS_GM = { nom: "Kit en banque 129", programme: 0, banque: 129, valeur: 20000 };

type PresetFactice = typeof PIANO;
const TOUS = [PIANO, VIOLON, SAXO, SAXO_8, STANDARD, JAZZ];

/** Un SoundFont dont chaque preset joue un échantillon constant d'un dixième de seconde. */
function sf2Factice(presets: PresetFactice[]): StructureSF2 {
  const longueur = 4410;
  const smpl = new Int16Array(longueur * presets.length);
  presets.forEach((p, i) => smpl.fill(p.valeur, i * longueur, (i + 1) * longueur));
  return {
    programme: 0, nom: "factice", smpl, bufferOriginal: new ArrayBuffer(0),
    echantillons: presets.map((p, i) => ({
      nom: p.nom, debut: i * longueur, fin: (i + 1) * longueur, debutBoucle: 0, finBoucle: 0,
      taux: 44100, noteOriginale: 36, correction: 0, type: 1,
    })),
    instruments: presets.map((p, i) => ({
      nom: p.nom,
      zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: i, boucleActive: false, rootKey: 36 }],
    })),
    presets: presets.map((p, i) => ({
      nom: p.nom, programme: p.programme, banque: p.banque,
      zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, instrumentIdx: i }],
    })),
  };
}

function poserSF2(presets: PresetFactice[]): void {
  (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = sf2Factice(presets);
}

/** Ce qu'un preset fait entendre à gauche, pour une note seule : voir `midi-canal-percussion.test.ts`. */
function niveauDe(p: PresetFactice, velocite = VELOCITE): number {
  return (p.valeur / 32768) * (velocite / 127) ** 2 * (100 / 127) ** 2 * (VOLUME / 100) * GAIN_GENERAL_SF2 * Math.sqrt(0.5);
}

/** La valeur de la voie gauche à l'instant donné. */
const valeurA = (b: AudioBuffer, instant: number) => b.getChannelData(0)[Math.round(instant * b.sampleRate)];

/** Les presets entendus à chaque noire, dans l'ordre ; « ? » si ce n'est aucun d'eux. */
function presetsAuxNoires(b: AudioBuffer, nombre: number, presets = TOUS): string[] {
  return Array.from({ length: nombre }, (_, i) => {
    const v = valeurA(b, i * 0.5 + 0.05);
    return presets.find((p) => Math.abs(v - niveauDe(p)) < 1e-4)?.nom ?? "?";
  });
}

type Evenement = { tick: number } & Record<string, unknown>;

const programme = (temps: number, programNumber: number, channel = 0): Evenement =>
  ({ tick: temps * NOIRE, type: "programChange", channel, programNumber });
const controle = (temps: number, controllerType: number, value: number, channel = 0): Evenement =>
  ({ tick: temps * NOIRE, type: "controller", channel, controllerType, value });
/** Une note d'une demi-noire, sur la touche que l'échantillon joue à sa hauteur. */
const note = (temps: number, { channel = 0, duree = 0.5, velocity = VELOCITE } = {}): Evenement[] => [
  { tick: temps * NOIRE, type: "noteOn", channel, noteNumber: 36, velocity },
  { tick: (temps + duree) * NOIRE, type: "noteOff", channel, noteNumber: 36, velocity: 0 },
];

/** Un fichier dont chaque piste garde, à tick égal, l'ordre dans lequel on l'a écrite. */
function fichier(...pistes: Evenement[][]): Uint8Array {
  const tracks = pistes.map((piste) => {
    let avant = 0;
    const evenements: unknown[] = piste.map((e, i) => ({ e, i })).sort((a, b) => a.e.tick - b.e.tick || a.i - b.i).map(({ e }) => {
      const { tick, ...reste } = e;
      const deltaTime = tick - avant;
      avant = tick;
      return { deltaTime, ...reste };
    });
    return [...evenements, { deltaTime: 0, type: "endOfTrack", meta: true }];
  });
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: NOIRE }, tracks } as never));
}

const lire = (bytes: Uint8Array) => analyserMidi(parseMidi(bytes));

/** Le programme et la banque que chaque note joue, dans l'ordre du temps, comme le rendu les résout. */
function joues(bytes: Uint8Array): string[] {
  const { notes, canauxInstrument } = lire(bytes);
  return [...notes].sort((a, b) => a.debut - b.debut).map((n) => {
    const i = n.instrument ?? canauxInstrument.get(n.canal) ?? { programme: 0, banque: 0 };
    return `${i.banque}.${i.programme}`;
  });
}

const rendre = (bytes: Uint8Array, instrument?: number, banque?: number) =>
  rendreMidiDepuisBytes(bytes, "SoundFont", VOLUME, instrument, banque);

const identiques = (a: AudioBuffer, b: AudioBuffer) => a.length === b.length && [0, 1].every((c) => {
  const ga = a.getChannelData(c), gb = b.getChannelData(c);
  return ga.every((v, i) => Object.is(v, gb[i]));
});

describe("la lecture : l'instrument en vigueur à l'attaque", () => {
  it("CHAQUE NOTE PORTE LE SIEN, et le canal garde le dernier lu", () => {
    const bytes = fichier([programme(0, 0), ...note(0), programme(1, 40), ...note(1), programme(2, 65), ...note(2)]);
    expect(joues(bytes)).toEqual(["0.0", "0.40", "0.65"]);
    expect(lire(bytes).canauxInstrument.get(0)).toEqual({ programme: 65, banque: 0 });
  });

  it("UN SEUL PROGRAMME PAR CANAL : les notes sont celles d'avant, sans le champ", () => {
    const bytes = fichier([...note(0), programme(1, 40), ...note(1), controle(2, 0, 8), ...note(2), ...note(0, { channel: 3 })]);
    for (const n of lire(bytes).notes) expect(Object.keys(n).sort()).toEqual(["canal", "debut", "fin", "note", "velocite"]);
    expect(lire(bytes).canauxInstrument.get(0)).toEqual({ programme: 40, banque: 8 });
  });

  it("UN SEUL PROGRAMME, DEUX BANQUES ÉCRITES DANS LE DÉSORDRE : la dernière lue vaut encore pour tout le canal", () => {
    const bytes = fichier([controle(2, 0, 8)], [programme(0, 65), controle(0, 0, 0), ...note(0), ...note(3)]);
    expect(lire(bytes).notes.some((n) => "instrument" in n)).toBe(false);
    expect(joues(bytes)).toEqual(["0.65", "0.65"]);
  });

  it("LE TEMPS DÉCIDE, NON L'ORDRE DES PISTES : un programme écrit dans une autre piste, plus loin ou avant", () => {
    const programmes = [programme(2, 65), programme(0, 0)], notes = [...note(0), programme(1, 40), ...note(1), ...note(2), ...note(3)];
    expect(joues(fichier(programmes, notes))).toEqual(["0.0", "0.40", "0.65", "0.65"]);
    expect(joues(fichier(notes, programmes))).toEqual(["0.0", "0.40", "0.65", "0.65"]);
  });

  it("CHAQUE CANAL A LES SIENS", () => {
    const bytes = fichier(
      [programme(0, 0), ...note(0), programme(2, 40), ...note(2)],
      [programme(0, 65, 1), ...note(1, { channel: 1 }), ...note(3, { channel: 1 })],
    );
    expect(joues(bytes)).toEqual(["0.0", "0.65", "0.40", "0.65"]);
  });

  it("LES NOTES D'AVANT LE PREMIER PROGRAMME JOUENT CE PREMIER, et non le piano", () => {
    expect(joues(fichier([...note(0), programme(1, 40), ...note(1), programme(2, 65), ...note(2)]))).toEqual(["0.40", "0.40", "0.65"]);
  });

  it("UN PROGRAMME DU MÊME TICK S'APPLIQUE À LA NOTE, même écrit après elle ou dans la piste suivante", () => {
    expect(joues(fichier([programme(0, 0), ...note(0), ...note(1), programme(1, 40)]))).toEqual(["0.0", "0.40"]);
    expect(joues(fichier([programme(0, 0), ...note(0), ...note(1)], [programme(1, 40)]))).toEqual(["0.0", "0.40"]);
  });

  it("À TICK ÉGAL, LE DERNIER PROGRAMME ÉCRIT L'EMPORTE", () => {
    expect(joues(fichier([programme(0, 0), programme(0, 40), ...note(0)], [programme(0, 65)]))).toEqual(["0.65"]);
  });

  it("UN CHANGEMENT PENDANT UNE NOTE TENUE NE LA TOUCHE PAS", () => {
    expect(joues(fichier([programme(0, 0), ...note(0, { duree: 2 }), programme(1, 40), ...note(2)]))).toEqual(["0.0", "0.40"]);
  });

  it("LA BANQUE ATTEND LE PROGRAMME QUI LA SUIT : les notes entre les deux gardent l'instrument d'avant", () => {
    const bytes = fichier([programme(0, 65), ...note(0), controle(1, 0, 8), ...note(1), programme(2, 65), ...note(2)]);
    expect(joues(bytes)).toEqual(["0.65", "0.65", "8.65"]);
  });

  it("LA BANQUE DU MÊME TICK APPARTIENT AU PROGRAMME, même écrite après lui", () => {
    const bytes = fichier([programme(0, 0), ...note(0), programme(1, 65), controle(1, 0, 8), ...note(1), programme(2, 40), controle(2, 0, 0), ...note(2)]);
    expect(joues(bytes)).toEqual(["0.0", "8.65", "0.40"]);
  });

  it("LES DEUX OCTETS DE LA BANQUE SE LISENT COMME AUPARAVANT : CC 0 à 1 vaut 128, CC 32 s'y ajoute", () => {
    const bytes = fichier([controle(0, 0, 1), programme(0, 0), ...note(0), controle(1, 0, 0), controle(1, 32, 5), programme(1, 65), ...note(1)]);
    expect(joues(bytes)).toEqual(["128.0", "5.65"]);
  });

  it("UNE BANQUE ÉCRITE APRÈS LE DERNIER PROGRAMME S'APPLIQUE À LUI", () => {
    const bytes = fichier([programme(0, 0), ...note(0), programme(1, 65), ...note(1), controle(2, 0, 8), ...note(2)]);
    expect(joues(bytes)).toEqual(["0.0", "8.65", "8.65"]);
  });
});

describe("le rendu SoundFont : chaque note au sien", () => {
  beforeEach(() => poserSF2(TOUS));

  it("UN CANAL QUI CHANGE DEUX FOIS D'INSTRUMENT FAIT ENTENDRE LES TROIS", async () => {
    const b = await rendre(fichier([programme(0, 0), ...note(0), programme(1, 40), ...note(1), programme(2, 65), ...note(2), programme(3, 0), ...note(3)]));
    expect(presetsAuxNoires(b, 4)).toEqual(["Piano", "Violon", "Saxophone", "Piano"]);
  });

  it("UN FICHIER QUI REMET SES INSTRUMENTS À ZÉRO À LA FIN ne sonne pas tout entier au piano", async () => {
    const b = await rendre(fichier([programme(0, 65), ...note(0), ...note(1), programme(2, 0)]));
    expect(presetsAuxNoires(b, 2)).toEqual(["Saxophone", "Saxophone"]);
  });

  it("LA BANQUE CHANGE AVEC LE PROGRAMME", async () => {
    const b = await rendre(fichier([programme(0, 65), ...note(0), controle(1, 0, 8), programme(1, 65), ...note(1)]));
    expect(presetsAuxNoires(b, 2)).toEqual(["Saxophone", "Saxophone, banque 8"]);
  });

  it("UNE JOINTURE D'UN PIANO ET D'UN VIOLON garde ses deux instruments", async () => {
    const un = (prog: number) => notesVersFichierMidi([{ note: 36, velocite: VELOCITE, debut: 0, fin: 0.5 }], 120, 0, 0, prog);
    const joint = await joindreMidi(un(0), un(40), 0);
    const b = await rendre(new Uint8Array(await joint.arrayBuffer()));
    expect(presetsAuxNoires(b, 2)).toEqual(["Piano", "Violon"]);
  });

  it("UN INSTRUMENT IMPOSÉ VAUT POUR TOUTES LES NOTES", async () => {
    const b = await rendre(fichier([programme(0, 0), ...note(0), programme(1, 40), ...note(1)]), 65, 8);
    expect(presetsAuxNoires(b, 2)).toEqual(["Saxophone, banque 8", "Saxophone, banque 8"]);
  });

  it("LE CANAL DIX CHANGE DE KIT, même sous un preset mélodique imposé, et un kit imposé l'emporte", async () => {
    const dix = { channel: 9 };
    const bytes = fichier([programme(0, 32, 9), ...note(0, dix), programme(1, 0, 9), ...note(1, dix)]);
    expect(presetsAuxNoires(await rendre(bytes), 2)).toEqual(["Jazz", "Standard"]);
    expect(presetsAuxNoires(await rendre(bytes, 40, 0), 2)).toEqual(["Jazz", "Standard"]);
    expect(presetsAuxNoires(await rendre(bytes, 32, 128), 2)).toEqual(["Jazz", "Jazz"]);
  });

  it("UN KIT QUE LE SOUNDFONT A, PUIS UN KIT QU'IL N'A PAS : seules les frappes du second vont au synthétiseur", async () => {
    poserSF2([PIANO, HORS_GM]);
    const dix = { channel: 9 };
    const debut = [controle(0, 0, 1, 9), controle(0, 32, 1, 9), programme(0, 0, 9), ...note(0, dix)];
    const entier = await rendre(fichier([...debut, controle(1, 0, 0, 9), controle(1, 32, 0, 9), programme(1, 0, 9), ...note(1, dix)]));
    expect(presetsAuxNoires(entier, 1, [PIANO, HORS_GM])).toEqual(["Kit en banque 129"]);
    const { rendreBatterieMidi } = await import("./tone-synths");
    const { GRAINE_BATTERIE_MIDI } = await import("./midi-canal-percussion");
    const { RESERVE_BATTERIE } = await import("./sequence-percussion");
    const frappe = [{ note: 36, velocite: VELOCITE, debut: 0.5, fin: 0.75, canal: 9 }];
    const attendu = await rendreBatterieMidi({ notes: frappe, volume: VOLUME * RESERVE_BATTERIE, sampleRate: entier.sampleRate, graine: GRAINE_BATTERIE_MIDI });
    let pire = 0, crete = 0;
    for (let i = Math.round(0.5 * entier.sampleRate); i < Math.min(entier.length, attendu.length); i++) {
      pire = Math.max(pire, Math.abs(entier.getChannelData(0)[i] - attendu.getChannelData(0)[i]));
      crete = Math.max(crete, Math.abs(attendu.getChannelData(0)[i]));
    }
    expect(crete).toBeGreaterThan(0.05);
    expect(pire).toBeLessThan(1e-6);
  });

  it("LE NIVEAU D'UN PASSAGE PAR RAPPORT À L'AUTRE EST CELUI DU FICHIER, même quand le premier sature", async () => {
    // Seize saxophones ensemble passent la pleine échelle ; le violon qui suit doit baisser avec eux.
    const forts = Array.from({ length: 16 }, () => note(0, { velocity: 127 }));
    const bytes = fichier([programme(0, 65)], ...forts, [programme(1, 40), ...note(1)]);
    const b = await rendre(bytes);
    const plein = 16 * niveauDe(SAXO, 127);
    expect(plein).toBeGreaterThan(1);
    expect(valeurA(b, 0.05)).toBeCloseTo(1, 3);
    expect(valeurA(b, 0.55)).toBeCloseTo(niveauDe(VIOLON) / plein, 3);
  });

  it("LE RENDU COOPÉRATIF EST LE MÊME AU BIT PRÈS", async () => {
    const bytes = fichier([programme(0, 0), ...note(0), programme(1, 40), ...note(1), programme(2, 65), ...note(2)]);
    let pauses = 0;
    const coop = await rendreMidiDepuisBytes(bytes, "SoundFont", VOLUME, undefined, undefined, undefined, undefined,
      { respirer: async () => { pauses++; }, progres: () => {}, delaiMs: 0 });
    expect(presetsAuxNoires(coop, 3)).toEqual(["Piano", "Violon", "Saxophone"]);
    expect(identiques(coop, await rendre(bytes))).toBe(true);
    expect(pauses).toBeGreaterThan(0);
  });

  it("LE MÊME PROGRAMME ÉCRIT DEUX FOIS REND LE SON D'UN SEUL, au bit près", async () => {
    const une = await rendre(fichier([programme(0, 40), ...note(0), ...note(1)]));
    const deux = await rendre(fichier([programme(0, 40), ...note(0), programme(1, 40), ...note(1)]));
    expect(identiques(une, deux)).toBe(true);
  });

  it("CHAQUE INSTRUMENT ABSENT DU SOUNDFONT EST NOTÉ, une fois, avec son canal", async () => {
    const fermer = ouvrirRecueilDesRangs();
    await rendre(fichier([programme(0, 56), ...note(0), programme(1, 40), ...note(1), programme(2, 57), ...note(2), programme(3, 56), ...note(3)]));
    expect(fermer().map((r) => [r.canal, `${r.banque}.${r.programme}`])).toEqual([[0, "0.56"], [0, "0.57"]]);
  });

  it("UN APPELANT QUI IMPOSE LE SIEN À DES NOTES LUES EST OBÉI", async () => {
    const { notes } = lire(fichier([programme(0, 0), ...note(0), programme(1, 40), ...note(1)]));
    expect(notes.some((n) => n.instrument)).toBe(true);
    const b = await rendreSequence(notes, "SoundFont", VOLUME, undefined, 65, 0);
    const premier = valeurA(b, 0.05);
    expect(premier).toBeGreaterThan(0.05);
    expect(valeurA(b, 0.55)).toBeCloseTo(premier, 6);
  });
});
