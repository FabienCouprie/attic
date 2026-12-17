// audio/skytnt/detokenisation.ts — Les suites de jetons vers un score MIDI, comme MIDITokenizerV2.
//
// Séparé de `tokeniseur.ts` pour que les deux fichiers restent sous la norme de quatre cents
// lignes de code. Suit `detokenize` de `midi_tokenizer.py` : tics de 480 par noire, notes
// chevauchantes raccourcies, notes de durée nulle retirées.
import { ID_EVENEMENT_PAR_ID, type EvenementScore, type Score } from "./constantes";
import { bpm2tempo, jetonsVersEvenement } from "./tokeniseur";

function retirerParReference(liste: EvenementScore[], cible: EvenementScore): void {
  const i = liste.indexOf(cible);
  if (i >= 0) liste.splice(i, 1);
}

/** L'inverse : les suites de jetons vers un score, comme `MIDITokenizerV2.detokenize`. */
export function detokeniserJetons(midiSeq: number[][], ticksPerBeat = 480): Score {
  const tracksDict = new Map<number, EvenementScore[]>();
  let t1 = 0;
  for (const jetons of midiSeq) {
    if (!(jetons[0] in ID_EVENEMENT_PAR_ID)) continue;
    const event = jetonsVersEvenement(jetons);
    if (!event) continue;
    const name = event[0];
    t1 += Number(event[1]);
    let t = t1 * 16 + Number(event[2]);
    t = Math.trunc((t * ticksPerBeat) / 16);
    const trackIdx = Number(event[3]);
    let eventNew: EvenementScore;
    if (name === "note") {
      const c = event[4], p = event[5], v = event[6];
      const d = Math.trunc((Number(event[7]) * ticksPerBeat) / 16);
      eventNew = ["note", t, d, c, p, v];
    } else if (name === "control_change") {
      eventNew = ["control_change", t, Number(event[4]), Number(event[5]), Number(event[6])];
    } else if (name === "patch_change") {
      eventNew = ["patch_change", t, Number(event[4]), Number(event[5])];
    } else if (name === "set_tempo") {
      eventNew = ["set_tempo", t, bpm2tempo(Number(event[4]))];
    } else if (name === "time_signature") {
      eventNew = ["time_signature", t, Number(event[4]) + 1, Number(event[5]) + 1, 24, 8];
    } else if (name === "key_signature") {
      eventNew = ["key_signature", t, Number(event[4]) - 7, Number(event[5])];
    } else {
      continue;
    }
    const piste = tracksDict.get(trackIdx) ?? [];
    piste.push(eventNew);
    tracksDict.set(trackIdx, piste);
  }
  const tracks = [...tracksDict.entries()].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
  for (const track of tracks) {
    track.sort((a, b) => a[1] - b[1]);
    const lastNoteT = new Map<string, number>();
    const notesNulles: EvenementScore[] = [];
    for (let i = track.length - 1; i >= 0; i--) {
      const e = track[i];
      if (e[0] !== "note") continue;
      const t = Number(e[1]);
      let d = Number(e[2]);
      const cp = `${e[3]}:${e[4]}`;
      if (lastNoteT.has(cp)) d = Math.min(d, Math.max(lastNoteT.get(cp)! - t, 0));
      lastNoteT.set(cp, t);
      e[2] = d;
      if (d === 0) notesNulles.push(e);
    }
    for (const e of notesNulles) retirerParReference(track, e);
  }
  return [ticksPerBeat, ...tracks] as Score;
}
