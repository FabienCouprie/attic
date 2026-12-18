// plugins/cercle-film.test.ts — La fiche du Générateur vidéo, qui réunit le cercle et le mode fractal.
import { describe, expect, it } from "vitest";
import { fiches } from "./cercle-film";

describe("le Générateur vidéo", () => {
  const fiche = fiches.find((f) => f.id === "cercle-film")!;
  const parametre = (nom: string) => fiche.parametres.find((p) => p.nom === nom)!;
  const visible = (nom: string, fractal: number) =>
    parametre(nom).visible ? parametre(nom).visible!({ parametres: { Fractal: fractal } }) : true;

  it("est une fiche sans entrée, à sortie Vidéo, jamais mise en cache", () => {
    expect(fiche).toBeDefined();
    expect(fiche.nom).toBe("Générateur vidéo");
    expect(fiche.nomEn).toBe("Video Generator");
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties).toEqual([{ nom: "Vidéo", nomEn: "Video", type: "video" }]);
    expect(fiche.jamaisCache).toBe(true);
  });

  it("déclare vingt-quatre réglages, chacun documenté dans les deux langues", () => {
    expect(fiche.parametres).toHaveLength(24);
    for (const p of fiche.parametres ?? []) {
      expect(p.doc, `${p.nom} : français manquant`).toBeTruthy();
      expect(p.docEn, `${p.nom} : anglais manquant`).toBeTruthy();
    }
    expect(new Set(fiche.parametres.map((p) => p.nom)).size).toBe(24);
  });

  it("porte la case Fractal, décochée par défaut", () => {
    const fractal = parametre("Fractal");
    expect(fractal.type).toBe("case");
    expect(fractal.defaut).toBe(0);
    expect(fractal.plage).toEqual([0, 1]);
  });

  it("isole les réglages de chaque mode", () => {
    const fractals = ["Durée par figure", "Profondeur", "Figure de départ"];
    const cercle = ["Particules", "Vie d'un anneau", "Figure", "Figure d'arrivée", "Style", "Morphing"];
    const communs = ["Durée", "Pulsation initiale", "Définition", "Cadence", "Débit", "Rémanence", "Prompt", "Graine"];
    for (const nom of fractals) {
      expect(visible(nom, 0), `${nom} masqué hors du mode fractal`).toBe(false);
      expect(visible(nom, 1), `${nom} montré en mode fractal`).toBe(true);
    }
    for (const nom of cercle) {
      expect(visible(nom, 0), `${nom} montré dans le mode du cercle`).toBe(true);
      expect(visible(nom, 1), `${nom} masqué en mode fractal`).toBe(false);
    }
    for (const nom of communs) {
      expect(visible(nom, 0), `${nom} montré dans le mode du cercle`).toBe(true);
      expect(visible(nom, 1), `${nom} montré en mode fractal`).toBe(true);
    }
  });

  it("propose les six figures fractales au choix de départ", () => {
    const figure = parametre("Figure de départ");
    expect(figure.options).toHaveLength(6);
    expect(figure.optionsEn).toHaveLength(6);
    expect(figure.optionIds).toHaveLength(6);
    expect(figure.defaut).toBe("Flocon de Koch");
  });

  it("coche Fractal à l'ouverture d'un ancien nœud fractales-film", () => {
    expect(fiche.reglagesHerites).toEqual({ "fractales-film": { Fractal: 1 } });
  });
});
