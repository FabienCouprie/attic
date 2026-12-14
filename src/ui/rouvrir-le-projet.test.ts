// ui/rouvrir-le-projet.test.ts — Rouvrir son propre fichier par-dessus des changements qu'il n'a pas demande d'abord (D53-A).
import { describe, expect, it, vi } from "vitest";
import { memeFichier, rouvrirPerdrait } from "./rouvrir-le-projet";

describe("memeFichier", () => {
  it("SOUS WINDOWS, SANS CASSE NI SENS DES BARRES, comme le principal (D20-B)", () => {
    expect(memeFichier("Q:\\Projet\\projet.json", "q:/projet/PROJET.json", "win32")).toBe(true);
    expect(memeFichier("Q:\\projet\\a.json", "Q:\\projet\\b.json", "win32")).toBe(false);
  });

  it("AILLEURS, À LA LETTRE ; et un chemin absent n'est le même que rien", () => {
    expect(memeFichier("/p/projet.json", "/p/Projet.json", "linux")).toBe(false);
    expect(memeFichier("/p/projet.json", "/p/projet.json", "linux")).toBe(true);
    expect(memeFichier("/p/projet.json", null)).toBe(false);
    expect(memeFichier("", "")).toBe(false);
  });
});

describe("rouvrirPerdrait", () => {
  const courant = "Q:\\projet\\projet.json";

  it("UN AUTRE FICHIER N'EST PAS CONCERNÉ, et le graphe n'est même pas relu", () => {
    const contenuActuel = vi.fn(() => "x");
    expect(rouvrirPerdrait("Q:\\autre.json", { courant, dejaEcrit: "y", contenuActuel, plateforme: "win32" })).toBe(false);
    expect(contenuActuel).not.toHaveBeenCalled();
  });

  it("SANS FICHIER COURANT, rien n'est perdu à rouvrir", () => {
    expect(rouvrirPerdrait(courant, { courant: null, dejaEcrit: null, contenuActuel: () => "x" })).toBe(false);
  });

  it("LE FICHIER PORTE DÉJÀ LE GRAPHE : on rouvre sans demander", () => {
    expect(rouvrirPerdrait(courant, { courant, dejaEcrit: "pareil", contenuActuel: () => "pareil", plateforme: "win32" })).toBe(false);
  });

  it("LE GRAPHE A CHANGÉ DEPUIS : rouvrir le perdrait", () => {
    expect(rouvrirPerdrait(courant, { courant, dejaEcrit: "avant", contenuActuel: () => "apres", plateforme: "win32" })).toBe(true);
  });

  it("RIEN NE DIT QUE LE FICHIER PORTE LE GRAPHE (la séance reprise que l'en-cours ne marque pas à jour) : rouvrir le perdrait", () => {
    expect(rouvrirPerdrait(courant, { courant, dejaEcrit: null, contenuActuel: () => "x", plateforme: "win32" })).toBe(true);
    expect(rouvrirPerdrait(courant, { courant, dejaEcrit: undefined, contenuActuel: () => "x", plateforme: "win32" })).toBe(true);
  });

  it("LE MÊME FICHIER À LA CASSE PRÈS, sous Windows, est le fichier courant", () => {
    expect(rouvrirPerdrait("q:/PROJET/projet.json", { courant, dejaEcrit: "a", contenuActuel: () => "b", plateforme: "win32" })).toBe(true);
  });
});
