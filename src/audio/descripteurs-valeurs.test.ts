// audio/descripteurs-valeurs.test.ts — Une valeur par trame, donc autant de valeurs que le son est long.
import { describe, expect, it } from "vitest";
import { agregerValeurs, rangDuPlusGrand } from "./descripteurs-valeurs";

describe("agréger les valeurs d'un descripteur", () => {
  it("UN SON LONG NE FAIT PAS DÉBORDER LA PILE : 200 000 trames, le maximum au milieu", () => {
    const valeurs = Array.from({ length: 200_000 }, (_, i) => (i === 123_456 ? 9 : (i % 100) / 100));
    expect(agregerValeurs(valeurs, "maximum")).toBe(9);
    expect(rangDuPlusGrand(valeurs)).toBe(123_456);
    expect(agregerValeurs(valeurs, "mediane")).toBeCloseTo(0.5, 1);
  });

  it("le premier des plus grands, une valeur négative comprise, et zéro quand il n'y a rien", () => {
    expect(rangDuPlusGrand([1, 5, 2, 5])).toBe(1);
    expect(agregerValeurs([-3, -1, -2], "maximum")).toBe(-1);
    expect(agregerValeurs([], "maximum")).toBe(0);
  });
});
