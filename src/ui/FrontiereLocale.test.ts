// @vitest-environment jsdom
// ui/FrontiereLocale.test.ts — Ce qu'une frontière d'erreur locale tient, et ce qu'elle laisse debout.
//
// CE QUE CE FICHIER TIENT. Un morceau d'affichage qui lève pendant son rendu ne fait tomber que lui :
// son voisin reste monté, et la frontière globale de `main.tsx` n'est pas atteinte. Le repli dit
// l'endroit et le message, se relève par son bouton, et seul quand `reprise` change. Chaque cas monte
// la frontière SOUS la vraie `ErreurBoundary`, comme dans l'application : c'est elle qui dirait qu'une
// erreur est passée au travers.
//
// Où ces frontières sont posées dans l'application est tenu à côté, par `frontieres-posees.test.ts`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { ErreurBoundary } from "./ErreurBoundary";
import { FrontiereLocale, estGarde, garder } from "./FrontiereLocale";
import { MARQUE_FRONTIERE } from "./marque-frontiere";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** Ce qui décide si la sonde lève : un interrupteur que le cas tient, comme une donnée qui se répare. */
const etat = { leve: true, rendus: 0 };
function Sonde({ texte = "sonde rendue" }: { texte?: string }) {
  etat.rendus++;
  if (etat.leve) throw new Error("la sonde a levé");
  return createElement("span", { className: "sonde" }, texte);
}

let racine: Root | null = null;
let hote: HTMLElement;
/** Monte sous la frontière globale, avec un voisin qui dit si le reste est encore là. */
function monter(gardee: ReactNode) {
  hote = document.createElement("div");
  document.body.appendChild(hote);
  racine = createRoot(hote);
  const arbre = () => createElement(ErreurBoundary, null,
    createElement("div", null, gardee, createElement("span", { className: "voisin" }, "voisin")));
  act(() => racine!.render(arbre()));
}
const texte = (selecteur: string) => hote.querySelector(selecteur)?.textContent ?? null;
const cliquerReessayer = () => act(() => { (hote.querySelector(".attic-frontiere button") as HTMLButtonElement).click(); });

// React écrit chaque erreur attrapée dans la console, et la frontière aussi : c'est voulu dans
// l'application, et ce serait du bruit dans la passe.
const console_ = vi.spyOn(console, "error").mockImplementation(() => {});

afterEach(() => {
  act(() => racine?.unmount());
  racine = null;
  hote?.remove();
  etat.leve = true;
  etat.rendus = 0;
  console_.mockClear();
});

