// @vitest-environment jsdom
// ui/numero-noeud-rendu.test.ts — Le chrome d'un nœud en anglais ne montre pas le préfixe interne « noeud- ».
//
// Le garde statique `vues-anglais.test.ts` ne voit pas un texte affiché par une variable. Ce cas-ci
// monte le vrai `AtelierNode` sous `I18nProvider` en anglais, avec un identifiant `noeud-3`, et exige
// que la page rendue montre `3` et jamais `noeud-`.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, ReactFlowProvider } from "@xyflow/react";

import { I18nProvider } from "../i18n";
import { edgeTypes, nodeTypes } from "./reactflowTypes";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as Record<string, unknown>).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
(globalThis as Record<string, unknown>).DOMMatrixReadOnly = class { m22 = 1; };

const FICHE = {
  id: "sonde", nom: "Sonde", nomEn: "Probe", univers: "Traitement", famille: "Essai",
  parametres: [], entrees: [], sorties: [],
};
const REGISTRE = {
  trouverDef: (id: string) => (id === "sonde" ? FICHE : undefined),
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

describe("le chrome d'un nœud en anglais", () => {
  let racine: Root;
  let hote: HTMLElement;

  beforeAll(async () => {
    configurerRegistreUI(REGISTRE);
    localStorage.setItem("attic-lang", "en");
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    await act(async () => {
      racine.render(createElement(I18nProvider, null,
        createElement("div", { style: { width: 800, height: 600 } },
          createElement(ReactFlowProvider, null,
            createElement(ReactFlow, {
              nodes: [{
                id: "noeud-3", type: "atelier", position: { x: 0, y: 0 }, width: 260, height: 120,
                data: { ficheId: "sonde", parametres: {}, tempsExecution: 42 },
              }],
              edges: [],
              nodeTypes,
              edgeTypes,
            })))));
    });
    await act(async () => {});
  });

  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
    localStorage.removeItem("attic-lang");
  });

  it("montre le numéro seul, avec son infobulle anglaise et sans le préfixe français", () => {
    const n = hote.querySelector('.react-flow__node[data-id="noeud-3"]');
    expect(n, "le nœud doit être monté").not.toBeNull();
    const label = n!.querySelector(".attic-node-statut-label")!;
    const numero = n!.querySelector(".attic-node-numero")!;
    const temps = n!.querySelector(".attic-node-temps:not(.attic-node-numero)")!;
    expect(numero.textContent).toBe("3");
    expect(numero.getAttribute("title")).toBe("Node number in the workflow");
    expect(label.compareDocumentPosition(numero) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(numero.compareDocumentPosition(temps) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(n!.textContent).not.toContain("noeud-");
    expect(document.body.textContent).not.toContain("noeud-");
  });
});
