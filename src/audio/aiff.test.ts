// audio/aiff.test.ts — De vrais AIFF, écrits par un autre programme, rendus échantillon pour échantillon.
//
// LES FICHIERS NE SONT PAS FABRIQUÉS ICI : un essai qui écrit lui-même l'AIFF qu'il relit prouverait
// que les deux moitiés se trompent ensemble. Ceux-ci viennent de libsndfile 1.2.2, le 2026-12-19 :
// huit trames stéréo à 44,1 kHz, en valeurs exactes sur 16 bits, extrêmes compris. C'est lui qui a
// montré `42n1`, le 24 bits petit-boutiste, que la description du format ne nomme pas.
import { afterEach, describe, expect, it, vi } from "vitest";

import { decoderAiff, estAiff } from "./aiff";
import { decoderSansReechantillonner, frequenceDuFichier } from "./frequence-source";
import { bufferVersWavBlob, decoderBlob, decoderFichier } from "./io";

const GAUCHE = [0, 1, -1, 16384, -16384, 32767, -32768, 12345].map((x) => x / 32768);
const DROITE = [100, -200, 300, -400, 500, -600, 700, -800].map((x) => x / 32768);

const FICHIERS: Record<string, string> = {
  "16 bits": "Rk9STQAAAE5BSUZGQ09NTQAAABIAAgAAAAgAEEAOrEQAAAAAAABTU05EAAAAKAAAAAAAAAAAAAAAZAAB/zj//wEsQAD+cMAAAfR///2ogAACvDA5/OA=",
  "24 bits": "Rk9STQAAAF5BSUZGQ09NTQAAABIAAgAAAAgAGEAOrEQAAAAAAABTU05EAAAAOAAAAAAAAAAAAAAAAGQAAAEA/zgA//8AASwAQAAA/nAAwAAAAfQAf/8A/agAgAAAArwAMDkA/OAA",
  "32 bits": "Rk9STQAAAG5BSUZGQ09NTQAAABIAAgAAAAgAIEAOrEQAAAAAAABTU05EAAAASAAAAAAAAAAAAAAAAABkAAAAAQAA/zgAAP//AAABLAAAQAAAAP5wAADAAAAAAfQAAH//AAD9qAAAgAAAAAK8AAAwOQAA/OAAAA==",
  "AIFF-C sowt, 16 bits": "Rk9STQAAAGBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgAEEAOrEQAAAAAAABzb3d0AABTU05EAAAAKAAAAAAAAAAAAABkAAEAOP///ywBAEBw/gDA9AH/f6j9AIC8Ajkw4Pw=",
  "AIFF-C 42n1, 24 bits": "Rk9STQAAAHBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgAGEAOrEQAAAAAAAA0Mm4xAABTU05EAAAAOAAAAAAAAAAAAAAAAGQAAAEAADj/AP//ACwBAABAAHD+AADAAPQBAP9/AKj9AACAALwCADkwAOD8",
  "AIFF-C FL32, flottant": "Rk9STQAAAKBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgAIEAOrEQAAAAAAABGTDMyAABQRUFLAAAAGAAAAAFrJsU7P4AAAAAAAAY8yAAAAAAAB1NTTkQAAABIAAAAAAAAAAAAAAAAO0gAADgAAAC7yAAAuAAAADwWAAA/AAAAvEgAAL8AAAA8egAAP3/+ALyWAAC/gAAAPK8AAD7A5AC8yAAA",
  "AIFF-C FL64, flottant": "Rk9STQAAAOBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgAQEAOrEQAAAAAAABGTDY0AABQRUFLAAAAGAAAAAFrJsU7P4AAAAAAAAY8yAAAAAAAB1NTTkQAAACIAAAAAAAAAAAAAAAAAAAAAD9pAAAAAAAAPwAAAAAAAAC/eQAAAAAAAL8AAAAAAAAAP4LAAAAAAAA/4AAAAAAAAL+JAAAAAAAAv+AAAAAAAAA/j0AAAAAAAD/v/8AAAAAAv5LAAAAAAAC/8AAAAAAAAD+V4AAAAAAAP9gcgAAAAAC/mQAAAAAAAA==",
};
const HUIT_BITS = "Rk9STQAAAD5BSUZGQ09NTQAAABIAAgAAAAgACEAOrEQAAAAAAABTU05EAAAAGAAAAAAAAAAAAAAA//8BQP7AAX/9gAIw/A==";
const ULAW = "Rk9STQAAAFBBSUZDRlZFUgAAAASigFFAQ09NTQAAABgAAgAAAAgACEAOrEQAAAAAAAB1bGF3AABTU05EAAAAGAAAAAAAAAAA//L/a3/kj18P3IBZANWXUg==";

