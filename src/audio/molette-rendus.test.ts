// audio/molette-rendus.test.ts — Chaque rendu fait entendre la molette d'une note pendant qu'elle sonne.
//
// LE MANQUE, RELEVÉ LE 2026-12-20 : chaque rendu calculait sa fréquence une fois, à l'attaque, et une
// note dont la molette tournait ensuite gardait jusqu'au bout la hauteur de son départ. Chaque cas rend
// un la tenu deux secondes, la molette à +1 demi-ton à une seconde, puis le même la sans molette : la
// première moitié doit rester la même, et la seconde monter de cent cents.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { rendreFmMidi } from "./fm-midi";
import { OPERATEURS, type Operateur } from "./fm-operateurs";
import { rendreSynthe } from "./synthe-soustractif";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { rendreSequence } from "./midi-sequence";
import { rendreAvecEchantillon } from "./generation-echantillon";
import { rendreNotes, type Banque } from "./clavier-banque";
import type { NoteMidi } from "./midi";
import type { ChangementEcart } from "./note";
import { picEnCents } from "./pic-en-cents-essai";

const SR = 44100;
const MOLETTE: readonly ChangementEcart[] = [{ instant: 1, ecart: 1 }];
/** Le la tenu deux secondes, avec la molette ou sans. */
const la = (avec: boolean): NoteMidi => ({ note: 69, velocite: 100, debut: 0, fin: 2, canal: 0, ...(avec ? { molette: MOLETTE } : {}) });

/**
 * La hauteur d'une tranche, en cents au-dessus de 440 Hz, cherchée à vingt cents de `centre` : une
 * recherche plus large coûtait plusieurs secondes par cas. Sans la correction, la seconde moitié reste
 * à zéro, et la mesure cherchée autour de cent bute sur quatre-vingts : le cas reste rouge.
 */
const hauteur = (x: { son: Float32Array; sr: number }, de: number, a: number, centre: number) =>
  picEnCents(x.son.slice(Math.floor(de * x.sr), Math.floor(a * x.sr)), x.sr, 440, centre - 20, centre + 20);

/** Rend avec et sans molette, et dit ce que la molette change à chaque moitié. */
async function ecarts(rendre: (avec: boolean) => Promise<{ son: Float32Array; sr: number }>): Promise<[number, number]> {
  const [avec, sans] = [await rendre(true), await rendre(false)];
  return [
    hauteur(avec, 0.25, 0.75, 0) - hauteur(sans, 0.25, 0.75, 0),
    hauteur(avec, 1.25, 1.75, 100) - hauteur(sans, 1.25, 1.75, 0),
  ];
}
const attendu = ([avant, apres]: [number, number]) => {
  expect(avant).toBe(0);
  expect(Math.abs(apres - 100), `${apres.toFixed(3)} cents`).toBeLessThan(0.5);
};

/** Un sinus de trois secondes à 440 Hz : l'échantillon des lecteurs d'échantillons. */
function sinus(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: 3 * SR, sampleRate: SR });
  const x = b.getChannelData(0);
  for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / SR);
  return b;
}

/** Le même la dans un fichier MIDI : la molette à +1 demi-ton à une seconde, ou au centre. */
function fichier(avec: boolean): Uint8Array {
  const piste = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
    { deltaTime: 960, type: "pitchBend", channel: 0, value: avec ? 4096 : 0 },
    { deltaTime: 960, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
}

describe("les rendus de synthèse suivent la molette", () => {
  it("le synthé FM à six opérateurs", async () => {
    const operateurs: Operateur[] = Array.from({ length: OPERATEURS }, (_, i) => ({ rapport: 1, niveau: i === 0 ? 1 : 0, declin: 100 }));
    const r = { algorithme: "additif", operateurs, retroaction: 0, relachement: 0.3, velociteVolume: 0, velociteIndice: 0, volume: 1 };
    attendu(await ecarts(async (avec) => ({ son: (await rendreFmMidi([la(avec)], new Map(), r, SR)).gauche, sr: SR })));
  });

  it("le synthé soustractif", async () => {
    const r = {
      onde1: "sine", onde2: "square", largeurImpulsion: 0.5, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 0,
      melange: 0, bruit: 0, unisson: 1, desaccordUnisson: 0, largeur: 0, coupure: 20000, resonance: 0, pente: 24, suivi: 0, quantite: 0,
      enveloppeFiltre: { attaque: 0, declin: 0, maintien: 1, relachement: 0 },
      enveloppeVolume: { attaque: 0, declin: 0, maintien: 1, relachement: 0.01 },
      velociteVolume: 0, velociteFiltre: 0, lfoOnde: "sine", lfoVitesse: 1, lfoHauteur: 0, lfoCoupure: 0, volume: 1,
    } as const;
    attendu(await ecarts(async (avec) => ({ son: (await rendreSynthe([la(avec)], new Map(), r, SR, () => 0.5)).gauche, sr: SR })));
  });

  it("la FM d'un fichier MIDI rendu tel quel", async () => {
    attendu(await ecarts(async (avec) => {
      const b = await rendreMidiDepuisBytes(fichier(avec), "FM/Oscillateurs", 80);
      return { son: b.getChannelData(0).slice(), sr: b.sampleRate };
    }));
  });

  it("la FM d'une séquence", async () => {
    attendu(await ecarts(async (avec) => {
      const b = await rendreSequence([la(avec)], "FM/Oscillateurs", 80, undefined);
      return { son: b.getChannelData(0).slice(), sr: b.sampleRate };
    }));
  });
});

describe("les lecteurs d'échantillons suivent la molette", () => {
  it("le rendu d'une séquence avec un échantillon", async () => {
    attendu(await ecarts(async (avec) => ({ son: rendreAvecEchantillon([la(avec)], sinus(), 100, 69).getChannelData(0).slice(), sr: SR })));
  });

  it("une banque de clavier", async () => {
    const zone = { racine: 69, basse: 0, haute: 127, audio: sinus() };
    const banque: Banque = { zones: [zone], racineSource: 69, largeur: 2, noteBasse: 0, noteHaute: 127 } as Banque;
    attendu(await ecarts(async (avec) => ({ son: rendreNotes([la(avec)], banque).getChannelData(0).slice(), sr: SR })));
  });
});
