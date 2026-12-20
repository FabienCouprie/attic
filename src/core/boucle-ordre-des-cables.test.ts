// core/boucle-ordre-des-cables.test.ts — Le dépliage garde à chaque câble le rang où il a été posé.
//
// LA RÈGLE EST CELLE DE FABIEN, le 2026-12-20, pour le dehors comme pour le dedans de la boucle. Un
// composant à entrée dynamique lit ses câbles dans l'ordre du tableau. Le dépliage refaisait en fin de liste
// ceux qui sortent du ventre, et rangeait ceux du ventre par sorte : internes, venus du dehors, puis venus du
// début. Les retirer et les reposer n'y changeait rien. Ce fichier tient le câblage rendu ; ce que les
// composants en font, par le vrai moteur, est dans `plugins/ordre-des-cables-d-une-boucle.test.ts`.
import { describe, expect, it } from "vitest";
import { deplierBoucles } from "./boucle-graphe";
import { FICHE_DEBUT, FICHE_DEBUT_PLAN, FICHE_FIN, rolesDEssai } from "./boucles-essai";
import type { AreteG, NoeudG } from "./meta";

const n = (id: string, ficheId = "x", parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Des câbles « source > cible », tous de la sortie 0 vers l'entrée 0. */
const relier = (cables: string[]): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  return { id: c, source, target, sourceHandle: "out:0", targetHandle: "in:0" };
});
/** Tous les ordres d'une liste. */
const ordres = <T>(xs: T[]): T[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => ordres([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));

/** Déplie, et rend les sources de `cible` dans l'ordre où elle les lira. */
function recoit(noeuds: NoeudG[], cables: string[], cible: string): string[] {
  const r = deplierBoucles(noeuds, relier(cables), rolesDEssai);
  expect(r.problemes).toEqual([]);
  const ids = r.aretes.map((a) => a.id);
  expect(new Set(ids).size, "un identifiant par câble").toBe(ids.length);
  return r.aretes.filter((a) => a.target === cible).map((a) => a.source);
}
/** Chaque ordre de pose des `sources` de `cible`, rendu tel quel, la source visible à la place de la copie. */
function chaqueOrdre(noeuds: NoeudG[], boucle: string[], cible: string, lue: string, attendu: Record<string, string>) {
  const tous = ordres(Object.keys(attendu));
  for (const ordre of tous) {
    expect(recoit(noeuds, [...boucle, ...ordre.map((s) => `${s} > ${cible}`)], lue), ordre.join(" puis ")).toEqual(ordre.map((s) => attendu[s]));
  }
  return tous.length;
}

describe("un composant du dehors", () => {
  const noeuds = (debut = FICHE_DEBUT) => [n("s"), n("z"), n("d", debut, { Tours: 3 }), n("m"), n("u"), n("f", FICHE_FIN), n("dehors")];
  const BOUCLE = ["s > d", "d > m", "m > u", "u > f"];

  it("LIT SES CÂBLES DANS L'ORDRE OÙ ILS SONT POSÉS : de l'intérieur, du début, de la fin et d'ailleurs", () => {
    const nb = chaqueOrdre(noeuds(), BOUCLE, "dehors", "dehors", { m: "d#2::m", u: "d#2::u", d: "d#1::u", f: "f", z: "z" });
    expect(nb, "cinq câbles, cent vingt ordres").toBe(120);
  });

  it("AVEC UN DÉBUT QUI RÉPÈTE, de même", () => {
    chaqueOrdre(noeuds(FICHE_DEBUT_PLAN), BOUCLE, "dehors", "dehors", { m: "d#2::m", d: "s", f: "f" });
  });

  it("LE CÂBLE POSÉ AVANT LA BOUCLE reste devant aussi : son rang est celui du tableau entier", () => {
    expect(recoit(noeuds(), ["m > dehors", ...BOUCLE, "f > dehors"], "dehors")).toEqual(["d#2::m", "f"]);
  });
});

describe("un composant du ventre", () => {
  const noeuds = (debut = FICHE_DEBUT) => [n("s"), n("z"), n("d", debut, { Tours: 3 }), n("m"), n("x"), n("f", FICHE_FIN)];
  const BOUCLE = ["s > d", "d > m", "x > f"];

  it("LIT SES CÂBLES DANS L'ORDRE OÙ ILS SONT POSÉS, à chaque tour", () => {
    chaqueOrdre(noeuds(), BOUCLE, "x", "d#0::x", { d: "s", m: "d#0::m", z: "z" });
    chaqueOrdre(noeuds(), BOUCLE, "x", "d#2::x", { d: "d#1::x", m: "d#2::m", z: "z" });
  });

  it("AVEC UN DÉBUT QUI RÉPÈTE, de même", () => {
    chaqueOrdre(noeuds(FICHE_DEBUT_PLAN), BOUCLE, "x", "d#2::x", { d: "s", m: "d#2::m", z: "z" });
  });

  it("LA FIN, ELLE, REÇOIT SES TOURS DANS L'ORDRE DES TOURS, où que son câble soit posé", () => {
    for (const cables of ordres(["s > d", "d > m", "m > x", "x > f"])) {
      expect(recoit(noeuds(), cables, "f"), cables.join(", ")).toEqual(["d#0::x", "d#1::x", "d#2::x"]);
    }
  });
});

describe("des boucles emboîtées", () => {
  // [D ×2 → o → [d ×2 → m → u → f] → j → F], et un composant du dehors.
  const noeuds = [n("s"), n("z"), n("D", FICHE_DEBUT, { Tours: 2 }), n("o"), n("d", FICHE_DEBUT, { Tours: 2 }), n("m"), n("u"), n("f", FICHE_FIN), n("j"), n("F", FICHE_FIN), n("dehors")];
  const BOUCLES = ["s > D", "D > o", "o > d", "d > m", "m > u", "u > f", "j > F"];

  it("DANS LE VENTRE DE L'EXTÉRIEURE, les câbles de l'intérieure gardent leur rang parmi les autres", () => {
    const tour1 = { m: "D#1::d#1::m", d: "D#1::d#0::u", f: "D#1::f", D: "D#0::j", z: "z" };
    chaqueOrdre(noeuds, BOUCLES, "j", "D#1::j", tour1);
  });

  it("DANS LE VENTRE DE L'INTÉRIEURE, ceux de l'extérieure aussi", () => {
    chaqueOrdre(noeuds, [...BOUCLES.filter((c) => c !== "m > u"), "f > j"], "u", "D#1::d#1::u", { m: "D#1::d#1::m", d: "D#1::d#0::u", o: "D#1::o", D: "D#0::j", z: "z" });
  });

  it("AU DEHORS DES DEUX, chacun sort au dernier tour et garde son rang", () => {
    chaqueOrdre(noeuds, [...BOUCLES, "f > j"], "dehors", "dehors", { m: "D#1::d#1::m", d: "D#1::d#0::u", o: "D#1::o", F: "F", D: "D#0::j" });
  });
});
