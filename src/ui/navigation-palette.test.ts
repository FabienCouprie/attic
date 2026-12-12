// ui/navigation-palette.test.ts — L'arbre de la palette au clavier : les lignes visibles, et le
// geste de chaque touche.
import { describe, expect, it } from "vitest";

import type { GroupeUnivers } from "./ordre-palette";
import type { FicheUI } from "./registre-actif";
import { entreeDepuisLeChamp, gesteDeTouche, lignesVisibles } from "./navigation-palette";

const fiche = (id: string) => ({ id }) as FicheUI;
const GROUPES: GroupeUnivers[] = [
  { univers: "Entrées", familles: [
    { famille: "Génération", defs: [fiche("osc"), fiche("bruit")] },
    { famille: "Fichiers", defs: [fiche("lecteur")] },
  ] },
  { univers: "Sorties", familles: [{ famille: "Écoute", defs: [fiche("ecoute")] }] },
];

/** Ce qui est replié, comme la palette le tient : un univers, ou « univers/famille ». */
const avecReplis = (...replies: string[]) => (cle: string) => !replies.includes(cle);
const cles = (replies: string[]) => lignesVisibles(GROUPES, avecReplis(...replies)).map((l) => l.cle);

describe("les lignes visibles", () => {
  it("UN UNIVERS REPLIÉ CACHE SES FAMILLES, une famille repliée ses composants", () => {
    expect(cles(["Entrées", "Sorties"])).toEqual(["u:Entrées", "u:Sorties"]);
    expect(cles(["Sorties", "Entrées/Génération"])).toEqual(["u:Entrées", "f:Entrées/Génération", "f:Entrées/Fichiers", "c:lecteur", "u:Sorties"]);
  });

  it("CHAQUE LIGNE PORTE SON NIVEAU, SON PARENT, et pour un titre son repli et son état", () => {
    const [u, f, c] = lignesVisibles(GROUPES, avecReplis());
    expect(u).toMatchObject({ sorte: "univers", niveau: 1, parent: null, repli: "Entrées", deplie: true });
    expect(f).toMatchObject({ sorte: "famille", niveau: 2, parent: "u:Entrées", repli: "Entrées/Génération", deplie: true });
    expect(c).toMatchObject({ sorte: "composant", niveau: 3, parent: "f:Entrées/Génération", ficheId: "osc" });
  });
});

describe("le geste d'une touche", () => {
  const tout = lignesVisibles(GROUPES, avecReplis());
  const replie = lignesVisibles(GROUPES, avecReplis("Entrées", "Sorties"));

  it("↓ ET ↑ VONT D'UNE LIGNE VISIBLE À L'AUTRE ; ↑ sur la première rend la main au champ", () => {
    expect(gesteDeTouche(tout, "c:bruit", "ArrowDown")).toEqual({ aller: "f:Entrées/Fichiers" });
    expect(gesteDeTouche(tout, "f:Entrées/Fichiers", "ArrowUp")).toEqual({ aller: "c:bruit" });
    expect(gesteDeTouche(tout, "u:Entrées", "ArrowUp")).toEqual({ versLeChamp: true });
    expect(gesteDeTouche(tout, "c:ecoute", "ArrowDown")).toBeNull();
  });

  it("→ OUVRE UN TITRE FERMÉ, PUIS DESCEND À SON PREMIER ENFANT ; sur un composant, rien", () => {
    expect(gesteDeTouche(replie, "u:Entrées", "ArrowRight")).toEqual({ basculer: "Entrées" });
    expect(gesteDeTouche(tout, "u:Entrées", "ArrowRight")).toEqual({ aller: "f:Entrées/Génération" });
    expect(gesteDeTouche(tout, "f:Entrées/Génération", "ArrowRight")).toEqual({ aller: "c:osc" });
    expect(gesteDeTouche(tout, "c:osc", "ArrowRight")).toBeNull();
  });

  it("← FERME UN TITRE OUVERT, SINON REMONTE AU PARENT ; sur un univers fermé, rien", () => {
    expect(gesteDeTouche(tout, "f:Entrées/Génération", "ArrowLeft")).toEqual({ basculer: "Entrées/Génération" });
    expect(gesteDeTouche(tout, "c:osc", "ArrowLeft")).toEqual({ aller: "f:Entrées/Génération" });
    expect(gesteDeTouche(replie, "u:Entrées", "ArrowLeft")).toBeNull();
  });

  it("DÉBUT ET FIN VONT AUX BOUTS", () => {
    expect(gesteDeTouche(tout, "c:bruit", "Home")).toEqual({ aller: "u:Entrées" });
    expect(gesteDeTouche(tout, "c:bruit", "End")).toEqual({ aller: "c:ecoute" });
  });

  it("ENTRÉE POSE UN COMPOSANT ET BASCULE UN TITRE", () => {
    expect(gesteDeTouche(tout, "c:bruit", "Enter")).toEqual({ poser: "bruit" });
    expect(gesteDeTouche(tout, "u:Sorties", "Enter")).toEqual({ basculer: "Sorties" });
  });

  it("ESPACE N'EST PAS POUR L'ARBRE : elle lance et arrête le graphe partout hors d'un champ", () => {
    expect(gesteDeTouche(tout, "c:bruit", " ")).toBeNull();
    expect(gesteDeTouche(tout, "u:Entrées", " ")).toBeNull();
  });

  it("UNE LIGNE QUI N'EST PLUS VISIBLE NE DONNE RIEN", () => {
    expect(gesteDeTouche(replie, "c:osc", "ArrowDown")).toBeNull();
  });
});

describe("l'entrée depuis le champ de recherche", () => {
  it("VA AU PREMIER COMPOSANT VISIBLE, sinon à la première ligne, et rien sur une liste vide", () => {
    expect(entreeDepuisLeChamp(lignesVisibles(GROUPES, avecReplis()))).toBe("c:osc");
    expect(entreeDepuisLeChamp(lignesVisibles(GROUPES, avecReplis("Entrées", "Sorties")))).toBe("u:Entrées");
    expect(entreeDepuisLeChamp([])).toBeNull();
  });
});
