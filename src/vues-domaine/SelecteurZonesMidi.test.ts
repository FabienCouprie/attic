// @vitest-environment jsdom
// vues-domaine/SelecteurZonesMidi.test.ts — La vue du sélecteur multi-zones MIDI, montée et manipulée.
//
// CE QUE CE FICHIER GARDE (lot 2, D3, 2026-12-12). Le calcul est tenu par
// `selecteur-zones-midi-calcul.test.ts` ; ici, c'est le câblage de la vue qu'on éprouve, ce que
// des nombres ne disent pas :
// - sans rien de désigné, la vue le dit, et la liste des zones reste là, en secondes ;
// - le rouleau dessine les notes reçues ;
// - un glissé trace une sélection aimantée, « Ajouter » l'écrit par le geste commun des zones ;
// - un glissé dans la sélection la déplace ;
// - l'aimant choisi change le tracé ;
// - la molette zoome, et la croix retire une zone.
//
// jsdom ne mesure rien et ne capture pas les pointeurs : le dessin reçoit une largeur de 400 pixels
// à partir de zéro, et la capture ne fait rien.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import type { Zone } from "../audio/dosage";
import type { GrilleMesures } from "../audio/grille-mesures";
import { FournisseurDeGestes, gestesDelegues } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { SelecteurZonesMidi } from "./SelecteurZonesMidi";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
const LARGEUR = 400;
HTMLElement.prototype.getBoundingClientRect = function () {
  return { left: 0, top: 0, right: LARGEUR, bottom: 190, width: LARGEUR, height: 190, x: 0, y: 0, toJSON() { return {}; } } as DOMRect;
};
Object.assign(Element.prototype, { setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false });

/** Quatre mesures de 4/4 à 120 : une barre toutes les deux secondes, un temps par demi-seconde. */
const GRILLE: GrilleMesures = {
  mesures: [0, 2, 4, 6],
  temps: Array.from({ length: 16 }, (_, k) => k / 2),
  duree: 8,
};
const NOTES = [
  { note: 60, velocite: 90, debut: 0, fin: 1, canal: 0, voix: 0 },
  { note: 64, velocite: 90, debut: 1, fin: 2, canal: 1, voix: 1 },
  { note: 67, velocite: 90, debut: 5, fin: 7, canal: 0, voix: 0 },
];

let demonter: (() => void) | null = null;
afterEach(() => { demonter?.(); demonter = null; });

function monter(designe: boolean, zones: Zone[] = [{ debut: 6, duree: 1 }]) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const ecrits: Zone[][] = [];
  const data = {
    ficheId: "selecteur-multi-zones-midi", parametres: {}, zonesSelectionnees: zones,
    ...(designe ? { _designe: { sequence: { notes: NOTES, duree: 8 }, grille: GRILLE } } : {}),
  } as unknown as VueProps["data"];
  const gestes = gestesDelegues(() => ({ onChangerZones: (_id: string, z: Zone[]) => { ecrits.push(z); } }));
  let racine: Root;
  act(() => {
    racine = createRoot(hote);
    racine.render(createElement(ReactFlowProvider, null,
      createElement(FournisseurDeGestes, { value: gestes }, createElement(SelecteurZonesMidi, { id: "n1", data }))));
  });
  demonter = () => act(() => { racine.unmount(); hote.remove(); });
  const dessin = () => hote.querySelector(".rouleau-dessin") as HTMLElement;
  const pointeur = (type: string, x: number, buttons = 1) => act(() => {
    dessin().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, buttons, clientX: x }));
  });
  const glisser = (de: number, a: number) => { pointeur("pointerdown", de); pointeur("pointermove", a); pointeur("pointerup", a, 0); };
  const infos = () => (hote.querySelector(".attic-node-onde-infos span") as HTMLElement).textContent;
  const ajouter = () => hote.querySelector(".attic-node-zones-ajouter") as HTMLButtonElement;
  return { hote, ecrits, dessin, pointeur, glisser, infos, ajouter };
}

describe("SelecteurZonesMidi", () => {
  it("sans MIDI désigné, la vue le dit, et la liste des zones reste, en secondes", () => {
    const v = monter(false);
    expect(v.hote.textContent).toContain("Le rouleau paraît au lancement");
    expect(v.hote.querySelector(".attic-node-zones-item")?.textContent).toContain("6.00–7.00 s");
    expect(v.ajouter().disabled).toBe(true);
  });

  it("dessine les notes reçues, et dit les zones en mesures et temps", () => {
    const v = monter(true);
    expect(v.hote.querySelectorAll("rect.rouleau-note").length).toBe(3);
    expect(v.hote.querySelectorAll("rect.zones-midi-zone").length).toBe(1);
    expect(v.hote.querySelector(".attic-node-zones-item")?.textContent).toContain("4.1 → 4.3");
  });

  it("un glissé trace une sélection aimantée aux temps, et « Ajouter » l'écrit, triée", () => {
    const v = monter(true);
    v.glisser(0.26 * LARGEUR, 0.49 * LARGEUR);
    expect(v.infos()).toBe("2.1 → 3.1 (2.00–4.00 s)");
    act(() => { v.ajouter().click(); });
    expect(v.ecrits).toEqual([[{ debut: 2, duree: 2 }, { debut: 6, duree: 1 }]]);
  });

  it("un glissé dans la sélection la déplace, sa durée gardée", () => {
    const v = monter(true);
    v.glisser(0.26 * LARGEUR, 0.49 * LARGEUR);
    v.glisser(0.375 * LARGEUR, 0.6875 * LARGEUR);
    expect(v.infos()).toBe("3.2 → 4.2 (4.50–6.50 s)");
  });

  it("l'aimant aux barres change le tracé", () => {
    const v = monter(true);
    v.glisser(0.3 * LARGEUR, 0.6 * LARGEUR);
    expect(v.infos()).toBe("2.2 → 3.3 (2.50–5.00 s)");
    const choix = v.hote.querySelector(".zones-midi-aimant select") as HTMLSelectElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(choix, "mesure");
      choix.dispatchEvent(new Event("change", { bubbles: true }));
    });
    v.glisser(0.3 * LARGEUR, 0.6 * LARGEUR);
    expect(v.infos()).toBe("2.1 → 3.1 (2.00–4.00 s)");
  });

  it("la molette zoome le rouleau, et la croix retire une zone", () => {
    const v = monter(true, [{ debut: 1, duree: 1 }, { debut: 6, duree: 1 }]);
    const largeurVue = () => Number((v.hote.querySelector("svg.rouleau-svg") as SVGElement).getAttribute("viewBox")!.split(" ")[2]);
    expect(largeurVue()).toBe(8);
    act(() => { v.dessin().dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, clientX: 100 })); });
    expect(largeurVue()).toBeLessThan(8);
    act(() => { (v.hote.querySelector(".attic-node-zones-retirer") as HTMLButtonElement).click(); });
    expect(v.ecrits).toEqual([[{ debut: 6, duree: 1 }]]);
  });
});
