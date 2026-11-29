// audio/compositeur-styles-differents.test.ts — Deux styles, ou deux graines d'un même style, rendent
// des accords et des mélodies différents, comparés note par note, et chaque style son rythme.
//
// LA PREUVE QUE LE CHANTIER DEMANDE (plan du 2026-11-29, lot L1). Le constat de Fabien : « c'est
// toujours le même thème musical qui sort avec différentes vitesses ». Le relevé : sous l'ancienne
// grille, « un tango » et « de la techno » rendaient 2 148 notes identiques, aux mêmes instants, et les
// mélodies de deux genres avaient 67 % de hauteurs égales au même rang. Ce garde JOUE chaque graphe,
// nœud par nœud jusqu'au mélangeur (`compositeur-jeu.ts`), et compare ce qui est rendu : un tempo
// différent ne suffit pas, et un garde qui ne lirait que les réglages passerait sur deux morceaux égaux.
//
// CE QU'IL NE DIT PAS : qu'un tango sonne comme un tango. Il dit que la basse et les accords du tango
// marquent chaque temps sans batterie, et que la grosse caisse de la techno frappe chaque temps ;
// l'oreille de Fabien juge le reste.

import { beforeAll, describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, type ReglagesVoix, composer, reglagesDuStyle } from "./compositeur-dimensions";
import { type FicheJouable, type Jeu, type NoteJouee, accordsDe, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import type { Role } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

interface Morceau { g: GrapheBati; jeu: Jeu; accords: string[]; notes: Record<string, NoteJouee[]> }

/** Le morceau d'un style à une graine, une voix retouchée au besoin, joué jusqu'au mélangeur. */
async function jouer(style: string, graine: number, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {}): Promise<Morceau> {
  const base = reglagesDuStyle(style, graine);
  const r: ReglagesComposition = { ...base,
    voix: { ...base.voix, ...Object.fromEntries(Object.entries(voix).map(([k, v]) => [k, { ...base.voix[k as Role], ...v }])) } };
  const c = composer(r);
  const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
  const jeu = await jouerJusquAuMelange(g, fiches);
  expect(jeu.fautes, `${style}, graine ${graine}`).toEqual([]);
  const notes = Object.fromEntries(await Promise.all(g.voix.map(async (v) => [v.role, await notesDuRole(jeu, g, v.role)] as const)));
  return { g, jeu, accords: accordsDe(jeu), notes };
}

/** La part des rangs où deux suites de hauteurs diffèrent, sur la plus courte. */
function partDifferente(a: readonly NoteJouee[], b: readonly NoteJouee[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return a.length === b.length ? 0 : 1;
  let autres = 0;
  for (let i = 0; i < n; i++) if (a[i].hauteur !== b[i].hauteur) autres++;
  return autres / n;
}

/** Les départs d'une voix dans la mesure, en temps, mesure par mesure, pour les mesures où elle joue. */
function departsParMesure(notes: readonly NoteJouee[], temps: number): number[][] {
  const mesures = new Map<number, Set<number>>();
  for (const n of notes) {
    const m = Math.floor(n.temps / temps + 1e-9);
    mesures.set(m, (mesures.get(m) ?? new Set()).add(Math.round((n.temps - m * temps) * 1000) / 1000));
  }
  return [...mesures.values()].map((s) => [...s].sort((a, b) => a - b));
}

const morceaux = new Map<string, Morceau>();
const m = (cle: string) => morceaux.get(cle)!;

beforeAll(async () => {
  for (const style of ["tango", "techno"]) for (const graine of [1, 2, 3, 4]) morceaux.set(`${style}-${graine}`, await jouer(style, graine));
  morceaux.set("tango-1-melodie-retouchee", await jouer("tango", 1, { melodie: { instrument: 73, octave: 1 } }));
}, 300_000);

describe("deux styles différents", () => {
  it("le tango et la techno n'ont ni les mêmes accords ni la même mélodie, à graine égale", () => {
    for (const graine of [1, 2, 3, 4]) {
      const [a, b] = [m(`tango-${graine}`), m(`techno-${graine}`)];
      expect(a.accords, `graine ${graine}`).not.toEqual(b.accords);
      expect(partDifferente(a.notes.melodie, b.notes.melodie), `graine ${graine}`).toBeGreaterThan(0.5);
      expect(partDifferente(a.notes.basse, b.notes.basse), `graine ${graine}`).toBeGreaterThan(0.5);
    }
  });
});

describe("deux graines d'un même style", () => {
  for (const style of ["tango", "techno"]) {
    it(`${style} : au moins trois suites d'accords sur quatre graines, et des mélodies qui diffèrent`, () => {
      const suites = new Set([1, 2, 3, 4].map((g) => m(`${style}-${g}`).accords.join(" | ")));
      expect(suites.size).toBeGreaterThanOrEqual(3);
      for (const g of [1, 2, 3]) expect(partDifferente(m(`${style}-${g}`).notes.melodie, m(`${style}-${g + 1}`).notes.melodie), `graines ${g} et ${g + 1}`).toBeGreaterThan(0.5);
    });
  }
});

describe("le rythme de chaque style", () => {
  it("le tango marque chaque temps à l'accompagnement, et n'a pas de batterie", () => {
    for (const g of [1, 2, 3, 4]) {
      const t = m(`tango-${g}`);
      expect(t.g.voix.map((v) => v.role)).not.toContain("batterie");
      const mesures = departsParMesure(t.notes.accomp, 4);
      expect(mesures.length).toBeGreaterThan(0);
      for (const d of mesures) expect(d).toEqual([0, 1, 2, 3]);
    }
  });
  it("la grosse caisse de la techno frappe chaque temps de chaque mesure où la batterie joue", () => {
    for (const g of [1, 2, 3, 4]) {
      const mesures = departsParMesure(m(`techno-${g}`).notes.batterie.filter((n) => n.hauteur === 36), 4);
      expect(mesures.length).toBeGreaterThan(0);
      for (const d of mesures) expect(d).toEqual([0, 1, 2, 3]);
    }
  });
});

describe("ce que l'instrument et l'octave ne changent pas", () => {
  it("à graine égale, l'instrument et l'octave de la mélodie ne changent aucune autre note, ni les siennes à l'octave près", () => {
    const [a, b] = [m("tango-1"), m("tango-1-melodie-retouchee")];
    expect(b.accords).toEqual(a.accords);
    expect(b.notes.melodie.map((n) => ({ ...n, hauteur: n.hauteur - 12 }))).toEqual(a.notes.melodie);
    for (const role of ["contre", "accomp", "basse"]) expect(b.notes[role], role).toEqual(a.notes[role]);
  });
});
