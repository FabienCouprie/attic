// audio/sf2-panoramique-rendu.test.ts — Le panoramique (CC 10) d'un canal place-t-il ses voix comme
// FluidSynth les place ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-11-30 : le rendu SoundFont ignorait le panoramique du
// canal. Un fichier MIDI qui place ses voix dans l'espace sonnait au centre, et les seize styles de
// « Composer à la SoundHelix » n'avaient de largeur que celle des échantillons stéréo du SoundFont.
//
// UN SECOND DÉFAUT, corrigé le 2026-12-24 : les deux côtés se partageaient en racine, √((1 ∓ p) / 2), quand
// FluidSynth lit un quart de sinus. Une voix écartée du centre débordait trop de l'autre côté : à
// CC 10 = 120, la gauche sortait à −12,0 dB au lieu de −20,1 dB.
//
// UN TROISIÈME, corrigé le même jour : un échantillon typé « gauche » ou « droite » sortait tout de ce
// côté, quoi que dise le panoramique de sa zone. FluidSynth ignore ce type, et ne lit que la zone.
//
// Les rapports comparent les deux côtés d'un même rendu, exacts sur toute fenêtre prise dans le palier.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { rendreAvecSF2 } from "./midi-soundfont";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { modulationDePanoramique } from "./sf2-controleurs";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

