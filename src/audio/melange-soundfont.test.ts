// audio/melange-soundfont.test.ts — Géométrie, poids, position et mélange du mélange SoundFont.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import {
  CENTRE_MELANGE, POINTS_MELANGE, TEXTE_POSITION_CENTRE, arrondirCoordonnee, empreinteOctets,
  formaterPosition, lirePosition, melangerCouches, poidsMelange, reglagesDesCouchesAJour,
  signatureDesCouches,
} from "./melange-soundfont";

function buffer(valeurs: number[][]): AudioBuffer {
  const longueur = Math.max(...valeurs.map((v) => v.length));
  const sortie = new AudioBuffer({ numberOfChannels: valeurs.length, length: longueur, sampleRate: 3000 });
  valeurs.forEach((canal, rang) => sortie.getChannelData(rang).set(canal));
  return sortie;
}

describe("le triangle du mélange SoundFont", () => {
  it("a trois points équilatéraux centrés sur le carré", () => {
    const [a, b, c] = POINTS_MELANGE;
    const distance = (p: typeof a, q: typeof a) => Math.hypot(p.x - q.x, p.y - q.y);
    expect(distance(a, b)).toBeCloseTo(distance(b, c), 6);
    expect(distance(b, c)).toBeCloseTo(distance(c, a), 6);
    expect((a.x + b.x + c.x) / 3).toBeCloseTo(CENTRE_MELANGE.x, 6);
    expect((a.y + b.y + c.y) / 3).toBeCloseTo(CENTRE_MELANGE.y, 6);
  });

  it("donne trois poids égaux au centre et un seul poids exact sur un sommet", () => {
    const centre = poidsMelange(CENTRE_MELANGE);
    expect(centre).toEqual([1 / 3, 1 / 3, 1 / 3]);
    expect(poidsMelange(POINTS_MELANGE[0])).toEqual([1, 0, 0]);
    expect(poidsMelange(POINTS_MELANGE[1])).toEqual([0, 1, 0]);
    expect(poidsMelange(POINTS_MELANGE[2])).toEqual([0, 0, 1]);
  });

  it("suit la distance inverse au carré et somme toujours à un", () => {
    const position = { x: 12.34, y: 87.65 };
    const poids = poidsMelange(position);
    const carres = POINTS_MELANGE.map((p) => (p.x - position.x) ** 2 + (p.y - position.y) ** 2);
    const attendus = carres.map((d2) => (1 / d2) / carres.reduce((s, v) => s + 1 / v, 0));
    for (let i = 0; i < 3; i++) expect(poids[i]).toBeCloseTo(attendus[i], 12);
    expect(poids[0] + poids[1] + poids[2]).toBeCloseTo(1, 12);
    expect(poids.every((p) => p >= 0)).toBe(true);

    const proche = poidsMelange({ x: POINTS_MELANGE[1].x + 1, y: POINTS_MELANGE[1].y });
    expect(proche[1]).toBeGreaterThan(0.99);
    expect(proche[0]).toBeLessThan(0.01);
    expect(proche[2]).toBeLessThan(0.01);
  });

  it("lit et écrit une position canonique, bornée au carré", () => {
    expect(TEXTE_POSITION_CENTRE).toBe("50:50");
    expect(formaterPosition({ x: 12.345, y: 130 })).toBe("12.35:100");
    expect(formaterPosition({ x: -5, y: 0 })).toBe("0:0");
    expect(lirePosition("25.5:75")).toEqual({ x: 25.5, y: 75 });
    expect(lirePosition("")).toEqual(CENTRE_MELANGE);
    expect(lirePosition("25")).toEqual(CENTRE_MELANGE);
    expect(lirePosition(":")).toEqual(CENTRE_MELANGE);
    expect(lirePosition("a:b")).toEqual(CENTRE_MELANGE);
    expect(arrondirCoordonnee(Number.NaN)).toBe(50);
  });
});

describe("le mélange des couches", () => {
  it("somme les couches pondérées sur la plus longue, complétée par des zéros", () => {
    const a = buffer([[1, 2, 3], [10, 20, 30]]);
    const b = buffer([[4, 5, 6, 7, 8], [-4, -5, -6, -7, -8]]);
    const sortie = melangerCouches([a, b], [0.25, 0.75]);
    expect(sortie.length).toBe(5);
    expect(sortie.numberOfChannels).toBe(2);
    expect([...sortie.getChannelData(0)]).toEqual([0.25 * 1 + 0.75 * 4, 0.25 * 2 + 0.75 * 5, 0.25 * 3 + 0.75 * 6, 0.75 * 7, 0.75 * 8]);
    expect([...sortie.getChannelData(1)]).toEqual([0.25 * 10 - 0.75 * 4, 0.25 * 20 - 0.75 * 5, 0.25 * 30 - 0.75 * 6, -0.75 * 7, -0.75 * 8]);
  });

  it("laisse une couche de poids nul sans effet", () => {
    const a = buffer([[1, 2]]);
    const b = buffer([[9, 9]]);
    const sortie = melangerCouches([a, b], [1, 0]);
    expect([...sortie.getChannelData(0)]).toEqual([1, 2]);
  });

  it("refuse un mélange sans couche ou sans poids correspondant", () => {
    expect(() => melangerCouches([], [])).toThrow();
    expect(() => melangerCouches([buffer([[1]])], [1, 0])).toThrow();
  });
});

describe("la signature des couches", () => {
  it("identifie le MIDI, le SoundFont, les sons et le volume, pas la position", () => {
    const midi = new Uint8Array([1, 2, 3]);
    const base = signatureDesCouches(midi, "banque", [0, 48, 73], 80);
    expect(signatureDesCouches(new Uint8Array([1, 2, 3]), "banque", [0, 48, 73], 80)).toBe(base);
    expect(signatureDesCouches(new Uint8Array([1, 2, 4]), "banque", [0, 48, 73], 80)).not.toBe(base);
    expect(signatureDesCouches(midi, "autre", [0, 48, 73], 80)).not.toBe(base);
    expect(signatureDesCouches(midi, "banque", [0, 48, 74], 80)).not.toBe(base);
    expect(signatureDesCouches(midi, "banque", [0, 48, 73], 20)).not.toBe(base);
    expect(empreinteOctets(new Uint8Array(0))).toBe("0-ztntfp");
  });

  it("reconnaît des couches rendues avec les réglages courants", () => {
    const reglages = { sons: [0, 48, 73], volume: 80 };
    expect(reglagesDesCouchesAJour(reglages, [0, 48, 73], 80)).toBe(true);
    expect(reglagesDesCouchesAJour(reglages, [0, 48, 74], 80)).toBe(false);
    expect(reglagesDesCouchesAJour(reglages, [0, 48, 73], 81)).toBe(false);
    expect(reglagesDesCouchesAJour(undefined, [0, 48, 73], 80)).toBe(false);
  });
});
