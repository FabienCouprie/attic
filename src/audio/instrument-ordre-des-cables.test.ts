// audio/instrument-ordre-des-cables.test.ts — Le dépliage d'un instrument garde à chaque câble le rang où il a
// été posé, et à chaque fin ses propres notes.
//
// DÉCIDÉ PAR FABIEN LE 2026-12-20, « Les deux défauts ». Un composant à entrée dynamique lit ses câbles dans
// l'ordre du tableau. Le dépliage refaisait en fin de liste ceux qui sortent de la chaîne, et rangeait ceux de
// la chaîne par sorte : internes, puis venus du dehors. Et deux fins sur une même note se marchaient dessus :
// la seconde se dépliait sur la copie 0 de la première, et y réécrivait la note.
//
// Ce fichier tient le câblage rendu ; ce que les composants en font, par le vrai moteur, est dans
// `plugins/ordre-des-cables-d-un-instrument.test.ts`.
import { describe, expect, it } from "vitest";
import { ancetres } from "../core/graphe";
import type { AreteG, NoeudG } from "../core/meta";
import { FICHE_FIN, FICHE_NOTE, deplierInstruments, racinesInstrument } from "./instrument-depliage";

const n = (id: string, ficheId = "x", parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Une fin de trois zones, de racines 54, 67 et 72, ou sur les bornes données. */
const fin = (id: string, basse = 48, haute = 72): NoeudG => n(id, FICHE_FIN, { "Largeur de zone": 6, "Note basse": basse, "Note haute": haute });
/** Des câbles « source > cible », tous de la sortie 0 vers l'entrée 0. */
const relier = (cables: string[]): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  return { id: c, source, target, sourceHandle: "out:0", targetHandle: "in:0" };
});
/** Tous les ordres d'une liste. */
const ordres = <T>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => ordres([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));

/** Déplie, et rend ce que chaque nœud lira, dans l'ordre. */
function deplier(noeuds: NoeudG[], cables: string[]) {
  const r = deplierInstruments(noeuds, relier(cables));
  const ids = r.aretes.map((a) => a.id), presents = new Set(r.noeuds.map((x) => x.id));
  expect(new Set(ids).size, "un identifiant par câble").toBe(ids.length);
  expect(presents.size, "un identifiant par nœud").toBe(r.noeuds.length);
  for (const a of r.aretes) expect([a.source, a.target].filter((id) => !presents.has(id)), `câble pendant ${a.id}`).toEqual([]);
  const recoit = (cible: string) => r.aretes.filter((a) => a.target === cible).map((a) => a.source);
  /** La note que joue chaque rendu reçu par une fin : celle du seul nœud « Note » placé en amont. */
  const notesRecues = (cible: string) => recoit(cible).map((source) => {
    const amont = ancetres(source, r.aretes);
    const notes = r.noeuds.filter((x) => amont.has(x.id) && x.data.ficheId === FICHE_NOTE);
    expect(notes.length, `une note en amont de ${source}`).toBe(1);
    return Number((notes[0].data.parametres as Record<string, unknown>).Note);
  });
  return { ...r, presents, recoit, notesRecues };
}
/** Chaque ordre de pose des `sources` de `cible`, rendu tel quel, la source visible à la place de la copie. */
function chaqueOrdre(noeuds: NoeudG[], chaine: string[], cible: string, lue: string, attendu: Record<string, string>) {
  const tous = ordres(Object.keys(attendu));
  for (const ordre of tous) {
    const r = deplier(noeuds, [...chaine, ...ordre.map((s) => `${s} > ${cible}`)]);
    expect(r.problemes).toEqual([]);
    expect(r.recoit(lue), ordre.join(" puis ")).toEqual(ordre.map((s) => attendu[s]));
  }
  return tous.length;
}

describe("un instrument seul", () => {
  const noeuds = [n("s"), n("z"), n("note", FICHE_NOTE), n("q"), n("x"), fin("fin"), n("dehors")];

  it("AU DEHORS, les câbles se lisent dans l'ordre où ils sont posés : de la note, de la chaîne, de la fin et d'ailleurs", () => {
    const nb = chaqueOrdre(noeuds, ["note > q", "q > x", "x > fin"], "dehors", "dehors",
      { note: "fin@0::note", q: "fin@0::q", x: "fin@0::x", fin: "fin", z: "z" });
    expect(nb, "cinq câbles, cent vingt ordres").toBe(120);
  });

  it("DANS LA CHAÎNE, de même, à chaque copie", () => {
    for (const k of [0, 1, 2]) {
      chaqueOrdre(noeuds, ["note > q", "x > fin"], "x", `fin@${k}::x`, { note: `fin@${k}::note`, q: `fin@${k}::q`, s: "s", z: "z" });
    }
  });

  it("LE CÂBLE POSÉ AVANT LA CHAÎNE reste devant aussi : son rang est celui du tableau entier", () => {
    const r = deplier(noeuds, ["q > dehors", "s > x", "note > q", "q > x", "x > fin", "fin > dehors"]);
    expect(r.recoit("dehors")).toEqual(["fin@0::q", "fin"]);
    expect(r.recoit("fin@1::x")).toEqual(["s", "fin@1::q"]);
  });

  it("LA FIN, ELLE, REÇOIT SES NOTES DANS L'ORDRE DES RACINES, où que son câble soit posé", () => {
    for (const cables of ordres(["note > q", "q > x", "s > x", "x > fin"])) {
      expect(deplier(noeuds, cables).notesRecues("fin"), cables.join(", ")).toEqual([54, 67, 72]);
    }
  });

  it("DEUX BRANCHES VERS LA FIN : note par note, et dans chaque note l'ordre des câbles", () => {
    for (const [un, deux] of [["q", "x"], ["x", "q"]]) {
      const r = deplier(noeuds, ["note > q", "note > x", `${un} > fin`, `${deux} > fin`]);
      expect(r.recoit("fin")).toEqual([0, 1, 2].flatMap((k) => [`fin@${k}::${un}`, `fin@${k}::${deux}`]));
    }
  });
});

