// @vitest-environment jsdom
// ui/inspecteur-gestes-tenus.test.ts — Ce que lève un geste de l'inspecteur se dit dans son panneau.
//
// LE DÉFAUT, MESURÉ dans l'application le 2026-12-12 : une levée plantée dans le gestionnaire
// « Réinitialiser » n'allait qu'à la console, en « Uncaught », sans un mot dans le panneau ; une levée
// plantée dans la mise à jour que l'inspecteur passe à `setSel` s'exécutait dans le rendu d'`Atelier`
// et remplaçait l'écran entier. Décisions D1-A et D2-A : l'erreur se dit dans le panneau, et une mise
// à jour qui lève laisse l'état d'avant elle (`ui/gestes-tenus.ts`).
//
// CE QUE CE FICHIER MONTE : un atelier réduit, qui tient le graphe et la sélection dans son propre
// état comme `Atelier`, et passe ses `setNodes` et `setSel` à l'inspecteur, sous la vraie
// `ErreurBoundary`. Les mises à jour s'exécutent donc dans son rendu, comme dans l'application. Son
// témoin montre ce que cet état contient. Trois fautes : un gestionnaire qui lève, un échantillon dont
// le nom lève quand la mise à jour de `setNodes` le lit, une sélection dont les données lèvent quand
// celle de `setSel` les recopie.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { InspecteurDuCanevas } from "./InspecteurDuCanevas";
import type { NoeudAtelier } from "./noeud-atelier";
import { configurerRegistreUI, type RegistreUI } from "./registre-actif";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const fiche = (id: string, nom: string, parametres: unknown[]) =>
  ({ id, nom, univers: "Traitement", famille: "Essai", parametres, entrees: [], sorties: [] });
const FICHES = [
  fiche("sampler-midi", "Sonde échantillonneuse", []),
  fiche("sonde-reglable", "Sonde réglable", [{ nom: "Gain", type: "nombre", plage: [0, 100], defaut: 50 }]),
];
const REGISTRE = {
  trouverDef: (id: string) => FICHES.find((f) => f.id === id),
  couleurFlux: () => "#999999",
  typeFlux: () => undefined,
  formeFlux: () => undefined,
} as unknown as RegistreUI;

const noeud = (id: string, ficheId: string, data: Record<string, unknown> = {}) =>
  ({ id, type: "atelier", position: { x: 0, y: 0 }, data: { ficheId, parametres: {}, ...data } }) as unknown as NoeudAtelier;
const ECHANTILLONNEUR = noeud("e1", "sampler-midi");
const REGLABLE = noeud("r1", "sonde-reglable");

const faute = { geste: false, copie: false };
/** La même sélection que `REGLABLE`, dont les données lèvent quand on les recopie, tant que `faute.copie`. */
const REGLABLE_PIEGE = noeud("r1", "sonde-reglable");
Object.defineProperty(REGLABLE_PIEGE.data, "piege", {
  enumerable: true,
  get: () => { if (faute.copie) throw new Error("la copie a levé"); return 0; },
});

/** L'atelier réduit : le graphe et la sélection dans son état, et un témoin qui les montre. */
function AtelierReduit({ sel: depart }: { sel: NoeudAtelier }) {
  const [nodes, setNodes] = useState([ECHANTILLONNEUR, REGLABLE]);
  const [sel, setSel] = useState<NoeudAtelier | null>(depart);
  const vu = nodes.map((n) => `${n.id}=${String(n.data.audioNom ?? "-")}`).join(" ");
  return createElement(Fragment, null,
    createElement("div", { className: "temoin" }, `${vu} | ${JSON.stringify(sel?.data.parametres)}`),
    createElement(InspecteurDuCanevas, {
      nodes, edges: [], sel, setSel, setNodes, pushHistorique: vi.fn(), supprimerNoeud: vi.fn(),
      changerReglage: (_id, nom, val) => ({ [nom]: val }),
      reinitialiserNoeud: () => { if (faute.geste) throw new Error("le geste a levé"); },
    }));
}

