// audio/midigenai/morceau.test.ts — Le morceau reçu, avant les modules de l'auteur.
//
// LE DÉFAUT TENU FERMÉ, mesuré le 2026-12-20 : un octet abîmé de la mesure ou de la division faisait poser à
// `downbeats` une grille de millions de temps, ou sans fin, et la page ne rendait plus la main.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { writeMidi } from "midi-file";
import { messageLisibleDeLAudio } from "../echecs-lisibles";
import { SIGNATURES } from "../signatures";
import { RefusDeTour } from "../boucle-midi-assemblage";
import { MidiIllisible } from "../lire-midi";
import { creerMidigen, PassageTropDense, type PontMidigenai } from "./client";
import { examinerMidi, mesuresInconnues, TEMPS_MAX } from "./morceau";
import { barEdges } from "./tasks.mjs";

const TOKENISEUR = readFileSync(new URL("./tokenizer-v5.json", import.meta.url), "utf8");

interface Forme { division?: number; mesures?: number; parMesure?: number; signature?: [number, number]; tempos?: [number, number][]; fin?: number }

/** Une piste de piano en croches régulières, et ce qu'un cas veut y poser. */
function midi({ division = 480, mesures = 4, parMesure = 8, signature = [4, 4], tempos = [[0, 500000]], fin = 0 }: Forme = {}): Uint8Array {
  const evs: { tic: number; ev: Record<string, unknown> }[] = [
    { tic: 0, ev: { type: "timeSignature", numerator: signature[0], denominator: signature[1], metronome: 24, thirtyseconds: 8 } },
    ...tempos.map(([tic, microsecondsPerBeat]) => ({ tic, ev: { type: "setTempo", microsecondsPerBeat } })),
  ];
  const pas = Math.max(1, Math.floor((4 * division) / parMesure));
  for (let k = 0; k < mesures * parMesure; k++) {
    evs.push({ tic: k * pas, ev: { type: "noteOn", channel: 0, noteNumber: 48 + (k % 24), velocity: 80 } });
    evs.push({ tic: (k + 1) * pas - 1, ev: { type: "noteOff", channel: 0, noteNumber: 48 + (k % 24), velocity: 0 } });
  }
  if (fin) {
    evs.push({ tic: fin, ev: { type: "noteOn", channel: 0, noteNumber: 90, velocity: 80 } });
    evs.push({ tic: fin + 1, ev: { type: "noteOff", channel: 0, noteNumber: 90, velocity: 0 } });
  }
  evs.sort((a, b) => a.tic - b.tic);
  let avant = 0;
  const piste = evs.map(({ tic, ev }) => { const deltaTime = tic - avant; avant = tic; return { deltaTime, ...ev }; });
  return new Uint8Array(writeMidi({
    header: { format: 0, numTracks: 1, ticksPerBeat: division }, tracks: [[...piste, { deltaTime: 0, type: "endOfTrack" }]],
  } as never));
}

/** Le même fichier, l'exposant du dénominateur de sa mesure abîmé. */
function denominateurAbime(exposant: number): Uint8Array {
  const octets = midi();
  const i = octets.findIndex((x, k) => x === 0xff && octets[k + 1] === 0x58);
  octets[i + 4] = exposant;
  return octets;
}

function divisionNulle(): Uint8Array {
  const octets = midi();
  octets[12] = 0; octets[13] = 0;
  return octets;
}

const refus = (octets: Uint8Array): unknown => { try { return examinerMidi(octets); } catch (e) { return e; } };

/** Un pont dont le modèle finit aussitôt. */
const pontMuet = (vocab = 598): PontMidigenai => ({
  midigenaiOuvrir: async () => ({ ok: true, tokenizer: TOKENISEUR, fournisseur: "cpu", paquet: "midigenai-v5", dossier: "x" }),
  midigenaiDemarrer: async () => ({ ok: true, numero: 1 }),
  midigenaiPas: async () => { const logits = new Float32Array(vocab); logits[2] = 1000; return { ok: true, logits }; },
  midigenaiLiberer: async () => ({ ok: true }),
});

