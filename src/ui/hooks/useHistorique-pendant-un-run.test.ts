// @vitest-environment jsdom
// ui/hooks/useHistorique-pendant-un-run.test.ts — Ctrl+Z et Ctrl+Y remettent à zéro ce qu'ils
// changent, et rien d'autre : ils n'abandonnent plus le graphe entier.
//
// DEMANDÉ PAR FABIEN LE 2026-12-12 : « corrige controle Z pendant un run ». Chaque Ctrl+Z envoyait au
// moteur l'abandon du graphe entier : la passe en cours tournait jusqu'au bout, puis tout ce qu'elle
// rendait était écarté, en silence, et le cache était vidé. Il a choisi que Ctrl+Z vaille le geste
// qu'il défait. Le moteur ne coupe ensuite la passe que si elle exécute l'un des nœuds remis à zéro :
// `moteur.test.ts` éprouve cette moitié-là.
//
// LE CROCHET EST RENDU, et le cas regarde ce que Ctrl+Z demande : la règle de ce qui change a ses
// propres cas dans `ui/historique.test.ts`. Le canevas n'est pas monté : le cas pose lui-même, dans
// les références, l'état que l'écran montrerait après chaque geste.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useHistorique } from "./useHistorique";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const noeud = (id: string, gain = 1) =>
  ({ id, position: { x: 0, y: 0 }, data: { ficheId: "oscillateur", parametres: { Gain: gain } } });
const arete = (source: string, target: string) =>
  ({ id: `e-${source}-${target}`, source, target, sourceHandle: "out:0", targetHandle: "in:0" });
const graphe = () => [noeud("src"), noeud("lent"), noeud("fin")];

/** Le crochet rendu sur src → lent → fin, au niveau racine, avec ce qu'il envoie et remet à zéro. */
async function atelier(run = false) {
  const noeudsRef = { current: graphe() as any[] };
  const aretesRef = { current: [arete("src", "lent"), arete("lent", "fin")] as any[] };
  const envoyer = vi.fn((_c: unknown) => []);
  const remettreAZero = vi.fn((_ids: ReadonlySet<string>) => {});
  const setNodes = vi.fn();
  let gestes: ReturnType<typeof useHistorique> | null = null;
  const Temoin = () => {
    gestes = useHistorique({
      noeudsRef, aretesRef, grapheRacineRef: { current: null }, envoyer: envoyer as never, remettreAZero,
      setNodes, setEdges: vi.fn(), setPile: vi.fn(), setSel: vi.fn(), setCurrentFilePath: vi.fn(),
      pile: [], currentFilePath: null, nodes: [], runEnCours: () => run,
    });
    return null;
  };
  const racine = createRoot(document.createElement("div"));
  await act(async () => { racine.render(createElement(Temoin)); });
  return {
    noeudsRef, envoyer, remettreAZero, setNodes, gestes: () => gestes!,
    remis: () => remettreAZero.mock.calls.map(([ids]) => [...ids].sort()),
    abandons: () => envoyer.mock.calls.filter(([c]) => (c as { ids?: unknown }).ids === "tout").length,
    fermer: () => act(async () => { racine.unmount(); }),
  };
}

describe("Ctrl+Z et Ctrl+Y pendant un run", () => {
  it("UN NŒUD POSÉ PUIS RETIRÉ PAR CTRL+Z NE REMET À ZÉRO QUE LUI, et Ctrl+Y de même : le graphe n'est plus abandonné", async () => {
    const a = await atelier();
    a.gestes().pushHistorique();
    a.noeudsRef.current = [...graphe(), noeud("pose")];
    a.gestes().undo();
    a.noeudsRef.current = graphe();
    a.gestes().redo();
    expect(a.remis()).toEqual([["pose"], ["pose"]]);
    expect(a.abandons(), "aucun abandon du graphe entier").toBe(0);
    await a.fermer();
  });

  it("UN RÉGLAGE QUE CTRL+Z REND REMET À ZÉRO SON NŒUD ET SON AVAL, et pas son amont", async () => {
    const a = await atelier();
    a.gestes().pushHistorique();
    a.noeudsRef.current = [noeud("src"), noeud("lent", 2), noeud("fin")];
    a.gestes().undo();
    expect(a.remis()).toEqual([["fin", "lent"]]);
    expect(a.abandons()).toBe(0);
    await a.fermer();
  });

  it("UNE ENTRÉE QUI NE CHANGE RIEN AU CALCUL NE DEMANDE RIEN : le run continue et son cache reste", async () => {
    const a = await atelier();
    a.gestes().pushHistorique();
    a.noeudsRef.current = graphe().map((n) => ({ ...n, position: { x: 50, y: 50 } }));
    a.gestes().undo();
    expect(a.remis()).toEqual([]);
    expect(a.abandons()).toBe(0);
    await a.fermer();
  });

  it("UNE ENTRÉE QUI CHANGE DE NIVEAU DE MÉTA ABANDONNE ENCORE LE GRAPHE ENTIER : le canevas montrait un autre graphe", async () => {
    const a = await atelier();
    a.gestes().pushHistorique({ pile: [{ metaId: "m1", nom: "Méta" }], racine: { nodes: graphe(), edges: [] }, cheminFichier: null });
    a.gestes().undo();
    expect(a.remis()).toEqual([]);
    expect(a.abandons()).toBe(1);
    await a.fermer();
  });
});

// DEMANDÉ PAR FABIEN LE 2026-12-13 : vider le canevas pendant un run l'abandonnait sans un mot, et
// Ctrl+Z ne rend pas les résultats. Une alerte conseille de sauvegarder d'abord, et laisse renoncer.
describe("vider le canevas pendant un run", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("DEMANDE D'ABORD, ET RENONCER NE TOUCHE À RIEN : ni le canevas, ni le moteur, ni l'historique", async () => {
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(false);
    const a = await atelier(true);
    a.gestes().fermerOnglet("wf-1");
    expect(confirmer).toHaveBeenCalledTimes(1);
    expect(confirmer.mock.calls[0][0], "la question doit conseiller de sauvegarder").toMatch(/Sauvegardez/);
    expect(a.setNodes, "renoncer a vidé le canevas").not.toHaveBeenCalled();
    expect(a.abandons(), "renoncer a abandonné le run").toBe(0);
    a.gestes().undo();
    expect(a.setNodes, "renoncer a laissé une entrée d'historique").not.toHaveBeenCalled();
    await a.fermer();
  });

  it("ACCEPTER VIDE COMME AVANT, et le run est abandonné", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const a = await atelier(true);
    // La question est une promesse depuis la boîte d'Attic (D41-A) : le vidage suit la réponse.
    await a.gestes().fermerOnglet("wf-1");
    expect(a.setNodes).toHaveBeenCalledWith([]);
    expect(a.abandons()).toBe(1);
    await a.fermer();
  });

  it("SANS RUN, RIEN N'EST DEMANDÉ", async () => {
    const confirmer = vi.spyOn(window, "confirm");
    const a = await atelier(false);
    a.gestes().fermerOnglet("wf-1");
    expect(confirmer).not.toHaveBeenCalled();
    expect(a.setNodes).toHaveBeenCalledWith([]);
    await a.fermer();
  });
});
