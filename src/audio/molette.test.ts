// audio/molette.test.ts — Le pitch bend suivi pendant toute la note, de l'octet jusqu'au son.
//
// LE MANQUE, RELEVÉ LE 2026-12-20. La lecture ne prenait l'écart du pitch bend qu'au départ de chaque
// note : un glissando, un vibrato ou un retour au centre pendant qu'elle sonnait n'arrivait nulle part,
// et la note tenait jusqu'au bout la hauteur de son attaque. Sur un fichier sur vingt du Lakh, 0,676 %
// des notes entendaient la molette bouger pendant leur tenue. Ces cas tiennent la courbe que la note
// porte désormais (`Note.molette`) : sa lecture, ce que deviennent une séquence, une réflexion, un
// étirement, un fichier écrit et un arpège, et le son du SoundFont.
import "node-web-audio-api/polyfill.js";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { analyserMidi, midiDuFichier } from "./midi";
import { notesVersFichierMidi } from "./midi-ecriture";
import { lireMidiEnSequence } from "./midi-lecture-sequence";
import { arpegerMidi } from "./midi-arpege";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { refleterNotes } from "./harmonie-negative";
import { etirerNotes } from "./vitesse-midi";
import { ecartA, ecartDe, hauteurJouee, type Note } from "./note";
import { picEnCents } from "./pic-en-cents-essai";
import { analyserSF2 } from "./soundfont";

const FLUIDR3 = fileURLToPath(new URL("../../public/sf2/FluidR3_GM.sf2", import.meta.url));

type Evt = Record<string, unknown> & { tick: number };

/** Un fichier d'une piste, à 120 à la noire et 480 tics par noire : une seconde vaut 960 tics. */
function fichier(evenements: Evt[]): Uint8Array {
  const tries = [...evenements].sort((a, b) => a.tick - b.tick);
  let avant = 0;
  const piste = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    ...tries.map(({ tick, ...e }) => { const d = tick - avant; avant = tick; return { deltaTime: d, ...e }; }),
    { deltaTime: 0, type: "endOfTrack" },
  ];
  return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}
const on = (tick: number, note: number, channel = 0): Evt => ({ tick, type: "noteOn", channel, noteNumber: note, velocity: 100 });
const off = (tick: number, note: number, channel = 0): Evt => ({ tick, type: "noteOff", channel, noteNumber: note, velocity: 0 });
const bend = (tick: number, value: number, channel = 0): Evt => ({ tick, type: "pitchBend", channel, value });
const lire = async (octets: Uint8Array) => analyserMidi(await midiDuFichier(new Blob([octets as BlobPart]))).notes;

describe("la lecture : chaque note porte la courbe de son canal après son attaque", () => {
  it("un changement pendant la tenue, et un autre dans la seconde qui suit la fin", async () => {
    // Un la tenu deux secondes, la molette à +1 demi-ton à une seconde, au centre à 2,5 s, à −1 à 3,5 s.
    const [n] = await lire(fichier([on(0, 69), bend(960, 4096), off(1920, 69), bend(2400, 0), bend(3360, -4096)]));
    expect(n.ecart).toBeUndefined();
    // LE DERNIER CHANGEMENT TOMBE APRÈS LA SECONDE DE RELÂCHEMENT : il n'est plus à la note.
    expect(n.molette).toEqual([{ instant: 1, ecart: 1 }, { instant: 2.5, ecart: 0 }]);
    expect([ecartA(n, 0.5), ecartA(n, 1), ecartA(n, 2.4), ecartA(n, 2.5)]).toEqual([0, 1, 1, 0]);
  });

  it("deux changements du même tick n'en font qu'un, le dernier ; un changement sans effet n'est pas écrit", async () => {
    const [n] = await lire(fichier([bend(0, 2048), on(0, 69), bend(480, 4096), bend(480, 2048), bend(960, 4096), off(1920, 69)]));
    expect(n.ecart).toBe(0.5);
    expect(n.molette).toEqual([{ instant: 1, ecart: 1 }]);
  });

  it("une note dont la molette ne bouge pas reste celle d'avant, sans le champ", async () => {
    const notes = await lire(fichier([bend(0, 2048), on(0, 69), off(960, 69), on(0, 60, 1), off(960, 60, 1), bend(3000, 0)]));
    expect(notes).toEqual([
      { note: 69, velocite: 100, debut: 0, fin: 1, canal: 0, ecart: 0.5 },
      { note: 60, velocite: 100, debut: 0, fin: 1, canal: 1 },
    ]);
  });
});

