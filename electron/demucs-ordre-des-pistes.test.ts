// electron/demucs-ordre-des-pistes.test.ts — Chaque rang de la sortie de Demucs reçoit le nom de sa piste.
//
// LE DÉFAUT (mesuré le 2026-12-20 sur les deux modèles embarqués) : la v2.4.2 nommait les rangs
// [batterie, basse, VOIX, AUTRE], alors que Demucs sort [batterie, basse, AUTRE, VOIX]. Une voix chantée
// seule sortait par « Autre », un instrumental par « Voix ». Les vrais modèles pèsent 166 et 258 Mo et ne
// sont pas dans git : une fausse session met une valeur connue dans chaque rang, et l'essai lit le nom qui
// la reçoit. L'ordre attendu est celui de Demucs (`model.sources`), et non celui de l'application.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/** La valeur que la fausse session écrit dans le rang `r`, sur toute la tranche et les deux canaux. */
const valeurDuRang = (r: number) => (r + 1) / 10;

let pistesDemandees = 0;
const fauxOrt = {
  Tensor: class { constructor(public type: string, public data: Float32Array, public dims: number[]) {} },
  InferenceSession: {
    create: async () => ({
      inputNames: ["mix"], outputNames: ["pistes"],
      run: async (entrees: Record<string, { dims: number[] }>) => {
        const tranche = entrees.mix.dims[2];
        const data = new Float32Array(pistesDemandees * 2 * tranche);
        for (let r = 0; r < pistesDemandees; r++) data.fill(valeurDuRang(r), r * 2 * tranche, (r + 1) * 2 * tranche);
        return { pistes: { data, dims: [1, pistesDemandees, 2, tranche] } };
      },
    }),
  },
};
// Le module lit `onnxruntime-node` par `require` : le cache de Node le sert avant tout chargement.
const cheminOrt = require.resolve("onnxruntime-node", { paths: [__dirname] });
require.cache[cheminOrt] = { id: cheminOrt, filename: cheminOrt, loaded: true, exports: fauxOrt } as NodeJS.Module;
const { separerDemucs } = require("./demucs.cjs");

/** Ce que chaque nom reçoit, lu au milieu du canal gauche. */
async function nomsDesRangs(nbStems: number, modele: string): Promise<Record<string, number>> {
  pistesDemandees = nbStems;
  const canal = new Float32Array(44100).fill(0.5);
  const r: Record<string, [Float32Array, Float32Array] | null> = await separerDemucs(modele, [canal, canal], undefined, undefined, nbStems);
  return Object.fromEntries(Object.entries(r).map(([nom, c]) => [nom, Math.round(c![0][22050] * 10) / 10]));
}

describe("Demucs : le nom de chaque piste est celui de son rang dans la sortie du modèle", () => {
  it("quatre pistes (htdemucs) : batterie, basse, autre, voix", async () => {
    expect(await nomsDesRangs(4, "faux-4.onnx")).toEqual({ batterie: 0.1, basse: 0.2, autre: 0.3, voix: 0.4 });
  });

  it("six pistes (htdemucs_6s) : batterie, basse, autre, voix, guitare, piano", async () => {
    expect(await nomsDesRangs(6, "faux-6.onnx"))
      .toEqual({ batterie: 0.1, basse: 0.2, autre: 0.3, voix: 0.4, guitare: 0.5, piano: 0.6 });
  });
});
