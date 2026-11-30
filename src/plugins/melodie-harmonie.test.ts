// plugins/melodie-harmonie.test.ts — Le nœud « Mélodie sur l'harmonie » : branché sur l'harmonie du
// nœud du lot 1, il rend une mélodie dans la plage, qui revient avec sa section, à la graine près.
//
// Ce que la marche garantit est éprouvé par la loi dans `audio/soundhelix-melodie.test.ts`. Ici on
// vérifie le CÂBLAGE : le fichier, la plage et la transposition, les retours de section, la matrice,
// l'entrée « Motif », la graine, et la faute dans les deux langues.

import { parseMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import { lancerFiche } from "../audio/lancer-fiche";
import { fiches as fichesHarmonie } from "./harmonie-motifs";
import { fiches } from "./melodie-harmonie";

const fiche = fiches.find((f) => f.id === "melodie-harmonie")!;
const ficheHarmonie = fichesHarmonie.find((f) => f.id === "harmonie-motifs")!;

/** Huit sections d'une mesure : la mineur et fa, puis do et sol, quatre fois. */
async function harmonie(): Promise<File> {
  return (await lancerFiche(ficheHarmonie, { "Motifs d'accords": "Am/2,F/2,+C/2,G/2", Mesures: 8, "Tics par temps": "4",
    "Renversement au plus proche": 0 }, { entrees: [] })).valeurs[0] as File;
}

/** Les départs d'un fichier : [tic, hauteur]. */
async function departs(v: unknown): Promise<number[][]> {
  const midi = parseMidi(new Uint8Array(await (v as File).arrayBuffer()));
  let tic = 0;
  const out: number[][] = [];
  for (const e of midi.tracks[0]) { tic += e.deltaTime; if (e.type === "noteOn") out.push([tic, e.noteNumber]); }
  return out;
}

describe("le nœud Mélodie sur l'harmonie", () => {
  it("rend une mélodie dans la plage, qui revient avec sa section, et la graine fixe le tirage", async () => {
    const h = await harmonie();
    const r = await lancerFiche(fiche, { "Mélodies par section": "1", "Hauteur min": 0, "Hauteur max": 12, Transposition: 12, Graine: 3 },
      { entrees: [h, null, null] });
    expect(r.erreurRendue).toBe(false);
    const d = await departs(r.valeurs[0]);
    expect(d.length).toBeGreaterThan(16);
    for (const [, p] of d) { expect(p).toBeGreaterThanOrEqual(72); expect(p).toBeLessThanOrEqual(84); }
    // Une mélodie par sorte : la troisième section, la mineur et fa comme la première, la rejoue.
    const section = (k: number) => d.filter(([t]) => t >= 16 * k && t < 16 * (k + 1)).map(([t, p]) => [t - 16 * k, p]);
    expect(section(2)).toEqual(section(0));
    expect(section(3)).toEqual(section(1));
    expect(r.message).toBe(`${d.length} notes · graine 3`);
    expect((await lancerFiche(fiche, { Graine: 3 }, { entrees: [h, null, null] })).valeurs[0]).not.toBe(undefined);
    const a = await departs((await lancerFiche(fiche, { Graine: 5 }, { entrees: [h, null, null] })).valeurs[0]);
    const b = await departs((await lancerFiche(fiche, { Graine: 5 }, { entrees: [h, null, null] })).valeurs[0]);
    expect(a).toEqual(b);
    expect(await departs((await lancerFiche(fiche, { Graine: 6 }, { entrees: [h, null, null] })).valeurs[0])).not.toEqual(a);
  });

  it("deux mélodies par sorte alternent aux retours", async () => {
    const r = await lancerFiche(fiche, { "Mélodies par section": "2", Graine: 4 }, { entrees: [await harmonie(), null, null] });
    const d = await departs(r.valeurs[0]);
    const section = (k: number) => d.filter(([t]) => t >= 16 * k && t < 16 * (k + 1)).map(([t, p]) => [t - 16 * k, p]);
    expect(section(4)).toEqual(section(0));
    expect(section(2)).not.toEqual(section(0));
  });

  it("suit la matrice, et prend le rythme sur son entrée", async () => {
    const h = await harmonie();
    const r = await lancerFiche(fiche, { Voix: "chant" }, { entrees: [h, "chant  x.x.x.x.", "#/16"] });
    const d = await departs(r.valeurs[0]);
    expect(d.map(([t]) => t)).toEqual([0, 32, 64, 96]);
    expect(r.message).toMatch(/voix « chant »/);
  });

  it("à Majeur sur Do, la marche reste celle des notes blanches, note pour note", async () => {
    // Le défaut de « Gamme » et de « Tonique » est la marche d'avant : un graphe enregistré sans
    // eux, et chaque voix que pose le compositeur, rendent la même mélodie.
    const h = await harmonie();
    for (const graine of [1, 2, 3, 4, 5]) {
      const sans = await departs((await lancerFiche(fiche, { Graine: graine }, { entrees: [h, null, null] })).valeurs[0]);
      const dits = await departs((await lancerFiche(fiche, { Graine: graine, Gamme: "majeur", Tonique: "0" }, { entrees: [h, null, null] })).valeurs[0]);
      expect(dits, `graine ${graine}`).toEqual(sans);
      expect(sans.filter(([, p]) => [1, 3, 6, 8, 10].includes(p % 12)), `graine ${graine}`).toEqual([]);
    }
  });

  it("une gamme posée sur sa tonique : la gamme Blues sur Sol fait entendre le ré bémol, et + ne sort pas d'elle", async () => {
    // Le motif n'avance que par +, sauf la première note de chaque section, une note de l'accord.
    const h = await harmonie();
    const BLUES_SUR_SOL = [7, 10, 0, 1, 2, 5];
    const pas = await Promise.all([1, 2, 3, 4].map(async (graine) => (await departs((await lancerFiche(fiche,
      { Graine: graine, Gamme: "blues", Tonique: "7", "Mélodies par section": "1" }, { entrees: [h, null, "+/2"] })).valeurs[0]))
      .filter(([t]) => t % 16 !== 0).map(([, p]) => p % 12)));
    const toutes = pas.flat();
    expect(toutes.length).toBeGreaterThan(100);
    expect(toutes.filter((c) => !BLUES_SUR_SOL.includes(c))).toEqual([]);
    expect(toutes.filter((c) => c === 1).length, "le ré bémol, quinte diminuée de sol").toBeGreaterThan(0);
    // La tonique seule déplace la gamme : Majeur sur Ré joue fa dièse et do dièse.
    const re = (await departs((await lancerFiche(fiche, { Graine: 1, Tonique: "2" }, { entrees: [h, null, "+/2"] })).valeurs[0]))
      .filter(([t]) => t % 16 !== 0).map(([, p]) => p % 12);
    expect(re.filter((c) => c === 6 || c === 1).length).toBeGreaterThan(0);
    expect(re.filter((c) => [0, 3, 5, 8, 10].includes(c))).toEqual([]);
  });

  it("une faute se dit : des pas illisibles, une voix absente", async () => {
    const h = await harmonie();
    const pas = await lancerFiche(fiche, { Pas: "1,a" }, { entrees: [h, null, null] });
    expect(pas.erreurRendue).toBe(true);
    expect(pas.message).toMatch(/illisibles/);
    const voix = await lancerFiche(fiche, { Voix: "chant" }, { entrees: [h, "basse  xxxxxxxx", null] });
    expect(voix.message).toMatch(/pas de voix « chant »/);
  });
});
