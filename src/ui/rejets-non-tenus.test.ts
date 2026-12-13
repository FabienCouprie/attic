// @vitest-environment jsdom
// ui/rejets-non-tenus.test.ts — Une promesse rejetée que personne n'attend se dit (D29-C).
//
// MESURÉ LE 2026-12-13, avant le filet : un geste dont la promesse rejetait après un `await` ne
// laissait rien à l'écran, et dans Electron une ligne d'avertissement que la pastille du journal ne
// compte pas. Ces cas posent le filet sur la fenêtre de jsdom et lui envoient l'événement que
// Chromium envoie : jsdom ne le lève pas de lui-même pour une vraie promesse. Le chemin entier,
// d'un vrai geste à l'avis, est éprouvé dans la page et dans Electron (voir le fragment du CHANGELOG).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nProvider } from "../i18n";
import { AvisDesRejets } from "./AvisDesRejets";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import {
  AVIS_MAX, lireLesAvis, messageDuRejet, oublierLesAvis, poserLeFilet, poserUnAvis, rejetSansConsequence,
} from "./rejets-non-tenus";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** L'événement que Chromium envoie pour un rejet que personne n'attend. */
function rejet(raison: unknown): Event {
  const e = new Event("unhandledrejection", { cancelable: true });
  Object.assign(e, { reason: raison, promise: null });
  return e;
}

const IPC = "Error invoking remote method 'fichier:sauvegarder': Error: EPERM: operation not permitted, open 'C:\\t\\projet.json'";

let retirer: () => void;
let erreurs: unknown[][];
beforeEach(() => {
  oublierLesAvis();
  localStorage.clear();
  erreurs = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { erreurs.push(a); });
  retirer = poserLeFilet(window);
});
afterEach(() => { retirer(); oublierLesAvis(); vi.restoreAllMocks(); });

describe("le message d'un rejet", () => {
  it("UN REFUS DU PONT SE LIT SANS LE PRÉFIXE D'ELECTRON", () => {
    expect(messageDuRejet(new Error(IPC))).toBe("EPERM: operation not permitted, open 'C:\\t\\projet.json'");
    expect(messageDuRejet(new Error("Error invoking remote method 'x': TypeError: y est indéfini"))).toBe("y est indéfini");
  });
  it("une erreur sans message dit son nom, et sa contrainte", () => {
    expect(messageDuRejet({ name: "OverconstrainedError", message: "", constraint: "deviceId" })).toBe("OverconstrainedError (deviceId)");
    expect(messageDuRejet({ name: "NotAllowedError", message: "" })).toBe("NotAllowedError");
  });
  it("ce qui n'est pas une erreur se lit tel quel", () => {
    expect(messageDuRejet("refusé")).toBe("refusé");
    expect(messageDuRejet(42)).toBe("42");
    expect(messageDuRejet(undefined)).toBe("undefined");
  });
  it("seul un AbortError est sans conséquence", () => {
    expect(rejetSansConsequence({ name: "AbortError", message: "The play() request was interrupted" })).toBe(true);
    expect(rejetSansConsequence(new Error("AbortError"))).toBe(false);
    expect(rejetSansConsequence({ name: "NotAllowedError" })).toBe(false);
    expect(rejetSansConsequence(null)).toBe(false);
  });
});

describe("le filet", () => {
  it("UN REJET QUE PERSONNE N'ATTEND DEVIENT UN AVIS ET UNE ERREUR MARQUÉE, et Chromium ne l'écrit pas en plus", () => {
    const e = rejet(new Error(IPC));
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(lireLesAvis().map((a) => a.message)).toEqual(["EPERM: operation not permitted, open 'C:\\t\\projet.json'"]);
    expect(erreurs).toHaveLength(1);
    expect(erreurs[0][0]).toBe(`${MARQUE_FRONTIERE} Une action n'a pas abouti.`);
    expect(erreurs[0][1]).toBeInstanceOf(Error);
  });
  it("un AbortError passe comme avant : ni avis, ni ligne, ni retenue", () => {
    const e = rejet({ name: "AbortError", message: "interrupted by a call to pause()" });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(lireLesAvis()).toEqual([]);
    expect(erreurs).toEqual([]);
  });
  it("la ligne du journal est dans la langue de l'interface", () => {
    localStorage.setItem("attic-lang", "en");
    window.dispatchEvent(rejet("x"));
    expect(erreurs[0][0]).toBe(`${MARQUE_FRONTIERE} An action did not complete.`);
  });
  it("retiré, il n'écoute plus", () => {
    retirer();
    const e = rejet(new Error("après"));
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(lireLesAvis()).toEqual([]);
    retirer = () => {};
  });
  it("le même message compte une fois de plus au lieu de se doubler, et une avalanche garde les derniers", () => {
    poserUnAvis("a"); poserUnAvis("a");
    expect(lireLesAvis().map((a) => [a.message, a.fois])).toEqual([["a", 2]]);
    for (const m of ["b", "c", "d"]) poserUnAvis(m);
    expect(lireLesAvis().map((a) => a.message)).toEqual(["b", "c", "d"]);
    expect(lireLesAvis()).toHaveLength(AVIS_MAX);
  });
});

describe("l'avis à l'écran", () => {
  let conteneur: HTMLDivElement;
  let racine: Root;
  beforeEach(async () => {
    conteneur = document.createElement("div");
    document.body.appendChild(conteneur);
    racine = createRoot(conteneur);
    await act(async () => { racine.render(createElement(I18nProvider, null, createElement(AvisDesRejets))); });
  });
  afterEach(async () => { await act(async () => { racine.unmount(); }); conteneur.remove(); });

  it("rien tant qu'aucun rejet n'est venu", () => {
    expect(conteneur.innerHTML).toBe("");
  });
  it("UN REJET S'AFFICHE, avec son message, revient compté, et se ferme", async () => {
    await act(async () => { window.dispatchEvent(rejet(new Error(IPC))); });
    const avis = conteneur.querySelector('[role="alert"]')!;
    expect(avis.textContent).toContain("Une action n'a pas abouti.");
    expect(avis.textContent).toContain("EPERM: operation not permitted");
    await act(async () => { window.dispatchEvent(rejet(new Error(IPC))); });
    expect(conteneur.querySelector(".attic-avis-rejet-fois")!.textContent).toBe(" ×2");
    expect(conteneur.querySelectorAll(".attic-avis-rejet")).toHaveLength(1);
    await act(async () => { conteneur.querySelector<HTMLButtonElement>('button[aria-label="Fermer"]')!.click(); });
    expect(conteneur.innerHTML).toBe("");
  });
});
