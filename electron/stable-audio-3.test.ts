// electron/stable-audio-3.test.ts — Ce que « Bruitage IA » lit d'une description, et ce qu'il dit du reste.
//
// LE DÉFAUT : l'encodeur lit 256 jetons, et la suite d'une description plus longue était perdue sans que
// rien ne le dise. Comme pour « Texte → image » (`sdxs-image.test.ts`), la coupure se dit, et les jetons
// donnés au modèle ne changent pas.
//
// LE TOKENISEUR EST LE VRAI, celui de `@huggingface/tokenizers`, sur un vocabulaire d'un jeton par mot. Il ne
// pose ni début ni fin, comme celui des deux paquets. Le modèle et son rendu s'éprouvent dans l'application.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const requerir = createRequire(import.meta.url);

type Tokeniseur = {
  encode: (texte: string) => { ids: number[]; attention_mask: number[] };
  decode: (jetons: number[], options?: object) => string;
};
type Lecture = { inputIds: bigint[]; attentionMask: bigint[]; texteLuJusqua: string | null };
const { tokenize } = requerir("./stable-audio-3.cjs") as { tokenize: (t: Tokeniseur, texte: string) => Lecture };

const MAX = 256;
const MOTS = Array.from({ length: 400 }, (_, i) => `mot${i}`);

const { Tokenizer } = requerir("@huggingface/tokenizers") as { Tokenizer: new (json: object, config: object) => Tokeniseur };
const tokeniseur = new Tokenizer({
  version: "1.0",
  normalizer: null,
  pre_tokenizer: { type: "WhitespaceSplit" },
  model: {
    type: "WordPiece", unk_token: "<inconnu>", continuing_subword_prefix: "##", max_input_chars_per_word: 100,
    vocab: Object.fromEntries(["<vide>", "<inconnu>", ...MOTS].map((mot, i) => [mot, i])),
  },
  post_processor: null,
  decoder: { type: "WordPiece", prefix: "##", cleanup: false },
  added_tokens: ["<vide>", "<inconnu>"].map((content, id) => (
    { id, content, special: true, single_word: false, lstrip: false, rstrip: false, normalized: false })),
}, { unk_token: "<inconnu>" });

const texteDe = (mots: number) => MOTS.slice(0, mots).join(" ");
const nombres = (jetons: bigint[]) => jetons.map(Number);

describe("ce que l'encodeur reçoit", () => {
  it("une description courte : ses jetons, puis des zéros que le masque écarte", () => {
    const l = tokenize(tokeniseur, texteDe(3));
    expect(nombres(l.inputIds)).toEqual([2, 3, 4, ...Array(MAX - 3).fill(0)]);
    expect(nombres(l.attentionMask)).toEqual([1, 1, 1, ...Array(MAX - 3).fill(0)]);
  });

  it("UNE DESCRIPTION LONGUE GARDE SES 256 PREMIERS JETONS : les sons déjà faits se refont", () => {
    const l = tokenize(tokeniseur, texteDe(400));
    expect(nombres(l.inputIds)).toEqual(tokeniseur.encode(texteDe(400)).ids.slice(0, MAX));
    expect(nombres(l.attentionMask)).toEqual(Array(MAX).fill(1));
  });
});

describe("où la lecture s'arrête", () => {
  it("UNE DESCRIPTION COUPÉE cite les quatre derniers mots lus, dès le premier mot perdu", () => {
    for (const mots of [257, 400]) {
      expect(tokenize(tokeniseur, texteDe(mots)).texteLuJusqua, `${mots} mots`).toBe("mot252 mot253 mot254 mot255");
    }
  });

  it("une description lue en entier ne dit rien, vide compris", () => {
    for (const mots of [0, 1, 255, 256]) {
      expect(tokenize(tokeniseur, texteDe(mots)).texteLuJusqua, `${mots} mots`).toBeNull();
    }
  });

  it("UNE ESPACE EN BOUT DE TEXTE peut tomber seule : chaque mot est lu, et rien n'est annoncé", () => {
    // Le tokeniseur des deux paquets en fait un jeton, que celui d'ici écarte.
    const parCaractere: Tokeniseur = {
      encode: (texte) => ({ ids: Array.from(texte, (c) => c.codePointAt(0)!), attention_mask: Array.from(texte, () => 1) }),
      decode: (jetons) => String.fromCodePoint(...jetons),
    };
    expect(tokenize(parCaractere, `${"a".repeat(MAX)} `).texteLuJusqua).toBeNull();
    expect(tokenize(parCaractere, `${"a".repeat(MAX)} b`).texteLuJusqua).toBe("a".repeat(40));
  });
});

