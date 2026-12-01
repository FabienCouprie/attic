// audio/compositeur-variations.test.ts — Chaque style joue sans faute à chaque valeur de « Variations ».
//
// Correction du 2026-12-01, sur l'ordre de Fabien : sous « Variations : forte », le plan A1,B1,A2,C1
// demandait un groupe C que les fragments de basse du tango n'écrivent pas. Le motif par fragments tombait
// en faute, et la basse du tango se taisait. Aucun cas ne jouait les styles sous « Forte » : le défaut
// n'a été vu qu'en mesurant la mélodie de F4.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { type Variations, composer, planDesGroupes, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange } from "./compositeur-jeu";
import { STYLES } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const bati = (style: string, variations: Variations) => {
  const c = composer(retoucher(reglagesDuStyle(style, 1), { longueur: "courte", variations }));
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
};

describe("les variations", () => {
  it("UNE LETTRE DU PLAN SANS GROUPE prend le dernier groupe écrit avant elle, avec une variante neuve", () => {
    const ab = "A : 0/4 | 2/4\nB : 0/8 | 2/8";
    expect(planDesGroupes("A1,B1,A2,C1", ab)).toBe("A1,B1,A2,B2");
    expect(planDesGroupes("A1,A2,A1,B1", ab)).toBe("A1,A2,A1,B1");
    expect(planDesGroupes("A1,A1,A1,A1", ab)).toBe("A1,A1,A1,A1");
    // Deux lettres manquantes, et la même partie reprise : elle garde la même variante.
    expect(planDesGroupes("A1,B1,C1,D1,B1", "A : 0/4\nC : 0/8")).toBe("A1,A2,C1,C2,A2");
    // Sans aucun groupe lisible, le plan reste tel quel : le nœud dira la faute.
    expect(planDesGroupes("A1,B1", "# rien")).toBe("A1,B1");
  });

  it("LA BASSE DU TANGO, SOUS « FORTE », joue ses deux groupes : C1 devient B2", () => {
    const plan = (v: Variations) => bati("tango", v).noeuds.find((n) => n.cle === "basse.fragments")?.parametres["Plan"];
    expect([plan("faible"), plan("moyenne"), plan("forte")]).toEqual(["A1,A1,A1,A1", "A1,A2,A1,B1", "A1,B1,A2,B2"]);
  });

  it("AUCUN STYLE NE TOMBE EN FAUTE, à « Faible », « Moyenne » et « Forte »", async () => {
    const fautes: string[] = [];
    for (const s of STYLES) for (const v of ["faible", "moyenne", "forte"] as const) {
      const jeu = await jouerJusquAuMelange(bati(s.id, v), fiches);
      for (const f of jeu.fautes) fautes.push(`${s.id} ${v} : ${f.cle}`);
    }
    expect(fautes).toEqual([]);
  }, 300_000);
});
