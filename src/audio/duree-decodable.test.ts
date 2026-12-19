// audio/duree-decodable.test.ts — La garde qui dit qu'un fichier est trop long pour être décodé.
//
// LES EN-TÊTES SONT FABRIQUÉS ICI, octet par octet. Éprouver la borne sur un vrai fichier demanderait
// 268 Mo au moins ; on la fait donc jouer par la fréquence du décodeur, qui multiplie la longueur
// comptée : un WAV à 8 kHz décodé à 256 kHz compte trente-deux fois ses échantillons.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ECHANTILLONS_DECODABLES, dureeLisible, longueurDeLEnTete, refusDeLongueur, verifierLongueurDecodable,
} from "./duree-decodable";
import { decoderBlob } from "./io";
import { decoderSansReechantillonner } from "./frequence-source";

const ascii = (o: Uint8Array, p: number, s: string) => { for (let i = 0; i < s.length; i++) o[p + i] = s.charCodeAt(i); };

/** Un WAV dont `presents` blocs sont là, et dont l'en-tête en annonce `annonce` octets (par défaut, ce qui est là). */
function wav(o: { frequence: number; canaux?: number; octetsParEchantillon?: number; presents: number; annonce?: number; tag?: number; rf64?: number }): ArrayBuffer {
  const canaux = o.canaux ?? 1, oe = o.octetsParEchantillon ?? 1, bloc = canaux * oe;
  const ds64 = o.rf64 !== undefined ? 36 : 0;
  const tete = 12 + ds64 + 24 + 8;
  const buf = new ArrayBuffer(tete + o.presents * bloc);
  const u = new Uint8Array(buf), v = new DataView(buf);
  ascii(u, 0, o.rf64 !== undefined ? "RF64" : "RIFF"); v.setUint32(4, 0xffffffff, true); ascii(u, 8, "WAVE");
  let p = 12;
  if (o.rf64 !== undefined) {
    ascii(u, p, "ds64"); v.setUint32(p + 4, 28, true);
    v.setUint32(p + 16, o.rf64 % 2 ** 32, true); v.setUint32(p + 20, Math.floor(o.rf64 / 2 ** 32), true);
    p += 36;
  }
  ascii(u, p, "fmt "); v.setUint32(p + 4, 16, true); v.setUint16(p + 8, o.tag ?? 1, true); v.setUint16(p + 10, canaux, true);
  v.setUint32(p + 12, o.frequence, true); v.setUint32(p + 16, o.frequence * bloc, true); v.setUint16(p + 20, bloc, true);
  v.setUint16(p + 22, oe * 8, true);
  p += 24;
  ascii(u, p, "data"); v.setUint32(p + 4, o.annonce ?? o.presents * bloc, true);
  return buf;
}

/** Le flottant étendu de 80 bits de l'AIFF, pour une fréquence entière. */
function etendu80(v: DataView, p: number, x: number) {
  const e = Math.floor(Math.log2(x));
  v.setUint16(p, 16383 + e, false);
  const mantisse = BigInt(x) << BigInt(63 - e);
  v.setBigUint64(p + 2, mantisse, false);
}

/** Un AIFF réduit à son bloc COMM : la longueur y est écrite, et c'est elle qu'on lit. */
function aiff(frequence: number, echantillons: number, canaux = 2): ArrayBuffer {
  const buf = new ArrayBuffer(12 + 26), u = new Uint8Array(buf), v = new DataView(buf);
  ascii(u, 0, "FORM"); v.setUint32(4, 30, false); ascii(u, 8, "AIFF");
  ascii(u, 12, "COMM"); v.setUint32(16, 18, false); v.setUint16(20, canaux, false);
  v.setUint32(22, echantillons, false); v.setUint16(26, 16, false); etendu80(v, 28, frequence);
  return buf;
}

