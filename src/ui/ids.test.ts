// ui/ids.test.ts — Le numéro affiché d'un nœud, débarrassé du préfixe interne français.
import { describe, expect, it } from "vitest";
import { idUnique, numeroNoeud } from "./ids";

describe("le numéro affiché d'un nœud", () => {
  it("retire le préfixe interne noeud-", () => {
    expect(numeroNoeud("noeud-3")).toBe("3");
    expect(numeroNoeud("noeud-12")).toBe("12");
  });

  it("laisse intact un identifiant venu d'un graphe importé", () => {
    expect(numeroNoeud("note")).toBe("note");
    expect(numeroNoeud("source")).toBe("source");
  });

  it("idUnique continue de produire le schéma noeud-N", () => {
    expect(idUnique([{ id: "noeud-3" }, { id: "note" }])).toBe("noeud-4");
  });
});
