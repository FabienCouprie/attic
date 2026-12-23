// audio/soundfont-gain-general.test.ts — À quel niveau sort une note de SoundFont que rien n'atténue ?
//
// CE QUE CE FICHIER GARDE. Le rendu multipliait toute voix par 0,8 quand l'atténuation des zones se jouait
// en entier. Ramenée à quarante pour cent (`PART_D_ATTENUATION`, `soundfont.ts`), elle rendait le General
// MIDI de FluidR3 plus fort de six dixièmes de ce que la banque écrit, 8,4 dB pour son piano, et laissait
// les synthés du compositeur, accordés sur l'ancien niveau, de 3 à 8 dB au-dessous. Fabien a choisi le
// 2026-12-23 de baisser le SoundFont entier de 4,5 dB, puis d'y accorder les synthés.
//
// LA VALEUR EST ÉCRITE ICI EN TOUTES LETTRES : les autres tests lisent `GAIN_GENERAL_SF2`, et la suivraient
// sans rien dire si elle changeait.
import { describe, expect, it } from "vitest";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
/** Un sinus au quart de la pleine échelle. */
const sinus = Int16Array.from({ length: SR / 2 }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const SF2 = analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus, taux: SR, noteOriginale: 69 }],
  [{ nom: "Nu", zones: [[[53, 0]]] }, { nom: "Piano", zones: [[[48, 140], [53, 0]]] }],
  [
    { nom: "Nu", programme: 0, banque: 0, zones: [[[41, 0]]] },
    { nom: "Piano", programme: 1, banque: 0, zones: [[[41, 1]]] },
  ],
));

/** Le niveau d'une note à pleine vélocité, canal ouvert, en décibels sous l'échantillon lui-même, au centre. */
function niveauDb(programme: number): number {
  const b = rendreAvecSF2(SF2, [{ note: 69, velocite: 127, debut: 0, fin: 0.4 }], 100, programme, 0, [{ instant: 0, controleur: 7, valeur: 127 }]);
  const crete = b.getChannelData(0).reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  return 20 * Math.log10(crete / (0.25 * Math.SQRT1_2));
}

describe("le gain général du SoundFont", () => {
  it("UNE NOTE QUE RIEN N'ATTÉNUE SORT 6,44 dB SOUS SON ÉCHANTILLON : les 1,94 dB d'avant, et 4,5 de plus", () => {
    expect(niveauDb(0)).toBeCloseTo(-6.44, 1);
  });

  it("UN INSTRUMENT QUI ÉCRIT 14 dB, comme le piano de FluidR3, SORT 3,9 dB AU-DESSUS DE CE QU'IL SORTAIT AVANT LES DEUX CHANGEMENTS", () => {
    expect(niveauDb(1) - (-1.94 - 14)).toBeCloseTo(3.9, 1);
  });
});
