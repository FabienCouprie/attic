// audio/sf2-fusion-plusieurs.test.ts — Des fichiers .sf2 réunis en un, sur leurs octets, chaque preset à son rang.
//
// CE QUE CE FICHIER TIENT (« Fusion d'un dossier de SoundFont », 2026-12-08).
//  · Trois fichiers réunis d'un coup : chaque preset retenu joue, à son rang neuf, exactement ce
//    qu'il jouait à son rang d'origine dans son fichier. C'est la preuve que les décalages des
//    points, des échantillons et des instruments se cumulent juste d'un fichier au suivant, et que
//    le déplacement ne touche que la banque et le programme.
//  · Un preset retiré par sa place disparaît, et lui seul quand un autre du même fichier porte le
//    même rang.
//  · Le sm24 ne se garde que si chacun des fichiers à points le porte.
//  · Une boucle écrite avant son échantillon garde la boucle que l'original fait jouer à FluidSynth
//    (FM SWEEP, relevé le 2026-12-08) ; une boucle bien formée, ou qui ne finit qu'au-delà de son
//    échantillon, est décalée comme le reste.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { en24Bits, ecrireSF2, plage } from "./sf2-essai";
import { fusionnerPlusieursOctetsSF2, rangsDuFichier } from "./sf2-fusion-octets";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (periode: number, s: number, crete = 8192) => Int16Array.from({ length: Math.round(s * SR) }, (_, i) => Math.round(crete * Math.sin((2 * Math.PI * i) / periode)));

/** Un fichier d'un preset en 0.0, d'un son de la période donnée. */
const seul = (nom: string, periode: number) => ecrireSF2(
  [{ nom, donnees: sinus(periode, 0.4), taux: SR, noteOriginale: 69 }],
  [{ nom, zones: [[[43, plage(0, 127)], [53, 0]]] }],
  [{ nom, programme: 0, banque: 0, zones: [[[41, 0]]] }],
);
/** Un fichier de deux presets, une nappe stéréo en 0.0 et un kit en 128.0. */
const double = () => ecrireSF2(
  [
    { nom: "Nappe L", donnees: sinus(150, 0.5), taux: SR, noteOriginale: 60, type: 4, lien: 1 },
    { nom: "Nappe R", donnees: sinus(150, 0.5, 4096), taux: SR, noteOriginale: 60, type: 2, lien: 0 },
    { nom: "Kick", donnees: sinus(441, 0.3), taux: SR, noteOriginale: 36 },
  ],
  [
    { nom: "Nappe", zones: [[[43, plage(0, 127)], [17, -500], [53, 0]], [[43, plage(0, 127)], [17, 500], [53, 1]]] },
    { nom: "Kick", zones: [[[43, plage(36, 36)], [53, 2]]] },
  ],
  [
    { nom: "Nappe", programme: 0, banque: 0, zones: [[[41, 0]]] },
    { nom: "Standard", programme: 0, banque: 128, zones: [[[41, 1]]] },
  ],
);

const note = (n: number) => [{ note: n, velocite: 100, debut: 0, fin: 0.3 }];
const pareil = (a: AudioBuffer, b: AudioBuffer) => {
  expect(a.length).toBe(b.length);
  for (let c = 0; c < 2; c++) expect(a.getChannelData(c)).toEqual(b.getChannelData(c));
};
const rangs = (o: ArrayBuffer) => rangsDuFichier(o).map((r) => `${r.banque}.${r.programme} ${r.nom}`);

