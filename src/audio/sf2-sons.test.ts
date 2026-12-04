// audio/sf2-sons.test.ts — Des sons branchés, faits banque, avant d'être écrits en preset.
import { describe, expect, it } from "vitest";
import type { Banque } from "./clavier-banque";
import { creerAleatoire } from "../core/hasard";
import { banqueDeHauteurs, banqueDeKit, hauteurDuSon, racinesEnDouble } from "./sf2-sons";

const SR = 48000;
function sinus(hz: number, secondes = 0.5): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
function bruit(secondes = 0.5): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0), h = creerAleatoire(7);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * (2 * h() - 1);
  return a;
}

describe("la hauteur d'un son", () => {
  it("SE MESURE sur un son tenu, en note fractionnaire", () => {
    expect(hauteurDuSon(sinus(440))!).toBeCloseTo(69, 1);
    expect(hauteurDuSon(sinus(440 * 2 ** (0.3 / 12)))!).toBeCloseTo(69.3, 1);
  });
  it("NE SE MESURE PAS sur un bruit", () => {
    expect(hauteurDuSon(bruit())).toBeNull();
  });
});

describe("une banque de hauteurs", () => {
  it("POSE CHAQUE SON À SA RACINE, l'écart porté par l'accord, et partage le clavier à mi-chemin", () => {
    const b = banqueDeHauteurs([
      { hauteur: 72, audio: sinus(523.25) }, { hauteur: 48.3, audio: sinus(132) }, { hauteur: 60, audio: sinus(261.63) },
    ]);
    expect(b.zones.map((z) => [z.racine, z.basse, z.haute, z.accord ?? 0])).toEqual([[48, 0, 54, -30], [60, 55, 66, 0], [72, 67, 127, 0]]);
    expect(b.kit).toBeUndefined();
  });
  it("DONNE TOUT LE CLAVIER À UN SON SEUL", () => {
    expect(banqueDeHauteurs([{ hauteur: 64.8, audio: sinus(330) }]).zones.map((z) => [z.racine, z.basse, z.haute, z.accord])).toEqual([[65, 0, 127, 20]]);
  });
  it("NOMME les touches que deux sons prennent", () => {
    expect(racinesEnDouble([60.2, 59.9, 72, 71.6, 48])).toEqual([60, 72]);
    expect(racinesEnDouble([60, 61])).toEqual([]);
  });
});

describe("un kit", () => {
  const base: Banque = {
    zones: [36, 42, 46].map((n) => ({ racine: n, basse: n, haute: n, audio: sinus(100 + n), suitLaTouche: false })),
    racineSource: 36, largeur: 0, noteBasse: 0, noteHaute: 127, kit: true,
  };
  it("POSE CHAQUE SON SUR SA NOTE, sans transposition et d'un coup", () => {
    const { banque, remplacees } = banqueDeKit([{ note: 38, audio: sinus(200) }, { note: 36, audio: sinus(60) }]);
    expect(banque.kit).toBe(true);
    expect(remplacees).toBe(0);
    expect(banque.zones.map((z) => [z.racine, z.basse, z.haute, z.suitLaTouche, z.unCoup])).toEqual([[36, 36, 36, false, true], [38, 38, 38, false, true]]);
  });
  it("GARDE LES ZONES D'UNE BANQUE, sauf celles qu'un son remplace", () => {
    const son = sinus(60);
    const { banque, remplacees } = banqueDeKit([{ note: 36, audio: son }, { note: 38, audio: sinus(200) }], base);
    expect(remplacees).toBe(1);
    expect(banque.zones.map((z) => z.racine)).toEqual([36, 38, 42, 46]);
    expect(banque.zones[0].audio).toBe(son);
  });
});
