// audio/soundfont-zone-globale.test.ts — Ce qu'une zone globale écrit, une zone locale l'entend-elle ?
//
// LES DEUX DÉFAUTS QUE CE FICHIER GARDE, relevés le 2026-12-22 contre FluidSynth.
//
//  1. LA ZONE GLOBALE D'UN INSTRUMENT, sa première zone sans échantillon, n'était lue que pour les
//     enveloppes, le filtre et la classe exclusive. Son atténuation (48), sa boucle (54), sa touche
//     d'origine (58), son panoramique (17) et son accord (51, 52) étaient jetés. « Don's Clavinet » de
//     Timbres of Heaven, dont la boucle est écrite là, se taisait après l'attaque, et « Fifth Sawtooth
//     Wave » de FluidR3 sortait dix décibels trop fort.
//  2. LA ZONE GLOBALE D'UN PRESET ajoutait son atténuation, son panoramique et son accord à ceux de la
//     zone locale, au lieu de leur céder la place : 300 centibels en global et 100 en local en jouaient
//     160, là où FluidSynth en joue 40.
//
// LES VALEURS SONT CELLES QUE FLUIDSYNTH 2.6.3 REND sur ces mêmes zones, relevées en points flottants,
// réverbération et chœur coupés. La règle est une : un générateur local REMPLACE le global, même quand
// il vaut zéro ; le global ne vaut que pour une zone qui n'écrit pas le sien. Entre l'instrument et le
// preset, en revanche, les valeurs s'ADDITIONNENT, et le dernier cas le tient.
//
// CE QUI SE COMPARE EST LE SON, et non la structure lue : un champ bien lu que le rendu n'emploierait
// pas laisserait ce fichier vert.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, type ZoneEssai } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;

/** Ce qu'on entend d'une note 69 d'une seconde : centibels sous le témoin, hauteur, côté, tenue après l'échantillon. */
interface Entendu { cB: number; hz: number; cote: "gauche" | "centre" | "droite"; tient: boolean }
const TEMOIN: Entendu = { cB: 0, hz: 441, cote: "centre", tient: false };

/** Nom, zones d'instrument, zones de preset, et ce que FluidSynth fait entendre. La dernière zone porte le son. */
type Cas = readonly [nom: string, instrument: ZoneEssai[], preset: ZoneEssai[], attendu: Partial<Entendu>];
const instrument = (nom: string, globale: ZoneEssai, locale: ZoneEssai, attendu: Partial<Entendu>): Cas => [nom, [globale, locale], [[]], attendu];
const preset = (nom: string, globale: ZoneEssai, locale: ZoneEssai, attendu: Partial<Entendu>): Cas => [nom, [[]], [globale, locale], attendu];

const CAS: readonly Cas[] = [
  ["le témoin, sans rien d'écrit", [[]], [[]], {}],

  instrument("INSTRUMENT, atténuation : la globale vaut", [[48, 300]], [], { cB: 120 }),
  instrument("instrument, atténuation : la locale remplace", [[48, 300]], [[48, 100]], { cB: 40 }),
  instrument("instrument, atténuation : un zéro local remplace", [[48, 300]], [[48, 0]], {}),
  instrument("INSTRUMENT, boucle : la globale vaut, la note tient", [[54, 1]], [], { tient: true }),
  instrument("instrument, boucle : un zéro local la coupe", [[54, 1]], [[54, 0]], {}),
  instrument("instrument, boucle : la locale remplace", [[54, 0]], [[54, 1]], { tient: true }),
  instrument("INSTRUMENT, touche d'origine : la globale vaut", [[58, 57]], [], { hz: 882 }),
  instrument("instrument, touche d'origine : la locale remplace", [[58, 57]], [[58, 64]], { hz: 588.7 }),
  instrument("instrument, touche d'origine : −1 rend celle de l'échantillon", [[58, 57]], [[58, -1]], {}),
  instrument("INSTRUMENT, panoramique : la globale vaut", [[17, -500]], [], { cB: -30, cote: "gauche" }),
  instrument("instrument, panoramique : la locale remplace", [[17, -500]], [[17, 500]], { cB: -30, cote: "droite" }),
  instrument("instrument, panoramique : un zéro local recentre", [[17, -500]], [[17, 0]], {}),
  instrument("INSTRUMENT, demi-tons : la globale vaut", [[51, 12]], [], { hz: 882 }),
  instrument("instrument, demi-tons : la locale remplace", [[51, 12]], [[51, 5]], { hz: 588.7 }),
  instrument("INSTRUMENT, cents : la globale vaut", [[52, 50]], [], { hz: 453.9 }),
  instrument("instrument, cents : la locale remplace", [[52, 50]], [[52, -30]], { hz: 433.4 }),

  preset("preset, atténuation : la globale vaut", [[48, 300]], [], { cB: 120 }),
  preset("PRESET, atténuation : la locale remplace, elle ne s'ajoute pas", [[48, 300]], [[48, 100]], { cB: 40 }),
  preset("preset, atténuation : un zéro local remplace", [[48, 300]], [[48, 0]], {}),
  preset("preset, panoramique : la globale vaut", [[17, -500]], [], { cB: -30, cote: "gauche" }),
  preset("PRESET, panoramique : la locale remplace", [[17, -500]], [[17, 500]], { cB: -30, cote: "droite" }),
  preset("preset, demi-tons : la globale vaut", [[51, 12]], [], { hz: 882 }),
  preset("PRESET, demi-tons : la locale remplace", [[51, 12]], [[51, 5]], { hz: 588.7 }),
  preset("preset, cents : la globale vaut", [[52, 50]], [], { hz: 453.9 }),
  preset("PRESET, cents : la locale remplace", [[52, 50]], [[52, -30]], { hz: 433.4 }),

  ["preset, seule la première zone sans instrument est globale", [[]], [[[48, 300]], [[48, 200]], []], { cB: 120 }],
  ["l'instrument et le preset s'ADDITIONNENT, chacun sa globale : 300 + 100", [[[48, 300]], []], [[[48, 200]], [[48, 100]]], { cB: 160 }],
];

