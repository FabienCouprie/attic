// audio/sf2-repli.test.ts — Le preset qui joue un rang absent du SoundFont.
//
// CE QUE CE FICHIER TIENT (défaut relevé le 2026-12-04 sur FluidR3, règle de Fabien du même jour).
//  · Un rang mélodique absent joue le même programme en banque 0, et non le premier preset.
//  · Un kit absent joue le kit 128.0, sinon le kit de plus petit programme, quel que soit l'ordre.
//  · Le premier preset ne sert qu'à défaut de tout cela.
//  · La recherche des zones joue ce remplaçant, et le canal dix tombe sur le même kit que sa voie.
import { describe, expect, it } from "vitest";
import { presetDuRang } from "./sf2-repli";
import { rangDemande, voieDuCanal } from "./midi-canal-percussion";
import { ecrireSF2, plage } from "./sf2-essai";
import { analyserSF2, chercherZonesInstrument } from "./soundfont";

const p = (banque: number, programme: number, nom = `${banque}.${programme}`) => ({ banque, programme, nom });
const GUN = p(0, 127, "Gun Shot"), PIANO = p(0, 0, "Piano"), SAX = p(0, 64, "Sax");
const STANDARD = p(128, 0, "Standard"), TR808 = p(128, 25, "TR-808"), JAZZ = p(128, 32, "Jazz");

describe("le remplaçant General MIDI d'un rang absent", () => {
  it("UN RANG PRÉSENT SE JOUE LUI-MÊME, sans repli", () => {
    expect(presetDuRang([GUN, PIANO], 0, 0)).toEqual({ preset: PIANO, repli: null });
  });

  it("UN RANG MÉLODIQUE ABSENT JOUE LE MÊME PROGRAMME EN BANQUE 0, et non le premier preset", () => {
    expect(presetDuRang([GUN, PIANO, SAX], 64, 64)).toEqual({ preset: SAX, repli: "banque-0" });
    expect(presetDuRang([GUN, PIANO, SAX], 0, 1)).toEqual({ preset: PIANO, repli: "banque-0" });
  });

  it("UN KIT ABSENT JOUE LE KIT 128.0, sinon le kit de plus petit programme", () => {
    expect(presetDuRang([GUN, JAZZ, STANDARD], 64, 128)).toEqual({ preset: STANDARD, repli: "kit-0" });
    expect(presetDuRang([GUN, JAZZ, TR808], 64, 128)).toEqual({ preset: TR808, repli: "premier-kit" });
    expect(presetDuRang([GUN, JAZZ, TR808], 0, 129)).toEqual({ preset: TR808, repli: "premier-kit" });
  });

  it("LE PREMIER PRESET NE SERT QU'À DÉFAUT de tout remplaçant General MIDI", () => {
    expect(presetDuRang([GUN, PIANO], 5, 8)).toEqual({ preset: GUN, repli: "premier" });
    expect(presetDuRang([GUN, PIANO], 0, 128)).toEqual({ preset: GUN, repli: "premier" });
    expect(presetDuRang([], 0, 0)).toEqual({ preset: undefined, repli: null });
  });

  it("AU CANAL DIX, LE RANG DEMANDÉ SE RÉSOUT EN LE KIT QUE SA VOIE JOUE", () => {
    for (const presets of [[GUN, JAZZ, STANDARD], [GUN, JAZZ, TR808], [JAZZ, TR808, PIANO]]) {
      for (const duFichier of [p(0, 0), p(0, 40), p(130, 32), p(128, 32)]) {
        const voie = voieDuCanal(presets, 9, duFichier);
        const { preset } = presetDuRang(presets, rangDemande(9, duFichier).programme, rangDemande(9, duFichier).banque);
        expect(voie).toEqual({ voie: "soundfont", programme: preset?.programme, banque: preset?.banque });
      }
    }
  });
});

describe("la recherche des zones", () => {
  it("JOUE LE REMPLAÇANT GENERAL MIDI, et non le coup de feu du premier preset", () => {
    const son = (nom: string) => ({ nom, donnees: new Int16Array(4410).fill(1000), taux: 44100, noteOriginale: 69 });
    const sf = analyserSF2(ecrireSF2(
      [son("Gun"), son("Piano"), son("Sax")],
      [0, 1, 2].map((i) => ({ nom: ["Gun", "Piano", "Sax"][i], zones: [[[43, plage(0, 127)], [53, i]]] })),
      [GUN, PIANO, SAX].map((x, i) => ({ ...x, zones: [[[41, i]]] })),
    ));
    expect(sf.presets[0].nom).toBe("Gun Shot");
    expect(chercherZonesInstrument(sf, 69, 100, 64, 8)[0].echantillon.nom).toBe("Sax");
    expect(chercherZonesInstrument(sf, 69, 100, 0, 1)[0].echantillon.nom).toBe("Piano");
    expect(chercherZonesInstrument(sf, 69, 100, 5, 8)[0].echantillon.nom).toBe("Gun");
  });
});
