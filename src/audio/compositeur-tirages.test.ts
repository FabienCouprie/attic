// audio/compositeur-tirages.test.ts — Le rythme que l'arpège tire mesure par mesure parmi les mesures que
// son style écrit, et les voix qui gardent le leur.
//
// Décision F5 du 2026-12-01 (« Arpège seul ») : l'arpège des officiels court en doubles croches, de 15,3 à
// 17 départs par mesure, le nôtre en croches, 8,8. Il tire maintenant son groupe A dans le dense : mesuré
// sur 16 styles et 2 graines, 16,4 départs par quatre temps. L'accompagnement et la basse gardent leur
// rythme écrit, qui porte la signature de chaque style (`compositeur-styles-differents.test.ts`), et
// l'arpège ne tire que dans la mesure propre du style.
//
// LE GARDE JOUE CHAQUE STYLE JUSQU'AU MÉLANGEUR et lit les départs de l'arpège, mesure par mesure.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, type GrapheBati, batirGraphe } from "./compositeur-graphe";
import { type ReglagesComposition, composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { COMMUNS, MESURES, type NiveauRythme, STYLES } from "./compositeur-styles";
import { mesuresDuMotif } from "./compositeur-tirages";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const bati = (r: ReglagesComposition) => {
  const c = composer(r);
  return batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
};
const noeud = (g: GrapheBati, cle: string) => g.noeuds.find((n) => n.cle === cle);

describe("le rythme tiré de l'arpège", () => {
  it("LES GROUPES DÉCIDÉS : la mélodie A le régulier et le syncopé, B le dense ; l'arpège A le dense, B le régulier et le syncopé", () => {
    expect(COMMUNS.tirages).toEqual({
      melodie: { A: ["regulier", "syncope"], B: ["dense"], C: ["syncope"] },
      arpege: { A: ["dense"], B: ["regulier", "syncope"], C: ["syncope"] },
    });
  });

  it("UNE MESURE SE COUPE APRÈS LES GROUPES DÉPLIÉS, et un motif court se répète jusqu'à la barre", () => {
    expect(mesuresDuMotif("(0/2:700,0/1:500,0/1:600)*4", 16)).toEqual(["0/2:700,0/1:500,0/1:600,0/2:700,0/1:500,0/1:600,0/2:700,0/1:500,0/1:600,0/2:700,0/1:500,0/1:600"]);
    expect(mesuresDuMotif("0/2,1/2,2/2,1/2", 16)).toEqual(["0/2,1/2,2/2,1/2,0/2,1/2,2/2,1/2"]);
    expect(mesuresDuMotif("0/8,2/8,0/12,0/4", 16)).toEqual(["0/8,2/8", "0/12,0/4"]);
    expect([mesuresDuMotif("0/6,0/12,0/14", 16), mesuresDuMotif("0/4\n2/4", 16), mesuresDuMotif({ Notes: "0,2" }, 16)]).toEqual([null, null, null]);
  });

  it("LES RYTHMES DE L'ARPÈGE DE CHAQUE STYLE SE COUPENT NET dans sa mesure", () => {
    const coupes: string[] = [];
    for (const s of STYLES) {
      const { temps, tics } = MESURES[s.mesure];
      for (const n of ["regulier", "syncope", "dense"] as NiveauRythme[]) {
        if (mesuresDuMotif(s.voix.arpege?.rythmes?.[n], temps * Number(tics)) === null) coupes.push(`${s.id} ${n}`);
      }
    }
    expect(coupes).toEqual([]);
  });

  it("L'ACCOMPAGNEMENT ET LA BASSE GARDENT LEUR RYTHME ÉCRIT, et l'arpège d'une mesure acceptée aussi", () => {
    const tires: string[] = [];
    for (const s of STYLES) {
      const g = bati(reglagesDuStyle(s.id, 1));
      if (noeud(g, "accomp.fragments")) tires.push(`${s.id} accomp`);
      // LA BASSE DU TANGO joue les fragments que son style écrit lui-même, et eux seuls.
      const basse = noeud(g, "basse.fragments");
      if (basse && basse.parametres["Fragments"] !== s.voix.basse?.fragments?.regulier) tires.push(`${s.id} basse`);
    }
    expect(tires).toEqual([]);
    for (const [style, mesure] of [["ballade", "12/8"], ["rock", "12/8"], ["marche", "6/8"]] as const) {
      const g = bati(retoucher(reglagesDuStyle(style, 1), { mesure }));
      expect(noeud(g, "arpege.fragments"), `${style} ${mesure}`).toBeUndefined();
      expect(noeud(g, "arpege")?.parametres["Motif"], `${style} ${mesure}`).toBe(STYLES.find((s) => s.id === style)!.mesures![mesure]!.voix.arpege!.rythmes!.regulier);
    }
  });

  it("L'ARPÈGE DE CHAQUE STYLE COURT EN DOUBLES CROCHES : au moins douze départs par quatre temps, sur deux graines", async () => {
    // L'AMBIENT ÉCRIT UN ARPÈGE LENT (décision E1, 2026-12-01) : son dense est en croches, huit départs.
    const PLANCHERS: Readonly<Record<string, number>> = { ambient: 6 };
    const lents: string[] = [];
    for (const s of STYLES) for (const graine of [1, 2]) {
      const { temps } = MESURES[s.mesure];
      const g = bati(retoucher(reglagesDuStyle(s.id, graine), { longueur: "courte" }));
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes, `${s.id} ${graine}`).toEqual([]);
      const parMesure = new Map<number, Set<number>>();
      for (const n of await notesDuRole(jeu, g, "arpege")) {
        const k = Math.floor(n.temps / temps + 1e-9);
        if (!parMesure.has(k)) parMesure.set(k, new Set());
        parMesure.get(k)!.add(Math.round((n.temps - k * temps) * 12));
      }
      const departs = [...parMesure.values()].reduce((a, d) => a + d.size, 0);
      const parQuatre = (departs / Math.max(1, parMesure.size)) * (4 / temps);
      if (parMesure.size === 0 || parQuatre < (PLANCHERS[s.id] ?? 12)) lents.push(`${s.id} ${graine} : ${parQuatre.toFixed(1)}`);
    }
    expect(lents).toEqual([]);
  }, 300_000);
});
