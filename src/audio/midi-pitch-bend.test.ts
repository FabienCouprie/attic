// audio/midi-pitch-bend.test.ts — La lecture du pitch bend, de l'octet jusqu'au son.
//
// LE MANQUE, RELEVÉ LE 2026-12-05. `analyserMidi` ignorait le pitch bend : un fichier qui désaccorde
// un canal de 0,38 demi-ton sonnait juste dans tous les rendus. Ces cas tiennent la lecture (l'étendue
// par le RPN 0, l'écart au départ de chaque note), puis le son, par les trois chemins communs : la FM
// et le SoundFont du rendu d'un fichier, et la FM du rendu des notes, par où passent les motifs.
import "node-web-audio-api/polyfill.js";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { analyserMidi } from "./midi";
import { midiDuFichier } from "./midi";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { ecartAuTick, ecartsParCanal, type ReglageHauteur } from "./midi-pitch-bend";
import { rendreSequence } from "./midi-sequence";
import { picEnCents } from "./pic-en-cents-essai";
import { analyserSF2 } from "./soundfont";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));
/** 0,38 demi-ton sous l'étendue de deux : `round(0,38 / 2 × 8192)`, soit 37,988 cents. */
const BEND = 1556;
const CENTS = (BEND / 8192) * 200;

const bend = (tick: number, canal: number, valeur: number): ReglageHauteur => ({ tick, canal, valeur });
const cc = (tick: number, canal: number, controleur: number, valeur: number): ReglageHauteur => ({ tick, canal, controleur, valeur });
const rpnEtendue = (tick: number, canal: number, demiTons: number): ReglageHauteur[] =>
  [cc(tick, canal, 101, 0), cc(tick, canal, 100, 0), cc(tick, canal, 6, demiTons)];

describe("l'écart d'un canal, du bend et de son étendue", () => {
  it("l'étendue est de deux demi-tons tant que le fichier ne la règle pas", () => {
    expect(ecartAuTick(ecartsParCanal([bend(0, 0, 4096)]).get(0), 0)).toBe(1);
    expect(ecartAuTick(ecartsParCanal([bend(0, 0, -8192)]).get(0), 0)).toBe(-2);
  });

  it("le RPN 0 règle l'étendue en demi-tons, puis en cents", () => {
    expect(ecartAuTick(ecartsParCanal([...rpnEtendue(0, 3, 12), bend(0, 3, 4096)]).get(3), 0)).toBe(6);
    expect(ecartAuTick(ecartsParCanal([...rpnEtendue(0, 3, 2), cc(0, 3, 38, 50), bend(0, 3, -8192)]).get(3), 0)).toBe(-2.5);
  });

  it("l'étendue réglée après le bend s'applique à lui, à partir de son tick", () => {
    const e = ecartsParCanal([bend(0, 0, 4096), ...rpnEtendue(10, 0, 12)]).get(0);
    expect([ecartAuTick(e, 0), ecartAuTick(e, 9), ecartAuTick(e, 10)]).toEqual([1, 1, 6]);
  });

  it("une entrée de données sous un NRPN ne touche pas l'étendue", () => {
    const e = ecartsParCanal([cc(0, 0, 99, 0), cc(0, 0, 98, 0), cc(0, 0, 6, 12), bend(0, 0, 4096)]).get(0);
    expect(ecartAuTick(e, 0)).toBe(1);
  });

  it("la remise à zéro des contrôleurs recentre la molette et garde l'étendue", () => {
    const e = ecartsParCanal([...rpnEtendue(0, 0, 12), bend(0, 0, 4096), cc(5, 0, 121, 0), bend(8, 0, 4096)]).get(0);
    expect([ecartAuTick(e, 0), ecartAuTick(e, 5), ecartAuTick(e, 8)]).toEqual([6, 0, 6]);
  });

  it("avant le premier changement, et sur un canal sans bend, l'écart est nul", () => {
    const e = ecartsParCanal([bend(10, 0, 4096)]);
    expect([ecartAuTick(e.get(0), 9), ecartAuTick(e.get(1), 20)]).toEqual([0, 0]);
    expect(e.has(1)).toBe(false);
  });
});