describe("une frontière d'erreur locale", () => {
  it("LA SONDE FAIT BIEN TOMBER TOUT L'ÉCRAN SANS ELLE, sans quoi les cas suivants ne prouveraient rien", () => {
    monter(createElement(Sonde));
    expect(texte(".voisin"), "sans frontière locale, le voisin part avec le reste").toBeNull();
    expect(texte("h2"), "la frontière globale a pris tout l'écran").toBe("Erreur");
  });

  it("NE LAISSE TOMBER QUE CE QU'ELLE GARDE : le voisin reste, la frontière globale n'est pas atteinte", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.palette", forme: "panneau" }, createElement(Sonde)));
    expect(texte(".voisin")).toBe("voisin");
    expect(hote.querySelector("h2"), "la frontière globale ne doit rien avoir vu").toBeNull();
    const repli = hote.querySelector(".attic-frontiere-panneau");
    expect(repli?.getAttribute("role")).toBe("alert");
    expect(texte(".attic-frontiere strong")).toBe("La palette a levé une erreur.");
    expect(texte(".attic-frontiere pre")).toBe("la sonde a levé");
    expect(repli?.textContent).toContain("Le reste de l'application reste utilisable.");
  });

  it("DIT L'ENDROIT DANS LA CONSOLE, avec l'erreur : le repli n'en montre que le message", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.inspecteur", forme: "panneau" }, createElement(Sonde)));
    const lignes = console_.mock.calls.filter((a) => a[0] === `${MARQUE_FRONTIERE} L'inspecteur a levé une erreur.`);
    expect(lignes.length).toBe(1);
    expect((lignes[0][1] as Error).message).toBe("la sonde a levé");
  });

  it("DIT AUSSI CE QUI A ÉTÉ LEVÉ SANS ÊTRE UNE ERREUR : un texte levé tel quel a son message", () => {
    function LeveUnTexte(): never { throw "un texte levé tel quel"; }
    monter(createElement(FrontiereLocale, { lieu: "frontiere.palette", forme: "panneau" }, createElement(LeveUnTexte)));
    expect(texte(".voisin")).toBe("voisin");
    expect(texte(".attic-frontiere pre")).toBe("un texte levé tel quel");
  });

  it("PREND DANS LA GRILLE LA PLACE QU'ON LUI DONNE : le repli d'une barre garde toute la largeur", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.barreOutils", forme: "panneau", style: { width: "37px" } }, createElement(Sonde)));
    expect((hote.querySelector(".attic-frontiere") as HTMLElement).style.width).toBe("37px");
  });

  it("DANS UN NŒUD, LE REPLI EST COURT : l'endroit, le message, le bouton", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.vue", forme: "vue" }, createElement(Sonde)));
    const repli = hote.querySelector(".attic-frontiere-vue")!;
    expect(texte(".attic-frontiere strong")).toBe("L'affichage de ce nœud a levé une erreur.");
    expect(repli.textContent).not.toContain("Le reste de l'application");
    // Sans `nodrag`, presser le bouton dans un nœud de React Flow déplacerait le nœud.
    expect(repli.querySelector("button")?.className).toBe("nodrag");
    expect(repli.querySelectorAll("button").length, "rien à fermer ici : un seul bouton").toBe(1);
  });

  it("OFFRE DE FERMER CE QUI SE FERME : un menu tombé n'écoute plus ni le clic ailleurs ni Échap", () => {
    let fermetures = 0;
    monter(createElement(FrontiereLocale, { lieu: "frontiere.menu", forme: "vue", fermer: () => { fermetures++; } }, createElement(Sonde)));
    const boutons = [...hote.querySelectorAll(".attic-frontiere button")] as HTMLButtonElement[];
    expect(boutons.map((b) => b.textContent)).toEqual(["Réessayer", "Fermer"]);
    expect(boutons[1].className).toBe("nodrag");
    act(() => boutons[1].click());
    expect(fermetures).toBe(1);
    // Fermer ne relève rien de lui-même : c'est l'appelant qui retire ce qu'il avait ouvert.
    expect(texte(".attic-frontiere pre")).toBe("la sonde a levé");
  });

  it("SE RELÈVE PAR SON BOUTON, et retombe si la cause est toujours là", () => {
    monter(createElement(FrontiereLocale, { lieu: "frontiere.vue", forme: "vue" }, createElement(Sonde)));
    cliquerReessayer();
    expect(texte(".sonde"), "la cause est toujours là").toBeNull();
    expect(texte(".attic-frontiere pre")).toBe("la sonde a levé");
    etat.leve = false;
    cliquerReessayer();
    expect(texte(".sonde")).toBe("sonde rendue");
    expect(hote.querySelector(".attic-frontiere")).toBeNull();
  });

  it("SE RELÈVE SEULE QUAND `reprise` CHANGE, et pas quand elle ne change pas", () => {
    const avec = (reprise: unknown) => createElement(ErreurBoundary, null,
      createElement(FrontiereLocale, { lieu: "frontiere.vue", forme: "vue", reprise }, createElement(Sonde)));
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    const run1 = { run: 1 };
    act(() => racine!.render(avec(run1)));
    expect(texte(".attic-frontiere pre")).toBe("la sonde a levé");
    etat.leve = false;
    const avant = etat.rendus;
    act(() => racine!.render(avec(run1)));
    expect(etat.rendus, "la même valeur ne retente rien").toBe(avant);
    expect(texte(".sonde")).toBeNull();
    act(() => racine!.render(avec({ run: 2 })));
    expect(texte(".sonde")).toBe("sonde rendue");
  });

  it("UNE VALEUR NEUVE DE `reprise` VAUT UNE TENTATIVE, ET UNE SEULE, même quand elle lève dans le rendu qui l'apporte", () => {
    const avec = (reprise: unknown) => createElement(ErreurBoundary, null,
      createElement(FrontiereLocale, { lieu: "frontiere.inspecteur", forme: "panneau", reprise }, createElement(Sonde)));
    const chutes = () => console_.mock.calls.filter((a) => a[0] === `${MARQUE_FRONTIERE} L'inspecteur a levé une erreur.`).length;
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    etat.leve = false;
    act(() => racine!.render(avec("un nœud")));
    expect(texte(".sonde")).toBe("sonde rendue");
    // Le cas de l'inspecteur : on sélectionne un autre nœud, et c'est sur celui-là qu'il lève.
    etat.leve = true;
    act(() => racine!.render(avec("un autre nœud")));
    expect(texte(".attic-frontiere pre")).toBe("la sonde a levé");
    expect(chutes(), "une chute, une ligne : le rendu n'est pas retenté dans la foulée").toBe(1);
    act(() => racine!.render(avec("un troisième")));
    expect(chutes()).toBe(2);
  });

  it("PREND UN REPLI PROPRE quand un cadre de texte n'a pas sa place, et lui donne de quoi se relever", () => {
    let relever: (() => void) | null = null;
    monter(createElement(FrontiereLocale, {
      lieu: "frontiere.arete", forme: "vue",
      repli: (erreur: Error, reessayer: () => void) => { relever = reessayer; return createElement("i", { className: "trait" }, erreur.message); },
    }, createElement(Sonde)));
    expect(texte(".trait")).toBe("la sonde a levé");
    expect(hote.querySelector(".attic-frontiere"), "le cadre de texte ne doit pas s'ajouter au repli propre").toBeNull();
    etat.leve = false;
    act(() => relever!());
    expect(texte(".sonde")).toBe("sonde rendue");
  });
});

