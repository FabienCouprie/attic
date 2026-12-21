// audio/soundhelix-mesure.test.ts — Un morceau en 6/8 ou en 12/8 s'annonce sous sa mesure, à la même
// vitesse qu'avant, et toute voix qui relit l'harmonie y retrouve ses temps et sa grille.
//
// CE QUE FABIEN A RELEVÉ le 2026-12-21 : « Composer à la SoundHelix » jouait du ternaire et l'écrivait en
// 2/4 ou en 4/4. Les graphes entiers sont donc joués ici, chaque voix relue dans son fichier.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { composer, grooveDuTemps, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { type FicheJouable, finDeChaine, jouerVers } from "./compositeur-jeu";
import { GROOVES, type Mesure } from "./compositeur-styles";
import { parseMidi } from "./lire-midi";
import { placerAuGroove } from "./soundhelix-batterie";
import { enteteDeMesure, grilleDuTemps, mesureLue, ticsParNoire } from "./soundhelix-mesure";
import { lireHarmonie } from "./soundhelix-midi";

const fiches = new Map((toutesLesFiches as (FicheJouable & { parametres: ParametreDef[] })[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = { parametres: (id) => fiches.get(id)?.parametres, canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v) };

const octetsDe = async (v: unknown) => new Uint8Array(await (v as File).arrayBuffer());

/** Ce qu'un fichier annonce, et sa longueur en secondes sous son premier tempo. */
async function lu(v: unknown) {
  const midi = parseMidi(await octetsDe(v));
  const evts = midi.tracks.flat();
  const s = evts.find((e) => e.type === "timeSignature");
  const t = evts.find((e) => e.type === "setTempo");
  const tics = Math.max(...midi.tracks.map((p) => p.reduce((somme, e) => somme + e.deltaTime, 0)));
  const usParNoire = t?.type === "setTempo" ? t.microsecondsPerBeat : 500_000;
  return {
    signature: s?.type === "timeSignature" ? `${s.numerator}/${s.denominator}` : "aucune",
    secondes: ((tics / (midi.header.ticksPerBeat ?? 480)) * usParNoire) / 1e6,
  };
}

describe("l'en-tête d'un morceau", () => {
  it("binaire, le temps est une noire, et rien ne change", () => {
    const m = { ticsParTemps: 4, tempo: 120, tempsParMesure: 3 };
    expect(ticsParNoire(m)).toBe(4);
    expect(enteteDeMesure(m)).toEqual([
      { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
      { deltaTime: 0, meta: true, type: "timeSignature", numerator: 3, denominator: 4, metronome: 24, thirtyseconds: 8 },
    ]);
  });

  it("ternaire, deux temps à 80 s'écrivent 6/8, à 120 noires par minute, quatre tics par noire", () => {
    const m = { ticsParTemps: 6, tempo: 80, tempsParMesure: 2, ternaire: true };
    expect(ticsParNoire(m)).toBe(4);
    expect(enteteDeMesure(m)).toEqual([
      { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
      { deltaTime: 0, meta: true, type: "timeSignature", numerator: 6, denominator: 8, metronome: 36, thirtyseconds: 8 },
    ]);
  });

  it.each([[2, 6], [3, 3], [4, 12], [6, 6], [8, 24], [12, 12]])("ternaire, une grille de %i tics en compte %i, et se relit", (demandee, tenue) => {
    expect(grilleDuTemps(demandee, true)).toBe(tenue);
    expect(grilleDuTemps(demandee, false)).toBe(demandee);
    const m = { ticsParTemps: tenue, tempo: 90, tempsParMesure: 4, ternaire: true };
    const [, signature] = enteteDeMesure(m);
    if (signature.type !== "timeSignature") throw new Error("aucune signature");
    expect(mesureLue(ticsParNoire(m), 135, signature)).toEqual(m);
  });

  it("UN 6/8 VENU D'AILLEURS, au métronome d'une noire, garde la lecture d'un temps par noire", () => {
    expect(mesureLue(480, 120, { numerator: 6, denominator: 8, metronome: 24 }))
      .toEqual({ ticsParTemps: 480, tempo: 120, tempsParMesure: 6, ternaire: false });
    expect(mesureLue(480, 120, null)).toEqual({ ticsParTemps: 480, tempo: 120, tempsParMesure: 4, ternaire: false });
  });
});

describe("les morceaux de « Composer à la SoundHelix »", () => {
  const CAS: [string, Mesure, number][] = [["blues", "12/8", 4], ["ballade", "12/8", 4], ["rock", "12/8", 4], ["marche", "6/8", 2], ["valse", "3/4", 3]];

  it.each(CAS)("%s en %s : l'harmonie, chaque voix et le morceau s'annoncent sous cette mesure, à leur durée", async (style, mesure, temps) => {
    const c = composer(retoucher(reglagesDuStyle(style, 5), { mesure, longueur: "courte" }));
    expect(c.ecarts).toEqual([]);
    const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    const jeu = await jouerVers(g, fiches, ["groove"]);
    expect(jeu.fautes).toEqual([]);

    const tempo = Number(g.noeuds.find((n) => n.cle === "harmonie")!.parametres["Tempo"]);
    const h = lireHarmonie(await octetsDe(jeu.valeurs.get("harmonie")![0]));
    expect([h.tempsParMesure, h.ticsParTemps, h.ternaire]).toEqual([temps, temps === 3 ? 4 : 6, temps !== 3]);
    expect(h.tempo).toBeCloseTo(tempo, 3);

    const cles = ["harmonie", ...g.voix.map((v) => finDeChaine(g, v.role)!), "melange", "groove"];
    const voulue = (64 * temps * 60) / tempo;
    for (const cle of cles) {
      const f = await lu(jeu.valeurs.get(cle)![0]);
      expect(f.signature, cle).toBe(mesure);
      expect(Math.abs(f.secondes - voulue), `${cle} : ${f.secondes} s pour ${voulue}`).toBeLessThan(0.002);
    }
  });

  it("LE GROOVE D'UN TEMPS TERNAIRE pose chaque note où deux pas par temps la posaient", () => {
    for (const g of Object.values(GROOVES)) {
      const pas = (t: { valeurs: string }) => t.valeurs.split(",").map(Number);
      const ecrit = grooveDuTemps(g, true);
      // Un temps de 720 tics, une noire de 480 : l'ancien pas divisait le temps, le nouveau divise la noire.
      for (let t = 0; t <= 2880; t += 60) {
        expect(placerAuGroove(t, 480 / Number(ecrit.tics), pas(ecrit)), `${g.valeurs} à ${t}`).toBe(placerAuGroove(t, 720 / Number(g.tics), pas(g)));
      }
      expect(grooveDuTemps(g, false)).toEqual(g);
    }
  });
});
