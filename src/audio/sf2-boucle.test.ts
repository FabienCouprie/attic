// audio/sf2-boucle.test.ts — La boucle jouée d'un échantillon SoundFont, contre ce que FluidSynth 2.6.3 rend.
//
// Les treize premiers cas de la première suite ont été rendus par FluidSynth 2.6.3 le 2026-12-08 : une
// copie de `FM SWEEP.sf2` dont seule la boucle change, contre la copie qui porte la boucle attendue ici,
// une note 60 tenue quatre secondes, rendu en flottants à 44,1 kHz. Identiques à l'octet dans les treize.
// La lecture fusionnée est celle du fichier réel de la fusion du dossier de validation, au rang 5.4. Les
// cas « avant l'échantillon » viennent d'une copie dont `smpl` commence par mille points de silence, ses
// bornes décalées d'autant, comme la fusion le fait. La seconde suite tient le rendu : une voix joue la
// boucle corrigée, et non celle du fichier.
import { describe, expect, it } from "vitest";
import { AudioBuffer, OfflineAudioContext } from "node-web-audio-api";
import { boucleJouee } from "./sf2-boucle";
import { rendreAvecSF2 } from "./midi-soundfont";
import type { StructureSF2 } from "./soundfont";

globalThis.AudioBuffer = AudioBuffer as unknown as typeof globalThis.AudioBuffer;
globalThis.OfflineAudioContext = OfflineAudioContext as unknown as typeof globalThis.OfflineAudioContext;

/** L'échantillon « ([w0] + w1->w2)->w3 » de FM SWEEP : 96 000 points dans un `smpl` de 96 046. */
const FM_SWEEP = { debut: 0, fin: 96000 };
const POINTS = 96046;
/** Le même, décalé de mille points de silence. */
const DECALE = { debut: 1000, fin: 97000 };
const POINTS_DECALE = 97046;
const moins = (n: number) => (2 ** 32 - n);

describe("la boucle jouée, à la règle de FluidSynth 2.6.3", () => {
  const cas: Array<[string, { debut: number; fin: number }, number, [number, number], [number, number] | null]> = [
    ["FM SWEEP lu de son fichier : début écrit 2³² − 91 887, échangé, fin ramenée", FM_SWEEP, POINTS, [moins(91887), 95984], [95984, 96000]],
    ["FM SWEEP lu d'une fusion : début avant l'échantillon, ramené à son début", { debut: 20905221, fin: 21001221 }, 65640210, [20813334, 21001205], [0, 95984]],
    ["une boucle inversée s'échange", FM_SWEEP, POINTS, [95984, 50000], [50000, 95984]],
    ["une fin au-delà de smpl devient la fin de l'échantillon", FM_SWEEP, POINTS, [50000, 200000], [50000, 96000]],
    ["une fin dans le bourrage de smpl est bornée à la fin", FM_SWEEP, POINTS, [50000, 96010], [50000, 96000]],
    ["un début au-delà de smpl, échangé puis ramené", FM_SWEEP, POINTS, [200000, 95984], [95984, 96000]],
    ["une boucle d'un point ne boucle pas", FM_SWEEP, POINTS, [50000, 50001], null],
    ["une boucle nulle ne boucle pas", FM_SWEEP, POINTS, [50000, 50000], null],
    ["une boucle dans le bourrage, bornée à la fin, ne boucle pas", FM_SWEEP, POINTS, [96005, 96020], null],
    ["(0, 0) sur un échantillon qui ne commence pas à zéro boucle sur tout l'échantillon", DECALE, POINTS_DECALE, [0, 0], [0, 96000]],
    ["une fin avant l'échantillon, échangée, puis le début ramené", DECALE, POINTS_DECALE, [51000, 5], [0, 50000]],
    ["un début avant l'échantillon est ramené à son début", DECALE, POINTS_DECALE, [5, 51000], [0, 50000]],
    ["FM SWEEP décalé : son début reste après sa fin, la boucle reste les seize derniers points", DECALE, POINTS_DECALE, [moins(90887), 96984], [95984, 96000]],
    ["une boucle juste est laissée telle quelle", DECALE, POINTS_DECALE, [1000, 96984], [0, 95984]],
  ];
  for (const [nom, ech, points, [debutBoucle, finBoucle], attendue] of cas) {
    it(nom, () => {
      const b = boucleJouee({ ...ech, debutBoucle, finBoucle }, points);
      expect(b && [b.debut, b.fin]).toEqual(attendue);
    });
  }

  it("LIT SANS SIGNE une boucle donnée négative, comme les 32 bits du fichier", () => {
    expect(boucleJouee({ ...FM_SWEEP, debutBoucle: -91887, finBoucle: 95984 }, POINTS))
      .toEqual(boucleJouee({ ...FM_SWEEP, debutBoucle: moins(91887), finBoucle: 95984 }, POINTS));
  });
});

// ═══ LA VOIX JOUE LA BOUCLE CORRIGÉE ═══
//
// Un échantillon de mille points au milieu d'un `smpl` de douze cents, chaque point distinct, et des
// points voisins non nuls : une lecture hors de l'échantillon, ou une boucle qui n'est pas la bonne, se
// voit au premier tour. Chaque boucle fausse est rendue contre la boucle que la règle donne, écrite juste.
const S = 100, E = 1100, N = 1200;
function structure(debutBoucle: number, finBoucle: number): StructureSF2 {
  const smpl = new Int16Array(N);
  for (let i = 0; i < N; i++) smpl[i] = ((i * 7919) % 20011) - 10005;
  return {
    programme: 0, nom: "boucle", presets: [],
    echantillons: [{ nom: "motif", debut: S, fin: E, debutBoucle, finBoucle, taux: 44100, noteOriginale: 60, correction: 0, type: 1 }],
    instruments: [{ nom: "inst", zones: [{ noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: 0, boucleActive: true }] }],
    smpl, bufferOriginal: smpl.buffer,
  };
}
const rendu = (sf: StructureSF2) => {
  const b = rendreAvecSF2(sf, [{ note: 62, velocite: 127, debut: 0, fin: 0.2 }], 100, 0);
  return [Array.from(b.getChannelData(0)), Array.from(b.getChannelData(1))];
};

describe("le rendu d'une voix SoundFont dont la boucle est fausse", () => {
  const paires: Array<[string, [number, number], [number, number]]> = [
    ["un début écrit négatif, comme FM SWEEP dans son fichier", [moins(91887), 1084], [1084, 1100]],
    ["un début avant l'échantillon, comme FM SWEEP dans une fusion", [50, 1084], [100, 1084]],
    ["une fin au-delà de l'échantillon, comme les Shekeres", [300, 1150], [300, 1100]],
    ["une boucle inversée", [900, 300], [300, 900]],
    ["une boucle d'un point", [500, 501], [100, 100]],
  ];
  for (const [nom, fausse, juste] of paires) {
    it(`JOUE LA BOUCLE DE FLUIDSYNTH : ${nom}`, () => {
      expect(rendu(structure(...fausse))).toEqual(rendu(structure(...juste)));
    });
  }

  it("ET LE CAS VOIT UNE BOUCLE QUI CHANGE : deux boucles justes différentes ne rendent pas pareil", () => {
    expect(rendu(structure(300, 1100))).not.toEqual(rendu(structure(100, 1100)));
  });
});
