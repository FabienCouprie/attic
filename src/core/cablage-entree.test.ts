// core/cablage-entree.test.ts — Un recâblage périme le cache, poignées comprises.
//
// DÉFAUT 2 D'UNE REVUE DU DÉPÔT, 2026-12-06. La clé de câblage d'un nœud ne disait que ses SOURCES.
// Quatre gestes la laissaient intacte, et le nœud rendait le résultat de l'ancien câblage dès que les
// valeurs avaient la même forme : prendre la sortie 1 à la place de la sortie 0 du même nœud,
// intervertir deux câbles, déplacer un câble d'une entrée à l'autre, et changer l'ordre des câbles
// d'un port dynamique. Mesuré dans la boucle du moteur avant le correctif : personne ne tournait à la
// seconde passe, et le rendu était celui de la première.
//
// CE QUE CES CAS TIENNENT. Que chacun des quatre gestes fasse tourner le nœud, et lui fasse rendre ce
// qu'un calcul parti de zéro rend. Qu'un changement qui ne change rien de ce que le nœud reçoit ne le
// fasse PAS tourner. Et qu'une clé écrite avant les poignées, celle d'un paquet `.attic` déjà
// enregistré, se reprenne une fois puis devienne une clé neuve.
//
// LE TÉMOIN DE CHAQUE CAS EST UN CALCUL PARTI DE ZÉRO sur le câblage d'arrivée, et non l'état de
// départ : « le rendu a changé » ne prouverait pas qu'il est juste.
import { describe, expect, it, vi } from "vitest";

// La respiration d'avant chaque nœud n'est ici qu'une minuterie. Voir `core/cache-execution.test.ts`.
vi.mock("./respirer", async (original) => ({ ...(await original<typeof import("./respirer")>()), respirer: () => Promise.resolve() }));
import { cablageDEntreeTenu, peutReutiliserLeCache, type EntreeDeCache } from "./cache-execution";
import { creerTablesDePasse, executerLesNoeuds, type QuestionsDuRetour } from "./execution";
import { empreinteEntrees, empreinteSourcesEntrantes, estCleDAvantLesPoignees } from "./graphe";
import type { AreteG, NoeudG } from "./meta";
import type { ContexteExecution, FonctionPlugin, PluginDef } from "./types";

type Ctx = ContexteExecution<unknown, null>;
const fiche = (sorties: number, executer: FonctionPlugin<unknown, null>) =>
  ({ sorties: Array.from({ length: sorties }, (_, i) => ({ nom: `S${i}`, type: "x" })), executer }) as unknown as PluginDef<unknown, unknown>;
/** Deux tampons de même forme et de contenu différent : leur empreinte est la même, c'est tout le défaut. */
const tampon = (v: number) => Float32Array.from([v, v]);
const premier = (v: unknown) => (v as Float32Array | null)?.[0] ?? "rien";

const FICHES: Record<string, PluginDef<unknown, unknown>> = {
  un: fiche(1, async () => ({ valeurs: [tampon(1)] })),
  autre: fiche(1, async () => ({ valeurs: [tampon(2)] })),
  deux: fiche(2, async () => ({ valeurs: [tampon(1), tampon(2)] })),
  // Rend ce qu'il lit sur ses entrées 0 et 1 : « 1-2 » n'est pas « 2-1 ».
  lit: fiche(1, async (ctx: Ctx) => ({ valeurs: [`${premier(ctx.entree(0))}-${premier(ctx.entree(1))}`] })),
  // Port dynamique : rend ses câbles dans l'ordre où le moteur les donne.
  suite: fiche(1, async (ctx: Ctx) => ({ valeurs: [ctx.entrees().map(premier).join("-")] })),
};
const NEUTRES: QuestionsDuRetour = {
  porterALaFrequenceDeTravail: async (v) => [...v], heriterDesEntrees: () => {}, ecartNiveau: () => undefined, frequencesMelees: () => [],
};

const a = (source: string, sortie: number, target: string, entree: number): AreteG =>
  ({ id: `${source}.${sortie}-${target}.${entree}`, source, target, sourceHandle: `out:${sortie}`, targetHandle: `in:${entree}` });

