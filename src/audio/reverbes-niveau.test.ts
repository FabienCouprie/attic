// audio/reverbes-niveau.test.ts — La loi de mélange et le calage d'énergie des réverbérations.
import { describe, expect, it } from "vitest";
import { energieSignal, facteurCalageEnergie, gainsMelange } from "./reverbes-niveau";

describe("la loi de mélange des réverbérations", () => {
  it("est un fondu croisé à puissance constante", () => {
    for (const m of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const { sec, humide } = gainsMelange(m);
      expect(sec * sec + humide * humide, `m=${m}`).toBeCloseTo(1, 12);
    }
  });

  it("rend exactement le sec à zéro et exactement le mouillé à un", () => {
    expect(gainsMelange(0)).toEqual({ sec: 1, humide: 0 });
    expect(gainsMelange(1)).toEqual({ sec: 0, humide: 1 });
    expect(gainsMelange(-1)).toEqual({ sec: 1, humide: 0 });
    expect(gainsMelange(2)).toEqual({ sec: 0, humide: 1 });
  });
});

describe("le calage d'énergie du mouillé", () => {
  it("ramène l'énergie du mouillé à celle de l'entrée", () => {
    const x = Float32Array.from({ length: 100 }, (_, i) => Math.sin(i / 7));
    const mouille = Float32Array.from({ length: 100 }, (_, i) => 3 * Math.cos(i / 5));
    const g = facteurCalageEnergie(mouille, mouille.length, energieSignal(x));
    expect(energieSignal(mouille) * g * g).toBeCloseTo(energieSignal(x), 6);
  });

  it("laisse un mouillé muet muet, et un mouillé déjà calibré à son facteur un", () => {
    expect(facteurCalageEnergie(new Float32Array(10), 10, 5)).toBe(1);
    expect(facteurCalageEnergie(Float32Array.from([1, 0, 0]), 3, 1)).toBeCloseTo(1, 12);
  });
});
