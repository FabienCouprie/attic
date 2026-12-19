// core/boucle-emboitement.test.ts — Des boucles de types différents, l'une dans l'autre.
//
// DEMANDÉ PAR FABIEN LE 2026-12-19 : « Porte une attention soutenue aux boucles imbriquées de différents
// types. » Le cœur ignore ce qu'est un son ou un MIDI : les deux types d'ici s'appellent « x » et « y »,
// et un nœud « x→y » convertit. Les boucles du catalogue, elles, sont dans
// `plugins/boucles-imbriquees.test.ts`.
import { describe, expect, it } from "vitest";

import { deplierBoucles, type LireRoleDeBoucle, type RoleDeBoucle } from "./boucle-graphe";
import type { AreteG, NoeudG } from "./meta";

const ports = (entree: string, sortie = entree) => ({ entrees: [{ type: entree }], sorties: [{ type: sortie }] });
const ROLES: Record<string, RoleDeBoucle> = {
  "debut-x": { debutDeBoucle: "reboucle", ...ports("x") }, "fin-x": { finDeBoucle: true, ...ports("x") },
  "debut-y": { debutDeBoucle: "reboucle", ...ports("y") }, "fin-y": { finDeBoucle: true, ...ports("y") },
  "debut-plan": { debutDeBoucle: "repete", ...ports("texte") },
};
const roles: LireRoleDeBoucle = (id) => ROLES[id];
const memeType = (a: string, b: string) => a === b;

const n = (id: string, ficheId: string, tours?: number): NoeudG =>
  ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres: tours === undefined ? {} : { Tours: tours } } });
/** Une chaîne de câbles, d'un nœud au suivant. */
const chaine = (...ids: string[]): AreteG[] =>
  ids.slice(1).map((target, i) => ({ id: `${ids[i]}>${target}`, source: ids[i], target, sourceHandle: "out:0", targetHandle: "in:0" }));
const cote = (source: string, target: string): AreteG => ({ id: `${source}>${target}:1`, source, target, sourceHandle: "out:0", targetHandle: "in:1" });

const deplier = (noeuds: NoeudG[], aretes: AreteG[]) => deplierBoucles(noeuds, aretes, roles, memeType);
/** Quelle fin referme quel début, de l'intérieur vers l'extérieur. */
const paires = (r: ReturnType<typeof deplier>) => r.depliees.map((d) => [d.debutId, d.finId, d.tours]);
const problemes = (r: ReturnType<typeof deplier>) => r.problemes.map((p) => [p.noeudId, p.code]).sort();
const sources = (r: ReturnType<typeof deplier>, cible: string) => r.aretes.filter((a) => a.target === cible).map((a) => a.source);

describe("une boucle d'un type dans une boucle d'un autre", () => {
  // src → [dx → x→y → [dy → m → fy] → y→x → fx]
  const emboitees = () => ({
    noeuds: [n("s", "src"), n("dx", "debut-x", 2), n("xy", "x→y"), n("dy", "debut-y", 3), n("m", "m"), n("fy", "fin-y"), n("yx", "y→x"), n("fx", "fin-x")],
    aretes: chaine("s", "dx", "xy", "dy", "m", "fy", "yx", "fx"),
  });

  it("CHAQUE FIN REFERME LE DÉBUT DE SON TYPE, la plus intérieure d'abord", () => {
    const g = emboitees();
    const r = deplier(g.noeuds, g.aretes);
    expect(r.problemes).toEqual([]);
    expect(paires(r)).toEqual([["dy", "fy", 3], ["dx", "fx", 2]]);
    expect(r.noeuds.filter((x) => x.data.ficheId === "m")).toHaveLength(6);
  });

  it("LE TOUR DU DEHORS REPART DU DEHORS, et celui du dedans du dedans : aucun type ne se croise", () => {
    const g = emboitees();
    const r = deplier(g.noeuds, g.aretes);
    // Le second tour du dehors part de ce que le premier a converti vers « x », et non de la fin « y ».
    expect(sources(r, "dx#1::xy")).toEqual(["dx#0::yx"]);
    expect(sources(r, "dx#1::dy#0::m")).toEqual(["dx#1::xy"]);
    expect(sources(r, "dx#1::dy#2::m")).toEqual(["dx#1::dy#1::m"]);
    expect(sources(r, "fx")).toEqual(["dx#0::yx", "dx#1::yx"]);
  });

  it("TROIS TYPES DE DÉBUT S'EMBOÎTENT, le plan au dehors ou au dedans", () => {
    const dehors = deplier(
      [n("s", "src"), n("dp", "debut-plan", 2), n("tx", "texte→x"), n("dx", "debut-x", 2), n("xy", "x→y"), n("dy", "debut-y", 2), n("m", "m"),
        n("fy", "fin-y"), n("yx", "y→x"), n("fx", "fin-x"), n("e", "x→x"), n("fp", "fin-x")],
      chaine("s", "dp", "tx", "dx", "xy", "dy", "m", "fy", "yx", "fx", "e", "fp"));
    expect(dehors.problemes).toEqual([]);
    expect(paires(dehors)).toEqual([["dy", "fy", 2], ["dx", "fx", 2], ["dp", "fp", 2]]);

    const dedans = deplier(
      [n("s", "src"), n("dx", "debut-x", 2), n("xt", "x→texte"), n("dp", "debut-plan", 2), n("ty", "texte→y"), n("fy", "fin-y"), n("yx", "y→x"), n("fx", "fin-x")],
      chaine("s", "dx", "xt", "dp", "ty", "fy", "yx", "fx"));
    expect(dedans.problemes).toEqual([]);
    expect(paires(dedans)).toEqual([["dp", "fy", 2], ["dx", "fx", 2]]);
  });
});

