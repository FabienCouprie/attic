// plugins/zones-midi.test.ts — Les deux fiches des zones MIDI, lancées par leur exécuteur.
//
// CE QUE CE FICHIER GARDE (lot 4, Fabien, 2026-12-12) :
// - D10 : l'extracteur coupe une séquence seule, ou une séquence avec un fichier, et le dit ; sans
//   l'un ni l'autre, il rend autant de valeurs que de sorties ;
// - D11 B : le sélecteur rend le fichier en son, et une note posée à une seconde y sonne à une
//   seconde : la tête de lecture de la vue, qui lit l'instant du son, tombe sur la note du rouleau.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { ctxDEssai } from "../core/contexte-essai";
import type { Sequence } from "../audio/sequence";
import { fiches } from "./zones-midi";

const selecteur = fiches.find((f) => f.id === "selecteur-multi-zones-midi")!;
const extracteur = fiches.find((f) => f.id === "extraire-zones-midi")!;

/** Un fichier à 120 à la noire : un la de 1 à 1,5 s, un do de 2 à 3 s. */
function fichierMidi(): File {
  const piste = [
    { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
    { deltaTime: 960, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
    { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
    { deltaTime: 480, type: "noteOn", channel: 0, noteNumber: 60, velocity: 100 },
    { deltaTime: 960, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, meta: true, type: "endOfTrack" },
  ];
  const octets = new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
  return new File([octets], "essai.mid", { type: "audio/midi" });
}

const SEQUENCE: Sequence = {
  notes: [{ note: 69.5, velocite: 90, debut: 1, fin: 1.5 }, { note: 60, velocite: 90, debut: 2, fin: 3 }],
  duree: 4,
};
const ZONES = [{ debut: 0.9, duree: 1 }];

describe("l'extracteur et la séquence (D10)", () => {
  it("UNE SÉQUENCE SEULE est coupée : le fichier manque, la séquence et les zones sortent", async () => {
    const r = await extracteur.executer(ctxDEssai([null, ZONES, SEQUENCE], {}) as never);
    expect(r.valeurs).toHaveLength(extracteur.sorties.length);
    expect(r.valeurs?.[0]).toBeNull();
    // À LA MICROSECONDE : 1,9 − 0,9 vaut 0,9999999999999999 en virgule flottante.
    const zones = r.valeurs?.[1] as { debut: number; duree: number }[];
    expect(zones.map((z) => [z.debut, +z.duree.toFixed(6)])).toEqual([[0, 1]]);
    const seq = r.valeurs?.[2] as Sequence;
    expect(seq.notes.map((n) => [n.note, +n.debut.toFixed(6), +n.fin.toFixed(6)])).toEqual([[69.5, 0.1, 0.6]]);
    expect(+(seq.duree ?? 0).toFixed(6)).toBe(1);
    expect(r.message).toContain("1 note(s)");
  });

  it("UN FICHIER ET UNE SÉQUENCE sont coupés tous deux, et le message dit l'un puis l'autre", async () => {
    const r = await extracteur.executer(ctxDEssai([fichierMidi(), ZONES, SEQUENCE], {}) as never);
    expect(r.valeurs?.[0]).toBeInstanceOf(File);
    const seq = r.valeurs?.[2] as Sequence | undefined;
    expect(seq?.notes).toHaveLength(1);
    expect(r.message?.split(" ; ")).toHaveLength(2);
  });

  it("NI L'UN NI L'AUTRE : autant de valeurs que de sorties, toutes vides, et la raison", async () => {
    const r = await extracteur.executer(ctxDEssai([null, ZONES, null], {}) as never);
    expect(r.valeurs).toEqual(extracteur.sorties.map(() => null));
    expect(r.message).toMatch(/séquence|sequence/i);
  });

  it("UNE ZONE ABSENTE fait échouer le nœud, même si l'autre entrée aurait pu l'avoir", async () => {
    const r = await extracteur.executer(ctxDEssai([null, ZONES, SEQUENCE], { Zone: 2 }) as never);
    expect(r.valeurs).toEqual([null, null, null]);
  });
});

describe("le son du sélecteur (D11 B)", () => {
  it("LE FICHIER EST RENDU EN SON, et la première note y sonne à son instant", async () => {
    const r = await selecteur.executer(ctxDEssai([fichierMidi()], {}) as never);
    expect(r.valeurs).toHaveLength(selecteur.sorties.length);
    const son = r.valeurs?.[3] as AudioBuffer;
    expect(son).toBeInstanceOf(AudioBuffer);
    const donnees = son.getChannelData(0);
    const premier = donnees.findIndex((x) => Math.abs(x) > 1e-3);
    expect(premier / son.sampleRate, "l'attaque du la, posé à une seconde").toBeCloseTo(1, 1);
    expect(son.duration, "le son va au moins jusqu'à la fin du do").toBeGreaterThanOrEqual(3);
  });

  it("LES ZONES SORTENT AVEC LEUR PLAGE DE HAUTEURS (D6 C), en copie, et sans plage quand elle est incomplète", async () => {
    const posees = [{ debut: 1, duree: 1, basse: 64, haute: 60 }, { debut: 2, duree: 1, basse: 60 }];
    const r = await selecteur.executer(ctxDEssai([fichierMidi()], {}, { data: { zonesSelectionnees: posees } }) as never);
    const zones = r.valeurs?.[1] as unknown[] | undefined;
    expect(zones).toEqual([{ debut: 1, duree: 1, basse: 60, haute: 64 }, { debut: 2, duree: 1 }]);
    expect(zones?.[0], "une copie : la sortie part au cache, détachée du nœud").not.toBe(posees[0]);
  });

  it("SANS FICHIER, quatre sorties vides", async () => {
    const r = await selecteur.executer(ctxDEssai([null], {}) as never);
    expect(r.valeurs).toEqual([null, null, null, null]);
  });
});