describe("plusieurs fins sur une même note", () => {
  const autour = [n("note", FICHE_NOTE), n("a"), n("b"), n("c"), n("dehors")];
  /** Les notes que chaque fin doit recevoir sont ses propres racines, quel que soit l'ordre des nœuds. */
  const chacuneLesSiennes = (fins: NoeudG[], cables: string[]) => {
    for (const ordre of ordres(fins)) {
      const r = deplier([...autour, ...ordre], cables);
      const dit = `${ordre.map((f) => f.id).join(", ")} ; ${cables.join(", ")}`;
      expect(r.problemes, dit).toEqual([]);
      for (const f of fins) expect(r.notesRecues(f.id), `${f.id} dans ${dit}`).toEqual(racinesInstrument(f));
      expect(["note", "a", "b"].filter((id) => r.presents.has(id)), `rien ne reste de la chaîne posée, ${dit}`).toEqual([]);
    }
  };

  it("UNE SÈCHE ET UNE TRAITÉE, la chaîne commune puis la branche de la seconde", () => {
    for (const cables of ordres(["note > a", "a > f1", "a > b", "b > f2"])) chacuneLesSiennes([fin("f1"), fin("f2")], cables);
  });

  it("DES BORNES DIFFÉRENTES : chacune garde les siennes, sa touche la plus grave comprise", () => {
    const fins = [fin("f1", 48, 72), fin("f2", 73, 98)];
    expect(racinesInstrument(fins[1])).toEqual([79, 92, 98]);
    chacuneLesSiennes(fins, ["note > a", "a > f1", "a > b", "b > f2"]);
    chacuneLesSiennes(fins, ["note > a", "note > b", "a > f1", "b > f2"]);
  });

  it("TROIS FINS, chacune à ses bornes", () => {
    chacuneLesSiennes([fin("f1", 48, 72), fin("f2", 73, 98), fin("f3", 21, 47)], ["note > a", "a > f1", "a > b", "b > f2", "a > f3"]);
  });

  it("CE QUI SORT DE LA CHAÎNE NE SORT QU'UNE FOIS, à son rang, de la partie commune comme d'une branche", () => {
    const noeuds = [...autour, fin("f1"), fin("f2")];
    for (const ordre of ordres(["a", "b", "c", "f1"])) {
      const r = deplier(noeuds, ["note > a", "a > f1", "a > b", "b > f2", ...ordre.map((s) => `${s} > dehors`)]);
      expect(r.recoit("dehors").map((id) => r.origines.get(id) ?? id)).toEqual(ordre);
    }
  });
});

describe("ce qui se refuse se refuse comme avant", () => {
  it("UNE FIN DANS LA CHAÎNE D'UNE AUTRE : la seconde a plusieurs notes en amont, et rien ne reste en double", () => {
    const noeuds = [n("note", FICHE_NOTE), n("a"), fin("f1"), n("b"), fin("f2")];
    const r = deplier(noeuds, ["note > a", "a > f1", "f1 > b", "b > f2"]);
    expect(r.problemes).toEqual([{ noeudId: "f2", code: "notes-multiples" }]);
    expect(r.notesRecues("f1")).toEqual([54, 67, 72]);
    expect(["note", "a"].filter((id) => r.presents.has(id))).toEqual([]);
  });

  it("LA MÊME, l'extérieure d'abord : celle du dedans se dit sans note", () => {
    const noeuds = [n("note", FICHE_NOTE), n("a"), n("b"), fin("f2"), fin("f1")];
    const r = deplier(noeuds, ["note > a", "a > f1", "f1 > b", "b > f2"]);
    expect(r.problemes).toEqual([{ noeudId: "f1", code: "fin-sans-note" }]);
    expect(["note", "a"].filter((id) => r.presents.has(id))).toEqual([]);
  });

  it("UNE SECONDE FIN À TROP DE ZONES ne retient rien : elle et le dehors lisent la note la plus grave de la première", () => {
    const tropDeZones = n("f2", FICHE_FIN, { "Largeur de zone": 0, "Note basse": 21, "Note haute": 108 });
    const r = deplier([n("note", FICHE_NOTE), n("a"), fin("f1"), tropDeZones, n("dehors")], ["note > a", "a > f2", "a > f1", "a > dehors"]);
    expect(r.problemes).toEqual([{ noeudId: "f2", code: "trop-de-zones" }]);
    expect([r.recoit("f2"), r.recoit("dehors")]).toEqual([["f1@0::a"], ["f1@0::a"]]);
    expect(r.notesRecues("f1")).toEqual([54, 67, 72]);
  });
});