describe("le morceau reçu", () => {
  it("compte ses notes et ses mesures", () => {
    expect(examinerMidi(midi())).toEqual({ notes: 32, mesures: 4 });
    expect(examinerMidi(midi({ signature: [3, 4], mesures: 6, parMesure: 8 }))).toEqual({ notes: 48, mesures: 8 });
  });

  it.each([
    ["une mesure en 4/1048576", denominateurAbime(20)],
    ["une mesure en 4/2^255", denominateurAbime(255)],
    ["une division nulle", divisionNulle()],
    ["une note à 2^27 tics, d'un tic par noire", midi({ division: 1, parMesure: 4, fin: 2 ** 27 })],
    ["une mesure qui ne dure pas un tic", midi({ division: 1, parMesure: 4, signature: [1, 64] })],
    ["ce qui n'est pas du MIDI", new TextEncoder().encode("ceci n'est pas un fichier MIDI")],
  ])("REFUSE SANS ATTENDRE %s, et le dit", (_nom, octets) => {
    const e = refus(octets);
    expect(e).toBeInstanceOf(MidiIllisible);
    expect(messageLisibleDeLAudio(e)).toBe("Ce fichier MIDI ne se lit pas : il est abîmé, ou ce n'est pas un fichier MIDI.");
  });

  it("REFUSE UN TEMPS COMPTÉ EN IMAGES, que l'auteur lirait en tics par noire", () => {
    const octets = midi();
    octets[12] = 0xe7; octets[13] = 40;   // 25 images par seconde, 40 tics par image
    const e = refus(octets);
    expect(e).toBeInstanceOf(RefusDeTour);
    expect((e as RefusDeTour).raison).toBe("smpte");
  });

  it("ACCEPTE UN LONG MORCEAU : la limite est loin au-delà de ce qui se joue", () => {
    expect(examinerMidi(midi({ mesures: 2000, parMesure: 4 }))).toEqual({ notes: 8000, mesures: 2000 });
    expect(TEMPS_MAX / 120 / 60).toBeGreaterThan(24);
  });

  it("une dernière mesure sans durée ne fait pas tourner `barEdges` sans fin", () => {
    // Un 9/8 d'un tic par noire pose une barre à 4,5 tics, et la mesure suivante commence à 5 : les deux
    // s'arrondissent au même tic. L'écart nul se répétait sans jamais atteindre la fin.
    const barres = barEdges({
      tpq: 1, tracks: [], keySignatures: [], markers: [], tempos: [{ time: 6, mspq: 500000 }],
      timeSignatures: [{ time: 0, numerator: 9, denominator: 8 }, { time: 5, numerator: 4, denominator: 4 }],
    });
    expect(barres.slice(0, 3)).toEqual([0, 5, 5]);
    expect(barres.at(-1)).toBe(7);
  });
});

describe("ce que le modèle ne sait pas lire", () => {
  const { mg } = creerMidigen(pontMuet(), TOKENISEUR);

  it("SEIZE MESURES SONT CONNUES des trente d'Attic ; les autres se nomment, sauf 8/8, qui vaut 4/4", () => {
    const inconnues = SIGNATURES.filter((s) => {
      const [numerator, denominator] = s.split("/").map(Number);
      return mesuresInconnues(mg, { timeSignatures: [{ time: 0, numerator, denominator }] }).length > 0;
    });
    expect(SIGNATURES).toHaveLength(30);
    expect(inconnues).toEqual(["4/8", "10/8", "11/8", "13/8", "14/8", "15/8", "5/16", "7/16", "9/16", "11/16", "12/16", "13/16", "15/16"]);
  });

  it("UN PASSAGE TROP DENSE SE REFUSE, au lieu de perdre sa consigne", async () => {
    const dense = midi({ mesures: 32, parMesure: 32 });
    await expect(mg.accompany(dense, { bars: 32, seed: 1 })).rejects.toBeInstanceOf(PassageTropDense);
    await expect(mg.accompany(dense, { bars: 8, seed: 1 }), "huit mesures tiennent").resolves.toMatchObject({ bars: 8 });
  });
});
