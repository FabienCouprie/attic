// ui/hooks/ouvrir-par-dessus-import.test.ts — L'import demande à la persistance ce qu'on fait du graphe à
// l'écran avant de le remplacer (D56-A, D57-A), puis en fait un pas de l'historique (D58-A).
//
// MESURÉ LE 2026-12-14 DANS ELECTRON : « Importer un projet » remplaçait le graphe sans une question, et
// Ctrl+Z rendait ensuite l'ancien graphe sous le fichier ouvert, que le battement suivant effaçait.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const CHEMIN = "E:\\projets\\P2.json";
const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "p1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "comment", parametres: {} } },
], edges: [] });

/** Les témoins de l'atelier ; `laisser` dit ce que la persistance répond. L'ordre des appels se relève. */
function temoins(laisser: boolean) {
  const ordre: string[] = [];
  const noter = (nom: string) => vi.fn((..._a: unknown[]) => { ordre.push(nom); });
  const o = {
    setNodes: noter("setNodes"), setEdges: noter("setEdges"), setPile: noter("setPile"),
    setCurrentFilePath: noter("setCurrentFilePath"), noterOuverture: noter("noterOuverture"),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: vi.fn(() => []), lancerRef: { current: vi.fn() }, runEnCours: () => false,
    laisserLeGraphe: vi.fn(async (_chemin: string | null) => { ordre.push("laisserLeGraphe"); return laisser; }),
    avantDeRemplacer: noter("avantDeRemplacer"),
  };
  return { o, ordre, options: o as unknown as OptionsImportProjet };
}

const fichier = () => new File([PROJET], "P2.json");

beforeEach(() => {
  vi.stubGlobal("window", { api: { cheminFichier: () => CHEMIN, ramenerFenetreDuFichier: () => false } });
  vi.stubGlobal("alert", vi.fn());
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("ouvrir un autre projet par-dessus le graphe à l'écran (D56-A, D57-A, D58-A)", () => {
  it("LA PERSISTANCE EST CONSULTÉE AVEC LE CHEMIN OUVERT ; « non » NE TOUCHE NI AU GRAPHE, NI AU MOTEUR, NI À L'HISTORIQUE", async () => {
    const { o, options } = temoins(false);
    expect(await importerProjet(options, (c) => c, fichier())).toBe(false);
    expect(o.laisserLeGraphe).toHaveBeenCalledWith(CHEMIN);
    for (const temoin of [o.setNodes, o.setEdges, o.setPile, o.setCurrentFilePath, o.noterOuverture, o.envoyer, o.avantDeRemplacer]) {
      expect(temoin, "renoncer a touché à l'atelier").not.toHaveBeenCalled();
    }
  });

  it("« oui » : LE PAS D'HISTORIQUE EST PRIS AVANT LA PREMIÈRE LIGNE QUI TOUCHE L'ATELIER, avec le chemin ouvert", async () => {
    const { o, ordre, options } = temoins(true);
    expect(await importerProjet(options, (c) => c, fichier())).toBe(true);
    expect(o.avantDeRemplacer).toHaveBeenCalledWith(CHEMIN);
    expect(ordre.slice(0, 3)).toEqual(["laisserLeGraphe", "avantDeRemplacer", "setPile"]);
    expect(o.setCurrentFilePath).toHaveBeenCalledWith(CHEMIN);
  });

  it("« RECHARGER LE FICHIER » D'UN CONFLIT abandonne exprès le graphe : ni question, ni pas d'historique", async () => {
    const { o, options } = temoins(false);
    expect(await importerProjet(options, (c) => c, undefined, { lu: { chemin: CHEMIN, texte: PROJET } })).toBe(true);
    expect(o.laisserLeGraphe).not.toHaveBeenCalled();
    expect(o.avantDeRemplacer).not.toHaveBeenCalled();
    expect(o.setNodes).toHaveBeenCalledTimes(1);
  });
});
