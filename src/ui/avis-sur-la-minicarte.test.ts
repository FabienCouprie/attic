// @vitest-environment jsdom
// src/ui/avis-sur-la-minicarte.test.ts — Les avis des actions qui n'ont pas abouti se posent au-dessus
// de la minicarte et des boutons du zoom (D61-A).
//
// MESURÉ dans Electron le 2026-12-14, avant : l'avis, centré sur la fenêtre à 16 px du bas, couvrait
// la minicarte sous 1 540 px de fenêtre (72 px sur 202 à 1 400 × 900, la taille par défaut) et les
// boutons du zoom sous 1 160 px ; le clic y allait à l'avis, qui reste jusqu'à sa croix. La mise en
// page ne se calcule pas sous jsdom : ce cas lit les deux feuilles par son analyseur, et tient l'écart
// entre le bas de l'avis et le haut de la minicarte. La minicarte n'a pas de taille dans `App.tsx` :
// React Flow lui donne 150 px de haut (`defaultHeight`). Les boutons du zoom, 104 px sous une marge de
// 15 px (mesurés), restent plus bas qu'elle.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const HAUTEUR_DE_REACT_FLOW = 150;
const AIR = 16;

/** La règle d'une feuille qui porte exactement ce sélecteur, lue par l'analyseur de jsdom. */
function regle(fichier: string, selecteur: string): CSSStyleDeclaration {
  const style = document.createElement("style");
  style.textContent = readFileSync(new URL(fichier, import.meta.url), "utf8");
  document.head.append(style);
  try {
    const trouvees = [...(style.sheet?.cssRules ?? [])]
      .filter((r) => (r as CSSStyleRule).selectorText === selecteur)
      .map((r) => (r as CSSStyleRule).style);
    expect(trouvees, `${fichier} n'a plus de règle ${selecteur} : ce cas ne tient plus rien`).toHaveLength(1);
    return trouvees[0];
  } finally {
    style.remove();
  }
}

/** Une longueur en pixels ; tout autre forme fait tomber le cas, qui ne saurait plus la comparer. */
function pixels(valeur: string, quoi: string): number {
  const v = valeur.trim();
  const n = Number(v.slice(0, -2));
  expect(v.endsWith("px") && Number.isFinite(n), `${quoi} : « ${valeur} » n'est pas une longueur en px`).toBe(true);
  return n;
}

describe("l'avis des actions qui n'ont pas abouti laisse la minicarte libre (D61-A)", () => {
  it("L'AVIS SE POSE AU-DESSUS DE LA MINICARTE, avec 16 px d'air", () => {
    const carte = regle("./atelier.css", ".react-flow__minimap");
    const avis = regle("./avis-rejets.css", ".attic-avis-rejets");
    const marge = pixels(carte.marginBottom, "la marge du bas de la minicarte");
    // UNE BORDURE QUI PREND SA COULEUR D'UNE VARIABLE n'est pas dépliée par jsdom : sa largeur est le
    // premier mot de la déclaration entière.
    const bordure = pixels(carte.borderBottomWidth || carte.getPropertyValue("border").split(/\s+/)[0], "la bordure de la minicarte");
    const hautDeLaCarte = marge + 2 * bordure + HAUTEUR_DE_REACT_FLOW;
    expect(hautDeLaCarte, "la minicarte n'est plus celle qui a été mesurée (162 px du bas)").toBe(162);
    expect(pixels(avis.bottom, "le bas de l'avis"), "avant D61-A, l'avis à 16 px du bas couvrait la minicarte")
      .toBeGreaterThanOrEqual(hautDeLaCarte + AIR);
  });

  it("l'avis reste centré sur la fenêtre et fixe : son écart au bas vaut à toutes les largeurs", () => {
    const avis = regle("./avis-rejets.css", ".attic-avis-rejets");
    expect(avis.position).toBe("fixed");
    expect(avis.left).toBe("50%");
  });
});
