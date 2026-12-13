// @vitest-environment jsdom
// ui/ErreurBoundary.test.ts — Ce que fait la frontière globale quand l'atelier tombe.
//
// CE QUE CE FICHIER TIENT. D10-A : « Réessayer » recharge la page, et ne remonte plus l'application,
// qui remettait le graphe du chargement de la page et réécrivait l'en-cours avec lui (mesuré le
// 2026-12-12). D11-B : la frontière globale, et une frontière locale, écrivent leur ligne de la
// console sous la marque que le journal d'Attic reconnaît. Que le rechargement rende le graphe
// courant ne se voit que dans l'application : c'est le chemin de `ui/fenetre.ts` au rechargement.
// D3-C (2026-12-13) : une chute se note pour la page suivante, et quand elle revient, la frontière
// offre « Ouvrir sans le graphe en cours », qui met le graphe de côté avant de recharger. Ce qui est
// mis de côté et effacé est tenu par `ui/sans-le-graphe.test.ts`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { FrontiereLocale } from "./FrontiereLocale";
import { MARQUE_FRONTIERE } from "./marque-frontiere";
import { CLE_CHUTE, type IssueMiseDeCote } from "./sans-le-graphe";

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

interface Options { chuteAvant?: boolean; mettreDeCote?: () => Promise<IssueMiseDeCote> }

function monter(enfant: ReturnType<typeof createElement>, recharger?: () => void, o: Options = {}) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  act(() => racine!.render(createElement(ErreurBoundary, { recharger, ...o, children: enfant })));
}
const marquees = () => dites.filter((a) => typeof a[0] === "string" && a[0].startsWith(`${MARQUE_FRONTIERE} `));
const boutons = () => [...hote.querySelectorAll("button")];
const sansLeGraphe = () => boutons().find((b) => b.textContent === "Ouvrir sans le graphe en cours");

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  rendus = 0;
  dites.length = 0;
  console_.mockClear();
  sessionStorage.clear();
});

describe("la frontière globale", () => {
  it("« RÉESSAYER » RECHARGE LA PAGE, ET NE REMONTE PAS L'APPLICATION", async () => {
    const recharger = vi.fn();
    monter(createElement(Sonde), recharger);
    expect(hote.querySelector("h2")?.textContent, "la frontière globale a pris l'écran").toBe("Erreur");
    const avant = rendus;
    // Les prises s'arrêtent d'abord (D39-A, `ui/prise-sous-la-chute.test.ts`) : le clic attend.
    await act(async () => { (hote.querySelector("button") as HTMLButtonElement).click(); });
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

describe("quand la chute revient après un rechargement (D3-C)", () => {
  it("UNE PREMIÈRE CHUTE N'OFFRE QUE « RÉESSAYER », ET SE NOTE POUR LA PAGE SUIVANTE", () => {
    monter(createElement(Sonde), vi.fn(), { chuteAvant: false });
    expect(boutons().map((b) => b.textContent)).toEqual(["Réessayer"]);
    expect(sessionStorage.getItem(CLE_CHUTE), "la chute n'est pas notée : la page suivante n'offrira rien").not.toBeNull();
  });

  it("LA CHUTE REVENUE OFFRE « OUVRIR SANS LE GRAPHE EN COURS », qui met le graphe de côté PUIS recharge", async () => {
    const ordre: string[] = [];
    const recharger = vi.fn(() => { ordre.push("recharger"); });
    const mettreDeCote = vi.fn(async (): Promise<IssueMiseDeCote> => { ordre.push("de côté"); return { issue: "mis-de-cote", ou: "C:/x.json" }; });
    monter(createElement(Sonde), recharger, { chuteAvant: true, mettreDeCote });
    expect(sansLeGraphe(), "la chute revenue n'offre pas d'issue").toBeDefined();
    expect(hote.textContent).toContain("le graphe en cours en est peut-être la cause");
    await act(async () => { sansLeGraphe()!.click(); });
    expect(ordre).toEqual(["de côté", "recharger"]);
  });

  it("UN DIALOGUE FERMÉ NE RECHARGE PAS, ET UN ÉCHEC SE DIT SANS RECHARGER", async () => {
    const recharger = vi.fn();
    let issue: () => Promise<IssueMiseDeCote> = async () => ({ issue: "abandon" });
    monter(createElement(Sonde), recharger, { chuteAvant: true, mettreDeCote: () => issue() });
    await act(async () => { sansLeGraphe()!.click(); });
    expect(recharger).not.toHaveBeenCalled();
    expect(sansLeGraphe()!.disabled, "le bouton reste pris après un dialogue fermé").toBe(false);
    issue = async () => { throw new Error("le stockage a refusé"); };
    await act(async () => { sansLeGraphe()!.click(); });
    expect(recharger).not.toHaveBeenCalled();
    expect(hote.querySelector("[role=alert]")?.textContent).toBe("Le graphe en cours n'a pas été mis de côté : le stockage a refusé");
  });
});

describe("une frontière locale", () => {
  it("SE DIT AU JOURNAL SOUS LA MÊME MARQUE, et la frontière globale ne dit rien", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.palette", forme: "panneau" }, createElement(Sonde)), vi.fn());
    expect(marquees().map((a) => a[0])).toEqual([`${MARQUE_FRONTIERE} La palette a levé une erreur.`]);
  });
});
