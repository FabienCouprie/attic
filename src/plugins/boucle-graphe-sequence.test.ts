// plugins/boucle-graphe-sequence.test.ts — Les composants de boucle de séquences, exécutés un par un.
//
// `boucles-imbriquees.test.ts` les éprouve dépliés dans un graphe, et `boucle-sequence-assemblage.test.ts`
// tient le calcul. Ici : ce que chacun lit de ses réglages, ce qu'il rend d'une entrée vide, et ce qu'il dit.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Sequence } from "../audio/sequence";
import { arbreDe } from "../audio/voix";
import { ctxDEssai } from "../core/contexte-essai";
import { toutesLesFiches } from "./catalogue-pret";

const lancer = async (id: string, recues: unknown[], reglages: Record<string, string | number> = {}) => {
  const fiche = toutesLesFiches.find((f) => f.id === id)!;
  const r = await fiche.executer!(ctxDEssai(recues, reglages, { id: "x", ficheId: id, sortieBranchee: () => false }) as never);
  return { sequence: r.valeurs[0] as Sequence | null, message: r.message ?? "", erreur: r.erreur ?? false };
};
const DEBUT = "boucle-graphe-sequence-debut", A = "boucle-graphe-sequence-fin-a", B = "boucle-graphe-sequence-fin-b", C = "boucle-graphe-sequence-fin-c";
/** À 120 : deux noires et un soupir, une seconde et demie. */
const phrase = (hauteur = 60, tempo = 120): Sequence => ({
  notes: [0, 0.5].map((debut) => ({ note: hauteur, velocite: 90, debut, fin: debut + 0.5 })), tempo, duree: 1.5, arbre: "(3/4 (1 1 -1))",
});
const muette: Sequence = { notes: [], duree: 2 };

afterEach(() => vi.unstubAllGlobals());

describe("ce que chaque composant dit de ce qu'il rend", () => {
  it("LES TROIS FINS : les tours, les notes, les voix et les autres tempos", async () => {
    const tours = [phrase(60), phrase(62, 90), phrase(64)];
    expect((await lancer(A, tours)).message).toBe("3 tours · 6 notes · 4.50 s · 1 tour à un autre tempo");
    expect((await lancer(B, tours)).message).toBe("Dernier tour sur 3 · 1.50 s");
    expect((await lancer(C, tours)).message).toBe("3 tours empilés · 6 notes · 3 voix · 1.50 s · 1 tour à un autre tempo");
  });

  it("ET EN ANGLAIS, noms de voix compris", async () => {
    vi.stubGlobal("localStorage", { getItem: (cle: string) => (cle === "attic-lang" ? "en" : null), setItem: () => {} });
    const r = await lancer(C, [phrase(60), phrase(62)]);
    expect(r.message).toBe("2 stacked passes · 4 notes · 2 voices · 1.50 s");
    expect(r.sequence?.voix?.map((v) => v.nom)).toEqual(["Pass 1", "Pass 2"]);
    expect((await lancer("boucle-sequence", [phrase()], { Répétitions: 2 })).message).toBe("2 repeats · 4 notes · 3.00 s");
  });

  it("LE DÉBUT LANCÉ SANS FIN laisse passer la séquence et le dit", async () => {
    const recue = phrase();
    const r = await lancer(DEBUT, [recue]);
    expect(r.sequence).toBe(recue);
    expect(r.message).toContain("Boucle non dépliée");
  });
});

describe("les réglages", () => {
  it("« SILENCE » écarte les tours, et « UNE VOIX PAR TOUR » les sépare", async () => {
    const tours = [phrase(60), phrase(62)];
    const ecartes = (await lancer(A, tours, { Silence: 0.5 })).sequence!;
    expect(ecartes.notes.map((n) => n.debut)).toEqual([0, 0.5, 2, 2.5]);
    expect(ecartes.voix).toBeUndefined();
    const separes = (await lancer(A, tours, { "Une voix par tour": "oui" })).sequence!;
    expect(separes.notes.map((n) => n.voix)).toEqual([0, 0, 1, 1]);
    expect(separes.voix?.map((v) => v.nom)).toEqual(["Tour 1", "Tour 2"]);
  });

  it("« BOUCLE DE SÉQUENCE » répète à l'identique, et l'écriture suit", async () => {
    const r = (await lancer("boucle-sequence", [phrase()], { Répétitions: 3 })).sequence!;
    expect(r.notes.map((n) => n.debut)).toEqual([0, 0.5, 1.5, 2, 3, 3.5]);
    expect(r.duree).toBe(4.5);
    expect(arbreDe(r)?.mesures).toHaveLength(3);
    const espacee = (await lancer("boucle-sequence", [phrase()], { Répétitions: 2, Silence: 1 })).sequence!;
    expect(espacee.notes.map((n) => n.debut)).toEqual([0, 0.5, 2.5, 3]);
    expect(espacee.arbre).toBeUndefined();
  });
});

describe("une entrée qui ne donne rien", () => {
  it.each([A, B, C, "boucle-sequence"])("%s : SANS SÉQUENCE, rien ne sort et le message le dit", async (id) => {
    expect(await lancer(id, [null, "du texte"])).toEqual({ sequence: null, message: "Aucune séquence en entrée.", erreur: false });
  });

  it.each([A, C])("%s : DES TOURS TOUS MUETS sont une erreur, et un seul tour muet garde sa place", async (id) => {
    expect(await lancer(id, [muette, muette])).toMatchObject({ sequence: null, erreur: true });
    const r = await lancer(id, [muette, phrase()]);
    expect(r.sequence!.notes[0].debut).toBe(id === A ? 2 : 0);
  });
});
