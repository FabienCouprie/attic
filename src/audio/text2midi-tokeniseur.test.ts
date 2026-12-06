// Le tokeniseur de texte de text2midi, comparé à T5Tokenizer lui-même, puis éprouvé sur un modèle fait main.
//
// `text2midi-t5.tokenizer.json` est la sortie de `T5Tokenizer` (transformers 4.47.0, sentencepiece 0.2.0)
// sur le `spiece.model` de google/flan-t5-base, appelé comme text2midi l'appelle : 19 textes, dont trois
// consignes réelles, l'anglais et le français, les blancs de toutes sortes, des accents composés et
// décomposés, des ligatures, la pleine chasse, des caractères qu'aucune pièce ne couvre, et un texte
// assez long pour être tronqué. Ce garde-là demande le modèle téléchargé, qui n'est pas dans le dépôt :
// il est sauté sans lui. Le second groupe tourne partout, sur un modèle écrit octet par octet.

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import cas from "./text2midi-t5.tokenizer.json";
import { lireModeleSentencePiece, normaliser, segmenter, tokeniserT5 } from "./text2midi-tokeniseur";

const SPIECE = fileURLToPath(new URL("../../public/oonx/text2midi-v2/spiece.model", import.meta.url));

describe.skipIf(!existsSync(SPIECE))("tokeniserT5, comme T5Tokenizer sur le spiece.model publié", () => {
  // Lu dans `beforeAll`, que la suite sautée n'appelle pas : son corps, lui, s'exécute à la collecte.
  let modele: ReturnType<typeof lireModeleSentencePiece>;
  beforeAll(() => { modele = lireModeleSentencePiece(new Uint8Array(readFileSync(SPIECE))); });

  it("lit les 32 000 pièces, l'inconnu, la fin et les règles d'espace de T5", () => {
    expect(modele.scores.length).toBe(32_000);
    expect([modele.inconnu, modele.fin]).toEqual([2, 1]);
    expect(modele.normaliseur).toMatchObject({ prefixeFactice: true, espacesSuperflus: true, echapperEspaces: true });
    expect(modele.normaliseur.tableau?.length).toBeGreaterThan(1000);
  });

  it.each(cas.cas.map((c) => [JSON.stringify(c.texte).slice(0, 60), c] as const))("%s", (_nom, c) => {
    expect(tokeniserT5(modele, c.texte)).toEqual(c.ids);
  });
});

/* ---------- Un modèle écrit à la main ---------- */

/** Un entier en varint protobuf. */
const varint = (n: number): number[] => {
  const r: number[] = [];
  for (; n >= 128; n = Math.floor(n / 128)) r.push((n % 128) | 128);
  return [...r, n];
};
const champOctets = (numero: number, o: number[]): number[] => [...varint(numero * 8 + 2), ...varint(o.length), ...o];
const champNombre = (numero: number, n: number): number[] => [...varint(numero * 8), ...varint(n)];
const champFlottant = (numero: number, x: number): number[] => {
  const o = new Uint8Array(4);
  new DataView(o.buffer).setFloat32(0, x, true);
  return [...varint(numero * 8 + 5), ...o];
};
const utf8 = (s: string): number[] => [...new TextEncoder().encode(s)];

/** Une pièce : son texte, son score, son type (1 normale, 2 inconnue, 3 contrôle, 5 inutilisée). */
const piece = (texte: string, score: number, type = 1): number[] =>
  champOctets(1, [...champOctets(1, utf8(texte)), ...champFlottant(2, score), ...champNombre(3, type)]);

/**
 * Une table de normalisation d'une seule règle, « A » devient « b c » : le double tableau de darts-clone
 * à la main. La racine renvoie au bloc 1 ; l'unité de l'octet « A » y porte son étiquette, une feuille,
 * et renvoie à la feuille voisine, qui désigne le remplacement à l'octet 0 des chaînes.
 */
function tableUneRegle(): number[] {
  const unites = new Uint32Array(256);
  unites[0] = 1 << 10;
  const a = 1 ^ 0x41;
  unites[a] = 0x41 | (1 << 8) | (1 << 10);
  unites[a ^ 1] = 0x80000000;
  const tableau = new Uint8Array(unites.buffer);
  const taille = new Uint8Array(new Uint32Array([tableau.length]).buffer);
  return [...taille, ...tableau, ...utf8("b c"), 0];
}

