// plugins/cloner-voix.test.ts — Le texte que le moteur reçoit, et ce que le nœud dit d'un refus de mémoire.
//
// DEUX TEXTES ORDINAIRES FAISAIENT TOMBER LE MOTEUR, relevé le 2026-12-12 sur une RTX 2060 de
// 6 144 Mio : une phrase de 790 caractères dont les espaces étaient insécables, et un refrain
// « La-la-la… » de 298 caractères sans espace. Le moteur ne coupe son texte qu'aux fins de phrase,
// aux sauts de ligne et aux espaces ASCII ; l'un et l'autre partaient d'un seul tenant, et la carte
// refusait le tampon (« failed to allocate backend tensors for T3 prefill runner »). Normalisés,
// ils passent en 7 et 4 morceaux. Ce fichier garde la normalisation sur les arguments mêmes qui
// partent vers le moteur, et le message que le nœud tire du refus.
//
// LES CARACTÈRES INVISIBLES SE FABRIQUENT PAR LEUR CODE, jamais écrits dans la source : une espace
// insécable collée ici ne se distingue pas d'une espace à la relecture.
import { describe, expect, it } from "vitest";
import { createRequire } from "module";
import { messageDEchecClonage, messageDeRendu } from "./cloner-voix";

const exiger = createRequire(import.meta.url);
const { texteADire, argumentsDuClonage, PASSAGE_MAX } = exiger("../../electron/chatterbox.cjs") as {
  texteADire: (texte: unknown) => string;
  argumentsDuClonage: (o: Record<string, unknown>) => string[];
  PASSAGE_MAX: number;
};
const { memoireRefusee } = exiger("../../electron/apollo.cjs") as {
  memoireRefusee: (journal: string) => { peripherique: string | null; octets: number | null } | null;
};

const INSECABLE = String.fromCharCode(0xa0);
const FINE_INSECABLE = String.fromCharCode(0x202f);

/** Les passages sans blanc d'un texte, tels que le moteur ne peut pas les couper. */
const passages = (texte: string) => texte.split(/\s+/).filter(Boolean);

/** Une phrase longue, sans point, de mots ordinaires : celle du relevé en compte 790 caractères. */
const PHRASE = Array.from({ length: 16 }, (_, i) =>
  `dans la lumière du matin le marcheur numéro ${i} avance sans hâte vers la rive`).join(" ");

/** Les quatre lignes de refus du journal relevé sur la phrase aux espaces insécables. */
const JOURNAL_DU_REFUS = [
  "ggml_vulkan: Device memory allocation of size 1072014336 failed.",
  "ggml_vulkan: vk::Device::allocateMemory: ErrorOutOfDeviceMemory",
  "alloc_tensor_range: failed to allocate Vulkan1 buffer of size 1072014336",
  "audiocpp_cli failed: failed to allocate backend tensors for T3 prefill runner",
].join("\n");

describe("le texte que le moteur reçoit", () => {
  it("UNE PHRASE AUX ESPACES INSÉCABLES arrive avec des espaces ordinaires", () => {
    expect(PHRASE.length, "la phrase doit dépasser ce que la carte tient d'un tenant").toBeGreaterThan(300);
    const insecable = PHRASE.split(" ").join(INSECABLE) + FINE_INSECABLE + "!";
    const recu = texteADire(insecable);
    expect(recu).toBe(PHRASE + " !");
    expect(Math.max(...passages(recu).map((p) => p.length))).toBeLessThanOrEqual(PASSAGE_MAX);
  });

  it("LE REFRAIN SANS ESPACE se coupe à ses traits d'union, remplacés par des espaces", () => {
    const refrain = Array.from({ length: 100 }, () => "la").join("-");
    expect(refrain.length).toBe(299);
    const recu = texteADire(`Et le refrain revient. ${refrain}. Puis tout se tait.`);
    expect(recu).toBe(`Et le refrain revient. ${Array.from({ length: 100 }, () => "la").join(" ")}. Puis tout se tait.`);
  });

  it("UN PASSAGE SANS SÉPARATEUR se coupe en tranches de PASSAGE_MAX caractères", () => {
    const recu = texteADire("a".repeat(300));
    expect(passages(recu).map((p) => p.length)).toEqual([64, 64, 64, 64, 44]);
    expect(PASSAGE_MAX, "la moitié d'un morceau du moteur, qui en fait 128").toBe(64);
  });

  it("UN TEXTE ORDINAIRE arrive tel quel, ses traits d'union courts et ses sauts de ligne compris", () => {
    const ordinaire = "Peut-être viendra-t-il aujourd'hui.\nIl a dit : « Rendez-vous à dix-huit heures ! »";
    expect(texteADire(ordinaire)).toBe(ordinaire);
    expect(texteADire(`  premier\r\nsecond\tmot  `), "fins de ligne Windows et tabulations").toBe("premier\nsecond mot");
    expect(texteADire(undefined)).toBe("");
  });

  it("ET C'EST CE TEXTE-LÀ QUI PART VERS LE MOTEUR, dans ses arguments mêmes", () => {
    const insecable = PHRASE.split(" ").join(INSECABLE);
    const args = argumentsDuClonage({ modele: "m.gguf", reference: "voix.wav", sortie: "clone.wav", texte: insecable, calcul: "" });
    const envoye = args[args.indexOf("--text") + 1];
    expect(envoye, "le texte envoyé doit être normalisé").toBe(PHRASE);
    expect(envoye).not.toContain(INSECABLE);
    expect(args).toEqual(expect.arrayContaining(["--task", "clon", "--family", "chatterbox", "--voice-ref", "voix.wav"]));
  });
});

