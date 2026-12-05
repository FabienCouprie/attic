// ui/caler-parametre.test.ts — Le calage de l'inspecteur rend-il la valeur saisie ?
import { describe, expect, it } from "vitest";

import { calerParametre, decimalesDuPas } from "./caler-parametre";

describe("decimalesDuPas", () => {
  it("compte les décimales qu'écrit un pas", () => {
    expect([1, 10, 0.5, 0.25, 0.1, 0.01, 0.001, 1e-7].map(decimalesDuPas)).toEqual([0, 0, 1, 2, 1, 2, 3, 7]);
  });
});

describe("calerParametre", () => {
  it("RAPPORTE 2,38 TEL QU'IL A ÉTÉ SAISI au pas de 0,01, sans le bruit du calage", () => {
    // Avant l'arrondi aux décimales du pas : 2.380000000000001.
    expect(calerParametre({ plage: [-12, 12], pas: 0.01 }, 2.38)).toBe(2.38);
  });

  it("rend chaque centième de trois plages usuelles tel qu'il est entré", () => {
    const fautes: string[] = [];
    for (const plage of [[-12, 12], [-24, 24], [-48, 48]] as [number, number][]) {
      for (let c = -1200; c <= 1200; c++) {
        const v = c / 100;
        const r = calerParametre({ plage, pas: 0.01 }, v);
        if (r !== v) fautes.push(`${plage.join("..")} ${v} → ${r}`);
      }
    }
    expect(fautes).toEqual([]);
  });

  it("cale encore sur le pas et borne encore à la plage", () => {
    expect(calerParametre({ plage: [-12, 12], pas: 1 }, 2.38)).toBe(2);
    expect(calerParametre({ plage: [-12, 12], pas: 0.5 }, 2.38)).toBe(2.5);
    expect(calerParametre({ plage: [-12, 12], pas: 0.01 }, 30)).toBe(12);
    expect(calerParametre({ plage: [30, 1800], pas: 1 }, 1)).toBe(30);
  });

  it("garde les décimales d'une borne basse qui n'est pas sur le pas", () => {
    expect(calerParametre({ plage: [0.5, 10], pas: 1 }, 2.2)).toBe(2.5);
  });

  it("laisse un réglage sans plafond sans plafond", () => {
    expect(calerParametre({ plage: [1, Infinity], pas: 1 }, 1024.4)).toBe(1024);
  });
});
