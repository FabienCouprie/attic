// audio/mp3-canaux.test.ts — Un MP3 dit ce qu'il fait des canaux qu'il ne peut pas porter.
//
// ═══ LE DÉFAUT, RELEVÉ PAR UNE REVUE LE 2026-12-22 ═══
//
// Un MP3 porte deux canaux au plus. L'encodage prenait les deux premiers du tampon et ne disait rien
// des autres : d'un 5.1, le fichier gardait la gauche et la droite, et perdait le centre, les arrières
// et le grave. Rien ne distinguait ce fichier d'une conversion réussie.
//
// CE QUE CES CAS EXIGENT : un son dont la disposition est déclarée se replie en deux voies où chaque
// canal s'entend ; un son sans disposition est refusé par un message qui dit son nombre de canaux ;
// un mono et une stéréo passent tels quels.
import "node-web-audio-api/polyfill.js";

import { describe, expect, it } from "vitest";
import { traduireDans } from "../i18n";
import { bufferVersMp3Blob, decoderBlob, voiesPourMp3 } from "./io";
import { etiqueter } from "./multicanal";

const FREQUENCE = 44100;
const LONGUEUR = 4410;

/** Un tampon de `canaux` voies, muet sauf celles de `sonores`, qui portent une sinusoïde d'amplitude `niveau`. */
function tampon(canaux: number, sonores: number[], niveau = 0.5, frequence = FREQUENCE): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: canaux, length: Math.round((LONGUEUR * frequence) / FREQUENCE), sampleRate: frequence });
  for (const c of sonores) {
    const v = b.getChannelData(c);
    for (let i = 0; i < v.length; i++) v[i] = niveau * Math.sin((2 * Math.PI * 440 * i) / frequence);
  }
  return b;
}
const crete = (v: Float32Array) => v.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

/** Le mode de canaux de la première trame d'un MP3, après son étiquette ID3v2 : « mono » ou « deux ». */
async function modeDuMp3(blob: Blob): Promise<string> {
  const o = new Uint8Array(await blob.arrayBuffer());
  let debut = 0;
  if (o[0] === 0x49 && o[1] === 0x44 && o[2] === 0x33) debut = 10 + ((o[6] & 0x7f) << 21 | (o[7] & 0x7f) << 14 | (o[8] & 0x7f) << 7 | (o[9] & 0x7f));
  for (let i = debut; i + 3 < o.length; i++) {
    if (o[i] === 0xff && (o[i + 1] & 0xe0) === 0xe0) return (o[i + 3] >> 6) === 3 ? "mono" : "deux";
  }
  return "aucune trame";
}

describe("les voies qu'un MP3 écrit", () => {
  // Les canaux d'un 5.1, dans l'ordre du fichier : L, R, C, LFE, Ls, Rs.
  const C = 2, LFE = 3, LS = 4, RS = 5;

  it("UN MONO ET UNE STÉRÉO PASSENT TELS QUELS", () => {
    const mono = tampon(1, [0]);
    expect(voiesPourMp3(mono)).toHaveLength(1);
    expect(Array.from(voiesPourMp3(mono)[0])).toEqual(Array.from(mono.getChannelData(0)));
    const stereo = tampon(2, [1]);
    const voies = voiesPourMp3(stereo);
    expect(voies).toHaveLength(2);
    expect([crete(voies[0]), crete(voies[1])]).toEqual([0, crete(stereo.getChannelData(1))]);
  });

  it("LE CENTRE D'UN 5.1 S'ENTEND DES DEUX CÔTÉS, à parts égales : il était perdu", () => {
    const voies = voiesPourMp3(etiqueter(tampon(6, [C]), "5.1"));
    expect(voies).toHaveLength(2);
    expect(crete(voies[0]), "le centre manque à gauche").toBeGreaterThan(0.1);
    expect(crete(voies[0])).toBeCloseTo(crete(voies[1]), 6);
  });

  it("UN ARRIÈRE S'ENTEND DE SON CÔTÉ, et le grave des deux", () => {
    const gauche = voiesPourMp3(etiqueter(tampon(6, [LS]), "5.1"));
    expect(crete(gauche[0]), "l'arrière gauche manque à gauche").toBeGreaterThan(0.1);
    expect(crete(gauche[0])).toBeGreaterThan(crete(gauche[1]) * 2);
    const droite = voiesPourMp3(etiqueter(tampon(6, [RS]), "5.1"));
    expect(crete(droite[1])).toBeGreaterThan(crete(droite[0]) * 2);
    const grave = voiesPourMp3(etiqueter(tampon(6, [LFE]), "5.1"));
    expect(crete(grave[0])).toBeCloseTo(0.25, 5);
    expect(crete(grave[1])).toBeCloseTo(0.25, 5);
  });

  it("UN REPLIEMENT QUI DÉPASSERAIT LE PLEIN CALIBRE EST RAMENÉ SOUS LUI, les deux voies ensemble", () => {
    const plein = voiesPourMp3(etiqueter(tampon(6, [0, 1, 2, 3, 4, 5], 1), "5.1"));
    expect(Math.max(crete(plein[0]), crete(plein[1]))).toBeCloseTo(0.99, 5);
    // ET CE QUI NE DÉPASSE PAS N'EST PAS TOUCHÉ : la gauche seule d'un 5.1 garde son niveau.
    const seule = voiesPourMp3(etiqueter(tampon(6, [0], 0.5), "5.1"));
    expect(crete(seule[0])).toBeCloseTo(0.5, 2);
  });

  it("UN CHAMP AMBISONIQUE DÉCLARÉ SE REPLIE AUSSI", () => {
    const voies = voiesPourMp3(etiqueter(tampon(4, [0]), "foa"));
    expect(voies).toHaveLength(2);
    expect(crete(voies[0])).toBeGreaterThan(0.01);
    expect(crete(voies[0])).toBeCloseTo(crete(voies[1]), 6);
  });

  it("SANS DISPOSITION, OU SOUS UNE DISPOSITION D'UN AUTRE NOMBRE DE CANAUX, LE REFUS DIT COMBIEN", () => {
    expect(() => voiesPourMp3(tampon(4, [0]))).toThrow(/^Un MP3 porte deux canaux au plus, et ce son en a 4, sans disposition déclarée/);
    expect(() => voiesPourMp3(etiqueter(tampon(8, [0]), "5.1"))).toThrow(/ce son en a 8/);
    // ET L'ANGLAIS A SA PHRASE, avec le même nombre à la même place.
    expect(traduireDans("en", "erreur.mp3.canaux_var_0")).toMatch(/^An MP3 holds two channels at most, and this sound has \{__VAR_0__\}, with no declared layout/);
  });
});