// LE BROUHAHA. Le dernier pas de l'échantillonneur finissait à t = sigmoid(−2) = 0,119 au lieu de zéro, et
// re-bruitait de 12 % le latent après la dernière prédiction du modèle : c'est ce latent que le décodeur
// recevait. Le faux modèle ci-dessous prédit toujours la même cible, donc le décodeur doit la recevoir
// telle quelle, quel que soit le nombre d'étapes.
describe("ce que le décodeur reçoit", () => {
  type Tenseur = { data: Float32Array; dims: readonly number[] };
  type Session = { inputNames: string[]; outputNames: string[]; run: (e: Record<string, Tenseur>) => Promise<Record<string, unknown>> };
  type Diffuser = (sessions: object, tokenizer: Tokeniseur, prompt: string, seconds: number, T_lat: number,
    localAddCond: Float32Array, seed: number, steps: number, prefixLatent: null) => Promise<{ left: Float32Array }>;
  const { diffuseAndDecode } = requerir("./stable-audio-3.cjs") as { diffuseAndDecode: Diffuser };
  const T_LAT = 4, LATENT = 256 * T_LAT;
  const cible = Float32Array.from({ length: LATENT }, (_, j) => Math.sin(j) * 0.7);

  async function recuParLeDecodeur(etapes: number, graine: number) {
    let recu: Float32Array | null = null;
    const encodeur: Session = { inputNames: ["input_ids", "attention_mask"], outputNames: ["etats"],
      run: async () => ({ etats: { data: new Float32Array(MAX * 768) } }) };
    // La vitesse qui rend `x − t·v` égal à la cible, à chaque pas.
    const modele: Session = { inputNames: ["x", "t", "local_add_cond", "t5_hidden", "t5_mask", "seconds_total"], outputNames: ["velocity"],
      run: async ({ x, t }) => ({ velocity: { data: x.data.map((v, j) => (v - cible[j]) / t.data[0]) } }) };
    const decodeur: Session = { inputNames: ["latent"], outputNames: ["pcm"], run: async ({ latent }) => {
      recu = Float32Array.from(latent.data);
      return { pcm: { data: new Int32Array(T_LAT * 4096 * 2), dims: [1, T_LAT * 4096, 2] } };
    } };
    const sessions = { textEncoder: encodeur, dit: modele, decoder: decodeur, fournisseur: "cpu", officiel: true };
    await diffuseAndDecode(sessions, tokeniseur, "mot1", 1, T_LAT, new Float32Array(257 * T_LAT), graine, etapes, null);
    return recu as unknown as Float32Array;
  }

  it("LA DERNIÈRE PRÉDICTION DU MODÈLE, SANS BRUIT NEUF, à une, huit et vingt étapes", async () => {
    for (const etapes of [1, 8, 20]) {
      const recu = await recuParLeDecodeur(etapes, 2024);
      const ecart = recu.reduce((m, v, j) => Math.max(m, Math.abs(v - cible[j])), 0);
      expect(ecart, `${etapes} étapes`).toBeLessThan(1e-6);
    }
  });

  it("la graine ne change plus ce que le décodeur reçoit quand le modèle prédit la même chose", async () => {
    const a = await recuParLeDecodeur(8, 11), b = await recuParLeDecodeur(8, 777777);
    expect(a.reduce((m, v, j) => Math.max(m, Math.abs(v - b[j])), 0)).toBeLessThan(1e-6);
  });
});
