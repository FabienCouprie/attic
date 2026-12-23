// audio/sf2-velocite-rendu.test.ts — La vélocité d'une note se rend-elle comme FluidSynth la rend ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-11-28 : le rendu SoundFont multipliait l'amplitude
// par `vélocité / 127`, une pente linéaire, soit −5,95 dB à la vélocité 64. FluidSynth applique à toute
// note le modulateur par défaut 8.4.1 de la norme, « vélocité vers l'atténuation », concave, négatif,
// unipolaire, de quantité 960 centibels : 400 · log10(127 / v) centibels, soit −11,90 dB à la
// vélocité 64. Une voix jouée à 50 sous une autre à 100 en sortait de 6,0 dB trop forte.
//
// ET LA VÉLOCITÉ S'AJOUTE AVANT LE BORNAGE de 0 à 1440 centibels : FluidSynth additionne l'instrument,
// le preset et le modulateur, puis borne la somme (`fluid_voice_update_param`, GEN_ATTENUATION). Une
// zone de preset qui retranche 214 centibels, comme « Hawaiian Guitar » de FluidR3, en joue 85,6
// (quarante pour cent, `soundfont.ts`) et avale donc la courbe au-dessus de la vélocité 77. Borner
// d'abord lui rendrait la courbe pleine.
//
// Chaque rapport compare deux rendus de la même note, qui ne diffèrent que par leur gain : il est exact
// sur toute fenêtre, et la fenêtre est prise dans le palier pour que l'extinction n'y entre pas.
import { describe, expect, it } from "vitest";
import { GAIN_GENERAL_SF2, rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));

const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(0.5), taux: SR, noteOriginale: 69 }],
  [{ nom: "Sinus", zones: [[[53, 0]]] }],
  [
    { nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] },
    // Comme « Hawaiian Guitar » (8/26) et « Ukulele » (8/24) de FluidR3 : la somme est négative.
    { nom: "Hawaiian Guitar", programme: 26, banque: 8, zones: [[[48, -214], [41, 0]]] },
    { nom: "Ukulele", programme: 24, banque: 8, zones: [[[48, -12], [41, 0]]] },
  ],
));

/**
 * Le canal est ouvert, CC 7 à 127, pour que la vélocité y soit seule : sans contrôleur écrit, il
 * partirait à CC 7 = 100, 41,52 centibels de plus, qui déplacent le bornage (`sf2-controleurs.ts`).
 */
const OUVERT = [{ instant: 0, controleur: 7, valeur: 127 }];

/** Valeur efficace du canal gauche dans le palier, de 0,1 à 0,35 s. */
function efficace(velocite: number, programme = 0, banque = 0): number {
  const b = rendreAvecSF2(SF2, [{ note: 69, velocite, debut: 0, fin: 0.4 }], 100, programme, banque, OUVERT);
  const c = b.getChannelData(0).subarray(Math.round(0.1 * b.sampleRate), Math.round(0.35 * b.sampleRate));
  return Math.sqrt(c.reduce((s, x) => s + x * x, 0) / c.length);
}
const ecartDb = (velocite: number, programme = 0, banque = 0) =>
  20 * Math.log10(efficace(velocite, programme, banque) / efficace(127, programme, banque));

describe("la vélocité d'une note SoundFont", () => {
  it("SUIT LA COURBE CONCAVE DE FLUIDSYNTH, 40 · log10(127 / v) dB, et non la pente linéaire", () => {
    // FluidSynth, table de `fluid_concave.cpp` × 960 : 41,52, 119,05 et 161,93 centibels.
    expect(ecartDb(100)).toBeCloseTo(-4.152, 2);
    expect(ecartDb(64)).toBeCloseTo(-11.905, 2);
    expect(ecartDb(50)).toBeCloseTo(-16.193, 2);
  });

  it("LAISSE LA VÉLOCITÉ 127 AU NIVEAU D'AVANT : le modulateur y ajoute zéro centibel", () => {
    // Le sinus au quart de la pleine échelle, au gain général, au centre. La crête, et non la valeur efficace :
    // une fenêtre qui ne tient pas un nombre entier de périodes biaise celle-ci de 0,09 dB.
    const b = rendreAvecSF2(SF2, [{ note: 69, velocite: 127, debut: 0, fin: 0.4 }], 100, 0, 0, OUVERT);
    const crete = b.getChannelData(0).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    expect(crete).toBeCloseTo(0.25 * GAIN_GENERAL_SF2 * Math.SQRT1_2, 3);
  });

  it("S'AJOUTE AVANT LE BORNAGE : un preset à −214 cB, 85,6 joués, ne nuance plus rien au-dessus de la vélocité 77", () => {
    expect(ecartDb(100, 26, 8)).toBeCloseTo(0, 2);
    expect(ecartDb(78, 26, 8)).toBeCloseTo(0, 2);
    // 400 · log10(127 / 50) = 161,9 cB, moins 85,6 : 76,3 cB au-dessus du bornage.
    expect(ecartDb(50, 26, 8)).toBeCloseTo(-7.633, 2);
  });

  it("ET UN PRESET À −12 cB, 4,8 JOUÉS, EN PERD LES 4,8 PREMIERS : −15,71 dB à la vélocité 50, et non −16,19", () => {
    expect(ecartDb(50, 24, 8)).toBeCloseTo(-15.713, 2);
  });
});
