// ui/hooks/ouvrir-pendant-un-film.test.ts — Aucun projet ne s'ouvre pendant un film de l'application, et
// le refus se dit avant tout dialogue.
//
// DÉCISION D37-A DE FABIEN, DU 2026-12-13. Mesuré dans Electron : un projet ouvert pendant le tournage
// s'ouvrait sans un mot ; à la fin, le film reposait le graphe de son départ sous le nom du projet
// ouvert, et la sauvegarde automatique l'écrivait dans le fichier de celui-ci dans les 30 s, sans un
// geste. Toute ouverture passe par `importerProjet`. Voir `refuserPendantUnFilm`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurerRegistreMeta, creerRegistre } from "../../core";
import { configurerRegistreUI } from "../registre-actif";
import { mettreDeCote, reprendreLeGraphe } from "../graphe-mis-de-cote";
import { importerProjet, type OptionsImportProjet } from "./useImportProjet";

const PROJET = JSON.stringify({ formatVersion: 1, nodes: [
  { id: "noeud-1", type: "atelier", position: { x: 0, y: 0 }, data: { ficheId: "source", parametres: {} } },
], edges: [] });

/** Les témoins de l'atelier. */
function temoins() {
  const o = {
    setNodes: vi.fn(), setEdges: vi.fn(), setPile: vi.fn(), setCurrentFilePath: vi.fn(), noterOuverture: vi.fn(),
    rfInstance: null, repertoire: "", grapheRacineRef: { current: null }, vueAPoserRef: { current: null },
    envoyer: vi.fn(() => []), lancerRef: { current: vi.fn() }, runEnCours: () => false,
  };
  return { o, options: o as unknown as OptionsImportProjet };
}

/** Un film tourne : son graphe est mis de côté, comme `ui/demo/useRealisateurDemo.tsx` le fait. */
const unFilmTourne = () => mettreDeCote({ nodes: [], edges: [], vue: { x: 0, y: 0, zoom: 1 } });

let alerte: ReturnType<typeof vi.fn>;
let dialogue: ReturnType<typeof vi.fn>;
beforeEach(() => {
  alerte = vi.fn();
  vi.stubGlobal("alert", alerte);
  dialogue = vi.fn(async () => ({ chemin: "E:/projet-b.json", contenu: PROJET }));
  vi.stubGlobal("window", { api: { ouvrirFichier: dialogue } });
  configurerRegistreMeta(creerRegistre<unknown, unknown>());
  configurerRegistreUI(creerRegistre<unknown, unknown>());
});
afterEach(() => { reprendreLeGraphe(); vi.unstubAllGlobals(); });

const intouche = (o: ReturnType<typeof temoins>["o"]) => {
  for (const temoin of [o.setNodes, o.setEdges, o.setPile, o.setCurrentFilePath, o.noterOuverture, o.envoyer]) {
    expect(temoin, "le refus a touché à l'atelier").not.toHaveBeenCalled();
  }
};

describe("ouvrir un projet pendant un film de l'application (D37-A)", () => {
  it("TÉMOIN : sans film, le dialogue s'ouvre et le projet est posé, sans refus", async () => {
    const { o, options } = temoins();
    expect(await importerProjet(options, (c) => c)).toBe(true);
    expect(dialogue).toHaveBeenCalledTimes(1);
    expect(o.setNodes).toHaveBeenCalledTimes(1);
    // Le registre vide des cas ne connaît pas la fiche du nœud : le chargement le dit, et c'est tout.
    expect(alerte).not.toHaveBeenCalledWith("persistance.ouvrirPendantFilm");
  });

  it("IMPORTER ET CTRL+O : le refus se dit, AVANT LE DIALOGUE, et rien n'est touché", async () => {
    unFilmTourne();
    const { o, options } = temoins();
    expect(await importerProjet(options, (c) => c), "l'ouverture refusée doit le dire à qui l'a demandée").toBe(false);
    expect(alerte).toHaveBeenCalledWith("persistance.ouvrirPendantFilm");
    expect(dialogue, "le dialogue s'ouvrait pour rien").not.toHaveBeenCalled();
    intouche(o);
  });

  it("UN FICHIER DÉJÀ DONNÉ (navigateur, exemple) ET « RECHARGER LE FICHIER » sont refusés de même", async () => {
    unFilmTourne();
    const { o, options } = temoins();
    expect(await importerProjet(options, (c) => c, new File([PROJET], "projet-b.json"))).toBe(false);
    expect(await importerProjet(options, (c) => c, undefined, { lu: { chemin: "E:/projet-b.json", texte: PROJET } })).toBe(false);
    expect(alerte).toHaveBeenCalledTimes(2);
    intouche(o);
  });

  it("UN FILM PARTI PENDANT QUE LE DIALOGUE ÉTAIT OUVERT est refusé avant que l'atelier soit touché", async () => {
    dialogue.mockImplementation(async () => { unFilmTourne(); return { chemin: "E:/projet-b.json", contenu: PROJET }; });
    const { o, options } = temoins();
    expect(await importerProjet(options, (c) => c)).toBe(false);
    expect(alerte).toHaveBeenCalledWith("persistance.ouvrirPendantFilm");
    intouche(o);
  });

  it("LE FILM FINI, on ouvre de nouveau comme avant", async () => {
    unFilmTourne();
    const { o, options } = temoins();
    expect(await importerProjet(options, (c) => c)).toBe(false);
    reprendreLeGraphe();
    expect(await importerProjet(options, (c) => c)).toBe(true);
    expect(o.setNodes).toHaveBeenCalledTimes(1);
  });
});