/** Un FLAC réduit à STREAMINFO. */
function flac(frequence: number, total: number, canaux = 2): ArrayBuffer {
  const buf = new ArrayBuffer(8 + 34), u = new Uint8Array(buf);
  ascii(u, 0, "fLaC"); u[4] = 0x80; u[7] = 34;
  const d = 8;
  u[d + 10] = frequence >> 12; u[d + 11] = (frequence >> 4) & 0xff;
  u[d + 12] = ((frequence & 0x0f) << 4) | ((canaux - 1) << 1);
  u[d + 13] = (15 << 4) | Math.floor(total / 2 ** 32);
  new DataView(buf).setUint32(d + 14, total % 2 ** 32, false);
  return buf;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("la longueur lue dans l'en-tête", () => {
  it("UN WAV PCM : ses blocs, à sa fréquence", () => {
    expect(longueurDeLEnTete(wav({ frequence: 8000, presents: 1000 }))).toEqual({ echantillons: 1000, frequence: 8000 });
    expect(longueurDeLEnTete(wav({ frequence: 44100, canaux: 2, octetsParEchantillon: 2, presents: 300 })))
      .toEqual({ echantillons: 300, frequence: 44100 });
  });

  it("UN EN-TÊTE QUI ANNONCE PLUS QU'IL N'Y A compte ce qui est là, comme le décodeur", () => {
    expect(longueurDeLEnTete(wav({ frequence: 8000, presents: 1000, annonce: 0xffffffff }))?.echantillons).toBe(1000);
  });

  it("UN RF64 prend sa taille dans `ds64` quand `data` porte 0xFFFFFFFF", () => {
    expect(longueurDeLEnTete(wav({ frequence: 8000, presents: 1000, annonce: 0xffffffff, rf64: 600 }))?.echantillons).toBe(600);
  });

  it("UN AIFF et UN FLAC donnent la longueur qu'ils écrivent", () => {
    expect(longueurDeLEnTete(aiff(44100, 7200 * 44100))).toEqual({ echantillons: 7200 * 44100, frequence: 44100 });
    expect(longueurDeLEnTete(flac(48000, 7200 * 48000))).toEqual({ echantillons: 7200 * 48000, frequence: 48000 });
  });

  it("CE QU'ON NE SAIT PAS LIRE PASSE : WAV compressé, FLAC sans total, MP3, trop court", () => {
    expect(longueurDeLEnTete(wav({ frequence: 8000, presents: 10, tag: 2 }))).toBeNull();
    expect(longueurDeLEnTete(flac(48000, 0))).toBeNull();
    expect(longueurDeLEnTete(new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 0, 0]).buffer)).toBeNull();
    expect(longueurDeLEnTete(new ArrayBuffer(4))).toBeNull();
  });
});

describe("la borne", () => {
  it("2²⁸ ÉCHANTILLONS PASSENT, UN DE PLUS EST REFUSÉ, comptés à la fréquence du décodeur", () => {
    const juste = ECHANTILLONS_DECODABLES / 32;
    expect(refusDeLongueur(wav({ frequence: 8000, presents: juste }), 256000)).toBeNull();
    expect(refusDeLongueur(wav({ frequence: 8000, presents: juste + 1 }), 256000)).toMatch(/trop long|décodeur/);
    // Décodé à sa propre fréquence, le même fichier est loin de la borne.
    expect(refusDeLongueur(wav({ frequence: 8000, presents: juste + 1 }), 8000)).toBeNull();
  });

  it("LES POINTS MESURÉS LE 2026-12-13 dans Electron 43 sont rendus tels quels", () => {
    // Stéréo 44,1 kHz : 6 085 s se décodent, 6 090 s non.
    expect(refusDeLongueur(aiff(44100, 6085 * 44100), 44100)).toBeNull();
    expect(refusDeLongueur(aiff(44100, 6090 * 44100), 44100)).not.toBeNull();
    // Un mono de deux heures est refusé : la borne ne dépend pas des canaux…
    expect(refusDeLongueur(aiff(44100, 7200 * 44100, 1), 44100)).not.toBeNull();
    // … et un 8 canaux de 30 min à 48 kHz, 2,76 Go décodé, passe.
    expect(refusDeLongueur(aiff(48000, 1800 * 48000, 8), 48000)).toBeNull();
  });

  it("UN FICHIER RÉÉCHANTILLONNÉ VERS LE HAUT S'ALLONGE : 1 h 35 à 44,1 kHz passe, décodé à 48 kHz non", () => {
    const f = aiff(44100, 5700 * 44100);
    expect(refusDeLongueur(f, 44100)).toBeNull();
    expect(refusDeLongueur(f, 48000)).not.toBeNull();
  });
});

