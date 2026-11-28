// audio/compositeur-grille.test.ts — La grille de vocabulaire se lit, ses cases prennent ce qu'elles
// annoncent, et une ligne fautive se dit avec son numéro.

import { describe, expect, it } from "vitest";
import { FauteGrille, jetons, lireCase, lireGrille, plier } from "./compositeur-grille";

/** La faute qu'une grille lève, ou null. */
function faute(texte: string): FauteGrille | null {
  try { lireGrille(texte); return null; } catch (e) { if (e instanceof FauteGrille) return e; throw e; }
}

describe("le pliage", () => {
  it("retire accents et casse, et fait une espace des apostrophes et des traits d'union", () => {
    expect(plier("Mélodie")).toBe("melodie");
    expect(plier("l'Arpège")).toBe("l arpege");
    expect(plier("Entrée-progressive  lente")).toBe("entree progressive lente");
    expect(jetons("  Une VALSE  lente ")).toEqual(["une", "valse", "lente"]);
  });
});

describe("les cases", () => {
  const note = (s: string) => lireCase("note", jetons(s), 0).map((o) => [o.longueur, o.valeur]);
  it("lisent un nom de note français ou anglais, et son altération collée", () => {
    expect(note("do")).toEqual([[1, "0"]]);
    expect(note("ré")).toEqual([[1, "2"]]);
    expect(note("sol#")).toEqual([[1, "8"]]);
    expect(note("sib")).toEqual([[1, "10"]]);
    expect(note("b")).toEqual([[1, "11"]]);
    expect(note("bb")).toEqual([[1, "10"]]);
    expect(note("eb")).toEqual([[1, "3"]]);
    expect(note("f#")).toEqual([[1, "6"]]);
  });
  it("lisent une altération en toutes lettres après une note nue, et seulement là", () => {
    expect(note("mi bémol")).toEqual([[1, "4"], [2, "3"]]);
    expect(note("c sharp")).toEqual([[1, "0"], [2, "1"]]);
    expect(note("sib bémol")).toEqual([[1, "10"]]);
  });
  it("refusent ce qui n'est ni une note ni un nombre", () => {
    expect(note("valse")).toEqual([]);
    expect(lireCase("n", ["120"], 0)).toEqual([{ longueur: 1, valeur: "120" }]);
    expect(lireCase("n", ["12a"], 0)).toEqual([]);
  });
});

describe("la lecture d'une grille", () => {
  const texte = [
    "# une grille d'essai",
    "[voix]",
    "la mélodie | melody => voix=Melodie",
    "[toujours]",
    "=> voix-principale=melodie ; harmony.Tempo=120",
    "[tempo]",
    "{n} bpm => harmonie.Tempo={n}",
    "[batterie]",
    "sans roulement => melodie.roulement.Mode=Ajouter ; seulement",
    "[bloc accords sombres]",
    "Am/4,Dm/4",
    "# gardé tel quel",
    "E7/8",
    "",
    "[couleur]",
    "sombre => harmonie.Motifs d'accords=@accords sombres",
  ].join("\n");
  const g = lireGrille(texte);

  it("range les entrées, leurs sections et leurs lignes, dans l'ordre", () => {
    expect(g.entrees.map((e) => [e.section, e.ligne])).toEqual([["voix", 3], ["tempo", 7], ["batterie", 9], ["couleur", 16]]);
    expect(g.entrees[0].motifs).toEqual([["la", "melodie"], ["melody"]]);
    expect(g.entrees[1].motifs).toEqual([[{ case: "n" }, "bpm"]]);
  });
  it("pose [toujours] à part, et fait d'une cible anglaise une cible française", () => {
    expect(g.toujours).toEqual([
      { cible: null, reglage: "voix-principale", valeur: "melodie", ligne: 5 },
      { cible: "harmonie", reglage: "Tempo", valeur: "120", ligne: 5 },
    ]);
  });
  it("coupe une affectation au dernier point, et lit une affectation sans valeur comme un oui", () => {
    expect(g.entrees[2].affectations).toEqual([
      { cible: "melodie.roulement", reglage: "Mode", valeur: "Ajouter" },
      { cible: null, reglage: "seulement", valeur: "oui" },
    ]);
  });
  it("remplace @nom par son bloc, lignes et commentaires gardés", () => {
    expect(g.entrees[3].affectations[0].valeur).toBe("Am/4,Dm/4\n# gardé tel quel\nE7/8");
  });
  it("déclare les rôles nommés par voix=, pliés", () => {
    expect(g.roles).toEqual(["melodie"]);
  });
});

describe("une ligne fautive se dit avec son numéro", () => {
  const cas: [string, string, number, RegExp][] = [
    ["sans flèche", "[tempo]\nlent harmonie.Tempo=72", 2, /il manque « => »/],
    ["sans mot hors de [toujours]", "[tempo]\n=> harmonie.Tempo=72", 2, /sous \[toujours\]/],
    ["un mot vide", "lent || slow => harmonie.Tempo=72", 1, /mot vide/],
    ["une case inconnue", "{x} bpm => harmonie.Tempo={x}", 1, /case inconnue/],
    ["une case que l'un des mots n'a pas", "{n} bpm | tempo => harmonie.Tempo={n}", 1, /l'un des mots n'a pas/],
    ["un bloc inconnu", "sombre => harmonie.Motifs d'accords=@nulle part", 1, /bloc inconnu/],
    ["une cible inconnue", "\n\nlent => harmonei.Tempo=72", 3, /cible inconnue : « harmonei »/],
    ["{voix} sous [toujours]", "[toujours]\n=> {voix}.Instrument=40", 2, /\{voix\}/],
    ["une liaison inconnue", "et => liaison=colle", 1, /liaison inconnue/],
    ["une affectation sans réglage", "lent => harmonie.=72", 1, /sans cible ou sans réglage/],
  ];
  for (const [nom, texte, ligne, motif] of cas) {
    it(nom, () => {
      const f = faute(texte);
      expect(f, nom).not.toBeNull();
      expect(f!.ligne).toBe(ligne);
      expect(f!.message).toMatch(motif);
      expect(f!.en).toMatch(/^line \d+: /);
    });
  }
});
