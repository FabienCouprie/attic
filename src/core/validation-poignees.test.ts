// core/validation-poignees.test.ts — Un câble sans poignée, lu par la validation comme le moteur le lit.
//
// LE TROU, RELEVÉ LE 2026-11-25 ET CORRIGÉ LE 2026-12-20. `validerGraphe` lisait un câble sans
// `targetHandle`, ou à poignée illisible, comme l'entrée 0, et `resoudreEntree` ne le donne à aucune
// entrée. Une entrée obligatoire ainsi branchée passait la validation et recevait `null`. Les cas
// d'accord tiennent les deux lecteurs ensemble, poignée par poignée : la validation compte une entrée
// branchée si et seulement si le moteur lui donne le câble. Les autres tiennent ce que `valider` dit
// d'un graphe écrit.
import { describe, expect, it } from "vitest";
import { validerAssemblage, validerGraphe } from "./validation";
import { resoudreEntree, valeursEntrantes } from "./graphe";
import { ID_ENTREE_FRONTIERE, ID_SORTIE_FRONTIERE, type AreteG, type NoeudG } from "./meta";
import type { PortDef } from "./types";

const DEFS: Record<string, { entrees: PortDef[]; sorties: PortDef[] }> = {
  gen: { entrees: [], sorties: [{ nom: "Valeur", type: "n" }] },
  prend: { entrees: [{ nom: "X", type: "n" }], sorties: [{ nom: "X", type: "n" }] },
  tous: { entrees: [{ nom: "Tous", type: "n", dynamique: true }], sorties: [{ nom: "Liste", type: "n" }] },
  [ID_ENTREE_FRONTIERE]: { entrees: [], sorties: [{ nom: "Entrée", type: "frontiere" }] },
  [ID_SORTIE_FRONTIERE]: { entrees: [{ nom: "Sortie", type: "frontiere" }], sorties: [] },
};
const memeType = (a: string, b: string) => a === b;
const noeud = (id: string, ficheId: string): NoeudG => ({ id, data: { ficheId } });
const lire = (n: NoeudG[], a: AreteG[]) => validerGraphe(n, a, (id) => DEFS[id], memeType);
const ecrire = (n: NoeudG[], a: AreteG[]) => validerAssemblage(n, a, (id) => DEFS[id], memeType);
const cable = (targetHandle: string | null | undefined, sourceHandle: string | null | undefined = "out:0",
  source = "g", target = "c"): AreteG => ({ id: "e1", source, target, sourceHandle, targetHandle });

/** Les poignées d'entrée éprouvées : absentes sous deux formes, vide, illisibles, négative, puis juste. */
const POIGNEES: (string | null | undefined)[] = [undefined, null, "", "in:x", "x", "in:-1", "in:0"];
const RESULTATS = new Map<string, unknown[]>([["g", [4]]]);

describe("la validation lit une poignée d'entrée comme le moteur la lit", () => {
  it.each(POIGNEES.map((p) => [String(p), p] as const))(
    "UNE ENTRÉE ORDINAIRE, poignée %s : branchée pour la validation si et seulement si le moteur la nourrit",
    (_, poignee) => {
      const aretes = [cable(poignee)];
      const donne = resoudreEntree("c", 0, aretes, RESULTATS) !== null;
      const dite = lire([noeud("g", "gen"), noeud("c", "prend")], aretes).noeudsAffectes.get("c") ?? [];
      expect(dite.some((m) => /« X » non connectée/.test(m)), `le moteur ${donne ? "donne" : "ne donne pas"} le câble`)
        .toBe(!donne);
    },
  );

  it.each(POIGNEES.map((p) => [String(p), p] as const))(
    "UN PORT DYNAMIQUE, poignée %s : le moteur le nourrit par entrees(), et la validation le compte",
    (_, poignee) => {
      const aretes = [cable(poignee, "out:0", "g", "l")];
      expect(valeursEntrantes("l", aretes, RESULTATS)).toEqual([4]);
      expect(lire([noeud("g", "gen"), noeud("l", "tous")], aretes).noeudsAffectes.get("l")).toBeUndefined();
    },
  );

  it("et un câble qu'aucune entrée ne reçoit n'est plus typé contre l'entrée 0", () => {
    // Un texte sans poignée vers une entrée de nombres : le moteur ne le donne à personne, et
    // « connexion illégale » parlait d'un câble qui n'arrive nulle part.
    const defs: typeof DEFS = { ...DEFS, texte: { entrees: [], sorties: [{ nom: "T", type: "t" }] } };
    const r = validerGraphe([noeud("g", "texte"), noeud("c", "prend")], [cable(undefined)], (id) => defs[id], memeType);
    expect(r.noeudsAffectes.get("c")).toEqual(["entrée obligatoire « X » non connectée"]);
  });
});