/** Un graphe, son cache, et la vraie boucle du moteur : chaque passe dit qui a tourné et ce que rend le dernier nœud. */
function atelier(noeuds: [id: string, ficheId: string][]) {
  const nds: NoeudG[] = noeuds.map(([id, ficheId]) => ({ id, data: { ficheId, parametres: {} } }));
  const cache = new Map<string, EntreeDeCache>();
  const passe = async (aretesG: AreteG[], o: { perimee?: boolean } = {}) => {
    const tourne: string[] = [];
    const tables = creerTablesDePasse();
    await executerLesNoeuds<null>(
      {
        ordreFiltre: nds.map((n) => n.id), nds, aretesG, noeudsEnErreur: new Set(), plat: { expansions: new Map(), noeuds: nds },
        tousNoeudsG: nds, aretesReelles: aretesG, estMetaEnScope: () => false,
      },
      tables,
      {
        runtime: null, repertoireTravail: "", signal: new AbortController().signal,
        trouverDef: (f) => FICHES[f], trouverPlugin: (f) => FICHES[f]?.executer as FonctionPlugin<unknown, null> | undefined,
        typeFlux: () => undefined, canoniser: (_p, v) => v, graineDuNoeud: (_id, _nom, brut) => brut,
        lireCache: (id) => cache.get(id), ecrireCache: (id, e) => cache.set(id, e),
        sauts: { copieSautee: () => false, finReprise: () => false, empreintePour: () => undefined },
        questions: () => NEUTRES, t: (cle) => cle,
        emettre: (e) => { if (e.genre === "noeudFini") tourne.push(e.id); },
        noeudVisible: () => undefined,
        ...(o.perimee ? { jeton: { generation: 1, perime: () => true } } : {}),
      },
    );
    return { tourne, rendu: tables.resultats.get(nds[nds.length - 1].id)?.[0] };
  };
  return { cache, passe };
}

/** Une passe sur `avant`, une sur `apres` avec le même cache, puis `apres` parti de zéro : le témoin. */
async function recabler(noeuds: [string, string][], avant: AreteG[], apres: AreteG[]) {
  const x = atelier(noeuds);
  const premiere = await x.passe(avant);
  const seconde = await x.passe(apres);
  const deZero = await atelier(noeuds).passe(apres);
  return { premiere, seconde, deZero };
}

const DEUX_SOURCES: [string, string][] = [["a", "un"], ["b", "autre"], ["c", "lit"]];

