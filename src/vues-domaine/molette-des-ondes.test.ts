// @vitest-environment jsdom
// vues-domaine/molette-des-ondes.test.ts — La molette sur une forme d'onde zoome l'onde, et non le canevas.
//
// LE DÉFAUT QUE CES CAS TIENNENT FERMÉ (revue du 2026-12-24). React Flow prend la molette partout où un élément ne porte pas
// `nowheel` : sur une onde, le canevas zoomait et partait sous le pointeur. Et sur « Visualiseur », l'onde ne
// zoomait pas : son écouteur était posé sur un calque que les dessins de WaveSurfer recouvrent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { FormeOnde } from "./FormeOnde";
import { SelecteurMultiZones } from "./SelecteurMultiZones";

// UN WAVESURFER QUI DESSINE LÀ OÙ LE VRAI DESSINE : un élément de plus dans son conteneur, par-dessus le reste.
vi.mock("wavesurfer.js", () => ({
  default: {
    create: ({ container }: { container: HTMLElement }) => {
      container.appendChild(Object.assign(document.createElement("div"), { className: "dessin" }));
      const suivis: Record<string, (v: number) => void> = {};
      return new Proxy({}, { get: (_, nom) => (nom === "on" ? (quoi: string, f: (v: number) => void) => { suivis[quoi] = f; }
        : nom === "load" ? () => suivis.ready(2) : () => {}) });
    },
  },
}));
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let demonter: (() => void) | null = null;
beforeEach(() => {
  // Ce que jsdom n'a pas : la mesure des boîtes, et un canvas où dessiner.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const pinceau = new Proxy({}, { get: () => () => ({ width: 0, addColorStop() {} }), set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pinceau as never);
});
afterEach(() => { demonter?.(); demonter = null; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function monter(vue: ReactElement) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const racine: Root = createRoot(hote);
  act(() => { racine.render(createElement(ReactFlowProvider, null, vue)); });
  demonter = () => act(() => { racine.unmount(); hote.remove(); });
  return hote;
}

describe("la molette sur une forme d'onde", () => {
  it("« VISUALISEUR » : tournée sur le dessin de WaveSurfer, elle zoome l'onde", () => {
    const hote = monter(createElement(FormeOnde, { audioUrl: "blob:son", multi: false, zones: [] }));
    const infos = () => hote.querySelector(".attic-node-onde-infos")!.textContent;
    expect(infos()).toContain("100% zoom");
    act(() => { hote.querySelector(".dessin")!.dispatchEvent(new WheelEvent("wheel", { deltaY: -300, bubbles: true })); });
    expect(infos()).toContain("130% zoom");
  });

  it("ET REACT FLOW LA LEUR LAISSE, à elle comme au « Sélecteur multi-zones »", () => {
    const onde = monter(createElement(FormeOnde, { audioUrl: "blob:son", multi: false, zones: [] }));
    expect(onde.querySelector(".dessin")!.closest(".nowheel"), "le visualiseur").not.toBeNull();
    demonter!();
    const zones = monter(createElement(SelecteurMultiZones, { zones: [] }));
    expect(zones.querySelector("canvas")!.closest(".nowheel"), "le sélecteur").not.toBeNull();
  });
});
