// ui/gestes-tenus.test.ts — Ce que `tenirGeste` et `tenirMiseAJour` promettent, hors de toute interface.
//
// Le chemin entier, de l'inspecteur à sa frontière, est éprouvé par `ui/inspecteur-gestes-tenus.test.ts`.
// Ici, ce qu'un rendu ne montre pas : React peut appeler une même mise à jour plusieurs fois, et
// l'erreur ne doit partir qu'une fois, après le rendu où elle a levé et non pendant.
import { describe, expect, it, vi } from "vitest";
import type { SetStateAction } from "react";

import { ChuteDeGeste, tenirGeste, tenirMiseAJour, titreDeChute } from "./gestes-tenus";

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

  it("UN GESTE QUI LÈVE rend son erreur à `relancer`, marquée chute de geste, et ne la laisse pas remonter", () => {
    const relancer = vi.fn();
    const erreur = new Error("le geste a levé");
    expect(() => tenirGeste(relancer, () => { throw erreur; })()).not.toThrow();
    expect(relancer).toHaveBeenCalledTimes(1);
    const chute = relancer.mock.calls[0][0] as ChuteDeGeste;
    expect(chute).toBeInstanceOf(ChuteDeGeste);
    expect(chute.cause, "l'erreur levée est gardée").toBe(erreur);
    expect(chute.message).toBe("le geste a levé");
    expect(chute.nonAppliquee, "un gestionnaire a pu agir avant de lever").toBe(false);
  });
});

describe("ChuteDeGeste", () => {
  it("PORTE LE MESSAGE ET LA PILE de ce qui a levé, même d'une valeur qui n'est pas une erreur", () => {
    const erreur = new Error("levée");
    expect(new ChuteDeGeste(erreur, true).stack).toBe(erreur.stack);
    const texte = new ChuteDeGeste("un texte levé", false);
    expect(texte.message).toBe("un texte levé");
    expect(texte.cause).toBe("un texte levé");
  });

  it("UNE CHUTE DÉJÀ MARQUÉE N'EST PAS ENVELOPPÉE DEUX FOIS", () => {
    const relancer = vi.fn();
    const chute = new ChuteDeGeste(new Error("dedans"), true);
    tenirGeste(relancer, () => { throw chute; })();
    expect(relancer.mock.calls).toEqual([[chute]]);
    expect((relancer.mock.calls[0][0] as ChuteDeGeste).nonAppliquee).toBe(true);
  });

  it("LE TITRE D'UNE CHUTE dit le geste pour une chute de geste, et le lieu de la frontière sinon", () => {
    expect(titreDeChute(new ChuteDeGeste(new Error("x"), false), "frontiere.noeud")).toBe("Ce geste n'a pas pu se faire.");
    expect(titreDeChute(new Error("x"), "frontiere.noeud")).toBe("Ce nœud ne peut pas s'afficher.");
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
    expect(relancer, "une fois, quoique la mise à jour ait levé trois fois").toHaveBeenCalledTimes(1);
    const chute = relancer.mock.calls[0][0] as ChuteDeGeste;
    expect(chute).toBeInstanceOf(ChuteDeGeste);
    expect(chute.cause).toBe(erreur);
    expect(chute.nonAppliquee, "la mise à jour qui a levé n'a pas été appliquée").toBe(true);
  });
});
