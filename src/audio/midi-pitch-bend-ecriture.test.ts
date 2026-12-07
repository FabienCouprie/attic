// audio/midi-pitch-bend-ecriture.test.ts — Une transposition au centième, écrite dans le fichier par
// le pitch bend, relue note par note.
//
// LA PREUVE PASSE PAR LA LECTURE. Chaque cas transpose un petit fichier, puis le relit par `analyserMidi`,
// qui rend à chaque note sa touche et l'écart de son canal : c'est ce qu'entendent tous les rendus. Les
// décisions de Fabien du 2026-12-05 sont tenues ici : étendue de deux écrite sur un canal sans bend,
// élargie d'un demi-ton sur un canal qui en porte, canal 10 laissé en place.
import "node-web-audio-api/polyfill.js";
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { analyserMidi, midiDuFichier } from "./midi";
import { notesVersFichierMidi } from "./midi-ecriture";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { notesDeplacees } from "./midi-pitch-bend-ecriture";
import { transposerEtQuantifier } from "./midi-quantification";
import { picEnCents } from "./pic-en-cents-essai";

type Evt = { deltaTime: number; type: string; [champ: string]: unknown };
const on = (dt: number, canal: number, note: number): Evt => ({ deltaTime: dt, type: "noteOn", channel: canal, noteNumber: note, velocity: 100 });
const off = (dt: number, canal: number, note: number): Evt => ({ deltaTime: dt, type: "noteOff", channel: canal, noteNumber: note, velocity: 0 });
const pb = (canal: number, value: number): Evt => ({ deltaTime: 0, type: "pitchBend", channel: canal, value });
const cc = (canal: number, controllerType: number, value: number): Evt => ({ deltaTime: 0, type: "controller", channel: canal, controllerType, value });

/** Un fichier de format 1 : une piste de tempo à 120, puis la piste donnée. */
function fichier(evts: Evt[]): File {
  const tempo = [{ deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 }, { deltaTime: 0, type: "endOfTrack" }];
  const pistes = [tempo, [...evts, { deltaTime: 0, type: "endOfTrack" }]];
  const octets = new Uint8Array(writeMidi({ header: { format: 1, numTracks: 2, ticksPerBeat: 480 }, tracks: pistes } as never));
  return new File([octets as BlobPart], "essai.mid", { type: "audio/midi" });
}

const lire = async (f: File) => analyserMidi(await midiDuFichier(f)).notes;
const transposer = (f: File, demiTons: number) => transposerEtQuantifier(f, demiTons, "none", false);
const evenements = async (f: File) => parseMidi(new Uint8Array(await f.arrayBuffer())).tracks.flat() as unknown as Evt[];

/** L'écart d'arrondi d'un bend sous une étendue de treize demi-tons : 13 / 8192 / 2, sous le millième. */
const PRES = 0.001;

