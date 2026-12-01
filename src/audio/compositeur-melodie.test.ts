// audio/compositeur-melodie.test.ts — Le rythme que la mélodie de chaque style JOUE par défaut.
//
// Décision F4 du 2026-12-01 (« Option 2 ») : les exemples officiels de SoundHelix tirent le rythme de leur
// mélodie, de 5 à 7,4 notes par mesure jouée et de 4 à 12 rythmes de mesure par morceau ; la nôtre
// reprenait à chaque section le motif régulier de son style, 4,4 notes par quatre temps en moyenne et
// un ou deux rythmes. Au rythme « Du style », elle tire maintenant le sien mesure par mesure parmi les
// mesures que le style écrit à Régulier, Syncopé et Dense. Mesuré sur 16 styles et 4 graines : 5,0 notes
// par quatre temps, et 3 rythmes de mesure par morceau.
//
// LE GARDE JOUE CHAQUE STYLE JUSQU'AU MÉLANGEUR et lit les départs des notes de la mélodie, mesure par
// mesure. Les mesures écrites se coupent ici, à part du code qui les coupe pour le nœud.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { COMMUNS, MESURES, type NiveauRythme, STYLES, type VoixStyle, styleDe } from "./compositeur-styles";
import { fragmentsTires } from "./compositeur-tirages";

const fragmentsDeLaMelodie = (rythmes: VoixStyle["rythmes"], ticsParMesure: number) => fragmentsTires(rythmes, ticsParMesure, COMMUNS.tirages.melodie!);
import { lireMotif, ticsDuMotif } from "./soundhelix-motifs";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const ticsDe = (entree: string) => ticsDuMotif(lireMotif(entree, { jokers: "+#*", velociteMax: 1000, ticsParTemps: 4 }));

/** Les départs de chaque mesure d'un motif écrit, en douzièmes de temps depuis la barre. */
function departsEcrits(motif: string, ticsParTemps: number, ticsParMesure: number): string[] {
  const mesures = new Map<number, number[]>();
  let t = 0;
  for (const e of motif.split(",").map((x) => x.trim()).filter((x) => x !== "")) {
    const k = Math.floor(t / ticsParMesure);
    if (!mesures.has(k)) mesures.set(k, []);
    if (!e.startsWith("-")) mesures.get(k)!.push(Math.round(((t - k * ticsParMesure) * 12) / ticsParTemps));
    t += ticsDe(e);
  }
  return [...mesures.values()].map((d) => d.join("."));
}

/** Les départs que la mélodie joue, mesure par mesure, en douzièmes de temps depuis la barre. */
async function departsJoues(g: GrapheBati, tempsParMesure: number): Promise<string[]> {
  const jeu = await jouerJusquAuMelange(g, fiches);
  expect(jeu.fautes).toEqual([]);
  const mesures = new Map<number, Set<number>>();
  for (const n of await notesDuRole(jeu, g, "melodie")) {
    const k = Math.floor(n.temps / tempsParMesure + 1e-9);
    if (!mesures.has(k)) mesures.set(k, new Set());
    mesures.get(k)!.add(Math.round((n.temps - k * tempsParMesure) * 12));
  }
  return [...mesures.values()].map((d) => [...d].sort((a, b) => a - b).join("."));
}

const sousNoeud = (g: GrapheBati, cle: string) => g.noeuds.find((n) => n.cle === cle);