describe("valider nomme le câble sans poignée, et dit ce que le moteur en fera", () => {
  it("SANS POIGNÉE D'ENTRÉE : aucune entrée ne le reçoit", () => {
    const aretes = [cable(undefined)];
    const r = ecrire([noeud("g", "gen"), noeud("c", "prend")], aretes);
    const dits = r.noeudsAffectes.get("c") ?? [];
    expect(dits.find((m) => m.startsWith("câble")))
      .toBe("câble « e1 » sans poignée d'entrée (g → c) : le moteur ne le donne à aucune entrée de c, "
        + "et le canevas le retire à l'ouverture ; écrire « in:N », le rang de l'entrée compté de 0");
    expect(dits).toContain("entrée obligatoire « X » non connectée");
    expect(r.aretesInvalides).toEqual(aretes);
  });

  it("VERS UN PORT DYNAMIQUE : le moteur le lui donne, et le message le dit", () => {
    const r = ecrire([noeud("g", "gen"), noeud("l", "tous")], [cable(null, "out:0", "g", "l")]);
    expect(r.noeudsAffectes.get("l")).toEqual([
      "câble « e1 » sans poignée d'entrée (g → l) : le moteur ne le donne qu'au port dynamique « Tous », "
        + "qui lit tous ses câbles, et le canevas le retire à l'ouverture ; écrire « in:0 »",
    ]);
  });

  it("SANS POIGNÉE DE SORTIE : le moteur lit la sortie 0, mais le canevas retire le câble", () => {
    const r = ecrire([noeud("g", "gen"), noeud("c", "prend")], [cable("in:0", null)]);
    expect(r.noeudsAffectes.get("g")).toEqual([
      "câble « e1 » sans poignée de sortie (g → c) : le moteur y lit la sortie 0 de g, et le canevas le "
        + "retire à l'ouverture ; écrire « out:N », le rang de la sortie compté de 0",
    ]);
    expect(r.noeudsAffectes.has("c"), "l'entrée, elle, est nourrie").toBe(false);
  });

  it("UNE POIGNÉE VIDE SE DIT ILLISIBLE, des deux côtés : le moteur n'y lit rien, pas la sortie 0", () => {
    // `resoudreEntree` lit `sourceHandle ?? "out:0"` : la chaîne vide reste vide et ne se lit pas.
    // Le message de la poignée absente, « le moteur y lit la sortie 0 », serait faux pour elle.
    expect(resoudreEntree("c", 0, [cable("in:0", "")], RESULTATS)).toBeNull();
    const sortie = ecrire([noeud("g", "gen"), noeud("c", "prend")], [cable("in:0", "")]);
    expect(sortie.noeudsAffectes.get("g")).toEqual(["poignée «  » illisible (g → c)"]);
    const entree = ecrire([noeud("g", "gen"), noeud("c", "prend")], [cable("")]);
    expect(entree.noeudsAffectes.get("c")).toEqual(["entrée obligatoire « X » non connectée", "poignée «  » illisible (g → c)"]);
  });

  it("vers un nœud sans entrée, ou depuis un nœud sans sortie, il le dit ainsi", () => {
    const r = ecrire([noeud("a", "prend"), noeud("b", "gen")], [{ id: "", source: "b", target: "a" }, { id: "e2", source: "a", target: "b" }]);
    expect(r.noeudsAffectes.get("b")).toContain("câble « e2 » sans poignée d'entrée (a → b) : b ne déclare aucune entrée");
    expect(r.noeudsAffectes.get("b")?.some((m) => m.startsWith("câble sans poignée de sortie (b → a) :")),
      "un câble sans identifiant se nomme par ses bouts").toBe(true);
  });

  it("UNE FRONTIÈRE DE MÉTA GARDE SON EXEMPTION ET SA LECTURE, poignée ou non", () => {
    // `redériverMeta` lit le câble d'une frontière sans poignée comme l'entrée 0 du nœud intérieur :
    // ni `valider` ni la lecture ne le refusent, et l'entrée qu'il nourrit reste branchée.
    const noeuds = [noeud("fe", ID_ENTREE_FRONTIERE), noeud("c", "prend"), noeud("fs", ID_SORTIE_FRONTIERE)];
    const aretes: AreteG[] = [{ id: "e1", source: "fe", target: "c" }, { id: "e2", source: "c", target: "fs" }];
    for (const r of [ecrire(noeuds, aretes), lire(noeuds, aretes)]) {
      expect([...r.noeudsAffectes]).toEqual([]);
      expect(r.aretesInvalides).toEqual([]);
    }
  });

  it("et un câble à ses deux poignées ne se signale pas", () => {
    expect(ecrire([noeud("g", "gen"), noeud("c", "prend")], [cable("in:0")]).noeudsAffectes.size).toBe(0);
  });
});
