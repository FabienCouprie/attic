// electron/sdxs-image.test.ts — Ce que « Texte → image » lit d'un texte, et ce qu'il dit du reste.
//
// LE DÉFAUT (T14, mesuré le 2026-12-19) : l'encodeur lit 77 jetons, et le moteur demandait au tokeniseur de
// couper proprement par trois options qu'il ne lit pas. Un texte long était coupé sans que rien ne le dise.
// T14-A : la coupure se dit, et les jetons donnés au modèle ne changent pas.
//
// LE TOKENISEUR EST LE VRAI, celui de `@huggingface/tokenizers`, sur un vocabulaire d'un jeton par mot : un
// faux aurait fabriqué la réponse. Le modèle et son image s'éprouvent dans l'application.
import { afterAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const requerir = createRequire(import.meta.url);

type Tokeniseur = { encode: (texte: string) => { ids: number[] }; decode: (jetons: number[], options?: object) => string };
type Lecture = { ids: BigInt64Array; texteLuJusqua: string | null };
const moteur = requerir("./sdxs-image.cjs") as { generate: unknown; tokenize: (t: Tokeniseur, texte: string) => Lecture };
const { tokenize } = moteur;

const DEBUT = 1;
const FIN = 2;
const MAX = 77;
const MOTS = Array.from({ length: 120 }, (_, i) => `mot${i}`);

const { Tokenizer } = requerir("@huggingface/tokenizers") as { Tokenizer: new (json: object, config: object) => Tokeniseur };
const tokeniseur = new Tokenizer({
  version: "1.0",
  normalizer: null,
  pre_tokenizer: { type: "WhitespaceSplit" },
  model: {
    type: "WordPiece", unk_token: "<inconnu>", continuing_subword_prefix: "##", max_input_chars_per_word: 100,
    vocab: Object.fromEntries(["<inconnu>", "<debut>", "<fin>", ...MOTS].map((mot, i) => [mot, i])),
  },
  post_processor: {
    type: "TemplateProcessing",
    single: [{ SpecialToken: { id: "<debut>", type_id: 0 } }, { Sequence: { id: "A", type_id: 0 } }, { SpecialToken: { id: "<fin>", type_id: 0 } }],
    pair: [],
    special_tokens: {
      "<debut>": { id: "<debut>", ids: [DEBUT], tokens: ["<debut>"] },
      "<fin>": { id: "<fin>", ids: [FIN], tokens: ["<fin>"] },
    },
  },
  decoder: { type: "WordPiece", prefix: "##", cleanup: false },
  added_tokens: ["<inconnu>", "<debut>", "<fin>"].map((content, id) => (
    { id, content, special: true, single_word: false, lstrip: false, rstrip: false, normalized: false })),
}, { unk_token: "<inconnu>" });

const texteDe = (mots: number) => MOTS.slice(0, mots).join(" ");
const lus = (l: Lecture) => [...l.ids].map(Number);

describe("ce que l'encodeur reçoit", () => {
  it("un texte court : ses jetons, celui de fin, puis des zéros", () => {
    const l = tokenize(tokeniseur, texteDe(3));
    expect(lus(l)).toEqual([DEBUT, 3, 4, 5, FIN, ...Array(MAX - 5).fill(0)]);
  });

  it("UN TEXTE LONG GARDE SES 77 PREMIERS JETONS, sans jeton de fin : les images déjà faites se refont", () => {
    const l = tokenize(tokeniseur, texteDe(100));
    expect(lus(l)).toEqual(tokeniseur.encode(texteDe(100)).ids.slice(0, MAX));
    expect(lus(l)).not.toContain(FIN);
  });
});

describe("où la lecture s'arrête", () => {
  it("UN TEXTE COUPÉ cite les quatre derniers mots lus", () => {
    // Le jeton de début et 76 mots : le dernier lu est le soixante-seizième, `mot75`.
    expect(tokenize(tokeniseur, texteDe(100)).texteLuJusqua).toBe("mot72 mot73 mot74 mot75");
    expect(tokenize(tokeniseur, texteDe(77)).texteLuJusqua).toBe("mot72 mot73 mot74 mot75");
  });

  it("un texte lu en entier ne dit rien, vide compris", () => {
    for (const mots of [0, 1, 74, 75]) expect(tokenize(tokeniseur, texteDe(mots)).texteLuJusqua, `${mots} mots`).toBeNull();
  });

  it("À 78 JETONS, SEUL CELUI DE FIN TOMBE : chaque mot est lu, et rien n'est annoncé", () => {
    expect(tokeniseur.encode(texteDe(76)).ids).toHaveLength(MAX + 1);
    const l = tokenize(tokeniseur, texteDe(76));
    expect(lus(l).at(-1)).toBe(tokeniseur.encode("mot75").ids[1]);
    expect(l.texteLuJusqua).toBeNull();
  });
});

describe("un texte sans espaces, où un mot peut être très long", () => {
  /** Un jeton par caractère, sans début ni fin : ce que rend une écriture sans espaces, ou un emoji. */
  const parCaractere = (rendu: (jetons: number[]) => string): Tokeniseur => ({
    encode: (texte) => ({ ids: Array.from(texte, (c) => c.codePointAt(0)!) }),
    decode: rendu,
  });
  const caracteres = (jetons: number[]) => String.fromCodePoint(...jetons);

  it("la citation tient en quarante caractères", () => {
    const cite = tokenize(parCaractere(caracteres), "港".repeat(100)).texteLuJusqua!;
    expect(cite).toBe("港".repeat(40));
  });

  it("elle ne coupe pas un caractère en deux", () => {
    const cite = tokenize(parCaractere(caracteres), "🌲".repeat(100)).texteLuJusqua!;
    expect(cite).toBe("🌲".repeat(40));
  });

  it("un caractère que la limite coupe en deux n'est pas cité : il n'a pas été lu", () => {
    const rendu = (jetons: number[]) => (jetons.length === MAX ? "le port \uFFFD" : "suite");
    expect(tokenize(parCaractere(rendu), "a".repeat(100)).texteLuJusqua).toBe("le port");
  });
});

describe("le canal de l'image", () => {
  // LE DOSSIER DU MODÈLE N'A QU'À EXISTER : le moteur est remplacé, et l'opération du canal se fait ici au
  // lieu de son processus de calcul.
  const racine = mkdtempSync(join(tmpdir(), "attic-sdxs-"));
  mkdirSync(join(racine, "oonx", "sdxs-512-texte-image"), { recursive: true });
  afterAll(() => { rmSync(racine, { recursive: true, force: true }); });
  let duMoteur: string | null = null;
  moteur.generate = async () => ({ rgba: new Uint8Array(4), width: 1, height: 1, seed: 7, texteLuJusqua: duMoteur });

  it.each([["an old harbour"], [null]])("REND À LA PAGE CE QUE LE MOTEUR DIT DU TEXTE : %s", async (jusqua) => {
    duMoteur = jusqua;
    type Gestionnaire = (evenement: object, options: object) => Promise<object>;
    const canaux = new Map<string, Gestionnaire>();
    requerir("./ipc-moteurs.cjs").installerIpcMoteurs({
      ipcMain: { handle: (nom: string, f: Gestionnaire) => canaux.set(nom, f) },
      contexteRessources: () => ({ empaquete: true, racineRessources: racine }),
      lireManifesteModeles: () => ({ modeles: [] }), sondesModeles: {},
      telechargerModeles: async () => ({ ok: false }), telechargementEnCours: () => false,
      calculs: { demander: requerir("./operations-des-moteurs.cjs").demanderSurPlace },
    });
    const rep = await canaux.get("sdxs-image:generer")!({}, { prompt: "x", seed: 7, modelPath: "" });
    expect(rep).toMatchObject({ ok: true, seed: 7, texteLuJusqua: jusqua });
  });
});