/** Un fichier de deux secondes : un la sur le canal 0, désaccordé de `valeur`, et un do sur le canal 1. */
function fichier(valeur: number, bendSurPisteDeTempo = false): Uint8Array {
  const bendEvt = { deltaTime: 0, type: "pitchBend", channel: 0, value: valeur };
  const tempo = [{ deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 }, ...(bendSurPisteDeTempo ? [bendEvt] : []), { deltaTime: 0, type: "endOfTrack" }];
  const notes = [
    ...(bendSurPisteDeTempo ? [] : [bendEvt]),
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
    { deltaTime: 0, type: "noteOn", channel: 1, noteNumber: 60, velocity: 100 },
    { deltaTime: 1920, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
    { deltaTime: 0, type: "noteOff", channel: 1, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  return new Uint8Array(writeMidi({ header: { format: 1, numTracks: 2, ticksPerBeat: 480 }, tracks: [tempo, notes] } as never));
}

describe("la lecture d'un fichier", () => {
  it("chaque note porte l'écart de son canal à son départ, et sa touche reste entière", async () => {
    const { notes } = analyserMidi(await midiDuFichier(new Blob([fichier(BEND) as BlobPart])));
    expect(notes.find((n) => n.canal === 0)).toEqual({ note: 69, velocite: 100, debut: 0, fin: 2, canal: 0, ecart: BEND / 4096 });
    expect(notes.find((n) => n.canal === 1)).toEqual({ note: 60, velocite: 100, debut: 0, fin: 2, canal: 1 });
  });

  it("un bend écrit sur une autre piste vaut pour le canal", async () => {
    const { notes } = analyserMidi(await midiDuFichier(new Blob([fichier(BEND, true) as BlobPart])));
    expect(notes.find((n) => n.canal === 0)?.ecart).toBe(BEND / 4096);
  });
});

/** La hauteur du la rendu, en cents au-dessus de 440 Hz, mesurée au milieu du son. */
function hauteurDuLa(son: AudioBuffer): number {
  const x = son.getChannelData(0).slice(Math.floor(0.25 * 2 * son.sampleRate), Math.floor(0.75 * 2 * son.sampleRate));
  return picEnCents(x, son.sampleRate, 440, -60, 100);
}

describe("le son", () => {
  it("rendu d'un fichier en FM : le la sonne 37,99 cents plus haut, à moins d'un demi-cent", async () => {
    const mesure = hauteurDuLa(await rendreMidiDepuisBytes(fichier(BEND), "FM/Oscillateurs", 80));
    expect(Math.abs(mesure - CENTS), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  it("rendu des notes en FM, par où passent les motifs : la note lue garde son écart", async () => {
    const { notes } = analyserMidi(await midiDuFichier(new Blob([fichier(BEND) as BlobPart])));
    const mesure = hauteurDuLa(await rendreSequence(notes.filter((n) => n.canal === 0), "FM/Oscillateurs", 80, undefined, undefined, undefined, "pur"));
    expect(Math.abs(mesure - CENTS), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });

  it.skipIf(!existsSync(FLUIDR3))("rendu d'un fichier au SoundFont : 37,99 cents de plus que sans bend, à moins d'un demi-cent", async () => {
    // L'ORGUE, ET UNE MESURE RELATIVE. Un son tenu sans attaque donne un pic net au milieu de la note ;
    // l'échantillon a son propre accord, que la différence avec le même rendu sans bend retire.
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const rendre = (valeur: number) => rendreMidiDepuisBytes(fichier(valeur), "SoundFont", 80, 19, 0, undefined, sf2);
    const avec = hauteurDuLa(await rendre(BEND));
    const sans = hauteurDuLa(await rendre(0));
    expect(Math.abs(avec - sans - CENTS), `${avec.toFixed(3)} contre ${sans.toFixed(3)} cents`).toBeLessThan(0.5);
  }, 120_000);
});