describe("`garder`, pour les tables qui prennent un composant", () => {
  it("REND LE MÊME COMPOSANT DERRIÈRE SA FRONTIÈRE, avec ses propriétés, et le marque", () => {
    etat.leve = false;
    const Gardee = garder(Sonde, { lieu: "frontiere.noeud", forme: "noeud" });
    expect(estGarde(Gardee)).toBe(true);
    expect(estGarde(Sonde), "un composant nu ne porte pas la marque").toBe(false);
    monter(createElement(Gardee, { texte: "propriété passée" }));
    expect(texte(".sonde")).toBe("propriété passée");
  });

  it("TIENT L'ERREUR DU COMPOSANT, et lit dans ses propriétés ce qui vaut une nouvelle chance", () => {
    const Gardee = garder(Sonde, { lieu: "frontiere.noeud", forme: "noeud", reprise: (p) => p.texte });
    hote = document.createElement("div");
    document.body.appendChild(hote);
    racine = createRoot(hote);
    act(() => racine!.render(createElement(ErreurBoundary, null, createElement(Gardee, { texte: "un" }))));
    expect(texte(".attic-frontiere-noeud strong")).toBe("Ce nœud ne peut pas s'afficher.");
    expect(hote.querySelector("h2")).toBeNull();
    etat.leve = false;
    act(() => racine!.render(createElement(ErreurBoundary, null, createElement(Gardee, { texte: "deux" }))));
    expect(texte(".sonde")).toBe("deux");
  });

  it("PASSE LES PROPRIÉTÉS AU REPLI PROPRE : un câble tombé se redessine de ses deux bouts", () => {
    const Gardee = garder(Sonde, {
      lieu: "frontiere.arete", forme: "vue",
      repli: (p) => createElement("i", { className: "trait" }, `repli de ${p.texte}`),
    });
    monter(createElement(Gardee, { texte: "a vers b" }));
    expect(texte(".trait")).toBe("repli de a vers b");
  });
});
