// plugins/midi-envers.test.ts — « MIDI à l'envers » : ce que le nœud rend, dit et refuse.
//
// Le retournement lui-même est éprouvé dans `audio/midi-envers.test.ts`. Ici : l'audio joue bien le
// fichier retourné, hauteurs, tempos et batterie compris, et le message dit ce qui s'entend.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { parseMidi, writeMidi } from "midi-file";
import { fiches } from "./midi-envers";
import { analyserMidi } from "../audio/midi";
import { picLePlusFort } from "../audio/pic-en-cents-essai";
import { ctxDEssai } from "../core/contexte-essai";
import { FAMILLES_EFFETS } from "./familles-palette";

const fiche = fiches.find((f) => f.id === "midi-envers")!;
const NOIRE = 480, MESURE = 4 * NOIRE;

type Evt = Record<string, unknown> & { tick: number };
const note = (tick: number, channel: number, noteNumber: number, duree: number): Evt[] => [
  { tick, type: "noteOn", channel, noteNumber, velocity: 100 }, { tick: tick + duree, type: "noteOff", channel, noteNumber, velocity: 0 },
];
const tempo = (tick: number, microsecondsPerBeat: number): Evt => ({ tick, meta: true, type: "setTempo", microsecondsPerBeat });

function fichier(evts: Evt[], nom = "morceau.mid"): File {
  let avant = 0;
  const piste: unknown[] = [...evts].sort((a, b) => a.tick - b.tick || Number(a.type === "noteOn") - Number(b.type === "noteOn"))
    .map(({ tick, ...e }) => { const deltaTime = tick - avant; avant = tick; return { deltaTime, ...e }; });
  piste.push({ deltaTime: 0, meta: true, type: "endOfTrack" });
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: NOIRE }, tracks: [piste] } as never));
  return new File([octets as BlobPart], nom, { type: "audio/midi" });
}

type Rendu = { valeurs: [AudioBuffer | null, File | null]; message?: string; erreur?: boolean };
const lancer = (entree: unknown, reglages: Record<string, number | string> = {}) =>
  fiche.executer(ctxDEssai([entree], { "Synthèse": "fm", ...reglages }, { ficheId: "midi-envers" }) as never) as unknown as Promise<Rendu>;
const notesDe = async (f: File) => analyserMidi(parseMidi(new Uint8Array(await f.arrayBuffer())) as never).notes;

/** Un do une mesure à 120 (2 s), un la une mesure à 60 (4 s), une grosse caisse sur chaque barre. */
const DO_PUIS_LA = [tempo(0, 500_000), tempo(MESURE, 1_000_000), ...note(0, 0, 60, MESURE), ...note(MESURE, 0, 69, MESURE), ...note(MESURE, 9, 36, 60)];

/** Un passage de l'audio, sur la voie gauche, en secondes. */
const passage = (a: AudioBuffer, de: number, jusqua: number) => a.getChannelData(0).slice(Math.round(de * a.sampleRate), Math.round(jusqua * a.sampleRate));
const force = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length));
const ecartAuLa = (a: AudioBuffer, de: number, jusqua: number) => Math.round(picLePlusFort(passage(a, de, jusqua), a.sampleRate, 440, 150, 500) / 100);

