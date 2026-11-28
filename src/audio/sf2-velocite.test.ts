// audio/sf2-velocite.test.ts — La courbe de la vélocité vers l'atténuation, contre la table de FluidSynth.
//
// Les valeurs attendues sont celles de la chaîne de FluidSynth (commit 5500b607) recopiée en flottants
// de 32 bits, relevée le 2026-11-28 : table de `fluid_concave.cpp`, transformation de `fluid_mod.c`,
// quantité 960. Le rendu de ces centibels est gardé par `sf2-velocite-rendu.test.ts`.
import { describe, expect, it } from "vitest";
import { attenuationDeVelocite, attenuationJouee } from "./sf2-velocite";

describe("la vélocité vers l'atténuation", () => {
  it("REND LA TABLE CONCAVE DE FLUIDSYNTH × 960, à un centième de centibel", () => {
    const fluidsynth: Array<[number, number]> = [
      [127, 0], [120, 9.849], [110, 24.964], [100, 41.521], [90, 59.824], [80, 80.285],
      [64, 119.049], [50, 161.933], [40, 200.697], [32, 239.462], [20, 321.109], [10, 441.522], [1, 841.521],
    ];
    for (const [velocite, centibels] of fluidsynth) expect(attenuationDeVelocite(velocite)).toBeCloseTo(centibels, 2);
  });

  it("PLAFONNE LA SOURCE À 127/128 : la vélocité 0 retranche 952,5 centibels, et rien n'ajoute au-delà de 127", () => {
    expect(attenuationDeVelocite(0)).toBe(952.5);
    expect(attenuationDeVelocite(-3)).toBe(952.5);
    expect(attenuationDeVelocite(200)).toBe(0);
  });

  it("BORNE LA SOMME DES ZONES ET DE LA VÉLOCITÉ, et non chacune", () => {
    expect(attenuationJouee(-214, 100)).toBe(0);
    expect(attenuationJouee(-12, 50)).toBeCloseTo(149.933, 2);
    expect(attenuationJouee(1400, 50)).toBe(1440);
    expect(attenuationJouee(300, 127)).toBe(300);
  });
});
