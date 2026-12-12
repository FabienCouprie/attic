// @vitest-environment jsdom
// ui/ErreurBoundary.test.ts — Ce que fait la frontière globale quand l'atelier tombe.
//
// CE QUE CE FICHIER TIENT. D10-A : « Réessayer » recharge la page, et ne remonte plus l'application,
// qui remettait le graphe du chargement de la page et réécrivait l'en-cours avec lui (mesuré le
// 2026-12-12). D11-B : la frontière globale, et une frontière locale, écrivent leur ligne de la
// console sous la marque que le journal d'Attic reconnaît. Que le rechargement rende le graphe
// courant ne se voit que dans l'application : c'est le chemin de `ui/fenetre.ts` au rechargement.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { FrontiereLocale } from "./FrontiereLocale";
import { MARQUE_FRONTIERE } from "./marque-frontiere";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let rendus = 0;
function Sonde(): null {
  rendus++;
  throw new Error("l'atelier a levé");
}

let racine: Root | null = null;
let hote: HTMLElement;
const dites: unknown[][] = [];
const console_ = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { dites.push(args); });

function monter(enfant: ReturnType<typeof createElement>, recharger?: () => void) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  act(() => racine!.render(createElement(ErreurBoundary, { recharger, children: enfant })));
}
const marquees = () => dites.filter((a) => typeof a[0] === "string" && a[0].startsWith(`${MARQUE_FRONTIERE} `));

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  rendus = 0;
  dites.length = 0;
  console_.mockClear();
});

describe("la frontière globale", () => {
  it("« RÉESSAYER » RECHARGE LA PAGE, ET NE REMONTE PAS L'APPLICATION", () => {
    const recharger = vi.fn();
    monter(createElement(Sonde), recharger);
    expect(hote.querySelector("h2")?.textContent, "la frontière globale a pris l'écran").toBe("Erreur");
    const avant = rendus;
    act(() => { (hote.querySelector("button") as HTMLButtonElement).click(); });
    expect(recharger).toHaveBeenCalledTimes(1);
    // Un remontage rendrait la sonde à nouveau : c'est lui qui relisait l'en-cours du chargement.
    expect(rendus, "l'application a été remontée au lieu d'être rechargée").toBe(avant);
    expect(hote.querySelector("h2")?.textContent).toBe("Erreur");
  });

  it("SE DIT AU JOURNAL : une ligne sous la marque, l'erreur et la pile des composants", () => {
    monter(createElement(Sonde), vi.fn());
    const lignes = marquees();
    expect(lignes.map((a) => a[0])).toEqual([`${MARQUE_FRONTIERE} L'application a levé une erreur.`]);
    expect((lignes[0][1] as Error).message).toBe("l'atelier a levé");
    expect(String(lignes[0][2])).toContain("Sonde");
  });
});

describe("une frontière locale", () => {
  it("SE DIT AU JOURNAL SOUS LA MÊME MARQUE, et la frontière globale ne dit rien", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.palette", forme: "panneau" }, createElement(Sonde)), vi.fn());
    expect(marquees().map((a) => a[0])).toEqual([`${MARQUE_FRONTIERE} La palette a levé une erreur.`]);
  });
});
