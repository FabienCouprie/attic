// @vitest-environment jsdom
// vues-domaine/vues-code.test.ts — Lire un script n'est pas l'ecrire.
//
// ═══ LE PIEGE QUE CE CAS TIENT ═══
//
// L'editeur de code synchronise aussi a la FERMETURE, frappe ou non. Un script arrive dans un
// projet recu, ouvert pour etre lu puis referme, repassait donc par `onSync` avec son propre texte.
// S'il avait suffi d'une synchronisation pour etre « ecrit ici », ce script se serait execute sans
// etre montre -- exactement ce que `electron/scripts-autorises.cjs` existe pour empecher.
//
// ═══ ET LE SECOND, RELEVE PAR UNE REVUE LE 2026-12-22 ═══
//
// Il suffisait d'une RETOUCHE : la vue declarait le texte entier des qu'il differait du reglage en
// place, et un script recu de trois cents lignes, corrige a la ligne 3, s'inscrivait sans avoir ete
// montre. La vue envoie donc aussi le texte d'AVANT, et le processus principal decide sur lui
// (`inscrireEcritIci`, tenu par `electron/scripts-autorises.test.ts`). Ces cas tiennent ce que la
// vue ENVOIE : sans le texte d'avant, le principal n'aurait rien sur quoi decider.
import { describe, expect, it, beforeEach } from "vitest";
import { declarerSiEcritIci } from "./vues-code";
import { SCRIPTS_PYTHON_LIVRES } from "../plugins/python-processor";
import { SCRIPTS_JULIA_LIVRES } from "../plugins/julia-processor";

let declares: { code: string; avant: unknown }[] = [];
beforeEach(() => {
  declares = [];
  (window as unknown as { api: unknown }).api = {
    scriptsEcritIci: (code: string, avant: unknown) => { declares.push({ code, avant }); },
  };
});

describe("ce que l'editeur declare ecrit ici", () => {
  it("UN SCRIPT LU PUIS REFERME, SANS FRAPPE, N'EST PAS DECLARE", () => {
    const recu = "import os\nos.remove('x')";
    expect(declarerSiEcritIci(recu, recu)).toBe(false);
    expect(declares).toHaveLength(0);
  });

  it("UN SCRIPT MODIFIE DANS L'EDITEUR EST DECLARE, avec son texte nouveau ET CELUI D'AVANT", () => {
    expect(declarerSiEcritIci("x = 2", "x = 1")).toBe(true);
    expect(declares).toEqual([{ code: "x = 2", avant: "x = 1" }]);
  });

  it("LA RETOUCHE D'UN SCRIPT RECU PART AVEC LE SCRIPT RECU : c'est lui que le principal juge", () => {
    const recu = "import os\nos.remove('x')\nchemin = 'a'";
    declarerSiEcritIci(recu.replace("'a'", "'b'"), recu, SCRIPTS_PYTHON_LIVRES);
    expect(declares).toHaveLength(1);
    expect(declares[0].avant, "le texte d'avant a ete tu : la retouche passerait pour un texte tape").toBe(recu);
  });

  it.each([["Python", SCRIPTS_PYTHON_LIVRES], ["Julia", SCRIPTS_JULIA_LIVRES]])(
    "LA RETOUCHE DU SCRIPT LIVRE (%s) N'A PAS D'AVANT : il ne vient de personne", (_nom, livres) => {
      expect(livres.length, "aucun script livre : le cas ne prouverait rien").toBeGreaterThan(0);
      for (const livre of livres) {
        declares = [];
        declarerSiEcritIci(`${livre}\n# une ligne de plus`, livre, livres);
        expect(declares).toEqual([{ code: `${livre}\n# une ligne de plus`, avant: "" }]);
      }
    });

  it("UN SCRIPT LIVRE D'UN LANGAGE N'EXCUSE PAS L'AUTRE : sans la liste, l'avant est dit", () => {
    const livre = SCRIPTS_PYTHON_LIVRES[0];
    declarerSiEcritIci(`${livre}\n`, livre, SCRIPTS_JULIA_LIVRES);
    expect(declares[0].avant).toBe(livre);
  });

  it("HORS DE L'APPLICATION DE BUREAU, il n'y a pas de pont, et rien ne leve", () => {
    (window as unknown as { api?: unknown }).api = undefined;
    expect(() => declarerSiEcritIci("x = 2", "x = 1")).not.toThrow();
  });
});