// Une demi-seconde de sinus à 441 Hz, touche d'origine 69, et une boucle sur des périodes entières.
const SINUS = Int16Array.from({ length: SR / 2 }, (_, i) => Math.round(26000 * Math.sin((2 * Math.PI * i) / 100)));
const finir = (zones: ZoneEssai[], dernier: [number, number]): ZoneEssai[] => zones.map((z, k) => (k === zones.length - 1 ? [...z, dernier] : z));
const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: SINUS, taux: SR, noteOriginale: 69, boucle: [2000, 20000] }],
  CAS.map(([, zones], i) => ({ nom: `I${i}`, zones: finir(zones, [53, 0]) })),
  CAS.map(([, , zones], i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: finir(zones, [41, i]) })),
));

const energie = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0) / x.length;

/** La fréquence, par les passages à zéro montants. */
function hauteur(x: Float32Array, sr: number): number {
  const passages: number[] = [];
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) passages.push(i - 1 + x[i - 1] / (x[i - 1] - x[i]));
  return ((passages.length - 1) * sr) / (passages[passages.length - 1] - passages[0]);
}

/** De 0,1 à 0,22 s : l'échantillon joué une octave au-dessus finit à 0,25 s. */
function ecouter(programme: number) {
  const b = rendreAvecSF2(SF2, [{ note: 69, velocite: 127, debut: 0, fin: 1 }], 100, programme, 0, [{ instant: 0, controleur: 7, valeur: 127 }]);
  const part = (canal: number, de: number, a: number) => b.getChannelData(canal).subarray(Math.round(de * b.sampleRate), Math.round(a * b.sampleRate));
  const [gauche, droite] = [part(0, 0.1, 0.22), part(1, 0.1, 0.22)];
  const [g, d] = [energie(gauche), energie(droite)];
  const tard = Math.max(energie(part(0, 0.55, 0.9)), energie(part(1, 0.55, 0.9)));
  return {
    fort: Math.max(g, d), hz: hauteur(g >= d ? gauche : droite, b.sampleRate),
    cote: d < g * 1e-6 ? "gauche" : g < d * 1e-6 ? "droite" : "centre", tient: tard > 1e-6,
  };
}

describe("la zone globale d'un instrument et d'un preset, comme FluidSynth", () => {
  const temoin = ecouter(0);
  it.each(CAS.map(([nom, , , attendu], i) => [nom, { ...TEMOIN, ...attendu }, i] as const))("%s", (_nom, attendu, programme) => {
    const e = ecouter(programme);
    expect({ cote: e.cote, tient: e.tient }).toEqual({ cote: attendu.cote, tient: attendu.tient });
    expect(Math.abs(e.hz - attendu.hz)).toBeLessThan(0.5);
    expect(Math.abs(100 * Math.log10(temoin.fort / e.fort) - attendu.cB)).toBeLessThan(1);
  });
});
