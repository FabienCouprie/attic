// @vitest-environment jsdom
// ui/ctrl-o-pendant-un-film.test.ts — Pendant un film de l'application, Ctrl+O et le bouton Importer hors
// d'Electron n'ouvrent pas le sélecteur de fichiers : le refus se dit avant lui.
//
// DÉCISION D37-A DE FABIEN, DU 2026-12-13. Ces deux gestes cliquent le champ de fichier caché de la barre
// avant tout import : sans garde ici, le sélecteur s'ouvrait, et le refus de `importerProjet` ne venait
// qu'une fois le fichier choisi. Voir `refuserPendantUnFilm` de `ui/graphe-mis-de-cote.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { BarreOutils } from "./BarreOutils";
import { mettreDeCote, reprendreLeGraphe } from "./graphe-mis-de-cote";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rien = () => {};
const PROPS = {
  theme: "violet", setTheme: rien, enExecution: false, repertoire: "", onChoisirDossier: rien,
  onLancer: rien, onArreter: rien, onReinitialiser: rien, onRecharger: rien, onResumeAudio: async () => {},
  onExporter: rien, onExporterAvecDonnees: rien, onImporter: vi.fn(), onOuvrirExemple: rien, onDetacher: rien,
  onSauvegarder: rien, onDetacherFichier: rien, sauvegardeAuto: false, onBasculerSauvegardeAuto: rien,
  economieMemoire: false, onBasculerEconomieMemoire: rien, onAjouterCommentaire: rien, onAjouterCadre: rien,
  dictee: { ecoute: false, demarrage: false, partiel: "", erreur: "", avis: "", basculer: rien },
  nbPlugins: 0, sf2Nom: "", onChargerSF2: rien, currentFilePath: null,
};

let racine: Root | null = null;
let alerte: ReturnType<typeof vi.fn>;
let selecteur: ReturnType<typeof vi.spyOn>;
beforeEach(async () => {
  alerte = vi.fn();
  vi.stubGlobal("alert", alerte);
  // Le champ de fichier caché : son clic ouvrirait le sélecteur du navigateur.
  selecteur = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  const hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  await act(async () => { racine!.render(createElement(BarreOutils, PROPS)); });
});
afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  document.body.innerHTML = "";
  reprendreLeGraphe();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ctrlO = () => act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "o", ctrlKey: true })); });
const importer = () => act(() => {
  (document.querySelector('button[aria-label^="Importer"]') as HTMLButtonElement).click();
});
const ouverts = () => selecteur.mock.contexts.filter((c: unknown) => (c as HTMLInputElement).type === "file").length;

describe("Ctrl+O et Importer pendant un film de l'application (D37-A)", () => {
  it("TÉMOIN : sans film, Ctrl+O et Importer ouvrent le sélecteur, sans refus", () => {
    ctrlO();
    importer();
    expect(ouverts()).toBe(2);
    expect(alerte).not.toHaveBeenCalled();
  });

  it("PENDANT UN FILM, NI CTRL+O NI IMPORTER N'OUVRENT LE SÉLECTEUR, et chacun le dit", () => {
    mettreDeCote({ nodes: [], edges: [], vue: { x: 0, y: 0, zoom: 1 } });
    ctrlO();
    importer();
    expect(ouverts(), "le sélecteur s'ouvrait, et le refus ne venait qu'une fois le fichier choisi").toBe(0);
    expect(alerte).toHaveBeenCalledTimes(2);
    expect(String(alerte.mock.calls[0][0])).toContain("Échap");
  });
});
