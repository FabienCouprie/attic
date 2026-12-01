// audio/compositeur-forme.test.ts — La forme de l'entrée et de la sortie d'un morceau du compositeur, telle
// qu'il la JOUE.
//
// Décision F2 du 2026-12-01 : chaque exemple officiel de SoundHelix tire la forme de son entrée et de sa
// sortie dans une liste, quand tous nos morceaux montaient par 1,2,3,4 et finissaient par 3,2. Mesuré
// avant F2 sur 16 styles et 4 graines : les 64 morceaux entraient sur une voix et finissaient sur deux.
// La table commune de `communs.json` monte d'une voix par section depuis 1 ou 2, jusqu'à 3 ou 4, et
// descend de même vers 2 ou 1 ; la graine en tire une de chaque.
//
// LE GARDE JOUE LE GRAPHE JUSQU'AU MÉLANGEUR et compte les voix qui jouent à la première et à la
// dernière section. Une voix y compte quand une de ses notes commence avant la dernière mesure de la
// section : le roulement d'une mesure que la batterie joue avant d'entrer n'est pas une voix de plus.
// Les formes attendues sont écrites ici, et non lues dans le module qui les tire.

import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { type Catalogue, batirGraphe } from "./compositeur-graphe";
import { composer, reglagesDuStyle, retoucher } from "./compositeur-dimensions";
import { type FicheJouable, jouerJusquAuMelange, notesDuRole } from "./compositeur-jeu";
import { COMMUNS, STYLES } from "./compositeur-styles";

const fiches = new Map((toutesLesFiches as unknown as FicheJouable[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres as ParametreDef[] | undefined,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};

const DECIDEES = {
  entrees: ["1,2,3,4", "1,2,3", "2,3,4", "2,3"],
  sorties: ["3,2", "2,1", "4,3,2", "3,2,1"],
};

/** Le réglage que le compositeur demande à la matrice, avant les bornes du constructeur. */
const demande = (c: ReturnType<typeof composer>, reglage: string) =>
  c.lecture.affectations.find((a) => a.cible === "matrice" && a.reglage === reglage)?.valeur;

/** Les voix qui jouent à la première et à la dernière section, et les comptes que la matrice a reçus. */
async function jouer(style: string, graine: number) {
  const c = composer(retoucher(reglagesDuStyle(style, graine), { longueur: "courte" }));
  const g = batirGraphe(c.lecture, CATALOGUE, c.titre.fr, [], { graineDe: c.graineDe });
  const jeu = await jouerJusquAuMelange(g, fiches);
  expect(jeu.fautes, `${style}, graine ${graine}`).toEqual([]);
  const harmonie = g.noeuds.find((n) => n.cle === "harmonie")!.parametres;
  const matrice = g.noeuds.find((n) => n.cle === "matrice")!.parametres;
  const temps = Number(harmonie["Temps par mesure"]);
  const mesuresParSection = Number(harmonie["Mesures"]) / 16;
  let premiere = 0, derniere = 0;
  for (const v of g.voix) {
    const mesures = new Set((await notesDuRole(jeu, g, v.role)).map((n) => Math.floor(n.temps / temps)));
    // AVANT LA DERNIÈRE MESURE DE LA SECTION : une nappe qui tient ses accords n'attaque parfois que dans
    // une seule mesure de la section, et compte ; le roulement d'avant l'entrée de la batterie, non.
    const dans = (k: number) => [...mesures].some((m) => m >= k * mesuresParSection && m < (k + 1) * mesuresParSection - 1);
    if (dans(0)) premiere++;
    if (dans(15)) derniere++;
  }
  const comptes = (nom: string) => String(matrice[nom]).split(",").map(Number);
  return { c, premiere, derniere, entree: comptes("Entrée"), sortie: comptes("Sortie") };
}

describe("la forme de l'entrée et de la sortie", () => {
  it("LA TABLE COMMUNE EST CELLE DÉCIDÉE, la forme d'avant F2 en tête", () => {
    expect(COMMUNS.formes).toEqual(DECIDEES);
  });

  it("SOUS « VARIATIONS : FAIBLE », chaque style garde la forme d'avant F2", () => {
    for (const s of STYLES) {
      const c = composer(retoucher(reglagesDuStyle(s.id, 7), { variations: "faible" }));
      expect([demande(c, "Entrée"), demande(c, "Sortie")], s.id).toEqual(["1,2,3,4", "3,2"]);
    }
  });

  it("LA PREMIÈRE ET LA DERNIÈRE SECTION JOUENT LE NOMBRE DE VOIX TIRÉ, et les seize styles n'ont plus tous la même forme", async () => {
    const demandees = { entrees: new Set<string>(), sorties: new Set<string>() };
    const jouees = { premiere: new Set<number>(), derniere: new Set<number>() };
    for (const s of STYLES) for (const graine of [1, 2]) {
      const j = await jouer(s.id, graine);
      const ici = `${s.id}, graine ${graine}`;
      expect(DECIDEES.entrees, ici).toContain(demande(j.c, "Entrée"));
      expect(DECIDEES.sorties, ici).toContain(demande(j.c, "Sortie"));
      demandees.entrees.add(demande(j.c, "Entrée")!);
      demandees.sorties.add(demande(j.c, "Sortie")!);
      expect(j.premiere, `${ici} : première section, entrée ${j.entree}`).toBe(j.entree[0]);
      expect(j.derniere, `${ici} : dernière section, sortie ${j.sortie}`).toBe(j.sortie[j.sortie.length - 1]);
      jouees.premiere.add(j.premiere);
      jouees.derniere.add(j.derniere);
    }
    // TOUTES LES FORMES SONT TIRÉES sur ces trente-deux morceaux, et le morceau entre sur une ou deux voix,
    // finit sur une ou deux.
    expect([...demandees.entrees].sort()).toEqual([...DECIDEES.entrees].sort());
    expect([...demandees.sorties].sort()).toEqual([...DECIDEES.sorties].sort());
    expect([...jouees.premiere].sort()).toEqual([1, 2]);
    expect([...jouees.derniere].sort()).toEqual([1, 2]);
  }, 300_000);
});
