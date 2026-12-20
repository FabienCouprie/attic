// core/boucle-cable-du-debut.test.ts — Un câble tiré d'un début de boucle vers le dehors.
//
// LA RÈGLE EST CELLE DE FABIEN, le 2026-12-19 : le composant du dehors reçoit ce dont part LE DERNIER
// TOUR, comme un câble tiré de l'intérieur reçoit ce que le dernier tour rend. Le dépliage retirait ce
// câble avec le début. Ce fichier tient le câblage rendu et le saut d'une boucle inchangée ; les valeurs,
// par le vrai moteur et les vraies fiches, sont dans `plugins/cable-du-debut-vers-le-dehors.test.ts`.
import { describe, expect, it } from "vitest";
import { deplierBoucles } from "./boucle-graphe";
import { FICHE_DEBUT, FICHE_DEBUT_PLAN, FICHE_FIN, rolesDEssai } from "./boucles-essai";
import { empreinteEntrees, empreinteParametres, empreinteSourcesEntrantes } from "./graphe";
import type { AreteG, NoeudG } from "./meta";
import { empreinteDeBoucle, peutSauterLaBoucle, type CacheDeFin, type MoteurDuRun } from "./saut-de-boucle";

const n = (id: string, ficheId: string, parametres: Record<string, unknown> = {}): NoeudG => ({ id, position: { x: 0, y: 0 }, data: { ficheId, parametres } });
/** Des câbles « source > cible », tous de la sortie 0 vers l'entrée 0. */
const relier = (...cables: string[]): AreteG[] => cables.map((c) => {
  const [source, target] = c.split(" > ");
  return { id: c, source, target, sourceHandle: "out:0", targetHandle: "in:0" };
});
const BOUCLE = ["s > d", "d > m", "m > f"];
const noeuds = (tours: number, debut = FICHE_DEBUT) =>
  [n("s", "gen"), n("d", debut, { Tours: tours }), n("m", "x"), n("f", FICHE_FIN), n("dehors", "y")];
const versDe = (aretes: readonly AreteG[], id: string) => aretes.filter((a) => a.target === id).map((a) => a.source);

describe("le câble du début vers le dehors", () => {
  it("PART DE CE DONT PART LE DERNIER TOUR : le résultat de l'avant-dernier, une seule fois", () => {
    const r = deplierBoucles(noeuds(3), relier(...BOUCLE, "d > dehors"), rolesDEssai);
    expect(versDe(r.aretes, "dehors")).toEqual(["d#1::m"]);
    expect(versDe(r.aretes, "d#2::m"), "le dernier tour part du même résultat").toEqual(["d#1::m"]);
  });

  it("AVEC UN SEUL TOUR, ou un début qui répète, c'est ce qui entre dans la boucle", () => {
    for (const g of [noeuds(1), noeuds(4, FICHE_DEBUT_PLAN)]) {
      expect(versDe(deplierBoucles(g, relier(...BOUCLE, "d > dehors"), rolesDEssai).aretes, "dehors")).toEqual(["s"]);
    }
  });

  it("LE DÉBUT LE COMPTE avec ce qui sort du ventre", () => {
    const sorties = (...plus: string[]) => deplierBoucles(noeuds(3), relier(...BOUCLE, ...plus), rolesDEssai).depliees[0].sortiesVersDehors;
    expect([sorties(), sorties("d > dehors"), sorties("d > dehors", "m > dehors")]).toEqual([0, 1, 2]);
  });

  it("GARDE SON RANG PARMI LES CÂBLES : l'original câblé avant le résultat reste le premier", () => {
    const ordre = (...plus: string[]) => versDe(deplierBoucles(noeuds(2), relier(...BOUCLE, ...plus), rolesDEssai).aretes, "dehors");
    expect(ordre("d > dehors", "f > dehors")).toEqual(["d#0::m", "f"]);
    expect(ordre("f > dehors", "d > dehors")).toEqual(["f", "d#0::m"]);
  });

  it("NE FAIT PAS UN TOUR DE PLUS quand il va droit à la fin, à côté de la chaîne", () => {
    const r = deplierBoucles(noeuds(2), relier(...BOUCLE, "d > f"), rolesDEssai);
    expect(versDe(r.aretes, "f")).toEqual(["d#0::m", "d#1::m"]);
    expect(r.depliees[0].sortiesVersDehors).toBe(0);
  });

  it("ENTRE DEUX BOUCLES QUI PARTENT L'UNE DE L'AUTRE, dans quelque ordre que les fins soient posées", () => {
    // Le début de la seconde est câblé sur celui de la première, et rien d'autre ne les relie.
    const g = [...noeuds(2).slice(0, 4), n("d2", FICHE_DEBUT, { Tours: 2 }), n("m2", "x"), n("f2", FICHE_FIN)];
    const cables = relier(...BOUCLE, "d > d2", "d2 > m2", "m2 > f2");
    for (const ordre of [g, [...g].reverse()]) {
      const r = deplierBoucles(ordre, cables, rolesDEssai);
      expect(r.problemes).toEqual([]);
      expect(versDe(r.aretes, "d2#0::m2")).toEqual(["d#0::m"]);
    }
  });
});

