// plugins/plan-des-passes.test.ts — Quelle fin referme quel début, et quelle boucle par passes mène l'autre.
//
// LE GRAPHE EST RÉDUIT À SES CÂBLES : le module ne pose que deux questions, l'aval et l'amont d'un nœud.
// `boucles-par-canal-et-creneau.test.ts` mène les mêmes montages sur le vrai moteur.
import { describe, expect, it } from "vitest";

import { ancetres, descendants } from "../core/graphe";
import type { AreteG } from "../core/meta";
import { apparierLesFins, ordonnerLesBoucles, type BoutDeBoucle } from "./plan-des-passes";

/**
 * Planifie un graphe écrit par ses chaînes, « A1 > x > a1 ; B > b ». Un nom en majuscule ouvre une boucle,
 * le même en minuscule la referme, et la lettre est la sorte : « a » et « a2 » sont deux fins de la sorte A.
 */
function planifier(poses: string, cables = "") {
  const bouts = (motif: RegExp): BoutDeBoucle[] => poses.split(" ").filter((id) => motif.test(id)).map((id) => ({ id, sorte: id[0].toUpperCase() }));
  const aretes: AreteG[] = cables.split(" ; ").filter(Boolean).flatMap((chaine) => {
    const ids = chaine.split(" > ");
    return ids.slice(1).map((id, i) => ({ id: `${ids[i]}-${id}`, source: ids[i], target: id }));
  });
  const liens = { descendantsDe: (id: string) => [...descendants(id, aretes)], ancetresDe: (id: string) => [...ancetres(id, aretes)] };
  const { boucles, independantes } = ordonnerLesBoucles(apparierLesFins(bouts(/^[A-Z]/), bouts(/^[a-z]/), liens), liens);
  return { plan: boucles.map((b) => [b.debutId, ...b.finsIds].join(" ")), independantes };
}

describe("quelle fin referme quel début", () => {
  it("UNE BOUCLE SEULE, branchée ou non, prend sa fin", () => {
    expect(planifier("A a", "A > a").plan).toEqual(["A a"]);
    expect(planifier("A a", "x > a").plan).toEqual(["A a"]);
  });

  it("PLUSIEURS FINS EN PARALLÈLE relèvent du même début, dans l'ordre du graphe", () => {
    expect(planifier("A a1 a2 a3", "A > x > a2 ; x > a1 ; A > a3").plan).toEqual(["A a1 a2 a3"]);
    expect(planifier("A a1 a2", "x > a1 ; x > a2").plan).toEqual(["A a1 a2"]);
  });

  it("UNE SECONDE FIN À LA SUITE NE REFERME RIEN : la boucle l'est déjà", () => {
    expect(planifier("A a1 a2", "A > a1 > a2").plan).toEqual(["A a1"]);
  });

  it("DEUX BOUCLES DE MÊME SORTE, L'UNE DANS L'AUTRE, comme des parenthèses", () => {
    expect(planifier("A1 A2 a1 a2", "A1 > x > A2 > a2 > a1").plan).toEqual(["A1 a1", "A2 a2"]);
  });

  it("UN DÉBUT EXTÉRIEUR QUE RIEN NE CONSULTE prend la fin que l'intérieur ne referme pas, quel que soit l'ordre de pose", () => {
    expect(planifier("A1 A2 a1 a2", "A2 > a2 > a1").plan).toEqual(["A1 a1", "A2 a2"]);
    expect(planifier("A2 A1 a2 a1", "A2 > a2 > a1").plan).toEqual(["A1 a1", "A2 a2"]);
  });

  it("DEUX BOUCLES DE MÊME SORTE À LA SUITE : chacune la sienne", () => {
    expect(planifier("A1 a1 A2 a2", "A1 > a1 > A2 > a2").plan).toEqual(["A1 a1", "A2 a2"]);
  });

  it("UNE SORTE NE REFERME PAS L'AUTRE", () => {
    expect(planifier("A b", "A > b").plan).toEqual(["A"]);
  });
});

describe("quelle boucle mène l'autre", () => {
  it("CELLE DONT LE DÉBUT ALIMENTE L'AUTRE, dedans ou à la suite", () => {
    expect(planifier("B A a b", "A > x > B > b > a").plan).toEqual(["A a", "B b"]);
    expect(planifier("B b A a", "A > a > B > b").plan).toEqual(["A a", "B b"]);
  });

  it("À DÉFAUT, CELLE DONT LA FIN VIENT APRÈS, pour un contenu qui ne consulte pas sa place", () => {
    expect(planifier("B b A a", "B > b > a").plan).toEqual(["A a", "B b"]);
  });

  it("TROIS NIVEAUX, posés dans le désordre", () => {
    expect(planifier("C B A c b a", "A > B > C > x > c > b > a").plan).toEqual(["A a", "B b", "C c"]);
  });

  it("UNE BOUCLE SANS LIEN NE PASSE PAS DEVANT CELLE QUI EN MÈNE UNE AUTRE, et le plan dit qu'elles sont indépendantes", () => {
    const r = planifier("B C A a b c", "A > B > b > a ; C > c");
    expect(r.plan.indexOf("A a")).toBeLessThan(r.plan.indexOf("B b"));
    expect(r.independantes).toBe(true);
    expect(planifier("A B b a", "A > B > b > a").independantes).toBe(false);
  });

  it("UN CYCLE, qu'un vieux projet peut porter, rend tout de même chaque boucle une fois", () => {
    expect(planifier("A B a b", "A > B > b > a > A").plan.sort()).toEqual(["A a", "B b"]);
  });
});
