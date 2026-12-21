// @vitest-environment jsdom
// ui/vues-de-sortie.test.ts — Une vue se pose en face d'un port de sortie, sans rien prendre au port.
//
// CE QUI DOIT ÊTRE TENU : la vue reçoit le RANG de son port, et les données du nœud ; elle n'est posée
// qu'aux sorties, et aux seuls composants qui en déclarent une ; celle qui lève ne prend que sa place, le
// libellé et la poignée restant là pour qu'un câble s'y accroche.
//
// Ce que jsdom ne dit pas, les positions des poignées, se mesure dans l'application.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";

import { ColonnePorts, type ProprietesColonnePorts } from "./ColonnePorts";
import type { DonneesNoeud } from "./noeud-atelier";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";
import { aUneVueDeSortie, declarerVues, oublierVues, parId, type VueProps } from "./registre-vues";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const REGISTRE = {
  // UN ANCIEN IDENTIFIANT OUVRE LA MÊME FICHE : la vue se cherche sur celui de la fiche.
  trouverDef: (id: string) => ({ id: id === "ancien" ? "a-vue" : id }), typeFlux: () => undefined, formeFlux: () => undefined,
} as unknown as RegistreUI;
const PORTS = [{ nom: "Haut", nomEn: "Top", type: "x" }, { nom: "Bas", type: "x" }, { nom: "Fond", type: "x" }];

/** La vue d'essai : elle dit son rang et ce qu'elle lit du nœud, et lève au rang que le nœud nomme. */
function VueDEssai({ id, data, rang }: VueProps) {
  const lu = data as unknown as { mot: string; leve?: number };
  if (lu.leve === rang) throw new Error("la vue a levé");
  return createElement("i", { className: "essai" }, `${id} ${lu.mot} ${rang}`);
}

let demonter: (() => void) | null = null;
beforeEach(() => {
  configurerRegistreUI(REGISTRE);
  oublierVues();
  declarerVues([{ correspond: parId("a-vue"), vue: VueDEssai, position: "sortie" }]);
});
afterEach(() => { demonter?.(); demonter = null; oublierVues(); vi.restoreAllMocks(); });

function monter(ficheId: string, cote: "entree" | "sortie", data: object = {}) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const racine = createRoot(hote);
  const props: ProprietesColonnePorts = {
    id: "n1", data: { ficheId, parametres: {}, mot: "dit", ...data } as unknown as DonneesNoeud,
    cote, ports: PORTS, etat: { visibles: PORTS.length, peutRetirer: false, peutAjouter: false } as ProprietesColonnePorts["etat"],
    extensible: false, lang: "fr", survolPort: null, setSurvolPort: () => {}, supprimerAretesHandle: () => {},
    reglerVisibles: () => {}, couleurFlux: () => "#999", stylePort: () => ({}), t: (c) => c,
  };
  act(() => racine.render(createElement(ReactFlowProvider, null, createElement(ColonnePorts, props))));
  demonter = () => { act(() => racine.unmount()); hote.remove(); };
  return [...hote.querySelectorAll(".attic-node-port")].map((ligne) => ({
    vue: ligne.querySelector(".essai")?.textContent ?? null,
    libelle: ligne.querySelector(".attic-node-port-label")?.textContent,
    poignee: ligne.querySelector(".react-flow__handle")?.getAttribute("data-handleid"),
    tombee: ligne.querySelector(".attic-node-port-vue-tombee")?.getAttribute("title") ?? null,
  }));
}

describe("la vue d'un port de sortie", () => {
  it("CHAQUE SORTIE A SA VUE, qui reçoit son rang et les données du nœud", () => {
    expect(monter("a-vue", "sortie")).toEqual([
      { vue: "n1 dit 0", libelle: "Haut", poignee: "out:0", tombee: null },
      { vue: "n1 dit 1", libelle: "Bas", poignee: "out:1", tombee: null },
      { vue: "n1 dit 2", libelle: "Fond", poignee: "out:2", tombee: null },
    ]);
  });

  it("LES ENTRÉES N'EN ONT PAS, ni un composant qui n'en déclare aucune", () => {
    expect(monter("a-vue", "entree").map((l) => l.vue)).toEqual([null, null, null]);
    demonter?.();
    expect(monter("sans-vue", "sortie").map((l) => l.vue)).toEqual([null, null, null]);
  });

  it("CELLE QUI LÈVE NE PREND QUE SA PLACE : son port garde son nom et sa poignée, les autres leur vue", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(monter("a-vue", "sortie", { leve: 1 })).toEqual([
      { vue: "n1 dit 0", libelle: "Haut", poignee: "out:0", tombee: null },
      { vue: null, libelle: "Bas", poignee: "out:1", tombee: "la vue a levé" },
      { vue: "n1 dit 2", libelle: "Fond", poignee: "out:2", tombee: null },
    ]);
  });

  it("LE SHELL SAIT QUI EN A UNE, sous un ancien identifiant aussi, et sans lire le registre quand personne n'en déclare", () => {
    expect([aUneVueDeSortie("a-vue"), aUneVueDeSortie("ancien"), aUneVueDeSortie("sans-vue")]).toEqual([true, true, false]);
    oublierVues();
    configurerRegistreUI({ trouverDef: () => { throw new Error("le registre n'a pas à être lu"); } } as unknown as RegistreUI);
    expect(aUneVueDeSortie("a-vue")).toBe(false);
  });
});
