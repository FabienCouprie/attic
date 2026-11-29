// audio/compositeur-graphe.test.ts — Une phrase bâtit un graphe SoundHelix valide, câblé comme les deux
// exemples, réglé comme la grille le dit, borné quand il le faut, et toujours le même.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ParametreDef } from "../core/types";
import { valeurCanoniqueChoix } from "../i18n";
import { toutesLesFiches } from "../plugins/catalogue-pret";
import { validerGrapheEcrit } from "../plugins/assemblage";
import { lireGrille } from "./compositeur-grille";
import { grilleParDefaut } from "./compositeur-grille-defaut";
import { lirePhrase } from "./compositeur-lecture";
import { type Catalogue, type GrapheBati, batirGraphe, transpositionDeTonalite } from "./compositeur-graphe";
import { versProjet } from "./compositeur-ecriture";

const fiches = new Map((toutesLesFiches as { id: string; parametres: ParametreDef[] }[]).map((f) => [f.id, f]));
const CATALOGUE: Catalogue = {
  parametres: (id) => fiches.get(id)?.parametres,
  canoniserChoix: (p, v) => valeurCanoniqueChoix(p, v),
};
const GRILLE = lireGrille(grilleParDefaut("fr"));
const batir = (phrase: string, grille = GRILLE) => batirGraphe(lirePhrase(phrase, grille), CATALOGUE, phrase);
const reglage = (g: GrapheBati, cle: string, nom: string) => g.noeuds.find((n) => n.cle === cle)?.parametres[nom];

/** La topologie d'un graphe : ses fiches, et ses câbles de fiche à fiche, port pour port. */
function topologie(g: { nodes: { id: string; data: { ficheId: string } }[]; edges: { source: string; target: string; sourceHandle: string; targetHandle: string }[] },
  melangeSansRang = false) {
  const fiche = new Map(g.nodes.map((n) => [n.id, n.data.ficheId]));
  const cables = g.edges.map((e) => {
    const vers = fiche.get(e.target)!;
    const entree = melangeSansRang && vers === "melangeur-midi" ? "in:*" : e.targetHandle;
    return `${fiche.get(e.source)}:${e.sourceHandle} → ${vers}:${entree}`;
  });
  return { fiches: g.nodes.map((n) => n.data.ficheId).filter((f) => f !== "comment").sort(), cables: cables.sort() };
}
const exemple = (nom: string) => JSON.parse(readFileSync(new URL(`../../exemples/${nom}`, import.meta.url), "utf8"));

describe("vingt phrases", () => {
  const phrases = [
    "", "une valse", "une valse lente et sombre en sol mineur, la mélodie au violon entre tard",
    "une marche vive en ré mineur", "une ballade lumineuse au piano", "une berceuse très lente, la nappe de cordes",
    "un menuet en la mineur", "un hymne en do majeur, l'accompagnement à l'orgue", "une chanson swing en mi mineur",
    "un rock rapide, la batterie forte, la basse électrique", "seulement la basse et la mélodie", "tutti, fin en fondu",
    "une valse avec les claves", "un morceau avec les claves", "sans batterie, sans contrechant", "court, 90 bpm, dépouillé",
    "a slow waltz in d minor, the melody on the flute comes in late", "dense, entrée progressive, sans roulement",
    "une valse viennoise, la harpe", "long, en fa majeur, joyeux, la mélodie à la trompette", "graine 7, shuffle, 6 temps",
  ];
  for (const phrase of phrases) {
    it(`« ${phrase} » bâtit un graphe valide, sans écart`, () => {
      const g = batir(phrase);
      const rapport = validerGrapheEcrit(versProjet(g) as never);
      expect(rapport.fichesInconnues).toEqual([]);
      expect(rapport.problemes).toEqual([]);
      expect(g.ecarts).toEqual([]);
    });
  }
});

describe("la topologie des deux exemples", () => {
  it("la grille par défaut, sans phrase, câble « Un morceau à la SoundHelix »", () => {
    expect(topologie(versProjet(batir("")))).toEqual(topologie(exemple("un-morceau-a-la-soundhelix.json")));
  });
  it("« une valse avec les claves » câble « Une valse à la SoundHelix », au rang des voix au mélangeur près", () => {
    expect(topologie(versProjet(batir("une valse avec les claves")), true))
      .toEqual(topologie(exemple("une-valse-a-la-soundhelix.json"), true));
  });
});