function modeleFaitMain(normalisation: number[] = []): ReturnType<typeof lireModeleSentencePiece> {
  const octets = [
    ...piece("<pad>", 0, 3), ...piece("</s>", 0, 3), ...piece("<unk>", 0, 2),
    ...piece("▁", -2), ...piece("▁a", -3), ...piece("b", -4), ...piece("c", -4), ...piece("bc", -9),
    ...piece("▁bc", -5), ...piece("▁b", -2.5), ...piece("zz", -1, 5),
    ...piece("m", -1), ...piece("n", -1), ...piece("mn", -2),
    ...piece("p", -0.5), ...piece("q", -3 * 2 ** -26), ...piece("pq", -0.5 - 2 ** -24),
    ...champOctets(2, champNombre(3, 1)),
    ...champOctets(3, normalisation),
  ];
  return lireModeleSentencePiece(Uint8Array.from(octets));
}

describe("tokeniserT5 sur un modèle fait main", () => {
  const modele = modeleFaitMain();

  it("lit les pièces, l'inconnu, la fin, et le score de l'inconnu sous le plus bas des normaux", () => {
    expect([modele.inconnu, modele.fin, modele.pieces.size]).toEqual([2, 1, 13]);
    expect(modele.scoreInconnu).toBe(-19);
    expect(modele.pieces.has("zz")).toBe(false);
  });

  it("ôte les blancs de tête et de queue, réduit les blancs répétés, en ajoute un en tête, les écrit ▁", () => {
    expect(normaliser(modele, "  a   bc  ")).toBe("▁a▁bc");
    expect(normaliser(modele, "   ")).toBe("");
  });

  it("prend le chemin de plus haut score, d'un tenant ou en morceaux", () => {
    // ▁bc vaut -5, ▁b puis c -6,5, ▁ puis bc -11 : ▁bc l'emporte. ▁a puis ▁b vaut -5,5, ▁a, ▁ et b -9.
    expect(segmenter(modele, "▁bc")).toEqual([8]);
    expect(segmenter(modele, "▁a▁b")).toEqual([4, 9]);
  });

  it("tranche une égalité pour le premier chemin trouvé, et additionne en float32 comme SentencePiece", () => {
    // mn, et m puis n, valent -2 : la pièce d'un tenant, trouvée la première, reste.
    expect(segmenter(modele, "mn")).toEqual([13]);
    // p puis q vaut -0,5 - 3·2⁻²⁶ ; le float32 l'arrondit à -0,5 - 2⁻²⁴, le score de pq. Égalité : pq
    // reste. En float64, p puis q l'emporterait.
    expect(segmenter(modele, "pq")).toEqual([16]);
  });

  it("fond une suite de caractères inconnus en un seul inconnu, et une pièce inutilisée ne sert pas", () => {
    expect(segmenter(modele, "▁axyzb")).toEqual([4, 2, 5]);
    expect(segmenter(modele, "zz")).toEqual([2]);
  });

  it("ajoute </s>, et tronque avant lui", () => {
    expect(tokeniserT5(modele, "")).toEqual([1]);
    expect(tokeniserT5(modele, "a a a a")).toEqual([4, 4, 4, 4, 1]);
    expect(tokeniserT5(modele, "a a a a", 3)).toEqual([4, 4, 1]);
  });

  it("applique la plus longue règle de la table précompilée, et seulement elle", () => {
    const avecTable = modeleFaitMain(champOctets(2, tableUneRegle()));
    expect(normaliser(avecTable, "aAa")).toBe("▁ab▁ca");
    expect(normaliser(avecTable, "A")).toBe("▁b▁c");
    expect(normaliser(avecTable, "B é")).toBe("▁B▁é");
  });

  it("refuse un modèle qui n'est pas unigramme", () => {
    expect(() => lireModeleSentencePiece(Uint8Array.from([...piece("<unk>", 0, 2), ...champOctets(2, champNombre(3, 2))])))
      .toThrow(/unigramme/);
  });
});
