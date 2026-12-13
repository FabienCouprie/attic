// ui/gestes-tenus.test.ts — Ce que `tenirGeste` et `tenirMiseAJour` promettent, hors de toute interface.
//
// Le chemin entier, de l'inspecteur à sa frontière, est éprouvé par `ui/inspecteur-gestes-tenus.test.ts`.
// Ici, ce qu'un rendu ne montre pas : React peut appeler une même mise à jour plusieurs fois, et
// l'erreur ne doit partir qu'une fois, après le rendu où elle a levé et non pendant.
import { describe, expect, it, vi } from "vitest";
import type { SetStateAction } from "react";

import { tenirGeste, tenirMiseAJour } from "./gestes-tenus";

/** Un `setState` qui applique chaque mise à jour `appels` fois, comme React peut le faire. */
function etatDe<T>(depart: T, appels = 1) {
  const etat = { valeur: depart };
  const poser = (action: SetStateAction<T>) => {
    for (let i = 0; i < appels; i++) {
      const suite = typeof action === "function" ? (action as (avant: T) => T)(etat.valeur) : action;
      if (i === appels - 1) etat.valeur = suite;
    }
  };
  return { etat, poser };
}

describe("tenirGeste", () => {
  it("UN GESTE QUI NE LÈVE PAS reçoit ses arguments, et rien n'est relancé", () => {
    const relancer = vi.fn();
    const geste = vi.fn();
    tenirGeste(relancer, geste)("Gain", 3);
    expect(geste).toHaveBeenCalledWith("Gain", 3);
    expect(relancer).not.toHaveBeenCalled();
  });

  it("UN GESTE QUI LÈVE rend son erreur à `relancer`, et ne la laisse pas remonter", () => {
    const relancer = vi.fn();
    const erreur = new Error("le geste a levé");
    expect(() => tenirGeste(relancer, () => { throw erreur; })()).not.toThrow();
    expect(relancer.mock.calls).toEqual([[erreur]]);
  });
});

describe("tenirMiseAJour", () => {
  it("UNE VALEUR ET UNE MISE À JOUR QUI NE LÈVE PAS passent telles quelles", () => {
    const { etat, poser } = etatDe(1);
    const relancer = vi.fn();
    const tenu = tenirMiseAJour(poser, relancer);
    tenu(5);
    expect(etat.valeur).toBe(5);
    tenu((n) => n * 2);
    expect(etat.valeur).toBe(10);
    expect(relancer).not.toHaveBeenCalled();
  });

  it("UNE MISE À JOUR QUI LÈVE rend l'état d'avant, à chaque appel, et son erreur une fois, après le rendu", async () => {
    const { etat, poser } = etatDe({ n: 1 }, 3);
    const avant = etat.valeur;
    const relancer = vi.fn();
    const erreur = new Error("la mise à jour a levé");
    tenirMiseAJour(poser, relancer)(() => { throw erreur; });
    expect(etat.valeur, "l'état est celui d'avant, le même objet").toBe(avant);
    expect(relancer, "rien ne part pendant le rendu").not.toHaveBeenCalled();
    await Promise.resolve();
    expect(relancer.mock.calls, "une fois, quoique la mise à jour ait levé trois fois").toEqual([[erreur]]);
  });
});