describe("la courbe suit la note", () => {
  const note: Note = { note: 69, velocite: 100, debut: 1, fin: 3, ecart: 0.5, molette: [{ instant: 1, ecart: 1.5 }] };

  it("une recopie champ par champ la garde", () => {
    expect(ecartDe(note)).toEqual({ ecart: 0.5, molette: [{ instant: 1, ecart: 1.5 }] });
  });

  it("une séquence range l'écart d'attaque dans la touche, et la courbe se compte depuis elle", async () => {
    const octets = fichier([bend(0, 1024), on(0, 69), bend(960, 4096), off(1920, 69)]);
    const { sequence } = await lireMidiEnSequence(new File([octets as BlobPart], "a.mid"));
    const [n] = sequence!.notes;
    expect(n.note).toBe(69.25);
    expect(n.ecart).toBeUndefined();
    expect(n.molette).toEqual([{ instant: 1, ecart: 0.75 }]);
  });

  it("une réflexion retourne la courbe, et un étirement en divise les instants", () => {
    const [r] = refleterNotes([note], 0, "registre");
    expect([r.ecart, r.molette]).toEqual([-0.5, [{ instant: 1, ecart: -1.5 }]]);
    const { notes: [e] } = etirerNotes([note], 2);
    expect(e.molette).toEqual([{ instant: 0.5, ecart: 1.5 }]);
  });
});

describe("le fichier écrit", () => {
  it("la courbe s'écrit après le départ et se relit telle quelle", async () => {
    const ecrit = notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 2, molette: [{ instant: 1, ecart: 1 }, { instant: 1.5, ecart: -0.5 }] }], 120);
    const [n] = await lire(new Uint8Array(await ecrit.arrayBuffer()));
    expect([n.note, n.ecart, n.molette]).toEqual([69, undefined, [{ instant: 1, ecart: 1 }, { instant: 1.5, ecart: -0.5 }]]);
  });

  it("le relâchement d'une note ne tourne pas la molette quand une autre sonne", async () => {
    // La première finit à une seconde, sa courbe change à 1,5 s ; la seconde sonne de 1,2 à 2,5 s.
    const ecrit = notesVersFichierMidi([
      { note: 60, velocite: 100, debut: 0, fin: 1, molette: [{ instant: 1.5, ecart: 2 }] },
      { note: 64, velocite: 100, debut: 1.2, fin: 2.5 },
    ], 120);
    const notes = await lire(new Uint8Array(await ecrit.arrayBuffer()));
    expect(notes.find((n) => n.note === 64)?.molette).toBeUndefined();
  });
});

describe("l'arpège", () => {
  it("chaque note arpégée part à la hauteur que la molette donne à sa source à cet instant", async () => {
    // Un do tenu deux secondes, la molette à +1 demi-ton à une seconde ; une note arpégée par noire.
    const source = fichier([on(0, 60), bend(960, 4096), off(1920, 60)]);
    const arpege = await arpegerMidi(new File([source as BlobPart], "a.mid"), "Droit", "montant", "1/4", 1, 100);
    const notes = await lire(new Uint8Array(await arpege.arrayBuffer()));
    expect(notes.map((n) => [n.debut, hauteurJouee(n)])).toEqual([[0, 60], [0.5, 60], [1, 61], [1.5, 61]]);
  });
});

/** La hauteur d'une tranche du son, en cents au-dessus de 440 Hz, cherchée à trente cents de `centre`. */
function hauteurEntre(son: AudioBuffer, de: number, a: number, centre: number): number {
  const x = son.getChannelData(0).slice(Math.floor(de * son.sampleRate), Math.floor(a * son.sampleRate));
  return picEnCents(x, son.sampleRate, 440, centre - 30, centre + 30);
}

describe("le son du SoundFont", () => {
  it.skipIf(!existsSync(FLUIDR3))("la seconde moitié de la note sonne un demi-ton plus haut, à moins d'un demi-cent", async () => {
    // UN SON TENU ET UNE MESURE RELATIVE : le même rendu sans changement de molette retire l'accord de
    // l'échantillon. « Square Lead » ne bouge pas de lui-même ; l'orgue d'église de FluidR3 dérive de
    // neuf cents en une seconde sans molette, ses couches battant entre elles.
    const sf2 = analyserSF2(readFileSync(FLUIDR3).buffer as ArrayBuffer);
    const rendre = (valeur: number) =>
      rendreMidiDepuisBytes(fichier([on(0, 69), bend(960, valeur), off(1920, 69)]), "SoundFont", 80, 80, 0, undefined, sf2);
    const [avec, sans] = [await rendre(4096), await rendre(0)];
    expect(hauteurEntre(avec, 0.25, 0.75, 0)).toBe(hauteurEntre(sans, 0.25, 0.75, 0));
    const ecart = hauteurEntre(avec, 1.25, 1.75, 100) - hauteurEntre(sans, 1.25, 1.75, 0);
    expect(Math.abs(ecart - 100), `${ecart.toFixed(3)} cents`).toBeLessThan(0.5);
  }, 120_000);
});
