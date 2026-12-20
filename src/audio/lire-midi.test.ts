// audio/lire-midi.test.ts — Un fichier MIDI abîmé se refuse, au lieu de se lire sans fin.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré le 2026-12-20 : une longueur abîmée faisait reculer
// l'analyseur, et 43 fichiers abîmés sur 600 se lisaient sans fin, jusqu'à figer la page.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseMidi as analyseurNu, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import { messageLisibleDeLAudio } from "./echecs-lisibles";
import { MidiIllisible, parseMidi } from "./lire-midi";

const PIANO = new Uint8Array(writeMidi({
  header: { format: 1, numTracks: 1, ticksPerBeat: 480 },
  tracks: [[
    { deltaTime: 0, meta: true, type: "trackName", text: "Piano" },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 60, velocity: 90 },
    { deltaTime: 480, type: "noteOff", channel: 0, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, meta: true, type: "endOfTrack" },
  ]],
}));

/**
 * Le même, la longueur du nom de sa piste abîmée en cinq octets. L'ANALYSEUR RECULE UNE FOIS, PUIS FINIT :
 * c'est le même défaut que la lecture sans fin, dans un fichier qui n'arrête pas les épreuves quand la
 * garde manque.
 */
const RECULE = new Uint8Array([...PIANO.subarray(0, 21), PIANO[21] + 4, ...PIANO.subarray(22, 25), 143, 255, 255, 255, 121, ...PIANO.subarray(26)]);

const refus = (octets: ArrayLike<number>): unknown => {
  try { return { lu: parseMidi(octets).tracks.map((p) => p.length) }; } catch (e) { return e; }
};

describe("un fichier MIDI abîmé", () => {
  it("UNE LONGUEUR QUI FAIT RECULER LA LECTURE SE REFUSE, là où l'analyseur nu la lit de travers", () => {
    expect(analyseurNu(RECULE).tracks[0].length, "ce fichier ne recule plus : le cas ne prouverait rien").toBe(7);
    const e = refus(RECULE);
    expect(e).toBeInstanceOf(MidiIllisible);
    expect((e as Error).message).toContain("A length goes back");
  });

  it("CE QUI N'EST PAS DU MIDI lève une erreur, et non un texte, et garde la cause de l'analyseur", () => {
    const e = refus(new TextEncoder().encode("ceci n'est pas un fichier MIDI"));
    expect(e).toBeInstanceOf(MidiIllisible);
    expect((e as Error).message).toContain("Bad MIDI file");
  });

  it("UN FICHIER SAIN QUI DÉPASSE LA PILE N'EST PAS DIT ILLISIBLE : son erreur passe telle quelle", () => {
    const long = new Uint8Array(writeMidi({
      header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
      tracks: [[{ deltaTime: 0, meta: true, type: "text", text: "a".repeat(1_000_000) }, { deltaTime: 0, meta: true, type: "endOfTrack" }]],
    }));
    const e = refus(long);
    expect(e).toBeInstanceOf(RangeError);
    expect(e).not.toBeInstanceOf(MidiIllisible);
  });

  it("LE REFUS SE DIT À LA PERSONNE, par le traducteur des échecs", () => {
    expect(messageLisibleDeLAudio(refus(RECULE))).toBe("Ce fichier MIDI ne se lit pas : il est abîmé, ou ce n'est pas un fichier MIDI.");
  });

  it("un fichier coupé rend encore ce qu'il porte", () => {
    expect(parseMidi(PIANO.subarray(0, PIANO.length - 8)).tracks[0].map((e) => e.type).slice(0, 2)).toEqual(["trackName", "noteOn"]);
  });
});

describe("un fichier MIDI sain", () => {
  it("SE LIT COMME L'ANALYSEUR NU LE LIT, les témoins du dépôt compris", () => {
    const dossier = join(__dirname, "temoins-soundhelix");
    const temoins = readdirSync(dossier).filter((f) => f.endsWith(".mid"));
    expect(temoins.length).toBeGreaterThan(3);
    for (const octets of [PIANO, ...temoins.map((f) => new Uint8Array(readFileSync(join(dossier, f))))]) {
      expect(parseMidi(octets)).toStrictEqual(analyseurNu(octets));
    }
  });

  it("les données d'un événement sont des octets ordinaires", () => {
    const sysEx = new Uint8Array(writeMidi({
      header: { format: 0, numTracks: 1, ticksPerBeat: 480 },
      tracks: [[{ deltaTime: 0, type: "sysEx", data: new Uint8Array([1, 2, 3]) } as never, { deltaTime: 0, meta: true, type: "endOfTrack" }]],
    }));
    const { data } = parseMidi(sysEx).tracks[0][0] as unknown as { data: Uint8Array };
    expect(Object.getPrototypeOf(data)).toBe(Uint8Array.prototype);
    expect([...data]).toEqual([1, 2, 3]);
  });
});

describe("la garde est sur tout le chemin", () => {
  it("AUCUN MODULE DE src/ N'APPELLE L'ANALYSEUR NU, celui-ci mis à part", () => {
    const src = join(__dirname, "..");
    const fichiers = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && statSync(join(src, f)).isFile());
    expect(fichiers.length, "aucun fichier lu : la garde ne garderait rien").toBeGreaterThan(500);
    const nus = fichiers.filter((f) => {
      const texte = readFileSync(join(src, f), "utf8");
      const statique = [...texte.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*"midi-file"/g)].some((m) => !m[1] && /(?<!type\s)\bparseMidi\b/.test(m[2]));
      return statique || /import\(\s*"midi-file"\s*\)|import\s+\*\s+as\s+\w+\s+from\s*"midi-file"/.test(texte);
    }).map((f) => relative(src, join(src, f)).replaceAll("\\", "/"));
    expect(nus).toEqual(["audio/lire-midi.ts"]);
  });
});