describe("le nœud « MIDI à l'envers »", () => {
  it("prend un MIDI, rend un audio puis un MIDI, et se range avec les retournements", () => {
    expect(fiche.entrees.map((e) => [e.nom, e.type])).toEqual([["MIDI", "midi"]]);
    expect(fiche.sorties.map((s) => [s.nom, s.type])).toEqual([["Audio", "audio"], ["MIDI", "midi"]]);
    expect((fiche.parametres ?? []).map((p) => p.nom)).toEqual(["Synthèse", "Volume"]);
    expect(FAMILLES_EFFETS["Ordre et inversions"]).toContain("midi-envers");
  });

  it("le MIDI rendu est le fichier retourné, sous un nom qui le dit", async () => {
    const { valeurs: [, midi] } = await lancer(fichier(DO_PUIS_LA));
    expect(midi!.name).toBe("morceau-envers.mid");
    const notes = (await notesDe(midi!)).map((n) => [n.canal, n.note, Math.round(n.debut * 1000), Math.round((n.fin - n.debut) * 1000)]);
    // La caisse tombe à 4 s, et ses 60 tics durent la moitié d'avant : ils sont passés au tempo double.
    expect(notes.sort((a, b) => a[2] - b[2] || a[0] - b[0])).toEqual([[0, 69, 0, 4000], [0, 60, 4000, 2000], [9, 36, 4000, 63]]);
  });

  it("l'audio joue le la lent d'abord, le do rapide ensuite, et la caisse entre les deux", async () => {
    const { valeurs: [audio] } = await lancer(fichier(DO_PUIS_LA));
    expect(audio!.duration).toBeCloseTo(6, 1);
    expect([ecartAuLa(audio!, 0.5, 3.5), ecartAuLa(audio!, 4.5, 5.5)]).toEqual([0, -9]);
    // La caisse seule : le même morceau sans elle ne diffère qu'à partir de 4 s.
    const { valeurs: [sans] } = await lancer(fichier(DO_PUIS_LA.filter((e) => e.channel !== 9)));
    const ecart = (de: number, jusqua: number) => {
      const sansElle = passage(sans!, de, jusqua);
      return force(passage(audio!, de, jusqua).map((v, i) => v - sansElle[i]));
    };
    expect(ecart(0, 3.99)).toBe(0);
    expect(ecart(4, 4.1)).toBeGreaterThan(0.01);
  });

  it("une frappe posée au début du morceau s'entend à la fin du retourné, après la dernière barre", async () => {
    const { valeurs: [audio] } = await lancer(fichier([...note(0, 9, 36, 60), ...note(0, 0, 60, MESURE / 2)]));
    expect(force(passage(audio!, 2, audio!.duration))).toBeGreaterThan(0.01);
  });

  it("« Volume » change l'audio, jamais le MIDI", async () => {
    const [fort, faible] = [await lancer(fichier(DO_PUIS_LA), { Volume: 80 }), await lancer(fichier(DO_PUIS_LA), { Volume: 20 })];
    expect(force(passage(faible.valeurs[0]!, 0.5, 3.5))).toBeLessThan(force(passage(fort.valeurs[0]!, 0.5, 3.5)) / 2);
    expect(await faible.valeurs[1]!.arrayBuffer()).toEqual(await fort.valeurs[1]!.arrayBuffer());
  });

  it("le message dit les notes, les canaux, la durée, et le silence de tête quand il y en a un", async () => {
    expect((await lancer(fichier(DO_PUIS_LA))).message).toBe("Notes : 3 · canaux : 2 · durée : 6.0 s");
    expect((await lancer(fichier(note(0, 0, 60, NOIRE)))).message).toBe("Notes : 1 · canaux : 1 · durée : 2.0 s · première note à 1.5 s");
  });

  it("le message compte les messages système exclusifs retirés", async () => {
    const exclusif = (tick: number): Evt => ({ tick, type: "sysEx", data: [126, 127, 9, 1, 247] });
    expect((await lancer(fichier([...DO_PUIS_LA, exclusif(0), exclusif(500), exclusif(900)]))).message).toContain("messages système exclusifs retirés : 2");
  });

  it("refuse une entrée vide, un fichier illisible et un fichier sans note, en le disant", async () => {
    const refus = async (entree: unknown) => { const r = await lancer(entree); return [r.valeurs, r.erreur, r.message]; };
    expect(await refus(null)).toEqual([[null, null], true, "Aucun fichier MIDI en entrée."]);
    expect(await refus(fichier([tempo(0, 500_000)]))).toEqual([[null, null], true, "Le fichier MIDI ne contient aucune note."]);
    const [valeurs, erreur, message] = await refus(new File([new Uint8Array([1, 2, 3, 4])], "x.mid"));
    expect([valeurs, erreur]).toEqual([[null, null], true]);
    expect(message).toMatch(/^Fichier MIDI illisible : ./);
  });
});
