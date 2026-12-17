// electron/skytnt.test.ts — Les entrées, les caches et les refus des deux graphes midi-model.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const S = require_("./skytnt.cjs");

const PAST_BASE = S.nomsPast(12);
const PRESENT_BASE = S.nomsPresent(12);
const PAST_TOKEN = S.nomsPast(3);
const PRESENT_TOKEN = S.nomsPresent(3);

function sessionBase(vus: unknown[]) {
  return {
    async run(entrees: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>) {
      vus.push(entrees);
      const seq = entrees.x.dims[1];
      const sortie: Record<string, { data: Float32Array; dims: number[] }> = {
        hidden: { data: Float32Array.from({ length: seq * S.HIDDEN }, (_, i) => i % 97), dims: [1, seq, S.HIDDEN] },
      };
      for (let i = 0; i < PAST_BASE.length; i++) {
        sortie[PRESENT_BASE[i]] = { data: Float32Array.from({ length: 16 }, () => i + 1), dims: [1, 16, 1, 64] };
      }
      return sortie;
    },
  };
}

function sessionToken(vus: unknown[]) {
  return {
    async run(entrees: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>) {
      vus.push(entrees);
      const y = new Float32Array(S.VOCAB);
      y[7] = 3;
      const sortie: Record<string, { data: Float32Array; dims: number[] }> = { y: { data: y, dims: [1, 1, S.VOCAB] } };
      for (let i = 0; i < PAST_TOKEN.length; i++) {
        sortie[PRESENT_TOKEN[i]] = { data: Float32Array.from({ length: 4 }, () => i + 5), dims: [1, 4, 1, 256] };
      }
      return sortie;
    },
  };
}

describe("les caches des graphes midi-model", () => {
  it("le graphe de base reçoit x en huit jetons, garde ses present comme past, et rend le dernier caché", async () => {
    const vus: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>[] = [];
    const etat = S.creerEtatFlux(1, sessionBase(vus), sessionToken([]));
    const h = await S.avancerBase(etat, [[1, 0, 0, 0, 0, 0, 0, 0], [3, 4]]);
    expect(h.length).toBe(1024);
    expect(h[0]).toBe((2 * 1024 - 1024) % 97);
    expect(vus[0].x.dims).toEqual([1, 2, 8]);
    expect(vus[0].x.data[8]).toBe(3n);
    expect(vus[0][PAST_BASE[0]].dims).toEqual([1, 16, 0, 64]);
    expect(etat.baseCache[PAST_BASE[0]].dims).toEqual([1, 16, 1, 64]);

    await S.avancerBase(etat, [[7, 0, 0, 0, 0, 0, 0, 0]]);
    expect(vus[1][PAST_BASE[0]].dims).toEqual([1, 16, 1, 64]);
    expect(vus[1].x.dims).toEqual([1, 1, 8]);
  });

  it("le graphe de jetons refait son cache sur le caché, puis le poursuit jeton par jeton", async () => {
    const vus: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>[] = [];
    const etat = S.creerEtatFlux(2, sessionBase([]), sessionToken(vus));
    const logits = await S.avancerToken(etat, { hidden: new Float32Array(1024) });
    expect(logits.length).toBe(S.VOCAB);
    expect(logits[7]).toBe(3);
    expect(vus[0].hidden.dims).toEqual([1, 1, 1024]);
    expect(vus[0].x.dims).toEqual([1, 0]);
    expect(vus[0][PAST_TOKEN[0]].dims).toEqual([1, 4, 0, 256]);

    await S.avancerToken(etat, { jeton: 12 });
    expect(vus[1].hidden.dims).toEqual([1, 0, 1024]);
    expect(vus[1].x.dims).toEqual([1, 1]);
    expect(vus[1].x.data[0]).toBe(12n);
    expect(vus[1][PAST_TOKEN[0]].dims).toEqual([1, 4, 1, 256]);

    await S.avancerToken(etat, { hidden: new Float32Array(1024) });
    expect(vus[2][PAST_TOKEN[0]].dims).toEqual([1, 4, 0, 256]);
  });

  it("refuse un paquet absent, un modèle fermé, un caché ou un jeton invalide", async () => {
    await expect(S.ouvrirModele("Z:/chemin/qui/n/existe/pas")).rejects.toThrow(/introuvable/);
    expect(() => S.demarrer()).toThrow(/n'est pas ouvert/);
    await expect(S.basePas(1, [[1]])).rejects.toThrow(/n'est pas ouvert/);
    await expect(S.tokenPas(1, { jeton: 1 })).rejects.toThrow(/n'est pas ouvert/);
    const etat = S.creerEtatFlux(3, sessionBase([]), sessionToken([]));
    await expect(S.avancerBase(etat, [])).rejects.toThrow(/vide/);
    await expect(S.avancerBase(etat, [[1, 2, 3, 4, 5, 6, 7, 8, 9]])).rejects.toThrow(/au plus 8/);
    await expect(S.avancerToken(etat, { hidden: new Float32Array(3) })).rejects.toThrow(/1024/);
    await expect(S.avancerToken(etat, { jeton: 4 })).rejects.toThrow(/cache|vecteur/);
  });
});
