// Le décodeur REMI de text2midi, comparé à miditok 3.0.3 lui-même.
//
// `text2midi-remi.miditok.json` est la sortie de `decode` de miditok (symusic 0.5.5) sur le
// tokeniseur publié avec text2midi (`vocab_remi.pkl`, commit 9bc9147), pour 19 suites de jetons : trois
// suites réelles du modèle (coupées à 400 jetons), huit cas écrits à la main, un par règle du décodeur,
// et huit suites de 250 jetons tirées au hasard dans le vocabulaire entier, qui mettent le décodeur dans
// des états qu'aucun modèle n'écrit (graine 20261205). Chaque cas porte les noms des jetons et la
// partition que `decode` en tire : pistes dans l'ordre de création, notes dans l'ordre d'ajout, tempos
// en microsecondes par noire, mesures.

import { parseMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import cas from "./text2midi-remi.miditok.json";
import { decoderRemi, dureeEnTics, microsecondesParNoire, partitionVersMidi, TICS_PAR_NOIRE_REMI } from "./text2midi-remi";

interface Attendu {
  tpq: number;
  pistes: { programme: number; batterie: boolean; notes: number[][] }[];
  tempos: number[][];
  mesures: number[][];
}

/** Une partition sous la forme où miditok la rend. */
function commeMiditok(jetons: readonly string[]): Attendu {
  const p = decoderRemi(jetons);
  return {
    tpq: TICS_PAR_NOIRE_REMI,
    pistes: p.pistes.map((t) => ({
      programme: t.programme, batterie: t.batterie,
      notes: t.notes.map((n) => [n.debut, n.duree, n.hauteur, n.velocite]),
    })),
    tempos: p.tempos.map((t) => [t.tic, microsecondesParNoire(t.bpm)]),
    mesures: p.mesures.map((m) => [m.tic, m.numerateur, m.denominateur]),
  };
}

describe("decoderRemi, comme miditok", () => {
  it("couvre des notes en nombre, sur plusieurs instruments et la batterie", () => {
    const pistes = cas.cas.flatMap((c) => c.attendu.pistes);
    expect(pistes.reduce((s, p) => s + p.notes.length, 0)).toBeGreaterThan(250);
    expect(pistes.some((p) => p.batterie)).toBe(true);
    expect(new Set(pistes.map((p) => p.programme)).size).toBeGreaterThan(10);
  });

  it.each(cas.cas.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    expect(commeMiditok(c.jetons)).toEqual(c.attendu);
  });

  it("une suite vide rend une partition sans piste, au tempo et à la mesure par défaut", () => {
    expect(commeMiditok([])).toEqual({ tpq: 24, pistes: [], tempos: [[0, 494682]], mesures: [[0, 4, 4]] });
  });

  it("lit une durée en temps, positions et résolution, selon les tics du temps", () => {
    expect(dureeEnTics("1.2.4", 24)).toBe(36);
    expect(dureeEnTics("0.1.12", 12)).toBe(1);
    expect(dureeEnTics("8.0.1", 24)).toBe(192);
  });
});

describe("partitionVersMidi", () => {
  const jetons = [
    "Bar_None", "TimeSig_3/4", "Position_0", "Tempo_67.1",
    "Program_-1", "PitchDrum_36", "Velocity_99", "Duration_0.6.12",
    "Program_33", "Pitch_36", "Velocity_95", "Duration_2.0.2",
    "Position_12", "Program_0", "Pitch_60", "Velocity_63", "Duration_1.0.4",
    "Program_0", "Pitch_60", "Velocity_63", "Duration_1.0.4",
    "Bar_None", "Position_0", "Tempo_250.0", "Program_5", "Pitch_72", "Velocity_31", "Duration_0.1.12",
  ];
  const midi = parseMidi(partitionVersMidi(decoderRemi(jetons)));
  const evenements = (piste: number) => {
    let tic = 0;
    return midi.tracks[piste].map((e) => ({ ...e, tic: (tic += e.deltaTime) }));
  };

  it("écrit un MIDI de format 1 à 480 tics par noire, une piste de tempo puis une par instrument", () => {
    expect(midi.header.format).toBe(1);
    expect(midi.header.ticksPerBeat).toBe(480);
    expect(midi.tracks).toHaveLength(5);
  });

  it("place tempos et mesures sur la première piste, en microsecondes arrondies", () => {
    const conducteur = evenements(0);
    expect(conducteur.filter((e) => e.type === "setTempo").map((e) => [e.tic, "microsecondsPerBeat" in e && e.microsecondsPerBeat]))
      .toEqual([[0, 894188], [1440, 240000]]);
    expect(conducteur.filter((e) => e.type === "timeSignature").map((e) => [e.tic, "numerator" in e && e.numerator]))
      .toEqual([[0, 3]]);
  });

  it("met la batterie au canal dix, les autres instruments sur les canaux suivants, avec leur programme", () => {
    const canaux = [1, 2, 3, 4].map((p) => {
      const pc = evenements(p).find((e) => e.type === "programChange");
      return pc && "channel" in pc ? [pc.channel, pc.programNumber] : null;
    });
    expect(canaux).toEqual([[9, 0], [0, 33], [1, 0], [2, 5]]);
  });

  it("écrit les notes au temps décodé, multiplié par vingt, sans doubler une hauteur sur un canal", () => {
    const notes = (p: number) => evenements(p).filter((e) => e.type === "noteOn" || e.type === "noteOff")
      .map((e) => [e.type, e.tic, "noteNumber" in e && e.noteNumber]);
    // Six douzièmes de temps, deux temps, la position 12 sur 24 tics de temps, un douzième de temps.
    expect(notes(1)).toEqual([["noteOn", 0, 36], ["noteOff", 240, 36]]);
    expect(notes(2)).toEqual([["noteOn", 0, 36], ["noteOff", 960, 36]]);
    // Les deux do de même instant n'en font qu'un : un canal n'a qu'une voix par hauteur.
    expect(notes(3)).toEqual([["noteOn", 480, 60], ["noteOff", 960, 60]]);
    expect(notes(4)).toEqual([["noteOn", 1440, 72], ["noteOff", 1480, 72]]);
  });
});