describe("ce que le nœud dit d'un refus de mémoire", () => {
  it("LE REFUS SE LIT DANS LE JOURNAL RELEVÉ, avec son périphérique et sa taille", () => {
    expect(memoireRefusee(JOURNAL_DU_REFUS)).toEqual({ peripherique: "Vulkan1", octets: 1072014336 });
  });

  it("ET IL SE DIT DANS LA LANGUE DE L'INTERFACE, en gibioctets, avec le réglage qui désigne la carte", () => {
    const message = messageDEchecClonage({ ok: false, journal: JOURNAL_DU_REFUS, memoire: memoireRefusee(JOURNAL_DU_REFUS) });
    expect(message).toContain("Vulkan1");
    expect(message, "1 072 014 336 octets sont 1,0 Gio").toContain("1,0 Gio");
    expect(message, "le réglage doit être nommé tel qu'à l'écran").toContain("« Calcul »");
    expect(message).not.toContain("allocate");
  });

  it("SANS TAILLE, le refus se dit quand même, sans chiffre inventé", () => {
    const message = messageDEchecClonage({ ok: false, journal: "x", memoire: { peripherique: null, octets: null } });
    expect(message).toContain("« Calcul »");
    expect(message).not.toMatch(/null|undefined|NaN/);
  });

  it("UN AUTRE ÉCHEC garde la fin du journal, qui est ce qu'on a de plus précis", () => {
    expect(messageDEchecClonage({ ok: false, journal: "x".repeat(300) + "fin", memoire: null })).toMatch(/fin$/);
    expect(messageDEchecClonage({ ok: false, journal: "x".repeat(300) + "fin" })).toHaveLength(240);
  });
});

/**
 * Exécute quelque chose avec l'interface dans une langue donnée. `langueCourante` lit
 * `localStorage`, absent sous vitest : même procédé que `plugins/messages-langue.test.ts`.
 */
function avecLangue<T>(langue: string, f: () => T): T {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} },
    configurable: true, writable: true,
  });
  try { return f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

describe("ce que le nœud dit d'un clonage réussi", () => {
  // Relevé le 2026-12-12 dans Electron : « 50.0 s de parole · temps réel ×0.96 » en français.
  it("EN FRANÇAIS, la durée et le temps réel s'écrivent avec une virgule", () => {
    expect(avecLangue("fr", () => messageDeRendu(50.04, 0.9612))).toBe("50,0 s de parole · temps réel ×0,96");
  });

  it("EN ANGLAIS, avec un point", () => {
    expect(avecLangue("en", () => messageDeRendu(50.04, 0.9612))).toBe("50.0 s of speech · real time ×0.96");
  });

  it("SANS RELEVÉ DU MOTEUR, le temps réel vaut zéro plutôt qu'un chiffre inventé", () => {
    expect(avecLangue("fr", () => messageDeRendu(3, null))).toBe("3,0 s de parole · temps réel ×0,00");
  });
});
