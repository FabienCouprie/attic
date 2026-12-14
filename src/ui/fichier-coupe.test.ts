// ui/fichier-coupe.test.ts — Reconnaître un fichier de projet coupé, et le relire une seule fois (D66-A et
// D67-A, décidées par Fabien le 2026-12-14). Le crochet qui s'en sert est éprouvé dans
// `hooks/usePersistance-fichier-coupe.test.ts`.
import { describe, expect, it } from "vitest";
import { coupeAvantSaFin, repriseDuFichier, texteIllisible } from "./fichier-coupe";

// UN SEUL GUILLEMET ÉCHAPPÉ : avec deux, une lecture qui ne les suit pas se trompe deux fois, et retombe juste.
// Et chaque sorte de valeur, pour que le texte se coupe au milieu de chacune.
const PROJET = JSON.stringify({
  formatVersion: 1,
  nodes: [{ id: "a", data: { texte: "un \"mot et } un ] \\ fin\u0001", gain: -1.5e-7, zero: 0, actif: true, inactif: false, rien: null } }],
  edges: [],
}, null, 2);

describe("un texte qui s'arrête avant sa fin", () => {
  it("COUPÉ PARTOUT AVANT SA FIN, il est coupé, à la ligne et au caractère où il s'arrête", () => {
    for (let n = 0; n < PROJET.length; n++) {
      const coupe = PROJET.slice(0, n);
      expect(coupeAvantSaFin(coupe), `coupé à ${n}`).toEqual({ ligne: coupe.split("\n").length, caracteres: n });
    }
  });

  it("ENTIER, il ne l'est pas, ni avec des crochets et des guillemets échappés dans ses chaînes", () => {
    expect(coupeAvantSaFin(PROJET)).toBeNull();
  });

  it("ABÎMÉ AVANT SA FIN, il n'est pas coupé : il se trompe en route, même sans se refermer", () => {
    expect(coupeAvantSaFin("{ \"a\": 1 } et la suite")).toBeNull();
    expect(coupeAvantSaFin("{ \"a\": 1 }}")).toBeNull();
    expect(coupeAvantSaFin("{ \"a\": tru }")).toBeNull();
    expect(coupeAvantSaFin("{pas du json")).toBeNull();
    expect(coupeAvantSaFin("{ \"a\": [1, 2,, ")).toBeNull();
    expect(coupeAvantSaFin("{ \"a\": 01")).toBeNull();
    expect(coupeAvantSaFin("{ \"a\": \"\\x")).toBeNull();
  });

  it("VIDE, ou de blancs seulement, il est coupé avant d'avoir rien écrit", () => {
    expect(coupeAvantSaFin("")).toEqual({ ligne: 1, caracteres: 0 });
    expect(coupeAvantSaFin("\n  ")).toEqual({ ligne: 2, caracteres: 3 });
  });
});

describe("le texte illisible du disque", () => {
  const pont = (disque: unknown) => ({ lireTexte: async () => disque });

  it("REND LE TEXTE QUE JSON.parse REFUSE, et rien pour un texte qui se lit", async () => {
    expect(await texteIllisible(pont(PROJET.slice(0, 40)), "p.json")).toBe(PROJET.slice(0, 40));
    expect(await texteIllisible(pont(PROJET), "p.json")).toBeNull();
  });

  it("NE REND RIEN QUAND ON NE PEUT PAS LE SAVOIR : sans pont, sans fichier, lecture en échec", async () => {
    expect(await texteIllisible(undefined, "p.json")).toBeNull();
    expect(await texteIllisible(pont(null), "p.json")).toBeNull();
    expect(await texteIllisible({ lireTexte: async () => { throw new Error("EBUSY"); } }, "p.json")).toBeNull();
  });
});

describe("le fichier que la séance reprend", () => {
  const coupe = { lireTexte: async () => "{ \"nodes\": [" };

  it("SE RELIT UNE FOIS, et lui seul", async () => {
    const r = repriseDuFichier("p.json");
    expect(await r.relire(coupe, "autre.json")).toBeNull();
    expect(await r.relire(coupe, "p.json")).toBe("{ \"nodes\": [");
    expect(await r.relire(coupe, "p.json"), "une seconde relecture").toBeNull();
  });

  it("COUPÉ, IL ATTEND SA RÉÉCRITURE, et l'avis ne se dit qu'à la première", async () => {
    const r = repriseDuFichier("p.json");
    await r.relire(coupe, "p.json");
    expect(r.aReecrire("p.json")).toBe(true);
    expect(r.aReecrire("autre.json")).toBe(false);
    expect(r.reecrit("autre.json")).toBe(false);
    expect(r.reecrit("p.json")).toBe(true);
    expect(r.reecrit("p.json")).toBe(false);
    expect(r.aReecrire("p.json")).toBe(false);
  });

  it("SANS FICHIER REPRIS, rien ne se relit", async () => {
    const r = repriseDuFichier(null);
    expect(await r.relire(coupe, "p.json")).toBeNull();
    expect(r.aReecrire(null)).toBe(false);
  });
});
