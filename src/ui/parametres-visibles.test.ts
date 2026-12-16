// @vitest-environment jsdom
// ui/parametres-visibles.test.ts — Un réglage déclaré `visible` ne s'affiche que dans ses états.
//
// Le défaut que ce garde empêche : un mode qui garde ses réglages à l'écran en même temps que ceux
// de l'autre mode. La personne règle alors un curseur sans effet. Le mécanisme est dans
// `core/types.ts` (`ParametreDef.visible`) et l'inspecteur masque la ligne quand il rend faux.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { I18nProvider } from "../i18n";
import { Inspector } from "./Inspector";
import type { FicheUI } from "./registre-actif";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const mode = (data: Record<string, unknown>) =>
  Number((data.parametres as Record<string, unknown> | undefined)?.Mode ?? 0) !== 0;

const FICHE = {
  id: "sonde-visibilite", nom: "Sonde de visibilité", univers: "Traitement", famille: "Essai",
  parametres: [
    { nom: "Mode", type: "case", plage: [0, 1], pas: 1, defaut: 0 },
    { nom: "Commun", type: "curseur", plage: [0, 10], pas: 1, defaut: 5 },
    { nom: "Seulement mode", type: "curseur", plage: [0, 10], pas: 1, defaut: 5, visible: mode },
    { nom: "Seulement repos", type: "curseur", plage: [0, 10], pas: 1, defaut: 5, visible: (d: Record<string, unknown>) => !mode(d) },
  ],
  entrees: [], sorties: [],
} as unknown as FicheUI;

describe("les réglages conditionnellement visibles de l'inspecteur", () => {
  let racine: Root;
  let hote: HTMLElement;

  const rendu = async (parametres: Record<string, number>) => {
    await act(async () => {
      racine.render(createElement(I18nProvider, null,
        createElement(Inspector, {
          noeud: { id: "n1", data: { ficheId: FICHE.id, parametres } },
          def: FICHE,
          onChangerParametre: () => {},
          onChargerFichier: () => {},
          onSupprimer: () => {},
          onReinitialiser: () => {},
        })));
    });
  };
  const libelles = () => [...hote.querySelectorAll(".inspecteur-param-ligne label")].map((l) => l.textContent);

  beforeAll(() => {
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
  });
  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
  });

  it("au repos montre le réglage commun et celui du repos, jamais celui de l'autre mode", async () => {
    await rendu({ Mode: 0 });
    expect(libelles()).toEqual(["Mode", "Commun", "Seulement repos"]);
  });

  it("dans l'autre mode montre le réglage commun et le sien, jamais celui du repos", async () => {
    await rendu({ Mode: 1 });
    expect(libelles()).toEqual(["Mode", "Commun", "Seulement mode"]);
  });
});