describe("le fichier MP3", () => {
  it("D'UN 5.1 DÉCLARÉ, EST UNE STÉRÉO ; d'un mono, un mono", async () => {
    const blob = await bufferVersMp3Blob(etiqueter(tampon(6, [2]), "5.1"), 128);
    expect(blob.type).toBe("audio/mpeg");
    expect(await modeDuMp3(blob)).toBe("deux");
    expect(await modeDuMp3(await bufferVersMp3Blob(tampon(1, [0]), 128))).toBe("mono");
  });

  // LE CAS QUI VOIT LE DÉFAUT DANS LE FICHIER LUI-MÊME : le cas précédent ne lit que l'en-tête, et un
  // fichier fait des deux premiers canaux était déjà une stéréo. Ici seul le centre sonne : le fichier
  // d'avant, relu, était muet.
  it("ET LE CENTRE D'UN 5.1 S'ENTEND DANS LE FICHIER RELU, des deux côtés : il n'y était pas", async () => {
    const blob = await bufferVersMp3Blob(etiqueter(tampon(6, [2]), "5.1"), 128);
    const relu = await decoderBlob(blob, new OfflineAudioContext(2, 1, FREQUENCE));
    expect(relu.numberOfChannels).toBe(2);
    expect(crete(relu.getChannelData(0)), "le centre manque à gauche du fichier").toBeGreaterThan(0.1);
    expect(crete(relu.getChannelData(1)), "le centre manque à droite du fichier").toBeGreaterThan(0.1);
    // LE TÉMOIN : la gauche seule d'un 5.1 ne passe pas à droite, le relecteur ne rend pas la même chose partout.
    const gauche = await decoderBlob(await bufferVersMp3Blob(etiqueter(tampon(6, [0]), "5.1"), 128), new OfflineAudioContext(2, 1, FREQUENCE));
    expect(crete(gauche.getChannelData(0))).toBeGreaterThan(0.1);
    expect(crete(gauche.getChannelData(1))).toBeLessThan(0.05);
  });

  it("LA DISPOSITION SURVIT AU CHANGEMENT DE FRÉQUENCE : un 5.1 à 96 kHz n'est pas refusé", async () => {
    const blob = await bufferVersMp3Blob(etiqueter(tampon(6, [2], 0.5, 96000), "5.1"), 128);
    expect(await modeDuMp3(blob)).toBe("deux");
  });

  it("SANS DISPOSITION, RIEN N'EST ÉCRIT, et le refus garde ses mots", async () => {
    await expect(bufferVersMp3Blob(tampon(6, [2]), 128)).rejects.toThrow(/^Un MP3 porte deux canaux au plus, et ce son en a 6/);
  });
});
