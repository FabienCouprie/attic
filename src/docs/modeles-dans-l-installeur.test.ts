// docs/modeles-dans-l-installeur.test.ts — Un commentaire ne dit un modèle livré que si l'installeur le porte.
//
// POURQUOI. `public/oonx` a quitté l'installeur le 2026-10-08. Le 2026-12-21, cinq fichiers disaient
// encore « le modèle est livré avec l'application », et c'est ce que le message d'un modèle manquant
// supposait : il promettait à des nœuds un modèle qu'ils ne recevaient pas. Les points de contrôle
// Magenta, eux, sont bien dans l'installeur, et les fichiers qui le disent ont raison.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

/** « le modèle est livré avec l'application », « modèle embarqué dans l'app », en une ligne. */
const LE_DIT_LIVRE = /(mod[èe]les?|points? de contr[ôo]le)\b[^\n.]{0,30}(livr[ée]s?|embarqu[ée]s?) (avec|dans) l'app/i;

const sources = (dossier: string): string[] => readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
  const chemin = join(dossier, e.name);
  if (e.isDirectory()) return sources(chemin);
  return /\.(tsx?|c?js|mjs)$/.test(e.name) && !e.name.includes(".test.") ? [chemin] : [];
});

const paquet = JSON.parse(readFileSync("package.json", "utf8")) as { build: { extraResources: { from: string }[] } };
const portes = paquet.build.extraResources.map((r) => r.from);

describe("ce que l'installeur porte, et ce que le code en dit", () => {
  it("il porte Magenta, et aucun des modèles de `public/oonx`", () => {
    expect(portes).toContain("public/magenta");
    expect(portes.filter((p) => p.startsWith("public/oonx"))).toEqual([]);
  });

  it("SEUL UN FICHIER DE MAGENTA DIT SON MODÈLE LIVRÉ", () => {
    const fautifs = ["src", "electron", "scripts"].flatMap(sources)
      .filter((f) => LE_DIT_LIVRE.test(readFileSync(f, "utf8")))
      .filter((f) => !/magenta/i.test(basename(f)) && !/magenta\//.test(readFileSync(f, "utf8")));
    expect(fautifs, "ces modèles se prennent par l'icône « Récupérer les modèles IA »").toEqual([]);
  });

  it("le motif reconnaît les phrases qui étaient fausses", () => {
    for (const phrase of ["LE MODÈLE EST LIVRÉ AVEC L'APPLICATION", "LES MODÈLES SONT LIVRÉS AVEC L'APPLICATION",
      "Modèle embarqué dans l'app via extraResources", "leur modèle est livré avec l'application"]) {
      expect(LE_DIT_LIVRE.test(phrase), phrase).toBe(true);
    }
  });
});
