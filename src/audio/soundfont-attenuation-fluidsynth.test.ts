// audio/soundfont-attenuation-fluidsynth.test.ts — L'atténuation écrite dans un SoundFont sonne-t-elle comme dans FluidSynth ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-22 : l'atténuation des zones (générateur 48)
// était appliquée en entier. Le matériel E-mu, sur lequel les banques se règlent, n'en applique que
// quarante pour cent, et FluidSynth le suit. La même note jouée sur 119 instruments de FluidR3 sortait
// d'Attic 4,5 dB trop fort quand le fichier n'écrit rien, et 10,5 dB trop bas quand il écrit 20 dB ou
// plus : quinze décibels de déséquilibre entre deux instruments d'une même banque.
//
// LES VALEURS SONT CELLES QUE FLUIDSYNTH 2.6.3 REND sur ce même fichier d'essai, relevées en points
// flottants, réverbération et chœur coupés, en centibels sous la première ligne. Il lit sa table à
// l'entier tronqué, d'où la tolérance d'un centibel.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;

/** Atténuation écrite par l'instrument, par le preset, vélocité, CC 7, puis les centibels de FluidSynth. */
const RELEVE: ReadonlyArray<readonly [string, number, number, number, number, number]> = [
  ["rien d'écrit", 0, 0, 127, 127, 0],
  ["l'instrument seul", 300, 0, 127, 127, 120],
  ["le preset seul", 0, 300, 127, 127, 120],
  ["les deux", 200, 100, 127, 127, 120],
  ["un preset qui retranche", 300, -214, 127, 127, 34],
  ["une somme négative, qui ne devient pas un gain", -100, 0, 127, 127, 0],
  ["un instrument négatif sous un preset positif", -100, 300, 127, 127, 80],
  ["la vélocité 64, en entier", 0, 0, 64, 127, 119],
  ["la vélocité 64 sur 300 écrits", 300, 0, 64, 127, 239],
  ["la vélocité 64 sur −214 écrits", 0, -214, 64, 127, 33],
  ["CC 7 à 64, en entier", 0, 0, 127, 64, 119],
  ["CC 7 à 64 sur 300 écrits", 300, 0, 127, 64, 239],
  ["CC 7 à 64 sur −214 écrits", -214, 0, 127, 64, 33],
  ["plus que le plafond écrit d'un seul côté", 2000, 0, 127, 127, 800],
  ["plus que le plafond écrit à deux", 1000, 1000, 127, 127, 800],
];

const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: Int16Array.from({ length: SR / 2 }, (_, i) => Math.round(26000 * Math.sin((2 * Math.PI * i) / 100))), taux: SR, noteOriginale: 69 }],
  RELEVE.map(([, instrument], i) => ({ nom: `I${i}`, zones: [[[48, instrument], [53, 0]]] })),
  RELEVE.map(([, , preset], i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: [[[48, preset], [41, i]]] })),
));

/** Valeur efficace du palier, de 0,1 à 0,35 s, en centibels. */
function centibels(programme: number, velocite: number, cc7: number): number {
  const b = rendreAvecSF2(SF2, [{ note: 69, velocite, debut: 0, fin: 0.4 }], 100, programme, 0, [{ instant: 0, controleur: 7, valeur: cc7 }]);
  const c = b.getChannelData(0).subarray(Math.round(0.1 * b.sampleRate), Math.round(0.35 * b.sampleRate));
  return 100 * Math.log10(c.reduce((s, x) => s + x * x, 0) / c.length);
}

describe("l'atténuation des zones, à quarante pour cent comme FluidSynth", () => {
  const plein = centibels(0, 127, 127);
  it.each(RELEVE.map((r, i) => [...r, i] as const))("%s : instrument %i, preset %i, vélocité %i, CC 7 %i, %i centibels", (_nom, _i, _p, velocite, cc7, attendu, programme) => {
    expect(Math.abs(plein - centibels(programme, velocite, cc7) - attendu)).toBeLessThan(1);
  });
});
