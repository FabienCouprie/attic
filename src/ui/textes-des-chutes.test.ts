// @vitest-environment jsdom
// ui/textes-des-chutes.test.ts — Une frontière tombée sur un geste dit le geste, et non un affichage.
//
// LE DÉFAUT, VU dans la page le 2026-12-13 sur un repli de nœud qui levait : la frontière du nœud,
// écrite pour un affichage qui lève, disait « Ce nœud ne peut pas s'afficher. » d'un nœud qui
// s'affichait très bien, la console aussi, et son bouton « Réessayer » ne refaisait pas le geste : il
// remontrait le nœud tel qu'il était. Décision D25-A de Fabien du même jour : ce que `ui/gestes-tenus.ts`
// relance est marqué `ChuteDeGeste`, et la frontière dit alors « Ce geste n'a pas pu se faire. »,
// ajoute « Le changement qui a échoué n'a pas été appliqué. » quand c'est une mise à jour qui a levé,
// et nomme son bouton « Revenir ». Un affichage qui lève garde ses textes.
//
// Chaque cas monte la frontière sous la vraie `ErreurBoundary`, comme dans l'application.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState, type Dispatch, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { FrontiereLocale } from "./FrontiereLocale";
import { tenirGeste, useMiseAJourTenue, useRelance } from "./gestes-tenus";
import { MARQUE_FRONTIERE } from "./marque-frontiere";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const GESTE = "Ce geste n'a pas pu se faire.";
const NON_APPLIQUEE = "Le changement qui a échoué n'a pas été appliqué.";
const LIEU = "Ce nœud ne peut pas s'afficher.";

/** Un affichage qui lève tant que l'interrupteur est mis. */
const faute = { rendu: false };
function Affichage() {
  if (faute.rendu) throw new Error("le rendu a levé");
  return createElement("span", { className: "morceau" }, "affiché");
}

/** Un gestionnaire tenu qui lève. */
function Gestionnaire() {
  const relancer = useRelance();
  const lever = tenirGeste(relancer, () => { throw new Error("le gestionnaire a levé"); });
  return createElement("button", { className: "morceau", onClick: () => lever() }, "geste");
}

/**
 * Un compte changé par une mise à jour tenue, qui lève sur demande. L'état est tenu AU-DESSUS de la
 * frontière, comme le graphe l'est par `Atelier` et par React Flow : un état tenu dans le morceau tombé
 * repartirait de zéro à son retour.
 */
function Tenant() {
  const [n, poser] = useState(0);
  return createElement(FrontiereLocale, { lieu: "frontiere.noeud", forme: "noeud" }, createElement(Compteur, { n, poser }));
}
function Compteur({ n, poser }: { n: number; poser: Dispatch<SetStateAction<number>> }) {
  const setN = useMiseAJourTenue(poser, useRelance());
  const plus = (leve: boolean) => setN((avant) => { if (leve) throw new Error("la mise à jour a levé"); return avant + 1; });
  return createElement("div", { className: "morceau" },
    createElement("span", { className: "compte" }, String(n)),
    createElement("button", { className: "plus", onClick: () => plus(false) }, "+"),
    createElement("button", { className: "faute", onClick: () => plus(true) }, "!"));
}

let racine: Root | null = null;
let hote: HTMLElement;
/** Monte sous la frontière globale ; le compteur porte la sienne, sous son tenant. */
function monter(Composant: typeof Affichage | typeof Gestionnaire | typeof Tenant) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  const morceau = Composant === Tenant ? createElement(Tenant)
    : createElement(FrontiereLocale, { lieu: "frontiere.noeud", forme: "noeud" }, createElement(Composant));
  act(() => racine!.render(createElement(ErreurBoundary, null, morceau)));
}
const cliquer = (selecteur: string) => act(() => { hote.querySelector<HTMLElement>(selecteur)!.click(); });
const titre = () => hote.querySelector(".attic-frontiere strong")?.textContent;
const repli = () => hote.querySelector(".attic-frontiere")?.textContent ?? "";
const bouton = () => hote.querySelector(".attic-frontiere button")?.textContent;
/** Les titres que la frontière a écrits dans la console, sous la marque du journal. */
const console_ = vi.spyOn(console, "error").mockImplementation(() => {});
const lignes = () => console_.mock.calls.map((a) => a[0]).filter((t): t is string => typeof t === "string" && t.startsWith(MARQUE_FRONTIERE));

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  faute.rendu = false;
  localStorage.removeItem("attic-lang");
  console_.mockClear();
});

describe("ce que dit une frontière tombée", () => {
  it("UN AFFICHAGE QUI LÈVE garde ses textes : le lieu, « Réessayer », et rien sur un changement", () => {
    faute.rendu = true;
    monter(Affichage);
    expect(titre()).toBe(LIEU);
    expect(bouton()).toBe("Réessayer");
    expect(repli()).not.toContain(NON_APPLIQUEE);
    expect(lignes()).toEqual([`${MARQUE_FRONTIERE} ${LIEU}`]);
  });

  it("UN GESTIONNAIRE QUI LÈVE se dit comme un geste, sans promettre que rien n'a changé", async () => {
    monter(Gestionnaire);
    await cliquer("button.morceau");
    expect(titre(), "le titre dit le geste, et non l'affichage").toBe(GESTE);
    expect(hote.querySelector(".attic-frontiere pre")?.textContent).toBe("le gestionnaire a levé");
    expect(repli(), "un gestionnaire a pu agir avant de lever").not.toContain(NON_APPLIQUEE);
    expect(repli(), "le reste de l'application est toujours dit").toContain("Le reste de l'application reste utilisable.");
    expect(bouton()).toBe("Revenir");
    expect(lignes(), "la console dit le geste aussi").toEqual([`${MARQUE_FRONTIERE} ${GESTE}`]);
  });

  it("« REVENIR » REND LE MORCEAU TEL QU'IL ÉTAIT", async () => {
    monter(Gestionnaire);
    await cliquer("button.morceau");
    await cliquer(".attic-frontiere button");
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
    expect(hote.querySelector("button.morceau")?.textContent).toBe("geste");
  });

  it("UNE MISE À JOUR QUI LÈVE dit en plus que ce changement n'a pas été appliqué, et ne l'est pas", async () => {
    monter(Tenant);
    await cliquer("button.plus");
    expect(hote.querySelector(".compte")?.textContent, "une mise à jour saine s'applique").toBe("1");
    await act(async () => { hote.querySelector<HTMLElement>("button.faute")!.click(); });
    expect(titre()).toBe(GESTE);
    expect(repli()).toContain(NON_APPLIQUEE);
    expect(bouton()).toBe("Revenir");
    await cliquer(".attic-frontiere button");
    expect(hote.querySelector(".compte")?.textContent, "le compte est celui d'avant la mise à jour").toBe("1");
  });

  it("EN ANGLAIS, les mêmes textes sont dits dans la langue choisie", async () => {
    localStorage.setItem("attic-lang", "en");
    monter(Tenant);
    await act(async () => { hote.querySelector<HTMLElement>("button.faute")!.click(); });
    expect(titre()).toBe("This action could not be completed.");
    expect(repli()).toContain("The change that failed was not applied.");
    expect(bouton()).toBe("Go back");
  });
});
