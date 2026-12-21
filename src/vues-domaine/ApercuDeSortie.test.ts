// @vitest-environment jsdom
// vues-domaine/ApercuDeSortie.test.ts — Ce qu'on lit en face d'un port : un son, un silence, ou rien.
//
// QUATRE ÉTATS QUI NE DOIVENT PAS SE CONFONDRE, et c'est la raison d'être de la vue : rien n'a tourné ;
// la sortie porte un son ; elle a été calculée et elle est muette ; le modèle choisi ne la calcule pas.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

import { COLONNES_APERCU, type ApercuDUneSortie } from "../audio/apercu-de-sorties";
import type { VueProps } from "../ui/registre-vues";
import { ApercuDeSortie } from "./ApercuDeSortie";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const apercu = (crete: number, hauteur: number): ApercuDUneSortie => ({ crete, hauteurs: new Float32Array(COLONNES_APERCU).fill(hauteur) });
let demonter: (() => void) | null = null;
afterEach(() => { demonter?.(); demonter = null; localStorage.removeItem("attic-lang"); });

function lire(affichage: object | undefined, rang: number, langue = "fr") {
  localStorage.setItem("attic-lang", langue);
  const hote = document.createElement("div");
  const racine = createRoot(hote);
  const data = { ficheId: "separateur-ia", parametres: {}, ...(affichage ? { _affichage: affichage } : {}) } as unknown as VueProps["data"];
  act(() => racine.render(createElement(ApercuDeSortie, { id: "n", data, rang })));
  demonter = () => act(() => racine.unmount());
  const cadre = hote.querySelector(".attic-apercu-sortie");
  return {
    vide: hote.childElementCount === 0, texte: hote.textContent, titre: cadre?.getAttribute("title"),
    muette: !!hote.querySelector(".attic-apercu-muet"), trace: hote.querySelector("path")?.getAttribute("d") ?? null,
  };
}

/** L'ordonnée la plus haute du tracé, dont le milieu est à 50 et le bord à 0. */
const sommet = (d: string) => Math.min(...[...d.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1])));

describe("l'aperçu d'une sortie", () => {
  it("AVANT TOUT CALCUL, RIEN : pas même un trait, qui passerait pour un silence", () => {
    expect(lire(undefined, 0).vide).toBe(true);
    expect(lire({}, 0).vide).toBe(true);
  });

  it("UN SON SE DESSINE À SA HAUTEUR, et le survol donne sa crête", () => {
    const pleine = lire({ apercus: [apercu(1, 1), apercu(0.1, 0.5)] }, 0);
    expect(sommet(pleine.trace!)).toBeCloseTo(0, 5);
    expect(pleine.titre).toBe("Crête : 0 dB");
    const autre = lire({ apercus: [apercu(1, 1), apercu(0.1, 0.5)] }, 1);
    expect(sommet(autre.trace!)).toBeCloseTo(25, 5);
    expect(autre.titre).toBe("Crête : -20 dB");
    expect(autre.muette).toBe(false);
  });

  it("CHAQUE COLONNE CALCULÉE EST DESSINÉE : une pointe d'une seule colonne ne se perd pas au tracé", () => {
    for (const ou of [0, 37, COLONNES_APERCU - 1]) {
      const a = apercu(1, 0);
      a.hauteurs[ou] = 1;
      expect(sommet(lire({ apercus: [a] }, 0).trace!), `colonne ${ou}`).toBeCloseTo(0, 5);
    }
  });

  it("UNE SORTIE MUETTE EST UN TRAIT PLAT QUI SE DIT, et une sortie non calculée est un mot sans trait", () => {
    const muette = lire({ apercus: [apercu(0, 0), null] }, 0);
    expect(muette).toMatchObject({ muette: true, trace: null, texte: "", titre: "Silence" });
    const absente = lire({ apercus: [apercu(0, 0), null] }, 1);
    expect(absente).toMatchObject({ muette: false, trace: null, texte: "non calculée", titre: "Le modèle choisi ne calcule pas cette sortie" });
  });

  it("EN ANGLAIS AUSSI", () => {
    expect(lire({ apercus: [null] }, 0, "en")).toMatchObject({ texte: "not computed", titre: "The chosen model does not compute this output" });
    expect(lire({ apercus: [apercu(0.5, 0.7)] }, 0, "en").titre).toBe("Peak: -6 dB");
  });
});