describe("le rythme de la mélodie", () => {
  it("LES RYTHMES DE MÉLODIE DE CHAQUE STYLE SE COUPENT NET À LA BARRE, à chaque mesure qu'il accepte", () => {
    const coupes: string[] = [];
    for (const s of STYLES) {
      const variantes: [string, VoixStyle["rythmes"]][] = [[s.mesure, s.voix.melodie?.rythmes],
        ...Object.entries(s.mesures ?? {}).map(([m, v]): [string, VoixStyle["rythmes"]] => [m, v?.voix.melodie?.rythmes ?? s.voix.melodie?.rythmes])];
      for (const [mesure, rythmes] of variantes) {
        const { temps, tics } = MESURES[mesure as keyof typeof MESURES];
        if (fragmentsDeLaMelodie(rythmes, temps * Number(tics)) === null) coupes.push(`${s.id} ${mesure}`);
      }
    }
    expect(coupes).toEqual([]);
  });

  it("LES FRAGMENTS DU TANGO : A le régulier et le syncopé, B le dense, C le syncopé", () => {
    expect(fragmentsDeLaMelodie(styleDe("tango")!.voix.melodie!.rythmes, 16)).toBe([
      "A : #/6,+/2,+/4,+/4 | #/8,-/4,+/2,+/2 | #/3,+/3,+/2,#/4,+/4 | -/2,#/6,+/2,+/6",
      "B : #/2,+/2,+/2,+/2,#/2,+/2,+/2,+/2 | #/4,+/4,+/4,-/4",
      "C : #/3,+/3,+/2,#/4,+/4 | -/2,#/6,+/2,+/6",
    ].join("\n"));
  });

  it("« DU STYLE » TIRE LE RYTHME PAR LE PLAN DES VARIATIONS ; « FAIBLE » ET UN NIVEAU CHOISI GARDENT LE MOTIF ÉCRIT", () => {
    const tango = styleDe("tango")!.voix.melodie!.rythmes!;
    const bati = (variations: "faible" | "moyenne" | "forte", rythme: "style" | NiveauRythme = "style") => {
      const c = composer(retoucher(reglagesDuStyle("tango", 1), { variations }, { melodie: { rythme } }));
      return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
    };
    const plan = (g: GrapheBati) => sousNoeud(g, "melodie.fragments")?.parametres["Plan"];
    expect([plan(bati("moyenne")), plan(bati("forte")), plan(bati("faible")), plan(bati("moyenne", "dense"))])
      .toEqual(["A1,A2,A1,B1", "A1,B1,A2,C1", undefined, undefined]);
    expect(sousNoeud(bati("moyenne"), "melodie.fragments")?.parametres["Tics"]).toBe(16);
    expect([sousNoeud(bati("faible"), "melodie")?.parametres["Motif"], sousNoeud(bati("moyenne", "dense"), "melodie")?.parametres["Motif"]])
      .toEqual([tango.regulier, tango.dense]);
  });

  it("CHAQUE STYLE JOUE SES MESURES ÉCRITES, PAS SEULEMENT CELLES DU RÉGULIER, sur deux graines", async () => {
    const hors: string[] = [];
    const seulRegulier: string[] = [];
    const rythmes: number[] = [];
    for (const s of STYLES) for (const graine of [1, 2]) {
      const { temps, tics } = MESURES[s.mesure];
      const ecrits = (n: NiveauRythme) => departsEcrits(String(s.voix.melodie!.rythmes![n]), Number(tics), temps * Number(tics));
      const tous = new Set([...ecrits("regulier"), ...ecrits("syncope"), ...ecrits("dense")].map((d) => d.split(".")));
      const regulier = new Set(ecrits("regulier"));
      const c = composer(retoucher(reglagesDuStyle(s.id, graine), { longueur: "courte" }));
      const joues = await departsJoues(batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe }), temps);
      // UNE MESURE JOUÉE TIENT DANS UNE MESURE ÉCRITE : la matrice peut en taire le début ou la fin.
      for (const d of new Set(joues)) {
        if (![...tous].some((e) => d.split(".").every((x) => e.includes(x)))) hors.push(`${s.id} ${graine} : ${d}`);
      }
      if (joues.every((d) => regulier.has(d))) seulRegulier.push(`${s.id} ${graine}`);
      rythmes.push(new Set(joues).size);
    }
    expect(hors).toEqual([]);
    expect(seulRegulier).toEqual([]);
    expect(Math.min(...rythmes)).toBeGreaterThanOrEqual(2);
  }, 300_000);
});