describe("la transposition au centième par le pitch bend", () => {
  it("un canal sans bend : deux demi-tons sur la touche, 0,38 sur la molette, l'étendue de deux écrite", async () => {
    const { fichier: sortie, bilan } = await transposer(fichier([on(0, 0, 69), off(960, 0, 69), on(0, 0, 72), off(960, 0, 72)]), 2.38);
    const notes = await lire(sortie);
    expect(notes.map((n) => n.note)).toEqual([71, 74]);
    for (const n of notes) expect(Math.abs((n.ecart ?? 0) - 0.38), `écart ${n.ecart}`).toBeLessThan(PRES);
    const reglages = (await evenements(sortie)).filter((e) => e.type === "controller").map((e) => [e.controllerType, e.value]);
    expect(reglages).toEqual([[101, 0], [100, 0], [6, 2], [38, 0], [101, 127], [100, 127]]);
    expect(bilan.desaccord).toEqual({ canaux: [0], elargis: [], bornes: 0 });
  });

  it("au-delà du demi, la touche s'arrondit au-dessus et la molette descend", async () => {
    const [n] = await lire((await transposer(fichier([on(0, 0, 69), off(960, 0, 69)]), 2.62)).fichier);
    expect(n.note).toBe(72);
    expect(Math.abs((n.ecart ?? 0) + 0.38)).toBeLessThan(PRES);
  });

  it("un canal qui porte déjà des bends : étendue élargie d'un demi-ton, chaque bend gardé et décalé", async () => {
    const source = fichier([
      cc(0, 101, 0), cc(0, 100, 0), cc(0, 6, 12),
      on(0, 0, 60), off(480, 0, 60),
      pb(0, 4096), on(0, 0, 60), off(480, 0, 60),
      pb(0, 8191), on(0, 0, 60), off(480, 0, 60),
      pb(0, -8192), on(0, 0, 60), off(480, 0, 60),
    ]);
    const avant = (await lire(source)).map((n) => n.ecart ?? 0);
    expect(avant).toEqual([0, 6, (8191 / 8192) * 12, -12]);
    const { fichier: sortie, bilan } = await transposer(source, 0.38);
    const apres = (await lire(sortie)).map((n) => n.ecart ?? 0);
    apres.forEach((e, i) => expect(Math.abs(e - avant[i] - 0.38), `note ${i} : ${e}`).toBeLessThan(PRES));
    const etendues = (await evenements(sortie)).filter((e) => e.type === "controller" && e.controllerType === 6).map((e) => e.value);
    expect(etendues).toEqual([3, 13]);
    expect(bilan.desaccord).toEqual({ canaux: [0], elargis: [0], bornes: 0 });
  });

  it("la remise à zéro des contrôleurs recentre la molette : un bend la suit, qui rend la fraction", async () => {
    const source = fichier([on(0, 0, 60), off(480, 0, 60), cc(0, 121, 0), on(0, 0, 60), off(480, 0, 60)]);
    const ecarts = (await lire((await transposer(source, -0.25)).fichier)).map((n) => n.ecart ?? 0);
    for (const e of ecarts) expect(Math.abs(e + 0.25), `écart ${e}`).toBeLessThan(PRES);
  });

  it("le canal 10 n'est ni transposé ni désaccordé, et le bilan le compte", async () => {
    const source = fichier([on(0, 9, 38), on(0, 0, 60), off(480, 9, 38), off(0, 0, 60)]);
    const { fichier: sortie, bilan } = await transposer(source, 2.38);
    const notes = await lire(sortie);
    expect(notes.find((n) => n.canal === 9)).toMatchObject({ note: 38 });
    expect(notes.find((n) => n.canal === 9)?.ecart).toBeUndefined();
    expect(notes.find((n) => n.canal === 0)?.note).toBe(62);
    expect((await evenements(sortie)).filter((e) => e.channel === 9 && e.type !== "noteOn" && e.type !== "noteOff")).toEqual([]);
    expect(bilan.percussions).toBe(1);
  });

  it("une transposition entière n'écrit ni bend ni étendue", async () => {
    const { fichier: sortie, bilan } = await transposer(fichier([on(0, 0, 60), off(480, 0, 60)]), -5);
    expect((await lire(sortie)).map((n) => [n.note, n.ecart])).toEqual([[55, undefined]]);
    expect((await evenements(sortie)).filter((e) => e.type === "pitchBend" || e.type === "controller")).toEqual([]);
    expect(bilan.desaccord).toBeNull();
  });

  it("le fichier transposé de 2,38 sonne 238 cents plus haut dans le lecteur, à moins d'un demi-cent", async () => {
    const { fichier: sortie } = await transposer(fichier([on(0, 0, 69), off(1920, 0, 69)]), 2.38);
    const son = await rendreMidiDepuisBytes(new Uint8Array(await sortie.arrayBuffer()), "FM/Oscillateurs", 80);
    const x = son.getChannelData(0).slice(Math.floor(0.5 * son.sampleRate), Math.floor(1.5 * son.sampleRate));
    const mesure = picEnCents(x, son.sampleRate, 440, 180, 300);
    expect(Math.abs(mesure - 238), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });
});

describe("l'écriture depuis des notes, décision 7 : l'écart réécrit en pitch bend", () => {
  const note = (hauteur: number, debut: number, fin: number, ecart?: number) =>
    ({ note: hauteur, velocite: 100, debut, fin, ...(ecart === undefined ? {} : { ecart }) });

  it("des notes au même écart : l'étendue, puis un seul bend au départ", async () => {
    const sortie = notesVersFichierMidi([note(60, 0.5, 1, 0.38), note(64, 1, 1.5, 0.38)], 120);
    expect((await lire(sortie)).map((n) => [n.note, Math.round((n.ecart ?? 0) * 1000) / 1000])).toEqual([[60, 0.38], [64, 0.38]]);
    const bends = (await evenements(sortie)).filter((e) => e.type === "pitchBend");
    expect(bends.length).toBe(1);
  });

  it("une hauteur entre deux demi-tons : la touche la plus proche, et le reste par la molette", async () => {
    const notes = await lire(notesVersFichierMidi([note(69.5, 0, 1), note(60.25, 1, 2), note(62, 2, 3)], 120));
    expect(notes.map((n) => n.note)).toEqual([70, 60, 62]);
    const ecarts = notes.map((n) => n.ecart ?? 0);
    [-0.5, 0.25, 0].forEach((e, i) => expect(Math.abs(ecarts[i] - e), `note ${i} : ${ecarts[i]}`).toBeLessThan(PRES));
    expect(notesDeplacees([note(69.5, 0, 1), note(60.25, 1, 2), note(62, 2, 3)])).toBe(0);
  });

  it("deux notes qui sonnent ensemble à deux écarts : la dernière l'emporte, et l'on compte la déplacée", () => {
    expect(notesDeplacees([note(60, 0, 2, 0.2), note(64, 1, 2, -0.3)])).toBe(1);
    expect(notesDeplacees([note(60, 0, 2, 0.2), note(64, 1, 2, -0.3)], 9)).toBe(0);
  });

  it("un accord dont une seule note sort du demi-ton : les autres gardent leur hauteur, une seule est déplacée", async () => {
    const accord = [note(60, 0, 1), note(63.5, 0, 1), note(67, 0, 1)];
    expect(notesDeplacees(accord)).toBe(1);
    const ecarts = (await lire(notesVersFichierMidi(accord, 120))).map((n) => Math.round((n.ecart ?? 0) * 1000) / 1000);
    expect(ecarts.filter((e) => e === 0)).toHaveLength(3);
  });

  it("des notes entières sans écart, et le canal 10, n'écrivent ni bend ni étendue", async () => {
    for (const canal of [0, 9]) {
      const notes = canal === 9 ? [note(38, 0, 1, 0.5)] : [note(60, 0, 1), note(64, 1, 2)];
      const ecrits = (await evenements(notesVersFichierMidi(notes, 120, canal))).filter((e) => e.type === "pitchBend" || e.type === "controller");
      expect(ecrits, `canal ${canal + 1}`).toEqual([]);
    }
  });

  // UN NUMÉRO DE NOTE TIENT EN SEPT BITS. `midi-file` écrit l'octet tel quel : 130 partait en 0x82, que
  // la relecture prend pour un octet de statut, et le fichier se lisait de travers à partir de là.
  it("une hauteur hors du clavier MIDI est ramenée entre 0 et 127, et le fichier reste lisible", async () => {
    const notes = [note(130, 0, 1), note(-3, 1, 2), note(127.6, 2, 3), note(128, 3, 4, -1), note(60.5, 4, 5)];
    const sortie = notesVersFichierMidi(notes, 120);
    expect((await evenements(sortie)).filter((e) => e.type === "noteOn").map((e) => e.noteNumber)).toEqual([127, 0, 127, 127, 61]);
    const hauteurs = (await lire(sortie)).map((n) => Math.round((n.note + (n.ecart ?? 0)) * 1000) / 1000);
    expect(hauteurs).toEqual([127, 0, 127, 127, 60.5]);
  });

  it("deux hauteurs ramenées sur la même touche ne s'y recouvrent pas", async () => {
    const sortie = notesVersFichierMidi([note(130, 0, 2), note(131, 1, 3)], 120);
    const touches = (await evenements(sortie)).filter((e) => e.type === "noteOn" || e.type === "noteOff").map((e) => `${e.type} ${e.noteNumber}`);
    expect(touches).toEqual(["noteOn 127", "noteOff 127", "noteOn 127", "noteOff 127"]);
  });

  it("un écart plus grand que deux demi-tons élargit l'étendue écrite", async () => {
    const sortie = notesVersFichierMidi([note(60, 0, 1, 6.38)], 120);
    expect(Math.abs(((await lire(sortie))[0].ecart ?? 0) - 6.38)).toBeLessThan(PRES);
    expect((await evenements(sortie)).find((e) => e.type === "controller" && e.controllerType === 6)?.value).toBe(7);
  });
});

describe("le son d'un fichier écrit depuis des notes", () => {
  it("le la à 69,38 sonne 38 cents plus haut, à moins d'un demi-cent", async () => {
    const sortie = notesVersFichierMidi([{ note: 69.38, velocite: 100, debut: 0, fin: 2 }], 120);
    const son = await rendreMidiDepuisBytes(new Uint8Array(await sortie.arrayBuffer()), "FM/Oscillateurs", 80);
    const x = son.getChannelData(0).slice(Math.floor(0.5 * son.sampleRate), Math.floor(1.5 * son.sampleRate));
    const mesure = picEnCents(x, son.sampleRate, 440, -20, 100);
    expect(Math.abs(mesure - 38), `${mesure.toFixed(3)} cents`).toBeLessThan(0.5);
  });
});
