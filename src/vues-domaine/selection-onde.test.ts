// vues-domaine/selection-onde.test.ts — Une sélection déplacée ne sort pas du son.
import { describe, expect, it } from "vitest";
import { selectionDeplacee, selectionTracee } from "./selection-onde";

describe("la sélection sur l'onde", () => {
  it("SE TRACE DANS LES DEUX SENS", () => {
    expect(selectionTracee(2, 5)).toEqual({ debut: 2, duree: 3 });
    expect(selectionTracee(5, 2)).toEqual({ debut: 2, duree: 3 });
  });

  it("SUIT LE POINT SAISI, et garde sa durée", () => {
    expect(selectionDeplacee(3, 0.5, 2, 10)).toEqual({ debut: 2.5, duree: 2 });
  });

  it("S'ARRÊTE AUX DEUX BORDS DU SON : saisie par son début et traînée au bout, elle y finit au lieu d'y commencer", () => {
    expect(selectionDeplacee(10, 0, 2, 10)).toEqual({ debut: 8, duree: 2 });
    expect(selectionDeplacee(0, 1.5, 2, 10)).toEqual({ debut: 0, duree: 2 });
  });

  it("une sélection aussi longue que le son ne bouge pas", () => {
    expect(selectionDeplacee(7, 1, 10, 10)).toEqual({ debut: 0, duree: 10 });
  });
});
