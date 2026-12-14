// ui/ouvrir-par-dessus.test.ts — Ce qu'on fait du graphe à l'écran avant d'ouvrir un autre projet (D56-A,
// D57-A), et ce que la sauvegarde automatique retrouve d'un fichier que Ctrl+Z rend (D58-A).
//
// MESURÉ LE 2026-12-14 DANS ELECTRON : ouvrir un autre projet remplaçait sans une question un graphe sans
// fichier, et le dernier geste d'un projet enregistré, que son fichier n'avait pas encore.
import { describe, expect, it, vi } from "vitest";
import type { DecisionSauvegarde } from "./sauvegarde-auto";
import { fichiersQuittes, laisserLeGraphe, type GrapheQuitte } from "./ouvrir-par-dessus";

const t = (cle: string) => cle;

/** Un graphe quitté ; `reponses` sont celles des questions, dans l'ordre. */
function graphe(g: Partial<GrapheQuitte> & { decision?: DecisionSauvegarde; enregistre?: boolean }, reponses: boolean[] = []) {
  const ecrire = vi.fn(async () => g.decision ?? "a-ecrire");
  const enregistrerSous = vi.fn(async () => g.enregistre ?? false);
  const demander = vi.fn((_message: string) => reponses.shift() ?? false);
  const quitte: GrapheQuitte = {
    courant: g.courant ?? null, vide: g.vide ?? (() => false), aPerdre: g.aPerdre ?? (() => true), ecrire, enregistrerSous,
  };
  return { quitte, ecrire, enregistrerSous, demander, ouvrir: () => laisserLeGraphe(quitte, t, demander) };
}

describe("un projet enregistré, avant d'en ouvrir un autre (D56-A)", () => {
  it("CE QUE SON FICHIER N'A PAS S'Y ÉCRIT D'ABORD, sans question, et l'ouverture suit", async () => {
    const g = graphe({ courant: "P1.json", decision: "a-ecrire" });
    expect(await g.ouvrir()).toBe(true);
    expect(g.ecrire).toHaveBeenCalledTimes(1);
    expect(g.demander).not.toHaveBeenCalled();
  });

  it("RIEN À ÉCRIRE : rien n'est demandé", async () => {
    const g = graphe({ courant: "P1.json", decision: "inchange" });
    expect(await g.ouvrir()).toBe(true);
    expect(g.demander).not.toHaveBeenCalled();
  });

  it.each(["echec", "change-ailleurs", "desactivee"] as const)(
    "L'ÉCRITURE N'A PAS LIEU (%s) : l'ouverture demande, en nommant le fichier ; « Annuler » y renonce",
    async (decision) => {
      const g = graphe({ courant: "Q:\\P1.json", decision }, [false]);
      expect(await g.ouvrir()).toBe(false);
      expect(g.demander).toHaveBeenCalledTimes(1);
      expect(g.demander).toHaveBeenCalledWith("persistance.ouvrirPerdrait");
      const nomme = graphe({ courant: "Q:\\P1.json", decision }, [true]);
      const parLeTexte = vi.fn(() => true);
      expect(await laisserLeGraphe(nomme.quitte, (c) => `${c} {chemin}`, parLeTexte)).toBe(true);
      expect(parLeTexte).toHaveBeenCalledWith("persistance.ouvrirPerdrait Q:\\P1.json");
    },
  );

  it("UN CANEVAS VIDE, OU UN GRAPHE QUE SON FICHIER PORTE DÉJÀ : ni écriture ni question", async () => {
    for (const g of [graphe({ courant: "P1.json", vide: () => true }), graphe({ courant: "P1.json", aPerdre: () => false })]) {
      expect(await g.ouvrir()).toBe(true);
      expect(g.ecrire).not.toHaveBeenCalled();
      expect(g.demander).not.toHaveBeenCalled();
    }
  });
});

describe("un graphe qu'aucun fichier ne porte (D57-A)", () => {
  it("« L'ENREGISTRER D'ABORD ? » : OK ouvre le dialogue, et un graphe enregistré laisse ouvrir sans autre question", async () => {
    const g = graphe({ enregistre: true }, [true]);
    expect(await g.ouvrir()).toBe(true);
    expect(g.demander.mock.calls.map((c) => c[0])).toEqual(["persistance.ouvrirSansFichier"]);
    expect(g.enregistrerSous).toHaveBeenCalledTimes(1);
    expect(g.ecrire, "sans fichier, rien ne s'écrit par la sauvegarde automatique").not.toHaveBeenCalled();
  });

  it("UN DIALOGUE FERMÉ, OU « ANNULER » À LA PREMIÈRE : « Ouvrir sans l'enregistrer ? », dont « Annuler » renonce", async () => {
    const ferme = graphe({ enregistre: false }, [true, false]);
    expect(await ferme.ouvrir()).toBe(false);
    expect(ferme.demander.mock.calls.map((c) => c[0])).toEqual(["persistance.ouvrirSansFichier", "persistance.ouvrirSansLui"]);
    const refuse = graphe({}, [false, true]);
    expect(await refuse.ouvrir()).toBe(true);
    expect(refuse.enregistrerSous).not.toHaveBeenCalled();
    expect(refuse.demander.mock.calls.map((c) => c[0])).toEqual(["persistance.ouvrirSansFichier", "persistance.ouvrirSansLui"]);
  });

  it("UN EXEMPLE LIVRÉ MODIFIÉ, que son fichier ne recevra pas : le chemin d'un graphe sans fichier", async () => {
    const g = graphe({ courant: "exemples/ex.json", decision: "exemple-livre", enregistre: true }, [true]);
    expect(await g.ouvrir()).toBe(true);
    expect(g.demander.mock.calls.map((c) => c[0])).toEqual(["persistance.ouvrirSansFichier"]);
  });

  it("UN CANEVAS VIDE, OU UN EXEMPLE OUVERT ET PAS TOUCHÉ : rien n'est demandé", async () => {
    for (const g of [graphe({ vide: () => true }), graphe({ aPerdre: () => false })]) {
      expect(await g.ouvrir()).toBe(true);
      expect(g.demander).not.toHaveBeenCalled();
    }
  });
});

describe("ce que la sauvegarde automatique retrouve d'un fichier quitté (D58-A)", () => {
  const p1 = { empreinte: "e1", deja: { contenu: "c1" } };

  it("RENDU UNE FOIS : revenir au fichier le consomme", () => {
    const q = fichiersQuittes();
    q.retenir("P1.json", p1);
    expect(q.rendre("P1.json")).toBe(p1);
    expect(q.rendre("P1.json"), "un état rendu deux fois serait plus vieux que les battements d'entre-temps").toBeUndefined();
  });

  it("ROUVRIR LE FICHIER L'OUBLIE ; un fichier inconnu, ou aucun, ne rend rien", () => {
    const q = fichiersQuittes();
    q.retenir("P1.json", p1);
    q.oublier("P1.json");
    expect(q.rendre("P1.json")).toBeUndefined();
    q.retenir(null, p1);
    expect(q.rendre(null)).toBeUndefined();
    expect(q.rendre("P2.json")).toBeUndefined();
  });
});
