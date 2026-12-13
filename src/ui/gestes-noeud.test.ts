// ui/gestes-noeud.test.ts — Les gestes du contexte appellent la version courante, et ne bougent pas.
//
// CE QUE LE CONTEXTE PROMET, et c'est ce qui se tient ici. Un geste appelé appelle ce qu'`App.tsx`
// fournit À CE MOMENT, et non ce qu'il fournissait quand le nœud a été posé : c'est le défaut des
// fermetures recopiées dans `data`. Et un geste garde la même identité d'un rendu à l'autre : la
// valeur du contexte ne changeant jamais, aucun nœud n'est redessiné, aucun effet ne repart.
import { describe, expect, it } from "vitest";
import { gestesDelegues, gestesTenus, type GestesNoeud } from "./gestes-noeud";

describe("les gestes du contexte", () => {
  it("APPELLENT LA VERSION COURANTE, et non celle du moment où on les a lus", () => {
    const journal: string[] = [];
    let version = 1;
    const courants = () => {
      const v = version;
      return { onReinitialiser: (id: string) => { journal.push(`v${v}:${id}`); } } as Partial<GestesNoeud>;
    };
    const gestes = gestesDelegues(courants);
    const lu = gestes.onReinitialiser;
    lu("a");
    version = 2;
    lu("b");
    expect(journal).toEqual(["v1:a", "v2:b"]);
  });

  it("GARDENT LEUR IDENTITÉ, de sorte qu'un effet qui en dépend ne repart pas", () => {
    const gestes = gestesDelegues(() => ({}));
    expect(gestes.onChangerParametre).toBe(gestes.onChangerParametre);
    expect(gestes.onChangerParametre).not.toBe(gestes.onChargerAudio);
  });

  it("HORS D'UN ATELIER, UN GESTE NE FAIT RIEN, comme un nœud qui n'en portait pas", () => {
    const gestes = gestesDelegues(() => null);
    expect(() => gestes.onSupprimerNoeud("a")).not.toThrow();
    expect(gestes.onSupprimerNoeud("a")).toBeUndefined();
  });

  it("PASSENT LEURS ARGUMENTS TELS QUELS", () => {
    const recus: unknown[][] = [];
    const gestes = gestesDelegues(() => ({ onChangerParametre: (...a: unknown[]) => { recus.push(a); } }) as Partial<GestesNoeud>);
    gestes.onChangerParametre("n", "Gain", 3);
    expect(recus).toEqual([["n", "Gain", 3]]);
  });
});

// CE QUE `useGestes` REND (décision D5-B du 2026-12-13) : les mêmes gestes, dont ce qui lève va à la
// relance du composant qui les lit. Le chemin entier, du bouton à la frontière, est éprouvé par
// `ui/gestes-des-noeuds-tenus.test.ts`.
describe("les gestes tenus", () => {
  const ecrivain = { ecrire: () => {} };
  const source = gestesDelegues(() => ({
    onOuvrirPrise: () => ecrivain,
    onReinitialiser: (id: string) => { if (id === "piege") throw new Error("le geste a levé"); },
  }) as unknown as Partial<GestesNoeud>);

  it("RENDENT CE QUE LE GESTE REND : l'écriture au fil d'une prise rend son écrivain", () => {
    const gestes = gestesTenus(source, () => { throw new Error("rien ne devait lever"); });
    expect(gestes.onOuvrirPrise("n", "micro", null)).toBe(ecrivain);
  });

  it("UN GESTE QUI LÈVE EST RENDU À LA RELANCE, ne remonte pas, et ne rend rien", () => {
    const relances: unknown[] = [];
    const gestes = gestesTenus(source, (e) => relances.push(e));
    expect(gestes.onReinitialiser("piege")).toBeUndefined();
    expect(relances.map((e) => (e as Error).message)).toEqual(["le geste a levé"]);
    gestes.onReinitialiser("sain");
    expect(relances, "un geste qui ne lève pas ne relance rien").toHaveLength(1);
  });

  it("GARDENT LEUR IDENTITÉ, comme ceux qu'ils tiennent", () => {
    const gestes = gestesTenus(source, () => {});
    expect(gestes.onReinitialiser).toBe(gestes.onReinitialiser);
    expect(gestes.onReinitialiser).not.toBe(gestes.onSupprimerNoeud);
  });
});
