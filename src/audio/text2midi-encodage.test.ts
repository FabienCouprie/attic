// audio/text2midi-encodage.test.ts — L'encodeur REMI de text2midi rend, jeton pour jeton, ce que rend miditok.
//
// LES CAS VIENNENT DE MIDITOK 3.0.3 LUI-MÊME (`text2midi-encodage.miditok.json`, tiré par
// `cas-encodage.py`, voir l'en-tête de ce fichier pour leurs quatre familles) : chaque partition y est
// écrite telle que l'encodeur la reçoit, et la suite que miditok en a tirée l'accompagne. Une seule
// différence de jeton fait tomber le cas, et le message dit où.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { encoderRemi, plusProche, type PartitionAEncoder } from "./text2midi-encodage";
import { decoderRemi } from "./text2midi-remi";
import { VOCABULAIRE_TEXT2MIDI_ESSAI } from "./text2midi-essai";

interface EntreeDuCas {
  tpq: number;
  pistes: { programme: number; batterie: boolean; notes: [number, number, number, number][] }[];
  tempos: [number, number][];
  mesures: [number, number, number][];
}
interface Cas { id: string; entree: EntreeDuCas; jetons?: string[]; melee?: boolean }

const { cas } = JSON.parse(readFileSync(new URL("./text2midi-encodage.miditok.json", import.meta.url), "utf8")) as { cas: Cas[] };

const partition = (e: EntreeDuCas): PartitionAEncoder => ({
  ticsParNoire: e.tpq,
  pistes: e.pistes.map((p) => ({
    programme: p.programme, batterie: p.batterie,
    notes: p.notes.map(([debut, duree, hauteur, velocite]) => ({ debut, duree, hauteur, velocite })),
  })),
  tempos: e.tempos.map(([tic, bpm]) => ({ tic, bpm })),
  mesures: e.mesures.map(([tic, numerateur, denominateur]) => ({ tic, numerateur, denominateur })),
});

/** Le premier écart entre deux suites, avec ce qui l'entoure. */
function premierEcart(a: readonly string[], b: readonly string[]): string | null {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return `au jeton ${i} : ${a.slice(Math.max(0, i - 4), i + 3).join(" ")}  ≠ miditok  ${b.slice(Math.max(0, i - 4), i + 3).join(" ")}`;
  }
  return null;
}

describe("l'encodeur REMI de text2midi, contre miditok", () => {
  it("les cas couvrent les quatre familles", () => {
    const familles = new Set(cas.map((c) => c.id.split("-")[0]));
    expect([...familles].filter((f) => ["choral", "lot0", "hasard"].includes(f)).sort()).toEqual(["choral", "hasard", "lot0"]);
    expect(cas.filter((c) => c.jetons).length).toBeGreaterThan(40);
  });

  it.each(cas.filter((c) => c.jetons).map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const rendu = encoderRemi(partition(c.entree));
    expect(premierEcart(rendu, c.jetons!)).toBe(null);
  });

  it.each(cas.filter((c) => c.melee).map((c) => [c.id, c] as const))("%s : des mesures en x/4 et en x/8 ensemble sont refusées", (_id, c) => {
    expect(() => encoderRemi(partition(c.entree))).toThrow(/dénominateurs 4 et 8/);
  });

  it("n'écrit que des jetons du vocabulaire", () => {
    const vocabulaire = new Set(VOCABULAIRE_TEXT2MIDI_ESSAI);
    const hors = cas.filter((c) => c.jetons).flatMap((c) => encoderRemi(partition(c.entree)).filter((j) => !vocabulaire.has(j)));
    expect([...new Set(hors)]).toEqual([]);
  });

  it("rend une suite que le décodage relit en la même musique", () => {
    // LA SUITE ELLE-MÊME NE REVIENT PAS TOUJOURS : à une même attaque, les notes vont piste par piste,
    // et le décodage range les pistes dans l'ordre où il les rencontre, qui n'est pas celui du flux.
    // Ce qui revient, c'est la musique : les mêmes notes, instrument par instrument.
    const notes = (jetons: readonly string[]) => decoderRemi(jetons).pistes
      .map((p) => `${p.batterie ? "batterie" : p.programme} : ${p.notes.map((n) => `${n.debut}.${n.hauteur}.${n.velocite}.${n.duree}`).sort().join(" ")}`)
      .sort();
    for (const c of cas.filter((x) => x.jetons && x.id.startsWith("lot0"))) {
      const encore = encoderRemi({ ...decoderRemi(c.jetons!), ticsParNoire: 24 });
      expect(notes(encore), c.id).toEqual(notes(c.jetons!));
    }
  });
});

describe("le plus proche, à la façon de miditok", () => {
  it("prend le plus grand à égalité de distance", () => {
    expect(plusProche([79, 83], 81)).toBe(83);
    expect(plusProche([12, 15], 13)).toBe(12);
    expect(plusProche([12, 15], 14)).toBe(15);
    expect(plusProche([3, 7], 0)).toBe(3);
    expect(plusProche([3, 7], 200)).toBe(7);
  });
});
