// L'empreinte d'un corpus : elle voit tout ce qui change, et ne se recalcule pas pour rien.
import { describe, expect, it } from "vitest";
import { empreinteValeur } from "../core";
import "./adaptateur";
import { corpusDExercice } from "./apprentissage/corpus-exercice";
import { TAILLES } from "./apprentissage/configuration";
import { empreinteEntiere } from "./empreinte-de-corpus";

const neuf = () => corpusDExercice(20, 1, "fr");

describe("l'empreinte d'un corpus", () => {
  it("est la même pour le même contenu, quel que soit l'objet", () => {
    expect(empreinteEntiere(neuf())).toBe(empreinteEntiere(neuf()));
    expect(empreinteEntiere({ a: 1, b: "x" })).toBe(empreinteEntiere({ b: "x", a: 1 }));
  });

  it("change dès qu'un seul champ change", () => {
    const vues = new Set([empreinteEntiere(neuf())]), changer = (f: (c: ReturnType<typeof neuf>) => void) => { const c = neuf(); f(c); vues.add(empreinteEntiere(c)); };
    changer((c) => { c.pieces[3].sequence.notes[5].velocite++; });
    changer((c) => { c.pieces[3].sequence.notes[5].fin += 1e-9; });
    changer((c) => { c.pieces[3].etiquettes!.genre = "polka"; });
    changer((c) => { c.pieces[3].phrases!.reverse(); });
    changer((c) => { c.pieces.pop(); });
    changer((c) => { [c.pieces[0], c.pieces[1]] = [c.pieces[1], c.pieces[0]]; });
    changer((c) => { c.nom = "autre"; });
    expect(vues.size).toBe(8);
  });

  it("est celle que le moteur emploie, pour un corpus comme pour un modèle", () => {
    expect(empreinteValeur([neuf()]).length).toBeLessThan(40);
    const modele = (graine: number) => ({ nom: "", taille: "petite" as const, forme: { ...TAILLES.petite, contexte: 256 }, graine, appris: null });
    expect(empreinteValeur(modele(1)).length).toBeLessThan(40);
    expect(empreinteValeur(modele(1))).not.toBe(empreinteValeur(modele(2)));
  });

  it("distingue deux jeux de poids de même longueur", () => {
    expect(empreinteEntiere({ p: new Float32Array([1, 2]) })).not.toBe(empreinteEntiere({ p: new Float32Array([1, 2.0000002]) }));
  });
});
