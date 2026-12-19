// @vitest-environment jsdom
// src/ui/avis-sur-la-minicarte.test.ts — Les avis des actions qui n'ont pas abouti se posent au-dessus
// de la minicarte et des boutons du zoom (D61-A), et restent dans le canevas (D62-A).
//
// MESURÉ dans Electron le 2026-12-14, avant : l'avis, centré sur la fenêtre à 16 px du bas, couvrait
// la minicarte sous 1 540 px de fenêtre (72 px sur 202 à 1 400 × 900, la taille par défaut) et les
// boutons du zoom sous 1 160 px ; le clic y allait à l'avis, qui restait jusqu'à sa croix. La mise en
// page ne se calcule pas sous jsdom : ce cas lit les deux feuilles par son analyseur, et tient l'écart
// entre le bas de l'avis et le haut de la minicarte. La minicarte n'a pas de taille dans `App.tsx` :
// React Flow lui donne 150 px de haut (`defaultHeight`). Les boutons du zoom, 104 px sous une marge de
// 15 px (mesurés), restent plus bas qu'elle.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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

describe("l'avis reste dans le canevas, sans déborder sur la palette ni l'inspecteur (D62-A)", () => {
  // MESURÉ dans Electron le 2026-12-14, avant : sous 1 100 px de fenêtre, l'avis de 560 px débordait
  // du canevas ; à 900 × 600, un avis cachait « Tempo » et « Tonalité » du compositeur et quatre
  // catégories de la palette, et le clic y allait à l'avis. Les colonnes sont celles qu'`App.tsx` pose
  // dans son style (palette ouverte ou repliée, inspecteur) : elles l'emportent sur `atelier.css`.
  it("L'AVIS ÔTE À LA FENÊTRE LA PALETTE OUVERTE, L'INSPECTEUR ET 16 PX DE CHAQUE CÔTÉ", () => {
    // `width` et `max-width` plutôt que `min()`, que l'analyseur de jsdom efface sans le dire.
    const avis = regle("./avis-rejets.css", ".attic-avis-rejets");
    expect(pixels(avis.width, "la largeur de l'avis")).toBe(560);
    const plafond = avis.maxWidth.trim();
    const forme = /^calc\(\s*100vw\s*-\s*(\d+)px\s*\)$/.exec(plafond);
    expect(forme, `le plafond de l'avis n'a plus la forme que ce cas lit : « ${plafond} »`).not.toBeNull();
    const ote = Number(forme![1]);
    const app = readFileSync(resolve(__dirname, "App.tsx"), "utf8");
    const colonnes = [...app.matchAll(/"(\d+)px 1fr (\d+)px"/g)].map((c) => [Number(c[1]), Number(c[2])]);
    expect(colonnes.length, "App.tsx ne pose plus ses colonnes en « Npx 1fr Mpx » : ce cas ne tient plus rien").toBeGreaterThan(0);
    const palette = Math.max(...colonnes.map(([p]) => p));
    const inspecteur = Math.max(...colonnes.map(([, i]) => i));
    expect(ote, `l'avis n'ôte que ${ote} px pour une palette de ${palette} et un inspecteur de ${inspecteur} : `
      + "il déborderait sur eux, comme avant D62-A où il n'ôtait que 32 px").toBeGreaterThanOrEqual(palette + inspecteur + 2 * AIR);
  });
});
