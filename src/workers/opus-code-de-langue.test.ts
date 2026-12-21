// src/workers/opus-code-de-langue.test.ts — Le code de langue part par son numéro, devant le texte.
//
// Ce que ces cas tiennent se voit mal à l'usage : sans son code, le modèle traduit quand même, dans un
// mélange de langues voisines. Le modèle est remplacé par un double qui rend ce qu'il reçoit ; la traduction
// elle-même a été éprouvée sur le vrai modèle, le 2026-12-21.
import { describe, expect, it, vi } from "vitest";
import { traduireVers } from "./opus-code-de-langue.js";

const NUMERO_PT = 45;
const INCONNU = 1;

class Tenseur {
  type: string;
  data: BigInt64Array;
  dims: number[];
  constructor(type: string, data: BigInt64Array, dims: number[]) { this.type = type; this.data = data; this.dims = dims; }
}

/** Un jeton par mot : 100, 101… La troncature est celle de la bibliothèque, sur `max_length`. */
function traducteur(longueurDuModele = 512) {
  const tokenizer = Object.assign(
    vi.fn((texte: string, o: { max_length: number }) => ({
      input_ids: { data: BigInt64Array.from(texte.split(" ").slice(0, o.max_length).map((_, i) => BigInt(100 + i))) },
    })),
    {
      model_max_length: longueurDuModele,
      unk_token_id: INCONNU,
      convert_tokens_to_ids: (codes: string[]) => codes.map((c) => (c === ">>pt<<" ? NUMERO_PT : INCONNU)),
      batch_decode: () => ["Olá"],
    },
  );
  const model = { generate: vi.fn(async (_: { input_ids: Tenseur; attention_mask: Tenseur }) => "sortie") };
  return { tokenizer, model };
}

describe("traduireVers", () => {
  it("POSE LE NUMÉRO DU CODE DEVANT LE TEXTE, qui reste entier et ne porte pas le code", async () => {
    const t = traducteur();
    expect(await traduireVers(t, "Hello my friend", ">>pt<<", Tenseur)).toBe("Olá");
    expect(t.tokenizer.mock.calls[0][0], "le code écrit dans le texte serait traduit comme du texte").toBe("Hello my friend");
    const { input_ids, attention_mask } = t.model.generate.mock.calls[0][0];
    expect([...input_ids.data].map(Number)).toEqual([NUMERO_PT, 100, 101, 102]);
    expect(input_ids.dims).toEqual([1, 4]);
    expect([...attention_mask.data].map(Number)).toEqual([1, 1, 1, 1]);
  });

  it("LE CODE PREND SA PLACE SUR LE TEXTE, sans dépasser la longueur du modèle", async () => {
    const t = traducteur(8);
    await traduireVers(t, "un deux trois quatre cinq six sept huit neuf dix", ">>pt<<", Tenseur);
    expect(t.model.generate.mock.calls[0][0].input_ids.data.length).toBe(8);
  });

  it("UN CODE QUE LE MODÈLE NE CONNAÎT PAS EST REFUSÉ, au lieu de partir dans une langue au hasard", async () => {
    const t = traducteur();
    await expect(traduireVers(t, "Hello", ">>zz<<", Tenseur)).rejects.toThrow(">>zz<<");
    expect(t.model.generate).not.toHaveBeenCalled();
  });
});
