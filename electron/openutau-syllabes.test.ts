// electron/openutau-syllabes.test.ts — Une syllabe par note, sans binaire ni voix.
//
// Les phonèmes employés ici sont ceux qu'OpenUtau.Cli a rendus le 2026-12-19 pour ces mots, par le
// phonémiseur français de la voix CHiAKi.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

type EvenementMelodie = [tone: number, durationTicks: number] | { rest: number };
type EvenementScore = [lyric: string, tone: number, durationTicks: number] | { rest: number };
interface Syllabe { attaque: string[]; noyau: string[]; coda: string[] }

const {
  voyellesDuDictionnaire, enSyllabes, syllabesLues, grouperParoles, syllabesNecessaires, repartirParoles,
} = createRequire(import.meta.url)("./openutau-syllabes.cjs") as {
  voyellesDuDictionnaire: (yaml: string) => Set<string>;
  enSyllabes: (phonemes: string[], voyelles: Set<string>) => Syllabe[];
  syllabesLues: (mots: string[], phonemes: object[], voyelles: Set<string>) => Map<string, Syllabe[]>;
  grouperParoles: (paroles: string[]) => { mot: string; suites: string[] }[];
  syllabesNecessaires: (e: EvenementMelodie[], paroles: string[]) => boolean;
  repartirParoles: (e: EvenementMelodie[], paroles: string[], s: Map<string, Syllabe[]>) =>
    { notes: EvenementScore[]; sansParole: number };
};

const VOYELLES = new Set(["ah", "ae", "ee", "eh", "ih", "oh", "on", "oo", "ou", "uh"].map((v) => `fr/${v}`));
const fr = (phonemes: string) => phonemes.split(" ").map((p) => `fr/${p}`);
const syllabes = (phonemes: string) => enSyllabes(fr(phonemes), VOYELLES);

const MOTS = new Map<string, Syllabe[]>([
  ["bonjour", syllabes("b on j ou")],
  ["monde", syllabes("m on d")],
  ["mon", syllabes("m on")],
  ["ami", syllabes("ah m ih")],
  ["Pierrot", syllabes("p y ae r oo")],
  ["la", syllabes("l ah")],
]);

/** Des notes d'une noire, chacune précédée du silence donné, en tics. */
const melodie = (...silences: number[]): EvenementMelodie[] =>
  silences.flatMap((silence): EvenementMelodie[] => (silence > 0 ? [{ rest: silence }, [60, 480]] : [[60, 480]]));
const chantees = (notes: EvenementScore[]) => notes.flatMap((n) => (Array.isArray(n) ? [n[0]] : []));

describe("les voyelles de la voix", () => {
  it("se lisent dans la table symbols du dictionnaire, et rien qu'elles", () => {
    const yaml = [
      "entries:",
      "- {grapheme: SP, phonemes: [SP]}",
      "symbols:",
      "- {symbol: fr/ah, type: vowel}",
      "- {symbol: fr/y, type: stop}",
      "- {symbol: fr/m, type: nasal}",
      "- {symbol: en/ow, type: vowel}",
    ].join("\r\n");
    expect([...voyellesDuDictionnaire(yaml)]).toEqual(["fr/ah", "en/ow"]);
    expect(voyellesDuDictionnaire("entries: []").size).toBe(0);
  });
});

describe("le découpage d'un mot en syllabes", () => {
  const decoupe = (phonemes: string) => syllabes(phonemes)
    .map((s) => [...s.attaque, ...s.noyau, ...s.coda].map((p) => p.slice(3)).join(""))
    .join("-");

  it("compte une syllabe par voyelle, la consonne allant à celle qui suit", () => {
    expect(decoupe("ah m ih")).toBe("ah-mih");
    expect(decoupe("b on j ou")).toBe("bon-jou");
    expect(decoupe("m on d")).toBe("mond");
    expect(decoupe("l uh n")).toBe("luhn");
  });

  it("lie la liquide et la semi-voyelle à leur consonne, et coupe entre deux consonnes sinon", () => {
    expect(decoupe("p y ae r oo")).toBe("pyae-roo");
    expect(decoupe("d eh t r w ah")).toBe("deh-trwah");
    expect(decoupe("p ah r t ih")).toBe("pahr-tih");
    expect(decoupe("t ah k s ih")).toBe("tahk-sih");
    expect(decoupe("p r ae t m w ah")).toBe("praet-mwah");
  });

  it("garde en une syllabe un mot sans voyelle", () => {
    expect(syllabes("p f")).toEqual([{ attaque: ["fr/p", "fr/f"], noyau: [], coda: [] }]);
  });
});

describe("les syllabes lues dans la réponse d'OpenUtau", () => {
  it("rend à chaque mot les phonèmes de sa note, dans l'ordre", () => {
    const reponse = [
      { phoneme: "fr/m", note: 0 }, { phoneme: "fr/on", note: 0 },
      { phoneme: "fr/ah", note: 1 }, { phoneme: "fr/m", note: 1 }, { phoneme: "fr/ih", note: 1 },
    ];
    const lues = syllabesLues(["mon", "ami"], reponse, VOYELLES);
    expect(lues.get("mon")).toEqual(MOTS.get("mon"));
    expect(lues.get("ami")).toEqual(MOTS.get("ami"));
  });

  it("compte une syllabe pour un mot dont OpenUtau ne rend rien", () => {
    expect(syllabesLues(["la"], [], VOYELLES).get("la")).toHaveLength(1);
  });
});