const SR = 44100;
const sinus = (secondes: number) => Int16Array.from({ length: Math.round(secondes * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
const essai = (pan?: number, type?: 1 | 2 | 4) => analyserSF2(ecrireSF2(
  [{ nom: "Sinus", donnees: sinus(1.2), taux: SR, noteOriginale: 69, type }],
  [{ nom: "Sinus", zones: [[[53, 0], ...(pan === undefined ? [] : [[17, pan] as [number, number]])]] }],
  [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
));
const SF2 = essai();

type Changement = { instant: number; controleur: number; valeur: number };
const rendre = (controleurs?: Changement[], sf2 = SF2) =>
  rendreAvecSF2(sf2, [{ note: 69, velocite: 127, debut: 0, fin: 0.9 }], 100, 0, 0, controleurs);
const efficace = (b: AudioBuffer, canal: number, debut: number, fin: number) => {
  const c = b.getChannelData(canal).subarray(Math.round(debut * b.sampleRate), Math.round(fin * b.sampleRate));
  return Math.sqrt(c.reduce((s, x) => s + x * x, 0) / c.length);
};
/** La droite sous la gauche, en décibels, sur une fenêtre. */
const ecartDb = (b: AudioBuffer, debut = 0.1, fin = 0.35) => 20 * Math.log10(efficace(b, 1, debut, fin) / efficace(b, 0, debut, fin));
const pan = (valeur: number, instant = 0): Changement => ({ instant, controleur: 10, valeur });
/**
 * LES GAINS DE FLUIDSYNTH 2.6.3, relevés le 2026-12-24 sur ce même sinus : la part de gauche et celle de
 * droite, rapportées à une voix portée tout entière par un côté. Ce sont des mesures, et non la formule du
 * rendu : un test qui la recalculerait ne prouverait que son accord avec elle-même.
 */
type Parts = readonly [gauche: number, droite: number];
const RELEVE_CC10: Readonly<Record<number, Parts>> = {
  0: [1, 0], 1: [0.9999, 0.012553], 16: [0.980516, 0.194898], 32: [0.923428, 0.382321], 48: [0.830924, 0.555081],
  63: [0.714282, 0.698736], 64: [0.706552, 0.706552], 65: [0.698736, 0.714282], 80: [0.555081, 0.830924],
  96: [0.382321, 0.923428], 112: [0.194898, 0.980516], 120: [0.0987, 0.994961], 127: [0.006277, 0.999969],
};
const RELEVE_ZONE: Readonly<Record<number, Parts>> = {
  "-500": [1, 0], "-499": [0.999995, 0.001569], "-390": [0.984868, 0.171759], "-50": [0.759845, 0.648911],
  "-1": [0.707661, 0.70544], 1: [0.70544, 0.707661], 250: [0.382321, 0.923428], 499: [0.001569, 0.999995], 500: [0, 1],
};
/** Une zone à 200 et le canal ensemble : la somme, 292,97 à CC 10 = 101 par exemple, se tronque. */
const RELEVE_SOMME: Readonly<Record<number, Parts>> = {
  1: [0.946699, 0.320634], 41: [0.683998, 0.72841], 61: [0.486806, 0.872745], 81: [0.260587, 0.96504], 101: [0.017261, 0.999823],
};
/** L'écart relevé, droite sous gauche, en décibels, pour une valeur de CC 10. */
const attendu = (cc10: number) => 20 * Math.log10(RELEVE_CC10[cc10][1] / RELEVE_CC10[cc10][0]);
/** Le niveau d'une voix portée tout entière par la gauche. */
const PLEIN = efficace(rendre([pan(0)]), 0, 0.1, 0.35);
const parts = (b: AudioBuffer): Parts => [efficace(b, 0, 0.1, 0.35) / PLEIN, efficace(b, 1, 0.1, 0.35) / PLEIN];
const comparer = (b: AudioBuffer, releve: Parts, ou: string) =>
  parts(b).forEach((part, cote) => expect(part, `${ou}, ${cote ? "droite" : "gauche"}`).toBeCloseTo(releve[cote], 4));

describe("le panoramique d'un canal SoundFont", () => {
  it("LA SOURCE SE LIT COMME CHEZ FLUIDSYNTH : −500 à 0, 64 au centre, 127 à 496,1 dixièmes de pour cent", () => {
    expect(modulationDePanoramique(0)).toBe(-500);
    expect(modulationDePanoramique(32)).toBe(-250);
    expect(modulationDePanoramique(64)).toBe(0);
    expect(modulationDePanoramique(96)).toBe(250);
    expect(modulationDePanoramique(127)).toBeCloseTo(496.09375, 6);
  });

  it("UN CANAL QUI N'ÉCRIT RIEN EST AU CENTRE, et son rendu est celui d'un canal écrit à 64", () => {
    const rien = rendre();
    expect(ecartDb(rien)).toBeCloseTo(0, 6);
    expect(Array.from(rendre([pan(64)]).getChannelData(0))).toEqual(Array.from(rien.getChannelData(0)));
  });

  it("LE PANORAMIQUE ÉCRIT PLACE LA VOIX COMME FLUIDSYNTH, de 0 à 127, les deux côtés au dix-millième", () => {
    for (const [valeur, releve] of Object.entries(RELEVE_CC10)) comparer(rendre([pan(Number(valeur))]), releve, `CC 10 = ${valeur}`);
    expect(efficace(rendre([pan(0)]), 1, 0.1, 0.35)).toBe(0);
  });

  it("CELUI D'UNE ZONE SUIT LA MÊME COURBE, de −500 à 500", () => {
    for (const [valeur, releve] of Object.entries(RELEVE_ZONE)) comparer(rendre([], essai(Number(valeur))), releve, `zone à ${valeur}`);
  });

  it("LE TYPE DE L'ÉCHANTILLON, gauche ou droite, NE DÉPLACE RIEN : seule sa zone le place, comme chez FluidSynth", () => {
    // Relevé sur FluidSynth 2.6.3 : à chaque place, un échantillon typé sort comme un échantillon mono.
    for (const [type, nom] of [[2, "droite"], [4, "gauche"]] as const) {
      comparer(rendre([], essai(undefined, type)), RELEVE_CC10[64], `typé ${nom}, sans panoramique`);
      for (const place of [-500, 250, 500]) comparer(rendre([], essai(place, type)), RELEVE_ZONE[place], `typé ${nom}, zone à ${place}`);
      comparer(rendre([pan(32)], essai(undefined, type)), RELEVE_CC10[32], `typé ${nom}, CC 10 = 32`);
    }
  });

  it("LES DEUX S'AJOUTENT, et la somme est bornée à ±500", () => {
    const aDroite = essai(200);
    for (const [valeur, releve] of Object.entries(RELEVE_SOMME)) comparer(rendre([pan(Number(valeur))], aDroite), releve, `zone à 200 et CC 10 = ${valeur}`);
    expect(ecartDb(rendre([pan(32)], essai(250)))).toBeCloseTo(0, 6);
    expect(efficace(rendre([pan(127)], aDroite), 0, 0.1, 0.35)).toBe(0);
  });

  it("UN CHANGEMENT PENDANT LA NOTE LA DÉPLACE, et pas avant son instant", () => {
    const b = rendre([pan(32), pan(96, 0.5)]);
    expect(ecartDb(b, 0.1, 0.45)).toBeCloseTo(attendu(32), 3);
    expect(ecartDb(b, 0.5 + 128 / b.sampleRate, 0.8)).toBeCloseTo(attendu(96), 3);
  });

  it("LA REMISE À ZÉRO (CC 121) GARDE LE PANORAMIQUE, comme chez FluidSynth", () => {
    expect(ecartDb(rendre([pan(32), { instant: 0.05, controleur: 121, valeur: 0 }]), 0.1, 0.35)).toBeCloseTo(attendu(32), 3);
  });

  it("LE PANORAMIQUE D'UN FICHIER MIDI ARRIVE AU RENDU", async () => {
    (globalThis as { __attic_sf2__?: unknown }).__attic_sf2__ = SF2;
    const fichier = (cc10?: number) => {
      const piste = [
        ...(cc10 === undefined ? [] : [{ deltaTime: 0, type: "controller", channel: 0, controllerType: 10, value: cc10 }]),
        { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 127 },
        { deltaTime: 864, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
        { deltaTime: 0, type: "endOfTrack", meta: true },
      ];
      return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
    };
    expect(ecartDb(await rendreMidiDepuisBytes(fichier(), "SoundFont", 100))).toBeCloseTo(0, 6);
    expect(ecartDb(await rendreMidiDepuisBytes(fichier(32), "SoundFont", 100))).toBeCloseTo(attendu(32), 3);
  });
});
