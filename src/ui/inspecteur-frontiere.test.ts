// @vitest-environment jsdom
// ui/inspecteur-frontiere.test.ts — Ce qui lève dans l'inspecteur ne prend que la place de son panneau.
//
// LE DÉFAUT, relevé le 2026-12-12 : `InspecteurDuCanevas` posait sa frontière autour d'`Inspector`,
// mais calculait hors d'elle ce qu'il lui passait (`trouverDef`, les ports branchés), et son panneau
// tirable rendait hors de toute frontière locale. Une levée dans l'un ou l'autre allait à la frontière
// globale de `main.tsx`, qui remplace l'écran entier, canevas, barre et graphe compris. MESURÉ dans
// l'application avant la réparation, par une levée plantée dans le calcul de `parametresModules`, puis
// dans `PanneauInspecteur`.
//
// CE QUE CE FICHIER MONTE : l'inspecteur du canevas sous la vraie `ErreurBoundary`, à côté d'un témoin
// qui tient la place du reste de l'atelier. Deux fautes, une par frontière : une fiche dont la
// recherche lève, que l'inspecteur fait pour le nœud sélectionné, et le cadre tirable, dont la mise en
// page lève. Pour chacune, la frontière globale ne voit rien, le témoin reste, l'erreur se dit à la
// place qu'elle prend, et sélectionner un autre nœud relève le panneau.
//
// CE QU'IL NE VOIT PAS : ce qui lève dans un gestionnaire de l'inspecteur, qu'aucune frontière de
// React ne tient, et ce que les fonctions passées à `setNodes` ou `setSel` lèvent, dans le rendu
// d'`App.tsx`. L'inspecteur les rend à sa frontière depuis le 2026-12-12 : c'est
// `ui/inspecteur-gestes-tenus.test.ts` qui les éprouve.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { InspecteurDuCanevas } from "./InspecteurDuCanevas";
import type { NoeudAtelier } from "./noeud-atelier";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const TRANQUILLE = {
  id: "sonde-tranquille", nom: "Sonde tranquille", univers: "Traitement", famille: "Essai", parametres: [],
  entrees: [{ nom: "Entrée", type: "essai" }], sorties: [{ nom: "Sortie", type: "essai" }],
};
const REGISTRE = {
  trouverDef: (id: string) => {
    if (id === "sonde-qui-leve") throw new Error("la fiche a levé");
    return id === TRANQUILLE.id ? TRANQUILLE : undefined;
  },
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

const noeud = (id: string, ficheId: string) =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {} } }) as unknown as NoeudAtelier;
const N1 = noeud("n1", "sonde-tranquille");
const N2 = noeud("n2", "sonde-qui-leve");
const N3 = noeud("n3", "sonde-tranquille");

/** La mise en page du cadre tirable lève tant que ceci est vrai : il publie son débord sur la racine. */
const cadre = { leve: false };

describe("l'inspecteur du canevas, derrière ses frontières", () => {
  let racine: Root;
  let hote: HTMLElement;
  // C'est par la console qu'une frontière dit ce qu'elle a tenu : gardé ici, hors de la passe.
  const dites: unknown[][] = [];
  const console_ = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });
  const style = document.documentElement.style;
  const poserPropriete = style.setProperty.bind(style);
  const propriete = vi.spyOn(style, "setProperty").mockImplementation((nom: string, valeur: string | null, priorite?: string) => {
    if (cadre.leve && nom === "--inspecteur-debord") throw new Error("le cadre a levé");
    poserPropriete(nom, valeur, priorite);
  });

  /** L'inspecteur, le nœud `sel` sélectionné, à côté du témoin du reste de l'atelier. */
  async function selectionner(sel: NoeudAtelier | null) {
    await act(async () => {
      racine.render(createElement(ErreurBoundary, null,
        createElement("div", { className: "temoin" }, "le reste de l'atelier"),
        createElement(InspecteurDuCanevas, {
          nodes: [N1, N2, N3], edges: [], sel, setSel: vi.fn(), setNodes: vi.fn(), envoyer: vi.fn(),
          changerReglage: () => null, pushHistorique: vi.fn(), supprimerNoeud: vi.fn(), reinitialiserNoeud: vi.fn(),
        })));
    });
  }
  const global = () => [...hote.querySelectorAll("h2")].some((h) => h.textContent === "Erreur");
  const tenues = () => dites.filter((a) => a[0] === `${MARQUE_FRONTIERE} L'inspecteur a levé une erreur.`).map((a) => (a[1] as Error).message);

  beforeAll(() => {
    configurerRegistreUI(REGISTRE);
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
  });

  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
    propriete.mockRestore();
    console_.mockRestore();
  });

  it("UNE FICHE QUI LÈVE POUR LE NŒUD SÉLECTIONNÉ : le panneau et sa poignée restent, et l'erreur s'y dit", async () => {
    await selectionner(N1);
    expect(hote.querySelector(".inspecteur-panneau")?.textContent, "l'inspecteur montre le nœud : sinon rien n'est éprouvé").toContain("Sonde tranquille");
    await selectionner(N2);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(tenues(), "la fiche a bien levé, et l'inspecteur l'a tenue").toEqual(["la fiche a levé"]);
    expect(hote.querySelector(".temoin")?.textContent).toBe("le reste de l'atelier");
    expect(hote.querySelector(".inspecteur-poignee"), "la poignée du panneau reste").not.toBeNull();
    const repli = hote.querySelector(".inspecteur-panneau .attic-frontiere-panneau");
    expect(repli?.querySelector("strong")?.textContent).toBe("L'inspecteur a levé une erreur.");
    expect(repli?.querySelector("pre")?.textContent).toBe("la fiche a levé");
  });

  it("SÉLECTIONNER UN AUTRE NŒUD RELÈVE L'INSPECTEUR", async () => {
    await selectionner(N3);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
    expect(hote.querySelector(".inspecteur-panneau")?.textContent ?? "").toContain("Sonde tranquille");
  });

  it("LE CADRE TIRABLE QUI LÈVE NE PREND QUE LA COLONNE DE L'INSPECTEUR, et se relève au nœud suivant", async () => {
    act(() => racine.render(null));
    cadre.leve = true;
    await selectionner(N1);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(tenues(), "le cadre a bien levé, et la frontière extérieure l'a tenu").toContain("le cadre a levé");
    expect(hote.querySelector(".temoin")?.textContent).toBe("le reste de l'atelier");
    expect(hote.querySelector(".inspecteur-panneau"), "le cadre tombé ne se montre plus").toBeNull();
    expect(hote.querySelector(".attic-frontiere-panneau pre")?.textContent).toBe("le cadre a levé");
    cadre.leve = false;
    await selectionner(N3);
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
    expect(hote.querySelector(".inspecteur-poignee")).not.toBeNull();
    expect(hote.querySelector(".inspecteur-panneau")?.textContent ?? "").toContain("Sonde tranquille");
  });
});
