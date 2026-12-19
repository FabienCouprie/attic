// audio/openutau/partition.test.ts — La partition écrite pour OpenUtau, sans binaire ni voix.
import { describe, expect, it } from "vitest";
import {
  construirePartition, decouperParoles, LANGUES_CHANT, PHONEMISEURS, TESSITURE_CHIAKI,
} from "./partition";
import type { Sequence } from "../sequence";

const sequence = (notes: { note: number; debut: number; fin: number; voix?: number }[], tempo?: number): Sequence => ({
  notes: notes.map((n) => ({ velocite: 90, ...n })),
  ...(tempo === undefined ? {} : { tempo }),
});

describe("decouperParoles", () => {
  it("coupe aux blancs ordinaires et garde les indications phonétiques entières", () => {
    expect(decouperParoles("bonjour   tout le monde")).toEqual(["bonjour", "tout", "le", "monde"]);
    expect(decouperParoles("bonjour[ b o n j o u r ] +")).toEqual(["bonjour[ b o n j o u r ]", "+"]);
  });

  it("ignore les blancs de bord et rend une liste vide pour un texte vide", () => {
    expect(decouperParoles("   \n\t ")).toEqual([]);
    expect(decouperParoles("  la  ")).toEqual(["la"]);
  });
});

describe("construirePartition", () => {
  it("traduit les secondes en tics de 480 par noire et pose le silence entre deux notes", () => {
    const r = construirePartition({
      sequence: sequence([
        { note: 60, debut: 0, fin: 0.6 },
        { note: 62, debut: 0.9, fin: 1.5 },
      ], 100),
      paroles: "bonjour monde",
      langue: "fr",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.partition.bpm).toBe(100);
    expect(r.partition.start).toBe(1920);
    expect(r.partition.singer).toBe("Chiaki");
    expect(r.partition.phonemizer).toBe(PHONEMISEURS.fr);
    // 0,6 s à 100 BPM = 480 tics ; 0,3 s de silence = 240 tics ; 0,6 s = 480 tics.
    expect(r.partition.notes).toEqual([[60, 480], { rest: 240 }, [62, 480]]);
    expect(r.partition.paroles).toEqual(["bonjour", "monde"]);
    expect(r.notes).toBe(2);
    expect(r.dureeSec).toBeCloseTo(1.5, 6);
  });

  it("laisse au pont les notes sans parole, sans rien inventer dans les paroles", () => {
    const r = construirePartition({
      sequence: sequence([{ note: 60, debut: 0, fin: 0.5 }, { note: 64, debut: 0.5, fin: 1 }]),
      paroles: "la",
      langue: "en",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.partition.notes).toEqual([[60, 480], [64, 480]]);
    expect(r.partition.paroles).toEqual(["la"]);
    expect(r.partition.phonemizer).toBe(PHONEMISEURS.en);
  });

  it("refuse un + en tête, qui ne prolonge aucune syllabe", () => {
    const deux = sequence([{ note: 60, debut: 0, fin: 1 }, { note: 62, debut: 1, fin: 2 }]);
    expect(construirePartition({ sequence: deux, paroles: "+ la", langue: "fr" }))
      .toEqual({ ok: false, code: "prolongation-en-tete" });
    expect(construirePartition({ sequence: deux, paroles: "la +", langue: "fr" }).ok).toBe(true);
  });

  it("refuse plus de paroles que de notes, sans en perdre une", () => {
    const r = construirePartition({
      sequence: sequence([{ note: 60, debut: 0, fin: 1 }]),
      paroles: "a b c",
      langue: "fr",
    });
    expect(r).toEqual({ ok: false, code: "trop-de-paroles", paroles: 3, notes: 1 });
  });

  it("refuse une séquence vide, absente, à plusieurs voix ou qui se chevauche", () => {
    expect(construirePartition({ sequence: null, paroles: "la", langue: "fr" })).toEqual({ ok: false, code: "sequence-absente" });
    expect(construirePartition({ sequence: sequence([]), paroles: "la", langue: "fr" })).toEqual({ ok: false, code: "sequence-vide" });
    expect(construirePartition({
      sequence: sequence([{ note: 60, debut: 0, fin: 1, voix: 0 }, { note: 64, debut: 1, fin: 2, voix: 1 }]),
      paroles: "la li", langue: "fr",
    })).toEqual({ ok: false, code: "plusieurs-voix" });
    expect(construirePartition({
      sequence: sequence([{ note: 60, debut: 0, fin: 1 }, { note: 64, debut: 0.5, fin: 1.5 }]),
      paroles: "la li", langue: "fr",
    })).toEqual({ ok: false, code: "notes-chevauchantes" });
  });

  it("refuse des paroles vides, une langue inconnue et une note hors de portée", () => {
    expect(construirePartition({ sequence: sequence([{ note: 60, debut: 0, fin: 1 }]), paroles: "  ", langue: "fr" }))
      .toEqual({ ok: false, code: "paroles-vides" });
    expect(construirePartition({ sequence: sequence([{ note: 60, debut: 0, fin: 1 }]), paroles: "la", langue: "de" }))
      .toEqual({ ok: false, code: "langue-inconnue", langue: "de" });
    expect(construirePartition({ sequence: sequence([{ note: 60, debut: 1, fin: 1 }]), paroles: "la", langue: "fr" }))
      .toEqual({ ok: false, code: "note-invalide" });
    expect(construirePartition({ sequence: sequence([{ note: 128, debut: 0, fin: 1 }]), paroles: "la", langue: "fr" }))
      .toEqual({ ok: false, code: "note-invalide" });
  });

  it("arrondit les microtons et compte ceux qui sortent de la tessiture conseillée", () => {
    const r = construirePartition({
      sequence: sequence([
        { note: 59.6, debut: 0, fin: 1 },
        { note: TESSITURE_CHIAKI[0] - 1, debut: 1, fin: 2 },
        { note: TESSITURE_CHIAKI[1] + 1, debut: 2, fin: 3 },
      ]),
      paroles: "la li lou",
      langue: "fr",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.microtons).toBe(1);
    expect(r.horsTessiture).toBe(2);
    expect((r.partition.notes[0] as [number, number])[0]).toBe(60);
  });

  it("garde le tempo de la séquence, et 120 BPM sans tempo déclaré", () => {
    const sans = construirePartition({ sequence: sequence([{ note: 60, debut: 0, fin: 1 }]), paroles: "la", langue: "fr" });
    expect(sans.ok && sans.partition.bpm).toBe(120);
    const avec = construirePartition({ sequence: sequence([{ note: 60, debut: 0, fin: 1 }], 90), paroles: "la", langue: "fr" });
    expect(avec.ok && avec.partition.bpm).toBe(90);
  });

  it("n'offre que les langues dont le phonémiseur est connu", () => {
    expect(LANGUES_CHANT).toEqual(["fr", "en"]);
  });
});
