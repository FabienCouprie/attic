// audio/skytnt/score.ts — Lire et écrire un MIDI pour le tokeniseur de SkyTNT.
//
// Le format de score attendu par `midi_tokenizer.py` vient de `MIDI.py` : tics par temps, puis une
// liste par piste, chaque événement mêlant notes et méta-événements. On passe par `midi-file`, déjà
// employé par le dépôt, et l'on refait les deux conversions que `MIDI.py` faisait : fusion d'une
// note en un seul événement à sa fin, et éclatement d'une note en note_on et note_off à l'écriture.
import { writeMidi } from "midi-file";
import { parseMidi } from "../lire-midi";
import type { EvenementScore, Score } from "./constantes";

type EvenementMidi = Record<string, unknown>;

/** Un MIDI lu par `midi-file`, ramené au format de score du tokeniseur. */
export function scoreDuMidi(octets: Uint8Array): Score {
  const lu = parseMidi(octets) as unknown as {
    header?: { ticksPerBeat?: number; timeDivision?: number };
    tracks?: EvenementMidi[][];
  };
  const tpb = Number(lu.header?.ticksPerBeat ?? lu.header?.timeDivision ?? 480) || 480;
  const pistes: EvenementScore[][] = [];
  for (const evenements of lu.tracks ?? []) {
    const scorePiste: EvenementScore[] = [];
    const enCours = new Map<string, { temps: number; canal: number; hauteur: number; velocite: number }[]>();
    let temps = 0;
    for (const ev of evenements) {
      temps += Number(ev.deltaTime ?? 0);
      const type = String(ev.type ?? "");
      if (type === "noteOn" && Number(ev.velocity ?? 0) > 0) {
        const canal = Number(ev.channel ?? 0);
        const hauteur = Number(ev.noteNumber ?? 0);
        const cle = `${canal}:${hauteur}`;
        const file = enCours.get(cle) ?? [];
        file.push({ temps, canal, hauteur, velocite: Number(ev.velocity ?? 0) });
        enCours.set(cle, file);
      } else if (type === "noteOff" || (type === "noteOn" && Number(ev.velocity ?? 0) === 0)) {
        const canal = Number(ev.channel ?? 0);
        const hauteur = Number(ev.noteNumber ?? 0);
        const file = enCours.get(`${canal}:${hauteur}`);
        const debut = file?.shift();
        if (debut) {
          scorePiste.push(["note", debut.temps, temps - debut.temps, debut.canal, debut.hauteur, debut.velocite]);
        }
      } else if (type === "controller") {
        scorePiste.push(["control_change", temps, Number(ev.channel ?? 0), Number(ev.controllerType ?? 0), Number(ev.value ?? 0)]);
      } else if (type === "programChange") {
        scorePiste.push(["patch_change", temps, Number(ev.channel ?? 0), Number(ev.programNumber ?? 0)]);
      } else if (type === "setTempo") {
        scorePiste.push(["set_tempo", temps, Number(ev.microsecondsPerBeat ?? 500000)]);
      } else if (type === "timeSignature") {
        const denominateur = Number(ev.denominator ?? 4) || 4;
        const dd = Math.round(Math.log2(denominateur));
        scorePiste.push([
          "time_signature", temps, Number(ev.numerator ?? 4), dd,
          Number(ev.metronome ?? 24), Number(ev.thirtyseconds ?? 8),
        ]);
      } else if (type === "keySignature") {
        scorePiste.push(["key_signature", temps, Number(ev.key ?? 0), Number(ev.scale ?? 0)]);
      }
    }
    // Les notes encore ouvertes en fin de piste sont fermées comme le fait `opus2score`.
    for (const file of enCours.values()) {
      for (const debut of file) {
        scorePiste.push(["note", debut.temps, temps - debut.temps, debut.canal, debut.hauteur, debut.velocite]);
      }
    }
    pistes.push(scorePiste);
  }
  return [tpb, ...pistes] as Score;
}

function evenementMidi(nom: string, ev: EvenementScore): EvenementMidi | null {
  if (nom === "patch_change") {
    return { type: "programChange", channel: ev[2] ?? 0, programNumber: ev[3] ?? 0 };
  }
  if (nom === "control_change") {
    return { type: "controller", channel: ev[2] ?? 0, controllerType: ev[3] ?? 0, value: ev[4] ?? 0 };
  }
  if (nom === "set_tempo") {
    return { type: "setTempo", microsecondsPerBeat: ev[2] ?? 500000 };
  }
  if (nom === "time_signature") {
    const dd = ev[3] ?? 2;
    return {
      type: "timeSignature", numerator: ev[2] ?? 4, denominator: 1 << dd,
      metronome: ev[4] ?? 24, thirtyseconds: ev[5] ?? 8,
    };
  }
  if (nom === "key_signature") {
    return { type: "keySignature", key: ev[2] ?? 0, scale: ev[3] ?? 0 };
  }
  return null;
}

/** Un score du tokeniseur, écrit comme `MIDI.score2midi` : une piste par entrée, en delta-temps. */
export function midiDuScore(score: Score): Uint8Array {
  const tpb = Number(score[0]) || 480;
  const pistesScore = score.slice(1) as EvenementScore[][];
  const pistesMidi: EvenementMidi[][] = [];
  for (const evenements of pistesScore) {
    const seaux = new Map<number, EvenementMidi[]>();
    const poser = (temps: number, ev: EvenementMidi) => {
      const file = seaux.get(temps) ?? [];
      file.push(ev);
      seaux.set(temps, file);
    };
    for (const ev of evenements) {
      const nom = String(ev[0]);
      const temps = Number(ev[1] ?? 0);
      if (nom === "note") {
        const duree = Number(ev[2] ?? 0);
        const canal = Number(ev[3] ?? 0);
        const hauteur = Number(ev[4] ?? 0);
        const velocite = Number(ev[5] ?? 0);
        poser(temps, { type: "noteOn", channel: canal, noteNumber: hauteur, velocity: velocite });
        poser(temps + duree, { type: "noteOff", channel: canal, noteNumber: hauteur, velocity: velocite });
        continue;
      }
      const m = evenementMidi(nom, ev);
      if (m) poser(temps, m);
    }
    const temps = [...seaux.keys()].sort((a, b) => a - b);
    const piste: EvenementMidi[] = [];
    let precedent = 0;
    for (const t of temps) {
      for (const ev of seaux.get(t) ?? []) {
        piste.push({ ...ev, deltaTime: t - precedent });
        precedent = t;
      }
    }
    piste.push({ deltaTime: 0, type: "endOfTrack" });
    pistesMidi.push(piste);
  }
  if (pistesMidi.length === 0) pistesMidi.push([{ deltaTime: 0, type: "endOfTrack" }]);
  const octets = writeMidi({
    header: {
      format: pistesMidi.length === 1 ? 0 : 1,
      numTracks: pistesMidi.length,
      ticksPerBeat: tpb,
    },
    tracks: pistesMidi,
  } as never) as number[];
  return new Uint8Array(octets);
}