describe("la fusion de plusieurs fichiers sur leurs octets", () => {
  it("FAIT JOUER À CHAQUE PRESET, À SON RANG NEUF, CE QU'IL JOUAIT À SON RANG D'ORIGINE", () => {
    const a = seul("Piano", 100), b = double(), c = seul("Cor", 80);
    const { octets } = fusionnerPlusieursOctetsSF2([
      { octets: a },
      { octets: b, deplaces: new Map([[0, { banque: 1, programme: 0 }], [1, { banque: 128, programme: 1 }]]) },
      { octets: c, deplaces: new Map([[0, { banque: 2, programme: 7 }]]) },
    ], "Dossier");
    const r = analyserSF2(octets);
    expect(r.nom).toBe("Dossier");
    expect(rangs(octets)).toEqual(["0.0 Piano", "1.0 Nappe", "128.1 Standard", "2.7 Cor"]);
    pareil(rendreAvecSF2(r, note(69), 100, 0, 0), rendreAvecSF2(analyserSF2(a), note(69), 100, 0, 0));
    pareil(rendreAvecSF2(r, note(60), 100, 0, 1), rendreAvecSF2(analyserSF2(b), note(60), 100, 0, 0));
    pareil(rendreAvecSF2(r, note(36), 100, 1, 128), rendreAvecSF2(analyserSF2(b), note(36), 100, 0, 128));
    pareil(rendreAvecSF2(r, note(69), 100, 7, 2), rendreAvecSF2(analyserSF2(c), note(69), 100, 0, 0));
    expect(r.echantillons.filter((e) => e.nom.startsWith("Nappe")).map((e) => e.type)).toEqual([4, 2]);
  });

  it("RETIRE UN PRESET PAR SA PLACE, et lui seul quand un autre du même fichier porte le même rang", () => {
    const deuxEnZero = ecrireSF2(
      [{ nom: "Un", donnees: sinus(100, 0.2), taux: SR, noteOriginale: 69 }],
      [{ nom: "Un", zones: [[[53, 0]]] }],
      [{ nom: "Premier", programme: 0, banque: 0, zones: [[[41, 0]]] }, { nom: "Second", programme: 0, banque: 0, zones: [[[41, 0]]] }],
    );
    const { octets } = fusionnerPlusieursOctetsSF2([{ octets: seul("Piano", 100) }, { octets: deuxEnZero, retires: new Set([0]) }], "x");
    expect(rangs(octets)).toEqual(["0.0 Piano", "0.0 Second"]);
  });

  it("NE GARDE LE sm24 QUE SI CHAQUE FICHIER À POINTS LE PORTE", () => {
    const en24 = (o: ArrayBuffer) => en24Bits(o, new Uint8Array(analyserSF2(o).smpl.length).fill(0x7f));
    const tous = fusionnerPlusieursOctetsSF2([{ octets: en24(seul("a", 100)) }, { octets: en24(double()) }, { octets: en24(seul("c", 80)) }], "x");
    expect([tous.sm24Laisse, !!analyserSF2(tous.octets).sm24]).toEqual([false, true]);
    const unSans = fusionnerPlusieursOctetsSF2([{ octets: en24(seul("a", 100)) }, { octets: double() }, { octets: en24(seul("c", 80)) }], "x");
    expect([unSans.sm24Laisse, !!analyserSF2(unSans.octets).sm24]).toEqual([true, false]);
  });

  it("ÉCRIT LA BOUCLE QUE L'ORIGINAL FAIT JOUER quand le décalage en changerait le sens, et décale les autres", () => {
    const n = Math.round(0.4 * SR);
    // Comme FM SWEEP : un début de boucle écrit 500 points avant l'échantillon, 2³² − 500 dans le
    // fichier. FluidSynth l'échange avec la fin, puis ramène la fin, au-delà de `smpl`, à celle de
    // l'échantillon : il boucle les seize derniers points. Décalé tel quel, le début tomberait
    // avant l'échantillon, ramené à son début : presque tout l'échantillon bouclerait.
    const avant = ecrireSF2(
      [
        { nom: "Avant", donnees: sinus(100, 0.4), taux: SR, noteOriginale: 69, boucle: [-500, n - 16] },
        { nom: "Bien", donnees: sinus(100, 0.4), taux: SR, noteOriginale: 69, boucle: [1000, 2000] },
        { nom: "Longue", donnees: sinus(100, 0.4), taux: SR, noteOriginale: 69, boucle: [1000, n + 20] },
      ],
      [{ nom: "x", zones: [[[43, plage(0, 127)], [54, 1], [53, 0]]] }],
      [{ nom: "x", programme: 0, banque: 0, zones: [[[41, 0]]] }],
    );
    const { octets } = fusionnerPlusieursOctetsSF2([{ octets: seul("Piano", 100) }, { octets: avant }], "x");
    const boucles = analyserSF2(octets).echantillons.slice(1).map((e) => [e.nom, e.debutBoucle - e.debut, e.finBoucle - e.debut]);
    expect(boucles).toEqual([["Avant", n - 16, n], ["Bien", 1000, 2000], ["Longue", 1000, n + 20]]);
  });
});
