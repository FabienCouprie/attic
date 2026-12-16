// plugins/fractales-film.test.ts — La fiche du générateur vidéo fractal.
import { describe, expect, it } from "vitest";
import { fiches } from "./fractales-film";

describe("le générateur vidéo fractal", () => {
  const fiche = fiches.find((f) => f.id === "fractales-film")!;

  it("est une fiche sans entrée, à sortie Vidéo, jamais mise en cache", () => {
    expect(fiche).toBeDefined();
    expect(fiche.entrees).toEqual([]);
    expect(fiche.sorties).toEqual([{ nom: "Vidéo", nomEn: "Video", type: "video" }]);
    expect(fiche.jamaisCache).toBe(true);
  });

  it("déclare dix-sept réglages, chacun documenté dans les deux langues", () => {
    expect(fiche.parametres).toHaveLength(17);
    for (const p of fiche.parametres ?? []) {
      expect(p.doc, `${p.nom} : français manquant`).toBeTruthy();
      expect(p.docEn, `${p.nom} : anglais manquant`).toBeTruthy();
    }
  });

  it("propose les six figures fractales au choix de départ", () => {
    const figure = fiche.parametres?.find((p) => p.nom === "Figure de départ");
    expect(figure?.options).toHaveLength(6);
    expect(figure?.optionsEn).toHaveLength(6);
    expect(figure?.optionIds).toHaveLength(6);
    expect(figure?.defaut).toBe("Flocon de Koch");
  });
});