describe("les paroles groupées par mot", () => {
  it("rend à chaque mot les + écrits derrière lui", () => {
    expect(grouperParoles(["mon", "ami", "+", "+~", "la"])).toEqual([
      { mot: "mon", suites: [] }, { mot: "ami", suites: ["+", "+~"] }, { mot: "la", suites: [] },
    ]);
  });
});

describe("le besoin des syllabes", () => {
  it("ne demande rien quand chaque note a sa parole, silences compris", () => {
    expect(syllabesNecessaires(melodie(0, 240, 1), ["mon", "ami", "la"])).toBe(false);
    expect(syllabesNecessaires(melodie(0, 0), ["ami", "+"])).toBe(false);
  });

  it("les demande quand une note manque de parole, ou quand un + suit un silence", () => {
    expect(syllabesNecessaires(melodie(0, 0), ["ami"])).toBe(true);
    expect(syllabesNecessaires(melodie(0, 1), ["ami", "+"])).toBe(true);
  });
});

describe("une syllabe par note", () => {
  it("donne ses notes à chaque mot dans l'ordre, et garde l'écriture d'OpenUtau quand elles se touchent", () => {
    const r = repartirParoles(melodie(0, 0, 0, 0, 0), ["mon", "ami", "Pierrot"], MOTS);
    expect(chantees(r.notes)).toEqual(["mon", "ami", "+", "Pierrot", "+"]);
    expect(r.sansParole).toBe(0);
  });

  it("sert les premiers mots quand les notes ne suffisent pas à toutes les syllabes", () => {
    const r = repartirParoles(melodie(0, 0, 0, 0), ["mon", "ami", "Pierrot"], MOTS);
    expect(chantees(r.notes)).toEqual(["mon", "ami", "+", "Pierrot"]);
    expect(r.sansParole).toBe(0);
  });

  it("écrit par ses phonèmes un mot qu'un silence coupe, sans poser de + derrière ce silence", () => {
    const r = repartirParoles(melodie(0, 240), ["ami"], MOTS);
    expect(r.notes).toEqual([["ami[fr/ah]", 60, 480], { rest: 240 }, ["ami[fr/m fr/ih]", 60, 480]]);
  });

  it("rechante la voyelle après chaque silence, et garde les consonnes finales pour la fin", () => {
    const r = repartirParoles(melodie(0, 1, 60), ["monde"], MOTS);
    expect(chantees(r.notes)).toEqual(["monde[fr/m fr/on]", "monde[fr/on]", "monde[fr/on fr/d]"]);
    expect(r.sansParole).toBe(2);
  });

  it("mêle les deux écritures : un + ne suit jamais qu'une note qu'il touche", () => {
    const r = repartirParoles(melodie(0, 0, 30, 0, 0), ["bonjour"], MOTS);
    expect(chantees(r.notes)).toEqual(["bonjour[fr/b fr/on fr/j fr/ou]", "+", "bonjour[fr/ou]", "+", "+"]);
    expect(r.sansParole).toBe(3);
    const silences = [0, 0, 30, 0, 0];
    chantees(r.notes).forEach((parole, i) => { if (silences[i] > 0) expect(parole.startsWith("+")).toBe(false); });
  });

  it("ne rajoute rien à un mot que l'utilisateur a prolongé lui-même", () => {
    const r = repartirParoles(melodie(0, 0, 0, 0), ["bonjour", "+~", "ami"], MOTS);
    expect(chantees(r.notes)).toEqual(["bonjour", "+~", "ami", "+"]);
  });

  it("tient la voyelle sur place derrière un silence quand l'utilisateur écrit +~", () => {
    const r = repartirParoles(melodie(0, 60, 60), ["bonjour", "+~", "+"], MOTS);
    expect(chantees(r.notes)).toEqual(["bonjour[fr/b fr/on]", "bonjour[fr/on]", "bonjour[fr/j fr/ou]"]);
  });

  it("met toutes les syllabes restantes sur la dernière note d'un mot coupé trop court", () => {
    const quatre = new Map([["banana", syllabes("b ah n ah n ah")]]);
    const r = repartirParoles(melodie(0, 60), ["banana", "+"], quatre);
    expect(chantees(r.notes)).toEqual(["banana[fr/b fr/ah]", "banana[fr/n fr/ah fr/n fr/ah]"]);
  });

  it("retire l'indication de l'utilisateur avant d'écrire la sienne", () => {
    const avecIndication = new Map([["monde[m on d]", syllabes("m on d")]]);
    const r = repartirParoles(melodie(0, 60), ["monde[m on d]"], avecIndication);
    expect(chantees(r.notes)).toEqual(["monde[fr/m fr/on]", "monde[fr/on fr/d]"]);
  });

  it("garde chaque hauteur, chaque durée et chaque silence", () => {
    const entree: EvenementMelodie[] = [[60, 480], { rest: 7 }, [62, 240], [64, 120], { rest: 480 }, [65, 960]];
    const { notes } = repartirParoles(entree, ["la", "ami"], MOTS);
    expect(notes.map((n) => (Array.isArray(n) ? [n[1], n[2]] : n))).toEqual(entree);
  });
});