describe("le message", () => {
  it("DIT LA DURÉE DU FICHIER, LA DURÉE POSSIBLE ET LA FRÉQUENCE, en français", () => {
    expect(refusDeLongueur(aiff(44100, 7200 * 44100), 44100)).toBe(
      "Ce fichier dure 2 h 00 min : le décodeur n'en lit pas plus de 1 h 41 min d'un bloc à 44,1 kHz. "
      + "Découpez-le en morceaux plus courts, ou baissez sa fréquence d'échantillonnage, avant de l'ouvrir.");
  });

  it("ET EN ANGLAIS, avec le point décimal", () => {
    vi.stubGlobal("localStorage", { getItem: () => "en" });
    expect(refusDeLongueur(aiff(48000, 7200 * 48000), 48000)).toBe(
      "This file lasts 2 h 00 min: the decoder reads at most 1 h 33 min of it in one piece at 48 kHz. "
      + "Split it into shorter pieces, or lower its sample rate, before opening it.");
    expect(refusDeLongueur(aiff(44100, 7200 * 44100), 44100)).toContain("at 44.1 kHz");
  });

  it("LA BORNE S'ARRONDIT VERS LE BAS, LE FICHIER VERS LE HAUT : ils ne s'affichent jamais égaux", () => {
    expect(dureeLisible(ECHANTILLONS_DECODABLES / 44100, "bas")).toBe("1 h 41 min");
    expect(dureeLisible(6090, "haut")).toBe("1 h 42 min");
    // Et c'est ainsi que le message les écrit, pour un fichier qui ne dépasse que de trois secondes.
    expect(refusDeLongueur(aiff(44100, 6090 * 44100), 44100)).toContain("dure 1 h 42 min : le décodeur n'en lit pas plus de 1 h 41 min");
    expect(dureeLisible(ECHANTILLONS_DECODABLES / 96000, "bas")).toBe("46 min");
    expect(dureeLisible(6.5, "haut")).toBe("6,5 s");
  });
});

describe("les deux décodeurs refusent AVANT `decodeAudioData`", () => {
  it("`decoderBlob` (et donc `decoderFichier`) lève le message et n'appelle pas le décodeur", async () => {
    const decodeAudioData = vi.fn();
    const ctx = { sampleRate: 44100, decodeAudioData } as unknown as BaseAudioContext;
    await expect(decoderBlob(new Blob([aiff(44100, 7200 * 44100)]), ctx)).rejects.toThrow("Ce fichier dure 2 h 00 min");
    expect(decodeAudioData).not.toHaveBeenCalled();
  });

  it("`decoderSansReechantillonner` aussi, à la fréquence du fichier", async () => {
    const decodeAudioData = vi.fn();
    vi.stubGlobal("OfflineAudioContext", class { sampleRate: number; decodeAudioData = decodeAudioData; constructor(_c: number, _l: number, f: number) { this.sampleRate = f; } });
    await expect(decoderSansReechantillonner(aiff(48000, 7200 * 48000))).rejects.toThrow("1 h 33 min");
    expect(decodeAudioData).not.toHaveBeenCalled();
  });

  it("UN FICHIER DANS LA BORNE va au décodeur, et `verifierLongueurDecodable` se tait", async () => {
    // Un FLAC, et non plus un AIFF : depuis le 2026-12-19, l'AIFF ne va plus au décodeur du
    // navigateur, qui le refuse (`aiff.ts`).
    expect(() => verifierLongueurDecodable(flac(44100, 60 * 44100), 44100)).not.toThrow();
    const decodeAudioData = vi.fn(async () => "décodé");
    const ctx = { sampleRate: 44100, decodeAudioData } as unknown as BaseAudioContext;
    await expect(decoderBlob(new Blob([flac(44100, 60 * 44100)]), ctx)).resolves.toBe("décodé");
  });
});