describe("un recâblage fait rejouer le nœud qui le reçoit", () => {
  it("TÉMOIN : sans recâblage, la seconde passe ne fait tourner personne", async () => {
    const g = [a("a", 0, "c", 0), a("b", 0, "c", 1)];
    const r = await recabler(DEUX_SOURCES, g, g);
    expect(r.premiere.tourne).toEqual(["a", "b", "c"]);
    expect([r.seconde.tourne, r.seconde.rendu]).toEqual([[], "1-2"]);
  });

  it("LA SORTIE 1 PRISE À LA PLACE DE LA SORTIE 0 DU MÊME NŒUD", async () => {
    const r = await recabler([["s", "deux"], ["c", "lit"]], [a("s", 0, "c", 0)], [a("s", 1, "c", 0)]);
    expect([r.premiere.rendu, r.deZero.rendu]).toEqual(["1-rien", "2-rien"]);
    expect([r.seconde.tourne, r.seconde.rendu]).toEqual([["c"], r.deZero.rendu]);
  });

  it("DEUX CÂBLES INTERVERTIS SUR DEUX ENTRÉES", async () => {
    const r = await recabler(DEUX_SOURCES, [a("a", 0, "c", 0), a("b", 0, "c", 1)], [a("a", 0, "c", 1), a("b", 0, "c", 0)]);
    expect([r.premiere.rendu, r.deZero.rendu]).toEqual(["1-2", "2-1"]);
    expect([r.seconde.tourne, r.seconde.rendu]).toEqual([["c"], r.deZero.rendu]);
  });

  it("UN CÂBLE DÉPLACÉ D'UNE ENTRÉE À L'AUTRE", async () => {
    const r = await recabler([["a", "un"], ["c", "lit"]], [a("a", 0, "c", 0)], [a("a", 0, "c", 1)]);
    expect([r.premiere.rendu, r.deZero.rendu]).toEqual(["1-rien", "rien-1"]);
    expect([r.seconde.tourne, r.seconde.rendu]).toEqual([["c"], r.deZero.rendu]);
  });

  it("L'ORDRE DES CÂBLES D'UN PORT DYNAMIQUE, que `entrees()` rend tel quel", async () => {
    const noeuds: [string, string][] = [["a", "un"], ["b", "autre"], ["c", "suite"]];
    const r = await recabler(noeuds, [a("a", 0, "c", 0), a("b", 0, "c", 0)], [a("b", 0, "c", 0), a("a", 0, "c", 0)]);
    expect([r.premiere.rendu, r.deZero.rendu]).toEqual(["1-2", "2-1"]);
    expect([r.seconde.tourne, r.seconde.rendu]).toEqual([["c"], r.deZero.rendu]);
  });

  it("MAIS L'ORDRE DU TABLEAU NE COMPTE PAS ENTRE DEUX ENTRÉES DIFFÉRENTES : rien ne rejoue", async () => {
    // Un câble retiré puis reposé se retrouve en fin de tableau. Le nœud lit ses entrées par leur
    // rang : il reçoit la même chose, et le rejouer serait du temps perdu.
    const r = await recabler(DEUX_SOURCES, [a("a", 0, "c", 0), a("b", 0, "c", 1)], [a("b", 0, "c", 1), a("a", 0, "c", 0)]);
    expect([r.seconde.tourne, r.seconde.rendu, r.deZero.rendu]).toEqual([[], "1-2", "1-2"]);
  });

  it("ET UN CÂBLE POSÉ AILLEURS DANS LE GRAPHE NE FAIT REJOUER PERSONNE D'AUTRE", async () => {
    const noeuds: [string, string][] = [["a", "un"], ["b", "autre"], ["x", "lit"], ["c", "lit"]];
    const g = [a("a", 0, "c", 0), a("b", 0, "c", 1)];
    const r = await recabler(noeuds, g, [...g, a("a", 0, "x", 0)]);
    expect(r.seconde.tourne).toEqual(["x"]);
  });
});

describe("la clé de câblage", () => {
  it("dit le rang de chaque entrée, sa source, et le rang de sa sortie", () => {
    expect(empreinteEntrees("c", [a("b", 1, "c", 1), a("a", 0, "c", 0)])).toBe("ports:[[0,\"a\",0],[1,\"b\",1]]");
  });

  it("reste vide pour un nœud sans câble, comme avant", () => {
    expect(empreinteEntrees("c", [a("a", 0, "b", 0)])).toBe("");
    expect(empreinteSourcesEntrantes("c", [a("a", 0, "b", 0)])).toBe("");
  });

  it("LIT UNE POIGNÉE COMME LE MOTEUR LA LIT : absente, l'entrée ne vaut aucun rang, la sortie vaut 0", () => {
    const sans = { id: "e", source: "a", target: "c" } as AreteG;
    expect(empreinteEntrees("c", [sans])).toBe("ports:[[-1,\"a\",0]]");
    // Une poignée illisible ne désigne aucune entrée : elle ne se confond pas avec l'entrée 0.
    const illisible = { ...sans, targetHandle: "in:x" } as AreteG;
    expect(empreinteEntrees("c", [illisible])).not.toBe(empreinteEntrees("c", [a("a", 0, "c", 0)]));
  });

  it("ne confond pas deux câblages dont les identifiants portent des virgules ou des crochets", () => {
    const x = empreinteEntrees("c", [a("a,b", 0, "c", 0)]);
    const y = empreinteEntrees("c", [a("a", 0, "c", 0), a("b", 0, "c", 0)]);
    expect(x).not.toBe(y);
    expect(empreinteEntrees("c", [a("a\"],[0,\"b", 0, "c", 0)])).not.toBe(y);
  });

  it("se distingue d'une clé d'avant les poignées, qui ne disait que les sources", () => {
    const g = [a("b", 0, "c", 1), a("a", 0, "c", 0)];
    expect(empreinteSourcesEntrantes("c", g)).toBe("a,b");
    expect([estCleDAvantLesPoignees("a,b"), estCleDAvantLesPoignees(empreinteEntrees("c", g))]).toEqual([true, false]);
  });
});

