// @vitest-environment jsdom
// vues-domaine/vue-export-nom.test.ts — Le nom d'export tapé sur une Sortie audio passe par son geste.
//
// LE DÉFAUT QUE CE CAS TIENT FERMÉ, mesuré le 2026-12-13 dans l'application (H1). `VueExport` écrivait
// le nom sur `data`, qui est, après un run, une copie fusionnée avec le résultat. « apres-run », tapé
// après un run, était proposé par 💾 dans l'instant ; mais le projet exporté gardait « avant-run », et la
// séance reprise le reproposait.
//
// LES DONNÉES SONT GELÉES : une vue qui écrirait encore sur `data` lèverait, et le geste ne partirait
// pas.
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { FournisseurDeGestes, gestesDelegues, type GestesNoeud } from "../ui/gestes-noeud";
import type { VueProps } from "../ui/registre-vues";
import { VueExport } from "./vues-collections";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let demonter: (() => void) | null = null;
afterEach(() => { demonter?.(); demonter = null; });

/** Monte la vue d'export sur des données gelées, tape `nom` dans son champ, et rend ce qui en est sorti. */
function taper(nom: string, nomFichier?: string) {
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  const recus: unknown[][] = [];
  const gestes = gestesDelegues(() => ({
    onChangerNomFichier: (...a: unknown[]) => { recus.push(a); },
  }) as Partial<GestesNoeud>);
  const data = Object.freeze({ ficheId: "sortie-audio", parametres: Object.freeze({}), ...(nomFichier ? { nomFichier } : {}) }) as unknown as VueProps["data"];
  let racine: Root;
  act(() => {
    racine = createRoot(hote);
    racine.render(createElement(FournisseurDeGestes, { value: gestes }, createElement(VueExport, { id: "sa", data })));
  });
  demonter = () => act(() => { racine.unmount(); hote.remove(); });

  const champ = hote.querySelector("input.attic-node-export-nom") as HTMLInputElement;
  const avant = champ.value;
  const erreurs: unknown[] = [];
  const surErreur = (e: ErrorEvent) => { erreurs.push(e.error); e.preventDefault(); };
  window.addEventListener("error", surErreur);
  try {
    // LA FRAPPE TELLE QUE REACT LA LIT : la valeur posée par le mutateur natif, puis l'événement « input ».
    const poser = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { poser.call(champ, nom); champ.dispatchEvent(new Event("input", { bubbles: true })); });
  } finally {
    window.removeEventListener("error", surErreur);
  }
  return { recus, erreurs, data, avant, apres: champ.value };
}

describe("le nom d'export d'une Sortie audio", () => {
  it("PASSE PAR SON GESTE, et rien ne s'écrit sur les données que la vue reçoit", () => {
    const { recus, erreurs, data, apres } = taper("apres-run");
    expect(erreurs, "la vue a écrit sur ses données").toEqual([]);
    expect(recus).toEqual([["sa", "apres-run"]]);
    expect(Object.keys(data).sort()).toEqual(["ficheId", "parametres"]);
    expect(apres, "le champ montre ce qui vient d'être tapé").toBe("apres-run");
  });

  it("PART DU NOM QUE LE NŒUD GARDE, celui qu'un projet rouvert lui rend", () => {
    expect(taper("x", "avant-run").avant).toBe("avant-run");
  });
});
