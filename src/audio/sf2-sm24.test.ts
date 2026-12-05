// audio/sf2-sm24.test.ts — Un SoundFont en 24 bits joue ses huit bits bas, aux conditions où FluidSynth les joue.
//
// CE QUE CE FICHIER TIENT (2026-12-05, sur l'ordre de Fabien de lire les échantillons `sm24`).
//  · Un point vaut `smpl` + `sm24` / 256, signe compris. Les échantillons d'essai sont constants : un
//    demi-point sur 24 bits doit rendre exactement la moitié d'un point entier sur seize.
//  · Le chunk n'est lu qu'aux conditions mesurées sur FluidSynth 2.6.3 : `ifil` 2.04, et une taille égale
//    au nombre de points arrondi au pair. FluidSynth joue en 16 bits un fichier 2.01, un `sm24` trop court
//    d'un octet ou de moitié, et un `sm24` de taille impaire exacte ; il joue en 24 bits le même à un
//    octet de plus. Ce sont les cas tenus ici.
//  · La fusion d'octets qui le garde écrit 2.04 et la taille paire, et le fichier réuni joue les 24 bits
//    de chaque preset ; la fusion en mémoire (`sf2-fusion.ts`) les fait suivre à leurs points.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { en24Bits, ecrireSF2 } from "./sf2-essai";
import { fusionnerSF2 } from "./sf2-fusion";
import { fusionnerOctetsSF2, renommerOctetsSF2 } from "./sf2-fusion-octets";
import { analyserSF2 } from "./soundfont";

const SR = 44100, PAIR = SR / 2, IMPAIR = SR / 2 - 1;

/** Un fichier d'un échantillon constant à `haut`, de `n` points, joué par le preset 0.`programme`. */
const constant = (haut: number, n = PAIR, programme = 0) => ecrireSF2(
  [{ nom: "Constant", donnees: new Int16Array(n).fill(haut), taux: SR, noteOriginale: 69 }],
  [{ nom: "Constant", zones: [[[53, 0]]] }],
  [{ nom: "Constant", programme, banque: 0, zones: [[[41, 0]]] }],
);
/** Les points du fichier, nuls de fin d'échantillon compris. */
const points = (o: ArrayBuffer) => analyserSF2(o).smpl.length;
/** `taille` octets bas, `octet` sur les `n` points de l'échantillon et zéro sur les nuls qui le suivent. */
const bas = (octet: number, n: number, taille: number) => {
  const b = new Uint8Array(taille);
  b.fill(octet, 0, n);
  return b;
};
/** Le fichier en 24 bits, un octet bas par point : la taille que FluidSynth entend. */
const vingtQuatre = (haut: number, octet: number, n = PAIR, programme = 0) => {
  const o = constant(haut, n, programme), p = points(o);
  return en24Bits(o, bas(octet, n, p + (p % 2)));
};

const note = [{ note: 69, velocite: 100, debut: 0, fin: 0.3 }];
const rendu = (o: ArrayBuffer | ReturnType<typeof analyserSF2>, programme = 0) =>
  rendreAvecSF2(o instanceof ArrayBuffer ? analyserSF2(o) : o, note, 100, programme, 0).getChannelData(0);
const crete = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe("un SoundFont en 24 bits", () => {
  it("UN POINT VAUT smpl + sm24 / 256, SIGNE COMPRIS : le demi-point rend la moitié du point entier", () => {
    const un = rendu(constant(1));
    expect(crete(un)).toBeGreaterThan(0);
    expect(Array.from(rendu(vingtQuatre(0, 128)))).toEqual(Array.from(un, (x) => x / 2));
    // −1 et 255/256 font −1/256 : le point bas est sans signe, le haut porte le signe.
    expect(Array.from(rendu(vingtQuatre(-1, 255)))).toEqual(Array.from(rendu(constant(-1)), (x) => x / 256));
  });

  it("LE sm24 N'EST LU QU'AUX CONDITIONS DE FLUIDSYNTH : version 2.04, taille des points arrondie au pair", () => {
    const f = constant(0), p = points(f);
    expect(p % 2).toBe(0);
    expect(analyserSF2(en24Bits(f, bas(128, PAIR, p))).sm24?.length).toBe(p);
    expect(analyserSF2(en24Bits(f, bas(128, PAIR, p), 1)).sm24).toBeUndefined();
    expect(analyserSF2(en24Bits(f, bas(128, PAIR, p - 1))).sm24).toBeUndefined();
    expect(analyserSF2(en24Bits(f, bas(128, PAIR, p / 2))).sm24).toBeUndefined();
    // Un nombre impair de points : la taille exacte est ignorée, un octet de plus est lu.
    const g = constant(0, IMPAIR), q = points(g);
    expect(q % 2).toBe(1);
    expect(analyserSF2(en24Bits(g, bas(128, IMPAIR, q))).sm24).toBeUndefined();
    expect(analyserSF2(en24Bits(g, bas(128, IMPAIR, q + 1))).sm24?.length).toBe(q);
    // Ignoré, il ne s'entend pas : le fichier 2.01 joue ses seize bits, ici le silence.
    expect(crete(rendu(en24Bits(f, bas(128, PAIR, p), 1)))).toBe(0);
  });

  it("LA FUSION D'OCTETS QUI LE GARDE ÉCRIT 2.04 ET LA TAILLE PAIRE, et chaque preset réuni joue ses 24 bits", () => {
    const a = vingtQuatre(0, 128, IMPAIR, 0), b = vingtQuatre(0, 64, PAIR, 1);
    const { octets, sm24Laisse } = fusionnerOctetsSF2(a, b, { nom: "Réunion" });
    const reunie = analyserSF2(octets);
    expect(sm24Laisse).toBe(false);
    expect(reunie.sm24?.length).toBe(points(a) + points(b));
    for (const [seul, programme] of [[a, 0], [b, 1]] as const) {
      const attendu = rendu(seul, programme);
      expect(crete(attendu)).toBeGreaterThan(0);
      expect(Array.from(rendu(reunie, programme))).toEqual(Array.from(attendu));
    }
    expect(analyserSF2(renommerOctetsSF2(a, "Autre")).sm24?.length).toBe(points(a));
  });

  it("UN sm24 QU'AUCUN LECTEUR N'ENTEND N'EST PAS GARDÉ : une fusion ne fait pas entendre ce que le fichier taisait", () => {
    const sourd = en24Bits(constant(0), bas(128, PAIR, points(constant(0))), 1);
    const renomme = renommerOctetsSF2(sourd, "Autre");
    expect(analyserSF2(renomme).sm24).toBeUndefined();
    expect(crete(rendu(renomme))).toBe(0);
    expect(fusionnerOctetsSF2(sourd, constant(0, PAIR, 1), { nom: "x" }).sm24Laisse).toBe(false);
  });

  it("LA FUSION EN MÉMOIRE FAIT SUIVRE LES HUIT BITS BAS de l'ajout à ses points", () => {
    const ajout = analyserSF2(vingtQuatre(0, 128, PAIR, 1));
    const reunie = fusionnerSF2(analyserSF2(constant(1)), ajout);
    const attendu = rendu(ajout, 1);
    expect(crete(attendu)).toBeGreaterThan(0);
    expect(Array.from(rendu(reunie, 1))).toEqual(Array.from(attendu));
  });
});