describe("les réglages écrits et déduits", () => {
  const g = batir("une valse avec les claves");
  it("la valse pose ses trois temps, son tempo, son groove et ses motifs", () => {
    expect(reglage(g, "harmonie", "Temps par mesure")).toBe(3);
    expect(reglage(g, "harmonie", "Tempo")).toBe(150);
    expect(reglage(g, "groove", "Groove")).toBe("90,90,110,110,100,100");
    expect(reglage(g, "groove", "Tics par temps")).toBe("2");
    expect(String(reglage(g, "batterie", "Lignes")).split("\n")[0]).toBe("36  batterie  0/4,-/8");
  });
  it("déduit une mesure pour les motifs, la cymbale au dernier tic, le tempo et les répétitions des claves", () => {
    expect(reglage(g, "batterie.fragments", "Tics")).toBe(12);
    expect(reglage(g, "batterie.crescendo", "Tics")).toBe(12);
    expect(reglage(g, "contre.hasard", "Tics")).toBe(12);
    expect(reglage(g, "batterie.cymbale", "Motif")).toBe("-/11,0/1:900");
    expect(reglage(g, "batterie.roulement", "Avant")).toBe("-batterie");
    expect(reglage(g, "claves.euclide", "Tempo")).toBe(150);
    expect(reglage(g, "claves.euclide", "Répétitions")).toBe(32);
    expect(reglage(g, "claves.euclide", "Durée d'un pas")).toBe("croche");
  });
  it("écrit la ligne de chaque voix dans la matrice, et sa « Voix » dans son nœud", () => {
    const lignes = String(reglage(batir("la mélodie entre tard"), "matrice", "Voix")).split("\n");
    expect(lignes).toContain("melodie   part=20-50 entree=6- sortie=3- segments=1-3 longueur=2-");
    expect(lignes).toContain("contre    part=10-40 entree=5- longueur=2- muette");
    expect(reglage(g, "melodie", "Voix")).toBe("melodie");
    expect(reglage(g, "claves", "Voix")).toBe("claves");
  });
  it("numérote les graines depuis la graine de base", () => {
    expect(reglage(batir(""), "harmonie", "Graine")).toBe(1);
    expect(reglage(batir(""), "matrice", "Graine")).toBe(2);
    expect(reglage(batir("graine 7"), "harmonie", "Graine")).toBe(7);
  });
});

describe("la tonalité", () => {
  it("se transpose depuis la mineur, ou do majeur, entre −6 et +5", () => {
    expect(transpositionDeTonalite(9, false)).toBe(0);
    expect(transpositionDeTonalite(2, false)).toBe(5);
    expect(transpositionDeTonalite(7, false)).toBe(-2);
    expect(transpositionDeTonalite(4, false)).toBe(-5);
    expect(transpositionDeTonalite(0, true)).toBe(0);
    expect(transpositionDeTonalite(2, true)).toBe(2);
    expect(transpositionDeTonalite(5, true)).toBe(5);
  });
  it("va au mélangeur, sur chaque voix hors du canal 10", () => {
    const g = batir("en ré mineur");
    expect(g.transposition).toBe(5);
    const melange = g.noeuds.find((n) => n.cle === "melange")!.parametres;
    expect([1, 2, 3, 4, 5, 6].map((k) => melange[`Transposition ${k}`])).toEqual([5, 5, 5, 5, 5, 5]);
    expect(melange["Transposition 7"]).toBeUndefined();
    expect(batir("en sol mineur").transposition).toBe(-2);
    expect(batir("en do majeur").transposition).toBe(0);
  });
});

describe("les voix présentes et les bornes", () => {
  // LES COMPTES SE BORNENT AUX VOIX QUI ONT LE DROIT DE JOUER (lot L0, `compositeur-matrice.ts`). Ce cas
  // attendait « 1,2,2,2 » et « 2,2 » jusqu'au 2026-11-29 : deux voix aux sections 2 à 4 quand la mélodie
  // n'entre qu'à la cinquième, deux aux deux dernières quand elle se tait avant. Aucune matrice ne les
  // tenait, et rien ne le voyait, ce cas ne jouant pas la matrice.
  it("« seulement » ne garde que les rôles nommés, et borne la matrice aux voix qui peuvent jouer", () => {
    const g = batir("seulement la basse et la mélodie");
    expect(g.voix.map((v) => v.role)).toEqual(["basse", "melodie"]);
    expect(reglage(g, "matrice", "Voix actives max")).toBe(2);
    expect(reglage(g, "matrice", "Entrée")).toBe("1,1,1,1");
    expect(reglage(g, "matrice", "Sortie")).toBe("1,1");
  });
  it("« sans » retire une voix ; « sans roulement » relie la batterie à la cymbale", () => {
    expect(batir("une valse sans batterie").noeuds.some((n) => n.role === "batterie")).toBe(false);
    const g = batir("sans roulement");
    expect(g.noeuds.some((n) => n.cle === "batterie.roulement" || n.cle === "batterie.crescendo")).toBe(false);
    expect(g.aretes).toContainEqual({ de: "batterie", sortie: 0, vers: "batterie.cymbale", entree: 0 });
  });
  it("borne un nombre à la plage de son réglage, et le dit", () => {
    const g = batir("à 400 bpm");
    expect(reglage(g, "harmonie", "Tempo")).toBe(240);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["harmonie.Tempo : 400 borné à 240"]);
  });
  it("dit un réglage inconnu et un choix inconnu", () => {
    const grille = lireGrille(`${grilleParDefaut("fr")}\n[essai]\nzut => harmonie.Tempi=3 ; groove.Tics par temps=5`);
    expect(batir("zut", grille).ecarts.map((e) => e.fr))
      .toEqual(["harmonie : réglage inconnu « Tempi »", "groove.Tics par temps : « 5 » n'est pas un choix de « Tics par temps »"]);
  });
  it("écarte la neuvième voix : le mélangeur n'en prend que huit", () => {
    const grille = lireGrille(`${grilleParDefaut("fr")}\n[essai]\nneuf => ensemble=nappe,basse,arpege,accomp,contre,melodie,batterie,claves,solo\n[voix]\nle solo => voix=solo\n[toujours]\n=> solo.genre=melodie`);
    const g = batir("neuf", grille);
    expect(g.voix).toHaveLength(8);
    expect(g.ecarts.map((e) => e.fr)).toEqual(["« solo » écarté : le mélangeur n'a que 8 entrées"]);
  });
});

it("bâtit le même graphe pour la même phrase", () => {
  const phrase = "une valse lente et sombre en sol mineur, la mélodie au violon entre tard";
  expect(batir(phrase)).toEqual(batir(phrase));
});