describe("une boucle qui entre dans une autre par le côté", () => {
  // Les deux débuts sont en amont de la fin du dedans, et aucun ne descend de l'autre.
  const parLeCote = (typeDehors: "x" | "y") => ({
    noeuds: [n("s", "src"), n("t", "src"), n("dx", `debut-${typeDehors}`, 2), n("dy", "debut-y", 3), n("m", "m"), n("fy", "fin-y"), n("e", "e"), n("fx", `fin-${typeDehors}`)],
    aretes: [...chaine("t", "dy", "m", "fy", "e", "fx"), ...chaine("s", "dx"), cote("dx", "m")],
  });

  it("LE TYPE DIT LAQUELLE CHAQUE FIN REFERME, là où le câblage seul ne le disait pas", () => {
    const g = parLeCote("x");
    const r = deplier(g.noeuds, g.aretes);
    expect(r.problemes).toEqual([]);
    expect(paires(r)).toEqual([["dy", "fy", 3], ["dx", "fx", 2]]);
    // Chaque tour du dedans reçoit, par le côté, ce dont part le tour du dehors qui le contient.
    expect(sources(r, "dx#1::dy#0::m").sort()).toEqual(["dx#0::e", "t"]);
    expect(sources(r, "dx#0::dy#0::m").sort()).toEqual(["s", "t"]);
  });

  it("ET DU MÊME TYPE, LE GRAPHE RESTE AMBIGU, comme avant", () => {
    const g = parLeCote("y");
    expect(problemes(deplier(g.noeuds, g.aretes))).toContainEqual(["fy", "debuts-multiples"]);
  });
});

describe("ce que les types interdisent", () => {
  it("UN DÉBUT REFERMÉ PAR UNE FIN D'UN AUTRE TYPE EST REFUSÉ, et les deux le disent", () => {
    const r = deplier([n("s", "src"), n("dy", "debut-y"), n("yx", "y→x"), n("fx", "fin-x")], chaine("s", "dy", "yx", "fx"));
    expect(problemes(r)).toEqual([["dy", "types-differents"], ["fx", "types-differents"]]);
    expect(r.origines.size).toBe(0);
  });

  it("UNE FIN INTÉRIEURE OUBLIÉE NOMME LE DÉBUT RESTÉ OUVERT, et non celui du dehors", () => {
    const r = deplier(
      [n("s", "src"), n("dx", "debut-x"), n("xy", "x→y"), n("dy", "debut-y"), n("yx", "y→x"), n("fx", "fin-x")],
      chaine("s", "dx", "xy", "dy", "yx", "fx"));
    expect(problemes(r)).toEqual([["dx", "boucle-imbriquee"], ["dy", "types-differents"], ["fx", "types-differents"]]);
    expect(r.depliees).toEqual([]);
  });

  it("DEUX BOUCLES CROISÉES NE SE DÉPLIENT PAS, même à un seul tour", () => {
    // [dx → [dy → fx] → fy] : la première fin rencontrée est celle du dehors.
    const r = deplier(
      [n("s", "src"), n("dx", "debut-x", 1), n("xy", "x→y"), n("dy", "debut-y", 1), n("yx", "y→x"), n("fx", "fin-x"), n("e", "x→y"), n("fy", "fin-y")],
      chaine("s", "dx", "xy", "dy", "yx", "fx", "e", "fy"));
    expect(r.depliees).toEqual([]);
    expect(problemes(r).map(([id]) => id)).toEqual(expect.arrayContaining(["dx", "dy", "fx"]));
  });

  it("DEUX DÉBUTS SANS LIEN, AUCUN DU TYPE DE LA FIN : c'est le type qui est dit, non l'ambiguïté", () => {
    const r = deplier(
      [n("a", "debut-y"), n("b", "debut-y"), n("m", "y→x"), n("f", "fin-x")], [...chaine("a", "m", "f"), cote("b", "m")]);
    expect(problemes(r)).toContainEqual(["f", "types-differents"]);
  });

  it("SANS TYPES DÉCLARÉS, TOUTE FIN REFERME TOUT DÉBUT, comme avant", () => {
    const sansPorts: LireRoleDeBoucle = (id) => ({ debutDeBoucle: ROLES[id]?.debutDeBoucle, finDeBoucle: ROLES[id]?.finDeBoucle });
    const r = deplierBoucles([n("s", "src"), n("dy", "debut-y", 2), n("m", "m"), n("fx", "fin-x")], chaine("s", "dy", "m", "fx"), sansPorts, memeType);
    expect(r.problemes).toEqual([]);
    expect(paires(r)).toEqual([["dy", "fx", 2]]);
  });
});
