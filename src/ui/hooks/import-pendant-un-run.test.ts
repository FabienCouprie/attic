// ui/hooks/import-pendant-un-run.test.ts — Ouvrir un projet pendant un run demande d'abord, et renoncer
// ne touche à rien.
//
// DEMANDÉ PAR FABIEN LE 2026-12-13 : « mettre une alerte pour conseiller une sauvegarde avant ». Ouvrir un
// projet pendant une exécution l'abandonnait sans un mot, et remplaçait le projet ouvert avec ses
// résultats. La question vient une fois le fichier choisi et lu, avant la première ligne qui touche
// l'atelier : un fichier illisible ne demande rien, et renoncer laisse tout tel quel.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { poserResultat, resultatDe, effacerResultats } from "../resultats";
import { poserStatut, reinitialiserStatuts, statutDe } from "../statuts";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "noeud-1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "source", parametres: {} } },
], edges: [] });

/** Les témoins de l'atelier, une exécution tournant ou non. */
function temoins(run: boolean) {
  const o = {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: vi.fn(() => []), lancerRef: { current: vi.fn() }, runEnCours: () => run,
  };
  return { o, options: o as unknown as OptionsImportProjet };
}

let confirmer: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("alert", vi.fn());
  confirmer = vi.fn(() => false);
  vi.stubGlobal("confirm", confirmer);
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
});
afterEach(() => { vi.unstubAllGlobals(); effacerResultats(); reinitialiserStatuts(); });

describe("ouvrir un projet pendant un run", () => {
  it("DEMANDE D'ABORD, EN CONSEILLANT DE SAUVEGARDER ; RENONCER NE TOUCHE NI AU GRAPHE, NI AU MOTEUR, NI AUX RÉSULTATS", async () => {
    poserResultat("noeud-1", { _message: "le run d'avant" });
    poserStatut("noeud-1", "termine");
    const { o, options } = temoins(true);
    const ouvert = await importerProjet(options, (c) => c, new File([PROJET], "projet.json"));
    expect(confirmer).toHaveBeenCalledWith("persistance.importPendantRun");
    expect(ouvert, "l'ouverture à laquelle on renonce doit le dire à qui l'a demandée").toBe(false);
    for (const temoin of [o.setNodes, o.setEdges, o.setPile, o.setCurrentFilePath, o.noterOuverture, o.envoyer]) {
      expect(temoin, "renoncer a touché à l'atelier").not.toHaveBeenCalled();
    }
    expect(resultatDe("noeud-1"), "renoncer a oublié les résultats du projet ouvert").toEqual({ _message: "le run d'avant" });
    expect(statutDe("noeud-1").statut).toBe("termine");
  });

  it("ACCEPTER OUVRE COMME AVANT : le graphe est posé, et l'exécution d'avant abandonnée", async () => {
    confirmer.mockReturnValue(true);
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, new File([PROJET], "projet.json"))).toBe(true);
    expect(o.setNodes).toHaveBeenCalledTimes(1);
    expect(o.envoyer).toHaveBeenCalledWith({ genre: "oublier", ids: "tout", grapheAbandonne: true });
  });

  it("SANS RUN, RIEN N'EST DEMANDÉ", async () => {
    const { o, options } = temoins(false);
    expect(await importerProjet(options, (c) => c, new File([PROJET], "projet.json"))).toBe(true);
    expect(confirmer).not.toHaveBeenCalled();
    expect(o.setNodes).toHaveBeenCalledTimes(1);
  });

  it("« RECHARGER LE FICHIER » DEMANDE PAR SA PROPRE QUESTION, et renoncer garde le graphe de la fenêtre", async () => {
    const ramener = vi.fn(() => true);
    vi.stubGlobal("window", { api: { ramenerFenetreDuFichier: ramener } });
    const { o, options } = temoins(true);
    const ouvert = await importerProjet(options, (c) => c, undefined, { lu: { chemin: "E:/projet.json", texte: PROJET } });
    expect(confirmer).toHaveBeenCalledWith("persistance.rechargerPendantRun");
    expect(ouvert).toBe(false);
    expect(o.setNodes).not.toHaveBeenCalled();
    expect(o.envoyer).not.toHaveBeenCalled();
    expect(ramener, "recharger relit le fichier de cette fenêtre, il n'en ramène aucune autre").not.toHaveBeenCalled();
  });

  it("UN PROJET DÉJÀ OUVERT DANS UNE AUTRE FENÊTRE NE DEMANDE RIEN : celle-ci est ramenée, et le run continue", async () => {
    const ramener = vi.fn(() => true);
    vi.stubGlobal("window", { api: { cheminFichier: () => "E:/projet.json", ramenerFenetreDuFichier: ramener } });
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, new File([PROJET], "projet.json"))).toBe(false);
    expect(ramener).toHaveBeenCalledWith("E:/projet.json");
    expect(confirmer).not.toHaveBeenCalled();
    expect(o.setNodes).not.toHaveBeenCalled();
    expect(o.envoyer).not.toHaveBeenCalled();
  });

  it("UN FICHIER ILLISIBLE NE DEMANDE RIEN : il est refusé avant la question", async () => {
    const { o, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, new File(["{ pas du JSON"], "projet.json"))).toBe(false);
    expect(confirmer).not.toHaveBeenCalled();
    expect(o.setNodes).not.toHaveBeenCalled();
  });
});
