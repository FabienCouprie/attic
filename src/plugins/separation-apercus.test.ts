// plugins/separation-apercus.test.ts — Le séparateur montre-t-il, port par port, ce qu'il vient de rendre ?
//
// La vue de chaque port lit l'aperçu DE SON RANG (`vues-domaine/ApercuDeSortie.tsx`). Un aperçu décalé d'une
// place dirait « il y a du piano » en face d'une guitare : l'ordre est donc relu contre les valeurs
// elles-mêmes, pour les trois modèles, qui ne remplissent pas les mêmes sorties.
import { afterEach, describe, expect, it, vi } from "vitest";

import { lancerFiche } from "../audio/lancer-fiche";
import type { AffichageDesSorties } from "./formes-des-canaux";
import { fiches } from "./separation";

const N = 48000;
/** Deux canaux tenus à cette crête : le niveau suffit à reconnaître une piste. */
const piste = (crete: number): [Float32Array, Float32Array] => [new Float32Array(N).fill(crete), new Float32Array(N).fill(-crete)];
const mdx = vi.hoisted(() => ({ reponse: null as unknown }));
vi.mock("./onnx-hors-fil", () => ({ inferer: async () => mdx.reponse, telechargerDepuisUrl: async () => null }));
vi.mock("../modele-embarque", () => ({ lireModeleEmbarque: async () => new ArrayBuffer(8) }));

const SEPARATEUR = fiches.find((f) => f.id === "separateur-ia")!;
const NOMS = SEPARATEUR.sorties!.map((s) => s.nom);

/** Lance le séparateur sur un son à pleine échelle, ce que le pont rend étant donné. */
async function separer(modele: string, reponse: unknown) {
  vi.stubGlobal("window", { api: { separerDemucs: async () => reponse } });
  const entree = new AudioBuffer({ numberOfChannels: 2, length: N, sampleRate: 48000 });
  for (const c of [0, 1]) entree.getChannelData(c).fill(1);
  const l = await lancerFiche(SEPARATEUR as never, { "Modèle": modele }, { entrees: [entree] });
  return { valeurs: l.valeurs as (AudioBuffer | null)[], apercus: (l.affichage as AffichageDesSorties | undefined)?.apercus };
}

/** Chaque sortie remplie a l'aperçu de sa propre crête, chaque sortie vide n'en a pas. */
function memeRang({ valeurs, apercus }: Awaited<ReturnType<typeof separer>>): Record<string, number | null> {
  expect(apercus).toHaveLength(NOMS.length);
  valeurs.forEach((v, i) => {
    if (v === null) expect(apercus![i], NOMS[i]).toBeNull();
    else expect(apercus![i]!.crete, NOMS[i]).toBeCloseTo(Math.abs(v.getChannelData(0)[0]), 5);
  });
  return Object.fromEntries(NOMS.map((nom, i) => [nom, apercus![i] && Number(apercus![i]!.crete.toFixed(3))]));
}

afterEach(() => { vi.unstubAllGlobals(); mdx.reponse = null; });

describe("l'aperçu que le séparateur rend pour chacune de ses sorties", () => {
  it("DEMUCS 6S : six aperçus, chacun celui de sa piste, le piano muet compris", async () => {
    const stems = { batterie: piste(0.9), basse: piste(0.5), voix: piste(0.4), autre: piste(0.3), guitare: piste(0.01), piano: piste(0) };
    expect(memeRang(await separer("Demucs 6s", { ok: true, stems })))
      .toEqual({ Batterie: 0.9, Basse: 0.5, Voix: 0.4, Autre: 0.3, Guitare: 0.01, Piano: 0 });
  });

  it("DEMUCS (HT) : quatre aperçus, et rien pour la guitare et le piano que ce modèle ne rend pas", async () => {
    const stems = { batterie: piste(0.9), basse: piste(0.5), voix: piste(0.4), autre: piste(0.3) };
    expect(memeRang(await separer("Demucs (HT)", { ok: true, stems })))
      .toEqual({ Batterie: 0.9, Basse: 0.5, Voix: 0.4, Autre: 0.3, Guitare: null, Piano: null });
  });

  it("MDX-NET : la voix et le reste, et rien pour les quatre autres", async () => {
    mdx.reponse = { voix: piste(0.6), autre: piste(0.2) };
    expect(memeRang(await separer("MDX-Net", null)))
      .toEqual({ Batterie: null, Basse: null, Voix: 0.6, Autre: 0.2, Guitare: null, Piano: null });
  });

  it("UN ÉCHEC NE MONTRE RIEN : pas d'aperçu, plutôt que six sorties dites vides", async () => {
    expect((await separer("Demucs 6s", { ok: false, erreur: "mémoire" })).apercus).toBeUndefined();
  });
});