describe("ce que lève un geste de l'inspecteur", () => {
  let racine: Root;
  let hote: HTMLElement;
  const dites: unknown[][] = [];
  const console_ = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });

  async function monter(sel: NoeudAtelier) {
    dites.length = 0;
    await act(async () => { racine.render(null); });
    await act(async () => { racine.render(createElement(ErreurBoundary, null, createElement(AtelierReduit, { sel }))); });
  }
  const global = () => [...hote.querySelectorAll("h2")].some((h) => h.textContent === "Erreur");
  const tenues = () => dites.filter((a) => a[0] === `${MARQUE_FRONTIERE} Ce geste n'a pas pu se faire.`).map((a) => (a[1] as Error).message);
  const temoin = () => hote.querySelector(".temoin")?.textContent;
  const repli = () => hote.querySelector(".inspecteur-panneau .attic-frontiere-panneau pre")?.textContent;
  const titre = () => hote.querySelector(".inspecteur-panneau .attic-frontiere-panneau strong")?.textContent;
  const NON_APPLIQUEE = "Le changement qui a échoué n'a pas été appliqué.";
  const panneau = () => hote.querySelector(".inspecteur-panneau")?.textContent ?? "";

  async function charger(fichier: File) {
    const champ = hote.querySelector<HTMLInputElement>(".inspecteur-panneau input[type=file]")!;
    Object.defineProperty(champ, "files", { value: [fichier], configurable: true });
    await act(async () => { champ.dispatchEvent(new Event("change", { bubbles: true })); });
  }

  beforeAll(() => {
    configurerRegistreUI(REGISTRE);
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
  });

  afterAll(() => {
    act(() => racine.unmount());
    hote.remove();
    console_.mockRestore();
  });

  it("UN GESTIONNAIRE QUI LÈVE SE DIT DANS LE PANNEAU, comme un geste, et « Revenir » le relève", async () => {
    await monter(ECHANTILLONNEUR);
    expect(panneau(), "l'inspecteur montre le nœud : sinon rien n'est éprouvé").toContain("Sonde échantillonneuse");
    faute.geste = true;
    const bouton = [...hote.querySelectorAll<HTMLButtonElement>(".inspecteur-panneau button")].find((b) => b.title === "Réinitialiser")!;
    await act(async () => { bouton.click(); });
    faute.geste = false;
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(repli(), "le panneau ne dit pas l'erreur du geste").toBe("le geste a levé");
    expect(tenues()).toEqual(["le geste a levé"]);
    expect(titre(), "le titre dit le geste, et non l'inspecteur").toBe("Ce geste n'a pas pu se faire.");
    expect(panneau(), "un gestionnaire a pu agir avant de lever : rien n'est promis").not.toContain(NON_APPLIQUEE);
    expect(temoin()).toBe("e1=- r1=- | {}");
    const revenir = [...hote.querySelectorAll<HTMLButtonElement>(".inspecteur-panneau button")].find((b) => b.textContent === "Revenir")!;
    await act(async () => { revenir.click(); });
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
    expect(panneau()).toContain("Sonde échantillonneuse");
  });

  it("UNE MISE À JOUR DE `setNodes` QUI LÈVE LAISSE LE GRAPHE TEL QU'AVANT, et se dit dans le panneau", async () => {
    await monter(ECHANTILLONNEUR);
    await charger(new File(["x"], "bon.wav"));
    expect(temoin(), "un échantillon sain est posé : la mise à jour tenue s'applique").toBe("e1=bon.wav r1=- | {}");
    const piege = new File(["x"], "piege.wav");
    Object.defineProperty(piege, "name", { get: () => { throw new Error("le nom a levé"); } });
    await charger(piege);
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(temoin(), "le graphe est celui d'avant la mise à jour").toBe("e1=bon.wav r1=- | {}");
    expect(repli()).toBe("le nom a levé");
    expect(tenues(), "dite une fois").toEqual(["le nom a levé"]);
    expect(titre()).toBe("Ce geste n'a pas pu se faire.");
    expect(panneau(), "la mise à jour qui a levé n'a pas été appliquée, et le panneau le dit").toContain(NON_APPLIQUEE);
  });

  it("UNE MISE À JOUR DE `setSel` QUI LÈVE LAISSE LA SÉLECTION TELLE QU'AVANT, et se dit dans le panneau", async () => {
    await monter(REGLABLE_PIEGE);
    const glissiere = hote.querySelector<HTMLInputElement>(".inspecteur-panneau input[type=range]")!;
    faute.copie = true;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(glissiere, "70");
      glissiere.dispatchEvent(new Event("input", { bubbles: true }));
    });
    faute.copie = false;
    expect(global(), "la frontière globale a remplacé l'écran").toBe(false);
    expect(temoin(), "la sélection est celle d'avant la mise à jour").toBe("e1=- r1=- | {}");
    expect(repli()).toBe("la copie a levé");
    expect(tenues()).toEqual(["la copie a levé"]);
    expect(titre()).toBe("Ce geste n'a pas pu se faire.");
    expect(panneau()).toContain(NON_APPLIQUEE);
  });
});
