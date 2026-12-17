// audio/skytnt/tokeniseur.test.ts — La parité du tokeniseur SkyTNT avec le code de l'auteur.
//
// Les fixtures viennent de `midi_tokenizer.py` et `MIDI.py` au commit du dépôt SkyTNT/midi-model :
// score lu, suites de jetons du tokeniseur V2 optimisé, et score relu. Trois fichiers MIDI couvrent
// une piste de piano rythmique, un petit accord et un morceau à dix-sept pistes.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { detokeniserJetons } from "./detokenisation";
import { evenementVersJetons, jetonsVersEvenement, tokeniserScore } from "./tokeniseur";
import { midiDuScore, scoreDuMidi } from "./score";
import type { Score } from "./constantes";
import { parseMidi } from "midi-file";

interface Fixture {
  nom: string; octets: number; midi_b64: string; score: Score; jetons: number[][]; detok: Score;
}
const fixtures = JSON.parse(readFileSync(new URL("./parite-fixtures.json", import.meta.url), "utf8")) as Fixture[];
const octets = (f: Fixture) => Uint8Array.from(Buffer.from(f.midi_b64, "base64"));

describe("le tokeniseur MIDITokenizerV2 de SkyTNT", () => {
  for (const f of fixtures) {
    it(`lit, tokenise et détokénise comme le Python : ${f.nom}`, () => {
      const score = scoreDuMidi(octets(f));
      expect(score).toEqual(f.score);
      const jetons = tokeniserScore(score);
      expect(jetons.length).toBe(f.jetons.length);
      const ecart = jetons.findIndex((j, i) => JSON.stringify(j) !== JSON.stringify(f.jetons[i]));
      expect(ecart, `jeton ${ecart}: ${JSON.stringify(jetons[ecart])} vs ${JSON.stringify(f.jetons[ecart])}`).toBe(-1);
      const detok = detokeniserJetons(jetons);
      expect(detok).toEqual(f.detok);
    });
  }

  it("écrit un MIDI relisible après détokénisation, à 480 tics par noire", () => {
    const f = fixtures[0];
    const score = detokeniserJetons(tokeniserScore(scoreDuMidi(octets(f))));
    const midi = midiDuScore(score);
    const relu = parseMidi(midi);
    expect(relu.header.ticksPerBeat).toBe(480);
    expect(relu.tracks.length).toBeGreaterThan(0);
    expect(score).toEqual(f.detok);
    const compte = parseMidi(midi).tracks.reduce((n, t) =>
      n + t.filter((e) => e.type === "noteOn" && (e as { velocity?: number }).velocity).length, 0);
    expect(compte).toBeGreaterThan(0);
  });

  it("l'aller-retour événement vers jetons redonne le même événement", () => {
    for (const ev of [
      ["note", 3, 4, 1, 0, 60, 96, 16] as const,
      ["patch_change", 0, 0, 1, 0, 40] as const,
      ["control_change", 1, 2, 0, 0, 64, 127] as const,
      ["set_tempo", 0, 0, 0, 120] as const,
      ["time_signature", 0, 0, 0, 3, 1] as const,
      ["key_signature", 0, 0, 1, 7, 0] as const,
    ]) {
      const jetons = evenementVersJetons([...ev]);
      expect(jetons.length).toBe(8);
      expect(jetonsVersEvenement(jetons)).toEqual([...ev]);
    }
    expect(evenementVersJetons(["set_tempo", 0, 0, 0, 400])).toEqual([]);
    expect(jetonsVersEvenement([99, 0, 0, 0, 0, 0, 0, 0])).toBe(null);
  });
});
