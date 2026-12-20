// electron/midigenai.test.ts — Le cache de flux et les entrées du décodeur midigenai, sans graphe.
//
// La justesse du graphe lui-même est celle de l'export de l'auteur (manifeste : 1,19e-5 d'écart
// maximal de logits avec le fp32) ; ces cas tiennent la forme des entrées, la croissance des
// tampons et ce que le pont refuse.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const M = require_("./midigenai.cjs");
const MANIFESTE = { n_layers: 2, n_heads: 2, head_dim: 4 };

function sessionFactice(vus: unknown[] = []) {
  return {
    async run(entrees: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>) {
      vus.push(entrees);
      const n = entrees.ids.dims[1];
      const rang = MANIFESTE.n_heads * MANIFESTE.head_dim;
      const sortie: Record<string, { data: Float32Array }> = {
        logits: { data: Float32Array.from({ length: 3 }, (_, i) => i + 1) },
      };
      let k = 0;
      for (let i = 0; i < MANIFESTE.n_layers; i++) {
        for (const c of ["k", "v"]) {
          sortie[`new_${c}${i}`] = {
            data: Float32Array.from({ length: n * rang }, () => ++k),
          };
        }
      }
      return sortie;
    },
  };
}

describe("le cache d'un flux midigenai", () => {
  it("écrit les new_k et new_v à la suite et les renvoie comme past au pas suivant", async () => {
    const vus: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>[] = [];
    const etat = M.creerEtatFlux(1, sessionFactice(vus), MANIFESTE);
    expect(etat.P).toBe(0);

    const logits1 = await M.avancer(etat, [1, 2, 3]);
    expect(Array.from(logits1)).toEqual([1, 2, 3]);
    expect(etat.P).toBe(3);
    expect(vus[0].past_k0.dims).toEqual([1, 0, 2, 4]);
    expect(Array.from(vus[0].ids.data as BigInt64Array)).toEqual([1n, 2n, 3n]);

    const logits2 = await M.avancer(etat, [4]);
    expect(Array.from(logits2)).toEqual([1, 2, 3]);
    expect(etat.P).toBe(4);
    expect(vus[1].past_k0.dims).toEqual([1, 3, 2, 4]);
    expect(Array.from(vus[1].past_k0.data as Float32Array)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(Array.from(vus[1].past_v0.data as Float32Array)).toEqual(Array.from({ length: 24 }, (_, i) => i + 25));
  });

  it("grandit les tampons sans perdre le début du cache", async () => {
    const vus: Record<string, { dims: number[]; data: Float32Array | BigInt64Array }>[] = [];
    const etat = M.creerEtatFlux(2, sessionFactice(vus), MANIFESTE);
    await M.avancer(etat, [1, 2, 3, 4]);
    const avant = Array.from(etat.bufs[0].subarray(0, etat.P * 8));
    await M.avancer(etat, Array.from({ length: 80 }, (_, i) => i + 5));
    expect(etat.capacite).toBeGreaterThanOrEqual(84);
    expect(Array.from(etat.bufs[0].subarray(0, 4 * 8))).toEqual(avant);
    expect(vus[1].past_k0.dims).toEqual([1, 4, 2, 4]);
    expect(vus[1].past_k1.dims).toEqual([1, 4, 2, 4]);
  });

  it("refuse une suite vide ou des identifiants qui ne sont pas des entiers positifs", async () => {
    const etat = M.creerEtatFlux(3, sessionFactice(), MANIFESTE);
    await expect(M.avancer(etat, [])).rejects.toThrow(/vide/);
    await expect(M.avancer(etat, [1.5])).rejects.toThrow(/invalides/);
    await expect(M.avancer(etat, [-1])).rejects.toThrow(/invalides/);
  });

  it("refuse un paquet absent, et un pont pas encore ouvert", async () => {
    await expect(M.ouvrirModele("Z:/chemin/qui/n/existe/pas")).rejects.toThrow(/introuvable/);
    expect(() => M.demarrer()).toThrow(/n'est pas ouvert/);
    await expect(M.pas(1, [1])).rejects.toThrow(/n'est pas ouvert/);
  });
});
