// @vitest-environment jsdom
// ui/hooks/usePoseDeNoeud.test.ts — Une pose est une action annulable, et la place peut se calculer
// sur le canevas du moment.
//
// LE DÉFAUT QUE CE FICHIER TIENT, décision D6 de Fabien du 2026-12-12. Le dépôt d'un composant tiré
// de la palette ne prenait aucun instantané d'historique : vu dans l'application, Ctrl+Z après un
// glisser rendait le nœud supprimé juste avant, et retirait le nœud posé avec lui. VU ROUGE en
// plantant la faute, l'appel à `pushHistorique` retiré de `ajouterNoeud` : les deux premiers cas
// tombent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { configurerRegistreMeta, creerRegistre } from "../../core";
import { oublierServicesDomaine } from "../../core/services-domaine";
import { configurerRegistreUI } from "../registre-actif";
import { usePoseDeNoeud, type Place } from "./usePoseDeNoeud";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** Le canevas d'essai : la suite des gestes, et les nœuds tels qu'une mise à jour les rendrait. */
async function monter(noeuds: { id: string; position: Place }[] = []) {
  const journal: string[] = [];
  let courant: unknown[] = [...noeuds];
  const setNodes = vi.fn((maj: unknown) => {
    journal.push("setNodes");
    courant = typeof maj === "function" ? (maj as (n: unknown[]) => unknown[])(courant) : (maj as unknown[]);
  });
  const pushHistorique = vi.fn(() => { journal.push("pushHistorique"); });
  let gestes: ReturnType<typeof usePoseDeNoeud> | null = null;
  const Temoin = () => { gestes = usePoseDeNoeud({ setNodes, pushHistorique, lang: "fr" }); return null; };
  const racine: Root = createRoot(document.createElement("div"));
  await act(async () => { racine.render(createElement(Temoin)); });
  return { gestes: gestes!, journal, noeuds: () => courant as { id: string; position: Place; data: { ficheId: string } }[],
    demonter: () => act(async () => { racine.unmount(); }) };
}

beforeEach(() => {
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  const r = creerRegistre<unknown, unknown>();
  r.enregistrer({
    id: "essai-pose", nom: "Essai de pose", univers: "Entrées", famille: "Génération", resume: "Le composant d'essai.",
    entrees: [], sorties: [], executer: async () => ({ valeurs: [] }),
    parametres: [{ nom: "Gain", type: "curseur", plage: [0, 1], defaut: 0.5 }],
  });
  configurerRegistreUI(r);
});
afterEach(() => oublierServicesDomaine());

describe("poser un composant", () => {
  it("UN INSTANTANÉ EST PRIS AVANT LA POSE, et un seul", async () => {
    const c = await monter();
    c.gestes.ajouterNoeud("essai-pose", { x: 10, y: 20 });
    expect(c.journal, "Ctrl+Z doit retirer la pose, et elle seule").toEqual(["pushHistorique", "setNodes"]);
    expect(c.noeuds()).toMatchObject([{ position: { x: 10, y: 20 }, data: { ficheId: "essai-pose", parametres: { Gain: 0.5 } } }]);
    await c.demonter();
  });

  it("SANS POSITION, LES BOUTONS « ➕ » DE LA BARRE DES MÉTAS PRENNENT AUSSI LEUR INSTANTANÉ", async () => {
    const c = await monter();
    c.gestes.ajouterNoeud("essai-pose");
    expect(c.journal).toEqual(["pushHistorique", "setNodes"]);
    expect(c.noeuds()).toHaveLength(1);
    await c.demonter();
  });

  it("UNE FICHE INCONNUE NE POSE RIEN ET NE PREND AUCUN INSTANTANÉ, qui effacerait ce que Ctrl+Y rétablit", async () => {
    const c = await monter();
    c.gestes.ajouterNoeud("fiche-qui-n-existe-pas", { x: 0, y: 0 });
    expect(c.journal).toEqual([]);
    await c.demonter();
  });

  it("UNE PLACE CALCULÉE LIT LES NŒUDS DU MOMENT OÙ LE NŒUD S'AJOUTE", async () => {
    const c = await monter([{ id: "a", position: { x: 5, y: 5 } }]);
    const vus: number[] = [];
    const place = (noeuds: readonly { position: Place }[]) => { vus.push(noeuds.length); return { x: 100 * noeuds.length, y: 0 }; };
    c.gestes.ajouterNoeud("essai-pose", place);
    c.gestes.ajouterNoeud("essai-pose", place);
    expect(vus, "la seconde pose voit la première").toEqual([1, 2]);
    expect(c.noeuds().map((n) => n.position.x)).toEqual([5, 100, 200]);
    expect(new Set(c.noeuds().map((n) => n.id)).size, "trois identifiants distincts").toBe(3);
    await c.demonter();
  });
});
