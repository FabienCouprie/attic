// ui/hooks/import-oublie-resultats.test.ts — Ouvrir un projet oublie tous les résultats d'avant, même
// sous un identifiant que le projet ouvert reprend.
//
// LE DÉFAUT QUE CE FICHIER TIENT FERMÉ, mesuré le 2026-12-12 dans l'application. L'ouverture n'oubliait
// que les identifiants absents du graphe importé. Un projet rouvert dans la même fenêtre porte ceux du
// graphe qu'on avait à l'écran : ses huit nœuds gardaient leurs « Terminé » et leurs lecteurs, alors
// que six avaient perdu leur fichier à l'ouverture.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { creerMoteurDuCache } from "../moteur";
import { poserResultat, resultatDe, effacerResultats } from "../resultats";
import { poserStatut, reinitialiserStatuts, statutDe } from "../statuts";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "noeud-1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "source", parametres: {} } },
  { id: "noeud-2", type: "atelier", position: { x: 300, y: 0 }, data: { ficheId: "effet", parametres: {} } },
], edges: [] });

function temoins(): OptionsImportProjet {
  return {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: creerMoteurDuCache().envoyer, lancerRef: { current: vi.fn() },
  } as unknown as OptionsImportProjet;
}

beforeEach(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("alert", () => {});
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
});
afterEach(() => { vi.unstubAllGlobals(); effacerResultats(); reinitialiserStatuts(); });

describe("ouvrir un projet", () => {
  it("OUBLIE LE RÉSULTAT ET LE STATUT D'UN NŒUD D'AVANT, même sous un identifiant que le projet reprend", async () => {
    poserResultat("noeud-1", { _message: "le run d'avant" });
    poserStatut("noeud-1", "termine");
    await importerProjet(temoins(), (c) => c, new File([PROJET], "projet.json"));
    expect(resultatDe("noeud-1"), "le nœud rouvert montrerait le résultat du graphe d'avant").toEqual({});
    expect(statutDe("noeud-1").statut, "et il se dirait « Terminé » sans avoir tourné").toBe("attente");
  });

  it("ET CELUI D'UN NŒUD QUE LE PROJET N'A PAS, comme avant", async () => {
    poserResultat("noeud-9", { _message: "le run d'avant" });
    poserStatut("noeud-9", "termine");
    await importerProjet(temoins(), (c) => c, new File([PROJET], "projet.json"));
    expect(resultatDe("noeud-9")).toEqual({});
    expect(statutDe("noeud-9").statut).toBe("attente");
  });
});