describe("dans une boucle emboîtée", () => {
  const emboite = [n("s", "gen"), n("D", FICHE_DEBUT, { Tours: 2 }), n("o", "x"), n("d", FICHE_DEBUT, { Tours: 2 }), n("m", "x"),
    n("f", FICHE_FIN), n("j", "y"), n("F", FICHE_FIN), n("dehors", "y")];
  const CABLES = ["s > D", "D > o", "o > d", "d > m", "m > f", "f > j", "j > F"];
  const deplier = (...plus: string[]) => {
    const r = deplierBoucles(emboite, relier(...CABLES, ...plus), rolesDEssai);
    expect(r.problemes).toEqual([]);
    const vivants = new Set(r.noeuds.map((x) => x.id));
    expect(r.aretes.filter((a) => !vivants.has(a.source) || !vivants.has(a.target)), "aucun câble en l'air").toEqual([]);
    return r;
  };

  it("DU DÉBUT INTÉRIEUR VERS LE VENTRE DE L'EXTÉRIEUR : une fois par tour du dehors", () => {
    const r = deplier("d > j");
    expect(versDe(r.aretes, "D#0::j").sort()).toEqual(["D#0::d#0::m", "D#0::f"]);
    expect(versDe(r.aretes, "D#1::j").sort()).toEqual(["D#1::d#0::m", "D#1::f"]);
  });

  it("DU DÉBUT INTÉRIEUR VERS LE DEHORS DES DEUX : au dernier tour de chacune", () => {
    expect(versDe(deplier("d > dehors").aretes, "dehors")).toEqual(["D#1::d#0::m"]);
  });

  it("DU DÉBUT EXTÉRIEUR VERS LE DEHORS : ce que le tour d'avant a rendu", () => {
    expect(versDe(deplier("D > dehors").aretes, "dehors")).toEqual(["D#0::j"]);
  });
});

describe("le saut d'une boucle inchangée", () => {
  /** La boucle d'un second run où rien n'a changé : peut-elle se sauter ? */
  const seSaute = (tours: number, debut: string, cables: string[]) => {
    const r = deplierBoucles(noeuds(tours, debut), relier(...BOUCLE, ...cables), rolesDEssai);
    const cache = new Map<string, CacheDeFin>();
    const m: MoteurDuRun = { noeuds: r.noeuds, aretes: r.aretes, cache, reglages: "", toursDesCopies: r.toursDesCopies, resultats: new Map([["s", ["un son"]]]), jamaisCache: () => false };
    const fin = r.noeuds.find((x) => x.id === "f")!;
    cache.set("f", {
      hashParams: empreinteParametres(fin.data as Record<string, unknown>), hashEntree: empreinteEntrees("f", r.aretes), hashSorties: "",
      hashValeursEntree: empreinteSourcesEntrantes("f", r.aretes), empreinteBoucle: empreinteDeBoucle(r.depliees[0], m)!,
    });
    return peutSauterLaBoucle(r.depliees[0], m, new Set());
  };

  it("EST REFUSÉ quand le dehors attend le résultat de l'avant-dernier tour", () => {
    expect([seSaute(2, FICHE_DEBUT, []), seSaute(2, FICHE_DEBUT, ["d > dehors"])]).toEqual([true, false]);
  });

  it("RESTE PERMIS quand le dehors ne demande que ce qui entre dans la boucle : un plan, ou un seul tour", () => {
    expect(seSaute(4, FICHE_DEBUT_PLAN, ["d > dehors"])).toBe(true);
    expect(seSaute(1, FICHE_DEBUT, ["d > dehors"])).toBe(true);
  });
});
