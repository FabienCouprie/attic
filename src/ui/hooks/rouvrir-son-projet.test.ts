// ui/hooks/rouvrir-son-projet.test.ts — Rouvrir son propre fichier par-dessus des changements qu'il n'a pas
// demande d'abord, et renoncer ne touche à rien (D53-A).
//
// MESURÉ LE 2026-12-14 DANS ELECTRON : un nœud supprimé clé USB débranchée, la séance reprise avec ce geste,
// puis le projet rouvert clé rebranchée, comme le rapport le conseillait : le graphe redevenait celui du
// fichier, le geste perdu sans une question.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const CHEMIN = "Q:\\projet\\projet.json";
const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "noeud-1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "source", parametres: {} } },
], edges: [] });

/** Les témoins de l'atelier ; `perdrait` dit ce que la persistance répond pour ce chemin. */
function temoins(perdrait: boolean) {
  const rouvrirPerdrait = vi.fn((_chemin: string) => perdrait);
  const o = {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: vi.fn(() => []), lancerRef: { current: vi.fn() }, runEnCours: () => false, rouvrirPerdrait,
  };
  return { o, options: o as unknown as OptionsImportProjet };
}

const fichier = () => new File([PROJET], "projet.json");

let confirmer: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubGlobal("window", { api: { cheminFichier: () => CHEMIN, ramenerFenetreDuFichier: () => false } });
  vi.stubGlobal("alert", vi.fn());
  confirmer = vi.fn(() => false);
  vi.stubGlobal("confirm", confirmer);
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("rouvrir son propre fichier par-dessus des changements qu'il n'a pas (D53-A)", () => {
  it("DEMANDE D'ABORD, EN NOMMANT LE FICHIER ; RENONCER NE TOUCHE NI AU GRAPHE, NI AU MOTEUR, NI AU FICHIER COURANT", async () => {
    const { o, options } = temoins(true);
    const ouvert = await importerProjet(options, (c) => (c === "persistance.rouvrirPerdrait" ? "« {chemin} » ?" : c), fichier());
    expect(o.rouvrirPerdrait).toHaveBeenCalledWith(CHEMIN);
    expect(confirmer).toHaveBeenCalledWith(`« ${CHEMIN} » ?`);
    expect(ouvert, "l'ouverture à laquelle on renonce doit le dire").toBe(false);
    for (const temoin of [o.setNodes, o.setEdges, o.setPile, o.setCurrentFilePath, o.noterOuverture, o.envoyer]) {
      expect(temoin, "renoncer a touché à l'atelier").not.toHaveBeenCalled();
    }
  });

  it("ACCEPTER ROUVRE COMME AVANT : le graphe du fichier est posé", async () => {
    confirmer.mockReturnValue(true);
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, fichier())).toBe(true);
    expect(o.setNodes).toHaveBeenCalledTimes(1);
    expect(o.setCurrentFilePath).toHaveBeenCalledWith(CHEMIN);
  });

  it("RIEN À PERDRE (un autre fichier, ou le même déjà à jour) : rien n'est demandé", async () => {
    const { o, options } = temoins(false);
    expect(await importerProjet(options, (c) => c, fichier())).toBe(true);
    expect(o.rouvrirPerdrait).toHaveBeenCalledWith(CHEMIN);
    expect(confirmer).not.toHaveBeenCalled();
    expect(o.setNodes).toHaveBeenCalledTimes(1);
  });

  it("« RECHARGER LE FICHIER » D'UN CONFLIT NE DEMANDE PAS CELA : il abandonne exprès le graphe de la fenêtre", async () => {
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, undefined, { lu: { chemin: CHEMIN, texte: PROJET } })).toBe(true);
    expect(o.rouvrirPerdrait).not.toHaveBeenCalled();
    expect(confirmer).not.toHaveBeenCalled();
  });

  it("UN PROJET SANS CHEMIN (hors d'Electron) NE DEMANDE RIEN : il n'est le fichier courant de personne", async () => {
    vi.stubGlobal("window", {});
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, fichier())).toBe(true);
    expect(o.rouvrirPerdrait).not.toHaveBeenCalled();
  });
});
