// @vitest-environment jsdom
// ui/hooks/useHistorique-ouverture.test.ts — L'ouverture d'un autre projet est un pas de l'historique, qui
// porte le fichier (D58-A).
//
// MESURÉ LE 2026-12-14 DANS ELECTRON : Ctrl+Z après « Importer un projet » rendait l'ancien graphe, mais
// sous le fichier ouvert, et le battement suivant l'écrivait dedans ; le projet ouvert disparaissait du
// disque. LE CROCHET EST RENDU : c'est le fil entre l'instantané, le fichier rendu et la persistance.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useHistorique } from "./useHistorique";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const noeud = (id: string) => ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "comment", parametres: {} } });

let racine: Root | null = null;
afterEach(async () => { if (racine) await act(async () => { racine!.unmount(); }); racine = null; });

/** Le crochet rendu avec un fichier courant que le cas change à la main, comme l'atelier le ferait. */
async function monter() {
  const noeudsRef = { current: [noeud("q1"), noeud("q2")] as any[] };
  const setNodes = vi.fn();
  const setCurrentFilePath = vi.fn();
  let gestes: ReturnType<typeof useHistorique> | null = null;
  let chemin: string | null = "P1.json";
  const Temoin = () => {
    gestes = useHistorique({
      noeudsRef, aretesRef: { current: [] }, grapheRacineRef: { current: null }, envoyer: (() => []) as never,
      remettreAZero: vi.fn(), setNodes, setEdges: vi.fn(), setPile: vi.fn(), setSel: vi.fn(), setCurrentFilePath,
      pile: [], currentFilePath: chemin, nodes: noeudsRef.current,
    });
    return null;
  };
  racine = createRoot(document.createElement("div"));
  const rendre = async () => { await act(async () => { racine!.render(createElement(Temoin)); }); };
  await rendre();
  /** L'atelier passe à un autre fichier et à un autre graphe, comme l'import les pose. */
  const poser = async (c: string | null, ids: string[]) => { chemin = c; noeudsRef.current = ids.map(noeud); await rendre(); };
  return { gestes: () => gestes!, setNodes, setCurrentFilePath, poser };
}

describe("l'ouverture d'un autre projet, un pas de l'historique (D58-A)", () => {
  it("CTRL+Z REND LE GRAPHE D'AVANT AVEC SON FICHIER, ET LE DIT À LA PERSISTANCE ; CTRL+Y REND LE PROJET OUVERT AVEC LE SIEN", async () => {
    const h = await monter();
    const rendu = vi.fn();
    h.gestes().brancherFichierRendu(rendu);
    h.gestes().retenirAvantOuverture("P1.json");
    await h.poser("P2.json", ["p1"]);

    h.gestes().undo();
    expect(h.setNodes.mock.calls.at(-1)![0].map((n: { id: string }) => n.id)).toEqual(["q1", "q2"]);
    expect(h.setCurrentFilePath).toHaveBeenLastCalledWith("P1.json");
    expect(rendu, "la persistance doit apprendre qu'on revient à P1.json").toHaveBeenLastCalledWith("P1.json");

    await h.poser("P1.json", ["q1", "q2"]);
    h.gestes().redo();
    expect(h.setNodes.mock.calls.at(-1)![0].map((n: { id: string }) => n.id)).toEqual(["p1"]);
    expect(h.setCurrentFilePath).toHaveBeenLastCalledWith("P2.json");
    expect(rendu).toHaveBeenLastCalledWith("P2.json");
  });

  it("UNE ENTRÉE QUI REND LE MÊME FICHIER NE DIT RIEN À LA PERSISTANCE ; DÉBRANCHÉE, ELLE N'EST PLUS APPELÉE", async () => {
    const h = await monter();
    const rendu = vi.fn();
    const debrancher = h.gestes().brancherFichierRendu(rendu);
    h.gestes().retenirAvantOuverture("P1.json");
    await h.poser("P1.json", ["q1"]);
    h.gestes().undo();
    expect(h.setCurrentFilePath).toHaveBeenLastCalledWith("P1.json");
    expect(rendu).not.toHaveBeenCalled();

    debrancher();
    h.gestes().retenirAvantOuverture("P1.json");
    await h.poser("P2.json", ["p1"]);
    h.gestes().undo();
    expect(rendu).not.toHaveBeenCalled();
  });
});