describe("une clé d'avant les poignées se relit une fois", () => {
  const AVANT = [a("a", 0, "c", 0), a("b", 0, "c", 1)];
  const INTERVERTI = [a("a", 0, "c", 1), a("b", 0, "c", 0)];
  /** Le cache qu'un paquet `.attic` d'avant le 2026-12-06 rend au moteur : les mêmes entrées, l'ancienne clé. */
  async function paquetDAvant() {
    const x = atelier(DEUX_SOURCES);
    await x.passe(AVANT);
    for (const [id, e] of x.cache) x.cache.set(id, { ...e, hashEntree: empreinteSourcesEntrantes(id, AVANT) });
    return x;
  }

  it("la règle : une clé ancienne vaut pour les mêmes sources, une clé neuve jamais", () => {
    const neuve = empreinteEntrees("c", AVANT);
    expect(cablageDEntreeTenu("a,b", neuve, "a,b")).toBe(true);
    expect(cablageDEntreeTenu("a,z", neuve, "a,b")).toBe(false);
    // Sans la clé d'avant du câblage courant, seule la clé neuve compte.
    expect(cablageDEntreeTenu("a,b", neuve)).toBe(false);
    // Une clé neuve ne retombe jamais sur la comparaison des sources seules, même devant une source
    // dont l'identifiant serait le texte de cette clé.
    expect(cablageDEntreeTenu(neuve, empreinteEntrees("c", INTERVERTI), "a,b")).toBe(false);
    expect(cablageDEntreeTenu(neuve, empreinteEntrees("c", INTERVERTI), neuve)).toBe(false);
    const e = { hashParams: "p", hashSorties: "s", hashValeursEntree: "v" };
    expect(peutReutiliserLeCache(false, false, { ...e, hashEntree: "a,b" }, { ...e, hashEntree: neuve }, "a,b")).toBe(true);
    expect(peutReutiliserLeCache(false, false, { ...e, hashEntree: "a,b" }, { ...e, hashEntree: neuve })).toBe(false);
  });

  it("LE CACHE D'UN PAQUET D'AVANT SE REPREND : personne ne tourne, et chaque clé devient neuve", async () => {
    const x = await paquetDAvant();
    expect(x.cache.get("c")!.hashEntree).toBe("a,b");
    const r = await x.passe(AVANT);
    expect([r.tourne, r.rendu]).toEqual([[], "1-2"]);
    expect(x.cache.get("c")!.hashEntree).toBe(empreinteEntrees("c", AVANT));
    expect([...x.cache.values()].every((e) => e.hashEntree === "" || !estCleDAvantLesPoignees(e.hashEntree))).toBe(true);
  });

  it("ET LE RECÂBLAGE QUI SUIT SE VOIT, la clé ancienne n'ayant servi qu'une fois", async () => {
    const x = await paquetDAvant();
    await x.passe(AVANT);
    const r = await x.passe(INTERVERTI);
    expect([r.tourne, r.rendu]).toEqual([["c"], "2-1"]);
  });

  it("une clé ancienne dont les sources ont changé ne se reprend pas", async () => {
    const x = await paquetDAvant();
    x.cache.set("c", { ...x.cache.get("c")!, hashEntree: "a,z" });
    expect((await x.passe(AVANT)).tourne).toEqual(["c"]);
  });

  it("une passe périmée ne range pas la clé neuve, pas plus qu'elle ne range un résultat", async () => {
    const x = await paquetDAvant();
    const r = await x.passe(AVANT, { perimee: true });
    expect([r.tourne, x.cache.get("c")!.hashEntree]).toEqual([[], "a,b"]);
  });
});
