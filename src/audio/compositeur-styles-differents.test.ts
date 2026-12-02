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
import { type Role, STYLES } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

interface Morceau { g: GrapheBati; jeu: Jeu; accords: string[]; notes: Record<string, NoteJouee[]> }

/** Le morceau d'un style à une graine, une voix ou la mesure retouchées au besoin, joué jusqu'au mélangeur. */
async function jouer(style: string, graine: number, voix: Partial<Record<Role, Partial<ReglagesVoix>>> = {},
  mesure: ReglagesComposition["mesure"] = "style"): Promise<Morceau> {
  const base = reglagesDuStyle(style, graine);
  const r: ReglagesComposition = { ...base, mesure,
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
const NOMS = STYLES.map((s) => s.id);
const GRAINES = [1, 2, 3, 4];
/** Les mesures que les styles acceptent en plus de la leur, chacune jouée sur les quatre graines. */
const VARIANTES = STYLES.flatMap((s) => Object.keys(s.mesures ?? {}).map((m) => [s.id, m as ReglagesComposition["mesure"]] as const));

beforeAll(async () => {
  for (const style of NOMS) for (const graine of GRAINES) morceaux.set(`${style}-${graine}`, await jouer(style, graine));
  morceaux.set("tango-1-melodie-retouchee", await jouer("tango", 1, { melodie: { instrument: 73, octave: 1 } }));
  for (const [style, mesure] of VARIANTES) for (const graine of GRAINES) morceaux.set(`${style}-${mesure}-${graine}`, await jouer(style, graine, {}, mesure));
}, 900_000);

describe("deux styles différents", () => {
  it("chaque paire des vingt styles diffère par ses accords, sa mélodie et sa basse, à graine égale", () => {
    expect(NOMS).toHaveLength(20);
    for (const [i, x] of NOMS.entries()) {
      for (const y of NOMS.slice(i + 1)) {
        for (const graine of GRAINES) {
          const [a, b] = [m(`${x}-${graine}`), m(`${y}-${graine}`)];
          const ou = `${x} et ${y}, graine ${graine}`;
          expect(a.accords, ou).not.toEqual(b.accords);
          expect(partDifferente(a.notes.melodie, b.notes.melodie), `${ou} : mélodie`).toBeGreaterThan(0.5);
          expect(partDifferente(a.notes.basse, b.notes.basse), `${ou} : basse`).toBeGreaterThan(0.5);
        }
      }
    }
  });
});

// UNE BANQUE RECOPIÉE D'UN STYLE À L'AUTRE ne se voit pas toujours dans ce qui est joué : la graine d'un
// nœud se tire aussi du nom du style, et deux styles à la même banque y tirent d'autres motifs. Relevé
// en écrivant les styles électroniques (décision E1, 2026-12-01) : l'électro-pop à la banque de la trance
// passait le cas du dessus. Ce cas compare les banques elles-mêmes, niveau par niveau.
describe("deux styles ne partagent pas une banque", () => {
  it("aucune banque d'un mode et d'un niveau n'est celle d'un autre style", () => {
    const vues = new Map<string, string>();
    const copies: string[] = [];
    for (const s of STYLES) for (const [mode, niveaux] of Object.entries(s.harmonie)) for (const [n, b] of Object.entries(niveaux ?? {})) {
      const cle = JSON.stringify(b!.motifs);
      const deja = vues.get(cle);
      if (deja && !deja.startsWith(`${s.id} `)) copies.push(`${s.id} ${mode} ${n} = ${deja}`);
      else vues.set(cle, `${s.id} ${mode} ${n}`);
    }
    expect(copies).toEqual([]);
  });
});

describe("deux graines d'un même style", () => {
  for (const style of NOMS) {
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

  // LES SIX DU LOT L3 (2026-11-29). Une signature se lit sur la basse, l'accompagnement ou la grosse
  // caisse, jamais sur la caisse claire : le roulement de la batterie la remplace avant chaque section.
  const SIGNATURES: { style: string; dit: string; voix: Role; hauteur?: number; temps: number; departs: number[] }[] = [
    { style: "valse", dit: "la basse de la valse frappe le premier temps", voix: "basse", temps: 3, departs: [0] },
    { style: "valse", dit: "ses accords, le deuxième et le troisième", voix: "accomp", temps: 3, departs: [1, 2] },
    { style: "marche", dit: "la basse de la marche frappe les deux temps", voix: "basse", temps: 2, departs: [0, 1] },
    { style: "marche", dit: "ses accords, les deux contretemps", voix: "accomp", temps: 2, departs: [0.5, 1.5] },
    { style: "bossa", dit: "la basse de la bossa anticipe le troisième et le premier temps", voix: "basse", temps: 4, departs: [0, 1.5, 2, 3.5] },
    { style: "ballade", dit: "la basse de la ballade tient des blanches", voix: "basse", temps: 4, departs: [0, 2] },
    { style: "rock", dit: "la grosse caisse du rock frappe le premier et le troisième temps", voix: "batterie", hauteur: 36, temps: 4, departs: [0, 2, 2.5] },
    { style: "reggae", dit: "la grosse caisse du reggae ne frappe que le troisième temps", voix: "batterie", hauteur: 36, temps: 4, departs: [2] },
    { style: "reggae", dit: "ses accords, le deuxième et le quatrième", voix: "accomp", temps: 4, departs: [1, 3] },
    // LE SECOND LOT (L4, 2026-11-29).
    { style: "jazz", dit: "la basse du jazz marche sur les quatre temps", voix: "basse", temps: 4, departs: [0, 1, 2, 3] },
    { style: "jazz", dit: "son charley se ferme sur le deuxième et le quatrième", voix: "batterie", hauteur: 42, temps: 4, departs: [1, 3] },
    { style: "blues", dit: "la basse du blues en 12/8 joue la longue-brève de chaque temps", voix: "basse", temps: 4, departs: [0, 0.667, 1, 1.667, 2, 2.667, 3, 3.667] },
    { style: "funk", dit: "la grosse caisse du funk tombe sur 1, sa double croche, le « et » de 3 et le 4", voix: "batterie", hauteur: 36, temps: 4, departs: [0, 0.75, 2.5, 3] },
    { style: "samba", dit: "la basse de la samba, pointée, appuie le second temps", voix: "basse", temps: 2, departs: [0, 0.75, 1] },
    { style: "salsa", dit: "la basse de la salsa, en tumbao, anticipe sur le « et » de 2 et sur le 4", voix: "basse", temps: 4, departs: [1.5, 3] },
    { style: "country", dit: "la basse de la country : fondamentale, quinte, puis tierce en levée", voix: "basse", temps: 4, departs: [0, 2, 3.5] },
    { style: "musette", dit: "la basse de la musette frappe le premier temps", voix: "basse", temps: 3, departs: [0] },
    { style: "musette", dit: "sa guitare pompe le deuxième et le troisième", voix: "accomp", temps: 3, departs: [1, 2] },
    { style: "rumba", dit: "la basse de la rumba : 1, le « et » de 2, 3 et 4", voix: "basse", temps: 4, departs: [0, 1.5, 2, 3] },
    { style: "rumba", dit: "ses palmas sur chaque contretemps", voix: "percussions", temps: 4, departs: [0.5, 1.5, 2.5, 3.5] },
    // LES STYLES ÉLECTRONIQUES (axe 3, décision E1 du 2026-12-01).
    { style: "electropop", dit: "la basse de l'électro-pop court en croches", voix: "basse", temps: 4, departs: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    { style: "electropop", dit: "sa grosse caisse frappe chaque temps", voix: "batterie", hauteur: 36, temps: 4, departs: [0, 1, 2, 3] },
    { style: "house", dit: "les accords de la house tombent sur chaque contretemps", voix: "accomp", temps: 4, departs: [0.5, 1.5, 2.5, 3.5] },
    { style: "house", dit: "son charley ouvert aussi", voix: "batterie", hauteur: 46, temps: 4, departs: [0.5, 1.5, 2.5, 3.5] },
    { style: "trance", dit: "la basse de la trance roule sur les trois doubles croches de chaque temps", voix: "basse", temps: 4,
      departs: [0.25, 0.5, 0.75, 1.25, 1.5, 1.75, 2.25, 2.5, 2.75, 3.25, 3.5, 3.75] },
    { style: "ambient", dit: "la basse de l'ambient tient la ronde", voix: "basse", temps: 4, departs: [0] },
  ];
  for (const s of SIGNATURES) {
    it(`${s.dit}, dans chaque mesure où elle joue`, () => {
      for (const g of GRAINES) {
        const notes = m(`${s.style}-${g}`).notes[s.voix] ?? [];
        const mesures = departsParMesure(s.hauteur === undefined ? notes : notes.filter((n) => n.hauteur === s.hauteur), s.temps);
        expect(mesures.length, `${s.style}, graine ${g}`).toBeGreaterThan(0);
        for (const d of mesures) expect(d, `${s.style}, graine ${g}`).toEqual(s.departs);
      }
    });
  }
  it("la ballade joue son piano en arpège, sans accords plaqués, et la bossa ses maracas", () => {
    for (const g of GRAINES) {
      expect(m(`ballade-${g}`).g.voix.map((v) => v.role)).toEqual(expect.arrayContaining(["arpege"]));
      expect(m(`ballade-${g}`).g.voix.map((v) => v.role)).not.toContain("accomp");
      expect(m(`bossa-${g}`).notes.percussions?.length ?? 0, `bossa, graine ${g}`).toBeGreaterThan(0);
    }
  });
});

// LA COUPURE DES STYLES À DANSER (décision E2 de Fabien, 2026-12-01, « Option 1 »). Dans les exemples
// officiels, la batterie sort une ou deux sections au milieu du morceau, puis revient ; la nôtre jouait
// d'un bloc dans 9 morceaux sur 16, et les 7 autres la perdaient quatre à six sections. Une voix compte
// dans une section quand une note y part avant sa dernière mesure : le roulement qui annonce son retour
// ne la compte pas.
describe("la coupure des styles à danser", () => {
  it("la batterie de l'électro-pop, de la house, de la trance et de la techno sort au milieu du morceau, une à quatre sections, puis revient", () => {
    const fautes: string[] = [];
    for (const style of ["electropop", "house", "trance", "techno"]) for (const g of GRAINES) {
      const x = m(`${style}-${g}`);
      const h = x.g.noeuds.find((n) => n.cle === "harmonie")!;
      const temps = Number(h.parametres["Temps par mesure"]);
      const parSection = Number(h.parametres["Mesures"]) / 16;
      const sections = new Array(16).fill(".");
      for (const n of x.notes.batterie ?? []) {
        const mesure = Math.floor(n.temps / temps + 1e-9);
        const k = Math.floor(mesure / parSection);
        if (k < 16 && mesure < (k + 1) * parSection - 1) sections[k] = "x";
      }
      const trace = sections.join("");
      const trou = /x(\.+)x/.exec(trace)?.[1].length ?? 0;
      if ((trace.match(/x+/g) ?? []).length !== 2 || trou < 1 || trou > 4) fautes.push(`${style} ${g} : ${trace}`);
    }
    expect(fautes).toEqual([]);
  });
});

// LES MESURES QU'UN STYLE ACCEPTE (réponse de Fabien du 2026-11-29) : elles changent le rythme, et non
// la seule longueur. Une mesure ternaire se lit en temps de noire pointée, trois croches de deux tics.
describe("les mesures qu'un style accepte", () => {
  const SIGNES: { cle: string; dit: string; voix: Role; hauteur?: number; temps: number; departs: number[] }[] = [
    { cle: "marche-6/8", dit: "la marche en 6/8 : la basse sur les deux temps", voix: "basse", temps: 2, departs: [0, 1] },
    { cle: "marche-6/8", dit: "ses accords sur la troisième croche de chaque temps", voix: "accomp", temps: 2, departs: [0.667, 1.667] },
    { cle: "rock-12/8", dit: "le rock en 12/8 : la grosse caisse du shuffle", voix: "batterie", hauteur: 36, temps: 4, departs: [0, 2, 3.333] },
  ];
  for (const s of SIGNES) {
    it(`${s.dit}, dans chaque mesure où elle joue`, () => {
      for (const g of GRAINES) {
        const notes = m(`${s.cle}-${g}`).notes[s.voix] ?? [];
        const mesures = departsParMesure(s.hauteur === undefined ? notes : notes.filter((n) => n.hauteur === s.hauteur), s.temps);
        expect(mesures.length, `${s.cle}, graine ${g}`).toBeGreaterThan(0);
        for (const d of mesures) expect(d, `${s.cle}, graine ${g}`).toEqual(s.departs);
      }
    });
  }
  it("la ballade en 12/8 arpège en triolets : douze notes par mesure", () => {
    for (const g of GRAINES) {
      const mesures = departsParMesure(m(`ballade-12/8-${g}`).notes.arpege ?? [], 4);
      expect(mesures.length, `graine ${g}`).toBeGreaterThan(0);
      for (const d of mesures) expect(d, `graine ${g}`).toHaveLength(12);
    }
  });
  it("chaque mesure acceptée rend d'autres départs que la mesure du style, à graine égale", () => {
    expect(VARIANTES.map(([s, mm]) => `${s} ${mm}`)).toEqual(["marche 6/8", "ballade 12/8", "rock 12/8"]);
    // TOUTES LES VOIX ENSEMBLE : la basse de la marche frappe les deux temps en 6/8 comme en 2/4, et ce
    // sont ses accords qui passent du contretemps à la troisième croche.
    const departs = (x: Morceau) => [...new Set(Object.values(x.notes).flat().map((n) => Math.round(n.temps * 1000) / 1000))].sort((p, q) => p - q);
    for (const [style, mesure] of VARIANTES) {
      for (const g of GRAINES) {
        expect(departs(m(`${style}-${mesure}-${g}`)), `${style} ${mesure}, graine ${g}`).not.toEqual(departs(m(`${style}-${g}`)));
      }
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
