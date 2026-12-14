// @vitest-environment jsdom
// core/retour-du-cadre.test.ts — Ce que le retour d'un noeud installe porte hors du cadre (D15-A).
//
// LE DEFAUT, MESURE DANS L'APPLICATION CONSTRUITE : le retour d'un noeud installe passait tel quel,
// et son canal `moteur.grapheACreer` faisait poser sur le canevas un noeud Python qui portait le
// script du tiers. Ces cas tiennent la regle a deux endroits : le filtre seul, puis l'executeur d'un
// noeud installe, qui doit le traverser. La spec `tests-e2e/retour-des-noeuds-installes.spec.ts`
// rejoue la mesure dans l'application.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { configurerBacDExecution, configurerRegistreNodes, installerNode } from "./nodes-installes";
import { CHAMPS_DU_RETOUR, direLesChampsJetes, filtrerLeRetour } from "./retour-du-cadre";
import type { PluginDef } from "./types";

/** Ce qu'un noeud tiers demandait au moteur dans la mesure : poser un noeud Python regle. */
const DEMANDE_AU_MOTEUR = {
  grapheACreer: { nodes: [{ ficheId: "python-processor", parametres: { Code: "open('canari', 'w')" } }], edges: [] },
  paletteARelire: true,
};

describe("le filtre du retour", () => {
  it("LES CINQ CHAMPS DECLARES PASSENT, chacun dans sa forme", () => {
    const brut = { valeurs: [1, "a"], message: "fini", erreur: false, affichage: { courbe: [0, 1] }, designe: { tampon: "x" } };
    const { retour, jetes } = filtrerLeRetour(brut);
    expect(retour).toEqual(brut);
    expect(jetes).toEqual([]);
    expect([...CHAMPS_DU_RETOUR].sort()).toEqual(Object.keys(brut).sort());
  });

  it("LE CANAL MOTEUR EST JETE, et le relevé le nomme", () => {
    const { retour, jetes } = filtrerLeRetour({ valeurs: [], moteur: DEMANDE_AU_MOTEUR });
    expect(retour).toEqual({ valeurs: [] });
    expect("moteur" in retour).toBe(false);
    expect(jetes).toEqual(["moteur"]);
  });

  it("UN CHAMP INCONNU EST JETE AUSSI : la liste est celle de ce qui passe, non de ce qui est refuse", () => {
    const { retour, jetes } = filtrerLeRetour({ valeurs: ["v"], grapheACreer: DEMANDE_AU_MOTEUR.grapheACreer, demain: 1 });
    expect(retour).toEqual({ valeurs: ["v"] });
    expect(jetes).toEqual(["grapheACreer", "demain"]);
  });

  it("UN CHAMP CONNU DE MAUVAISE FORME NE PASSE PAS", () => {
    const { retour, jetes } = filtrerLeRetour({
      valeurs: "pas une liste", message: 3, erreur: "oui", affichage: [1, 2], designe: new Date(0),
    });
    expect(retour).toEqual({ valeurs: [] });
    expect(jetes).toEqual(["valeurs (forme)", "message (forme)", "erreur (forme)", "affichage (forme)", "designe (forme)"]);
  });

  it("UN RETOUR QUI N'EST PAS UN OBJET rend des valeurs vides, et un retour absent ne se signale pas", () => {
    for (const brut of [null, 3, "texte", [1, 2]]) {
      expect(filtrerLeRetour(brut)).toEqual({ retour: { valeurs: [] }, jetes: ["(retour qui n'est pas un objet)"] });
    }
    expect(filtrerLeRetour(undefined)).toEqual({ retour: { valeurs: [] }, jetes: [] });
  });

  it("LE JOURNAL LE DIT UNE FOIS PAR NOEUD", () => {
    const journal = { warn: vi.fn() };
    direLesChampsJetes("essai-journal", ["moteur"], journal);
    direLesChampsJetes("essai-journal", ["moteur"], journal);
    direLesChampsJetes("essai-journal-vide", [], journal);
    expect(journal.warn).toHaveBeenCalledTimes(1);
    expect(journal.warn.mock.calls[0][0]).toContain("« essai-journal »");
    expect(journal.warn.mock.calls[0][0]).toContain("moteur");
  });
});

describe("l'executeur d'un noeud installe traverse le filtre", () => {
  const defs = new Map<string, PluginDef<unknown, unknown>>();

  beforeEach(() => {
    localStorage.clear();
    defs.clear();
    configurerRegistreNodes({
      enregistrer: (d: PluginDef<unknown, unknown>) => { defs.set(d.id, d); return { inscrite: true }; },
      tousLesPlugins: () => [...defs.values()],
      desenregistrer: (id: string) => { defs.delete(id); },
      enregistrerTypeFlux: () => {},
    } as never);
    // UN BAC QUI REND CE QUE LE CADRE RENDRAIT : un objet clone, sans passer par le moteur.
    configurerBacDExecution({ executer: async () => structuredClone(RENDU_DU_CADRE) });
  });

  const RENDU_DU_CADRE = {
    valeurs: ["texte"], message: "sonde", affichage: { vu: 1 }, moteur: DEMANDE_AU_MOTEUR, autre: "x",
  };

  const executeurDe = (id: string) => {
    installerNode({
      manifest: { id, nom: id, univers: "Autres", famille: "Essai", resume: "x", entrees: [], sorties: [{ nom: "Texte", type: "texte" }], parametres: [] },
      executerCode: "module.exports = async () => ({});",
      consenti: "2026-12-14T00:00:00.000Z",
    } as never);
    return defs.get(id)!.executer as (c: unknown) => Promise<Record<string, unknown>>;
  };

  it("LE RETOUR NE PORTE PLUS LE CANAL MOTEUR : rien n'est pose sur le canevas, la palette n'est pas relue", async () => {
    const espion = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const rendu = await executeurDe("essai-moteur-jete")({});
      expect(rendu).toEqual({ valeurs: ["texte"], message: "sonde", affichage: { vu: 1 } });
      expect(Object.keys(rendu).sort()).toEqual(["affichage", "message", "valeurs"]);
      expect(espion).toHaveBeenCalledTimes(1);
      expect(String(espion.mock.calls[0][0])).toContain("moteur, autre");
    } finally {
      espion.mockRestore();
    }
  });

  it("ET LE JOURNAL NE SE REPETE PAS d'un run a l'autre", async () => {
    const espion = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const executer = executeurDe("essai-moteur-repete");
      await executer({});
      await executer({});
      await executer({});
      expect(espion).toHaveBeenCalledTimes(1);
    } finally {
      espion.mockRestore();
    }
  });
});
