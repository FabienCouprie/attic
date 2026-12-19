// electron/openutau.test.ts — Les morceaux purs du pont OpenUtau : arguments, JSON, silence de tête.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const {
  argumentsUstx, argumentsRender, argumentsPhonemize, lireJsonDeJournal, messageEchec, rognerSilence,
} = createRequire(import.meta.url)("./openutau.cjs") as {
  argumentsUstx: (score: string, ustx: string) => string[];
  argumentsRender: (o: Record<string, unknown>) => string[];
  argumentsPhonemize: (ustx: string, voix: string) => string[];
  messageEchec: (resultat: unknown, journal: string) => string;
  lireJsonDeJournal: (journal: string) => { ok: boolean; [k: string]: unknown } | null;
  rognerSilence: (wav: Buffer, debutMs?: number) => Buffer;
};

describe("les arguments d'OpenUtau.Cli", () => {
  it("écrit le projet en mode par défaut, sans lire les préférences de l'application OpenUtau", () => {
    expect(argumentsUstx("score.json", "chant.ustx"))
      .toEqual(["ustx", "score.json", "--out", "chant.ustx", "--prefs", "default"]);
  });

  it("demande les phonèmes sur la voix installée, sans accepter d'erreur", () => {
    expect(argumentsPhonemize("mots.ustx", "Chiaki"))
      .toEqual(["phonemize", "mots.ustx", "--singer", "Chiaki", "--prefs", "default"]);
  });

  it("dit une seule fois un reproche qu'OpenUtau répète à chaque note", () => {
    const erreurs = Array.from({ length: 9 }, () => ({ lyric: "mot", message: 'Unrecognized phoneme "zzzz"' }));
    expect(messageEchec({ ok: false, errors: [...erreurs, { lyric: "la", message: "autre" }] }, "journal"))
      .toBe('mot : Unrecognized phoneme "zzzz"\nla : autre');
    expect(messageEchec(null, "journal")).toBe("journal");
  });

  it("rend au processeur, avec la hauteur chantée et les étapes demandées", () => {
    const args = argumentsRender({
      ustxPath: "chant.ustx", wavPath: "chant.wav", voix: "Chiaki",
      chargerHauteur: true, pas: 20, pasVariance: 40, pasHauteur: 10, graine: 7,
    });
    expect(args).toEqual([
      "render", "chant.ustx", "--out", "chant.wav", "--singer", "Chiaki", "--prefs", "default",
      "--load-pitch", "untuned", "--steps", "20", "--steps-variance", "40", "--steps-pitch", "10",
      "--seed", "7", "--runner", "cpu",
    ]);
  });

  it("passe --load-pitch none quand la hauteur chantée est décochée, et borne les nombres", () => {
    const args = argumentsRender({
      ustxPath: "u", wavPath: "w", voix: "v", chargerHauteur: false,
      pas: 0, pasVariance: 999, pasHauteur: -3, graine: 1000000,
    });
    expect(args).toContain("none");
    expect(args[args.indexOf("--steps") + 1]).toBe("20");
    expect(args[args.indexOf("--steps-variance") + 1]).toBe("200");
    expect(args[args.indexOf("--steps-pitch") + 1]).toBe("1");
    expect(args[args.indexOf("--seed") + 1]).toBe("1000000");
  });
});

describe("lireJsonDeJournal", () => {
  it("trouve l'objet JSON d'une ligne, parmi les logs", () => {
    const journal = "log libre\n{\"ok\":true,\"command\":\"render\",\"outputs\":[]}\nfin";
    expect(lireJsonDeJournal(journal)).toEqual({ ok: true, command: "render", outputs: [] });
  });

  it("rend le dernier objet porteur de ok, et ignore ce qui n'en est pas un", () => {
    const journal = "{\"ok\":false,\"errors\":[{\"message\":\"x\"}]}\n{\"autre\":1}\n{ pas du json }";
    expect(lireJsonDeJournal(journal)).toEqual({ ok: false, errors: [{ message: "x" }] });
    expect(lireJsonDeJournal("rien")).toBeNull();
  });

  it("garde le résultat complet à command plutôt que le résumé d'erreur de stderr qui le suit", () => {
    const complet = { ok: false, command: "render", errors: [{ lyric: "mot[zzzz]", message: "Unrecognized phoneme \"zzzz\"" }] };
    const resume = { ok: false, error: { code: "phoneme_errors", message: "1 phoneme(s) have errors" } };
    const journal = `${JSON.stringify(complet)}\n${JSON.stringify(resume)}`;
    expect(lireJsonDeJournal(journal)).toEqual(complet);
  });
});

function wavPcm16(samples: number[], sampleRate = 44100): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((s, i) => data.writeInt16LE(s, i * 2));
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

describe("rognerSilence", () => {
  it("retire les échantillons nuls de tête et corrige les deux tailles du WAV", () => {
    const source = wavPcm16([0, 0, 0, 0, 120, -200, 300]);
    const coupe = rognerSilence(source);
    expect(coupe.readUInt32LE(40)).toBe(3 * 2);
    expect(coupe.readUInt32LE(4)).toBe(coupe.length - 8);
    expect(coupe.readInt16LE(44)).toBe(120);
    expect(coupe.length).toBe(source.length - 4 * 2);
  });

  it("coupe à l'instant du premier phonème quand OpenUtau le donne", () => {
    const source = wavPcm16([0, 0, 0, 120, -200, 300], 1000);
    const coupe = rognerSilence(source, 4);
    expect(coupe.readUInt32LE(40)).toBe(2 * 2);
    expect(coupe.readInt16LE(44)).toBe(-200);
  });

  it("ne touche pas un WAV qui commence déjà par du son, ni ce qui n'est pas un WAV PCM 16 bits", () => {
    const plein = wavPcm16([10, 20, 30]);
    expect(rognerSilence(plein)).toBe(plein);
    const autre = Buffer.from("pas un wav");
    expect(rognerSilence(autre)).toBe(autre);
    const muet = wavPcm16([0, 0, 0]);
    expect(rognerSilence(muet)).toBe(muet);
  });
});