const octetsDe = (base64: string): ArrayBuffer => new Uint8Array(Buffer.from(base64, "base64")).buffer;
const voie = (b: AudioBuffer, c: number) => [...b.getChannelData(c)];

afterEach(() => { vi.unstubAllGlobals(); });

describe("les vrais AIFF", () => {
  it.each(Object.entries(FICHIERS))("%s : CHAQUE ÉCHANTILLON EST EXACT", async (_nom, base64) => {
    const octets = octetsDe(base64);
    expect(estAiff(octets)).toBe(true);
    const b = await decoderAiff(octets, frequenceDuFichier(octets));
    expect([b.numberOfChannels, b.length, b.sampleRate]).toEqual([2, 8, 44100]);
    expect(voie(b, 0)).toEqual(GAUCHE);
    expect(voie(b, 1)).toEqual(DROITE);
  });

  it("8 bits, signés comme l'AIFF les écrit, et non décalés comme le WAV", async () => {
    const octets = octetsDe(HUIT_BITS);
    const b = await decoderAiff(octets, frequenceDuFichier(octets));
    expect(voie(b, 0)).toEqual([0, 0, -1, 64, -64, 127, -128, 48].map((x) => x / 128));
  });
});

describe("ce qui ne se lit pas le dit", () => {
  it("UNE COMPRESSION VÉRITABLE SE NOMME, avec quoi faire", async () => {
    await expect(decoderAiff(octetsDe(ULAW), 44100)).rejects.toThrow("codé en « ulaw », qu'Attic ne lit pas");
  });

  it("SANS BLOC DE SON, OU SANS FRÉQUENCE, le fichier est dit vide, abîmé ou incomplet", async () => {
    const entier = octetsDe(FICHIERS["16 bits"]);
    // L'en-tête et `COMM`, 38 octets, sans `SSND`.
    await expect(decoderAiff(entier.slice(0, 38), 44100)).rejects.toThrow("vide, abîmé ou incomplet");
    await expect(decoderAiff(entier, null)).rejects.toThrow("vide, abîmé ou incomplet");
  });

  it("UN FICHIER COUPÉ REND CE QUI EST LÀ, comme un WAV coupé", async () => {
    const octets = octetsDe(FICHIERS["16 bits"]);
    // Trois trames stéréo en 16 bits après les 54 octets d'en-têtes, et un bout de la quatrième.
    const b = await decoderAiff(octets.slice(0, 54 + 3 * 4 + 1), 44100);
    expect(voie(b, 0)).toEqual(GAUCHE.slice(0, 3));
  });

  it("UN WAV, ET MOINS DE DOUZE OCTETS, ne sont pas des AIFF", async () => {
    const b = new AudioBuffer({ numberOfChannels: 1, length: 4, sampleRate: 44100 });
    expect(estAiff(await bufferVersWavBlob(b).arrayBuffer())).toBe(false);
    expect(estAiff(new ArrayBuffer(4))).toBe(false);
  });
});

describe("les deux points de décodage d'Attic le lisent", () => {
  // LE NAVIGATEUR REFUSE, comme mesuré : si l'un des deux points lui confiait l'AIFF, l'essai tombe.
  const refus = () => Promise.reject(new DOMException("Unable to decode audio data", "EncodingError"));

  it("`decoderBlob` ET `decoderFichier`, donc l'« Entrée audio » et les fichiers lâchés sur le canevas", async () => {
    const ctx = { sampleRate: 48000, decodeAudioData: refus } as unknown as BaseAudioContext;
    vi.stubGlobal("OfflineAudioContext", class { sampleRate: number; decodeAudioData = refus; constructor(_c: number, _l: number, f: number) { this.sampleRate = f; } });
    const octets = octetsDe(FICHIERS["24 bits"]);
    const parBlob = await decoderBlob(new Blob([octets]), ctx);
    const parFichier = await decoderFichier(new File([octets], "prise.aif"), ctx);
    for (const b of [parBlob, parFichier]) {
      expect(b.sampleRate, "la fréquence est celle du fichier, jamais celle de la carte son").toBe(44100);
      expect(voie(b, 0)).toEqual(GAUCHE);
    }
  });

  it("`decoderSansReechantillonner`, donc les collections et les conversions", async () => {
    vi.stubGlobal("OfflineAudioContext", class { sampleRate: number; decodeAudioData = refus; constructor(_c: number, _l: number, f: number) { this.sampleRate = f; } });
    const b = await decoderSansReechantillonner(octetsDe(FICHIERS["AIFF-C sowt, 16 bits"]));
    expect(b.sampleRate).toBe(44100);
    expect(voie(b, 1)).toEqual(DROITE);
  });
});
