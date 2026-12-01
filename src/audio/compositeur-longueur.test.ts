// audio/compositeur-longueur.test.ts — La longueur qu'un morceau du compositeur JOUE, et non celle qu'il
// demande.
//
// Décision F1 de Fabien du 2026-12-01 (« option 2 ») : les longueurs passent de 32, 64 et 128 mesures à
// 64, 128 et 192, pour que le morceau par défaut tombe dans la fourchette des exemples officiels de
// SoundHelix (96 à 224 mesures). LE GARDE JOUE LE GRAPHE JUSQU'AU MÉLANGEUR et lit la mesure où commence
// sa dernière note : un réglage « Mesures » bien posé que l'harmonie ou la matrice ne suivraient pas
// passerait une lecture du graphe, et tombe ici. Les longueurs attendues y sont écrites, et non lues
// dans le module qui les pose.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange } from "./compositeur-jeu";
import { enSectionsDe } from "./compositeur-sections";
import { STYLES } from "./compositeur-styles";
import { lancerFiche } from "./lancer-fiche";
import { notesDuMidi } from "./midi";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const DECIDEES = { courte: 64, moyenne: 128, longue: 192 } as const;

describe("la longueur jouée", () => {
  for (const [longueur, mesures] of Object.entries(DECIDEES) as [keyof typeof DECIDEES, number][]) {
    it(`${longueur} : la dernière note du tango commence dans la mesure ${mesures}`, async () => {
      const c = composer(retoucher(reglagesDuStyle("tango", 7), { longueur }));
      const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
      const jeu = await jouerJusquAuMelange(g, fiches);
      expect(jeu.fautes).toEqual([]);
      const harmonie = g.noeuds.find((n) => n.cle === "harmonie")!.parametres;
      const tempo = Number(harmonie["Tempo"]), temps = Number(harmonie["Temps par mesure"]);
      const notes = (await notesDuMidi(jeu.valeurs.get("melange")?.[0])) ?? [];
      const derniere = Math.max(...notes.map((n) => n.debut));
      // EN MESURES, la première étant la mesure 1.
      const mesure = Math.floor((derniere * tempo) / 60 / temps + 1e-6) + 1;
      expect(mesure, `${longueur} : ${notes.length} notes`).toBe(mesures);
    }, 120_000);
  }
});

// ═══ SEIZE SECTIONS À TOUTE LONGUEUR (décision F1 de Fabien, « Oui, 16 sections ») ═══
// Les contraintes des voix se comptent en sections et ont été écrites pour seize ; la recherche exacte de
// la matrice les tient. Mesuré le 2026-12-01 : en huit sections de huit mesures, la mélodie de chaque style
// ne jouait que deux sections sur huit ; en trente-deux de quatre, la recherche exacte échouait.
describe("la règle des sections", () => {
  it("À QUATRE MESURES, LES MOTIFS RESTENT TELS QUELS : le compositeur d'avant, note pour note", () => {
    for (const m of ["Am/4,G/4,F/4,G/4", "C/4,0/4,F/4,G7/4", "C/6,G7/6,+G7/6,C/6"]) expect(enSectionsDe(m, 4, 4)).toBe(m);
  });
  it("UN MOTIF DE QUATRE MESURES EST REPRIS DANS SA SECTION : deux fois à huit, trois fois à douze", () => {
    expect(enSectionsDe("Am/4,G/4,F/4,G/4", 4, 8)).toBe("Am/4,G/4,F/4,G/4,Am/4,G/4,F/4,G/4");
    expect(enSectionsDe("Am/4,G/4,F/4,G/4", 4, 12)).toBe("Am/4,G/4,F/4,G/4,Am/4,G/4,F/4,G/4,Am/4,G/4,F/4,G/4");
  });
  it("UN TIRAGE REPRIS RENVOIE À CELUI DE LA PREMIÈRE COPIE, pour que les deux moitiés jouent les mêmes accords", () => {
    expect(enSectionsDe("C/4,0/4,F/4,1!0/4", 4, 8)).toBe("C/4,0/4,F/4,1!0/4,C/4,$1/4,F/4,$3/4");
  });
  it("DEUX SECTIONS DE QUATRE MESURES N'EN FONT QU'UNE DE HUIT, et le « + » qui les séparait tombe", () => {
    expect(enSectionsDe("Am/4,0/4,E7/4,Am/4,+Dm/4,Am/4,E7/8", 4, 8)).toBe("Am/4,0/4,E7/4,Am/4,Dm/4,Am/4,E7/8");
    expect(enSectionsDe("C/6,G7/6,+G7/6,C/6", 3, 8)).toBe("C/6,G7/6,G7/6,C/6");
  });
});

describe("seize sections jouées, à toute longueur", () => {
  for (const longueur of ["moyenne", "longue"] as const) {
    it(`${longueur} : l'harmonie de chacun des seize styles compte seize sections`, async () => {
      const comptes: Record<string, number> = {};
      for (const s of STYLES) {
        const c = composer(retoucher(reglagesDuStyle(s.id, 7), { longueur }));
        const harmonie = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe }).noeuds.find((n) => n.cle === "harmonie")!;
        const r = await lancerFiche(fiches.get(harmonie.ficheId) as never, harmonie.parametres, {});
        comptes[s.id] = String(r.valeurs[1] ?? "").split("\n").filter((l) => l !== "").length;
      }
      expect(comptes).toEqual(Object.fromEntries(STYLES.map((s) => [s.id, 16])));
    }, 120_000);
  }
});
