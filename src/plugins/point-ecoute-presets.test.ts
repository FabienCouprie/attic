// plugins/point-ecoute-presets.test.ts — Le point d'écoute MIDI joue les presets reçus sur son câble.
//
// CE QUE CE FICHIER TIENT (lot 3 des sons d'Attic dans le SoundFont, 2026-12-04).
//  · Un preset mélodique reçu se joue quand le fichier le désigne par sa banque et son programme, et
//    un kit reçu sur le canal 10 quand le réglage « Instrument » l'impose : chaque son à la hauteur
//    attendue, mesurée par ses passages à zéro.
//  · Le SoundFont global n'est pas touché : même objet, mêmes presets, après le rendu.
//  · Un preset chargé que rien ne remplace joue ce qu'il jouait.
//  · Sans câble, le rendu est celui d'avant, à l'échantillon près, et le message ne dit rien.
//  · L'empreinte du câble, qui décide du cache, change avec le preset et pas autrement.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { rendreMidi } from "../audio/midi-montage";
import { ecrireSF2, plage } from "../audio/sf2-essai";
import { analyserSF2, type StructureSF2 } from "../audio/soundfont";
import type { SoundFontAttic } from "../audio/soundfont-attic";
import type { Banque, Zone } from "../audio/clavier-banque";
import { empreinteValeur } from "../core/graphe";

const F = registre.trouverDef("point-ecoute-midi") as unknown as FicheLancable;
const SR = 48000;
const g = globalThis as { __attic_sf2__?: StructureSF2 | null };
afterEach(() => { g.__attic_sf2__ = null; });

function sinus(hz: number, secondes = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
const kit = (notes: Array<[number, number]>): Banque => ({
  zones: notes.map(([racine, hz]): Zone => ({ racine, basse: racine, haute: racine, suitLaTouche: false, unCoup: true, audio: sinus(hz) })),
  racineSource: 36, largeur: 0, noteBasse: 0, noteHaute: 127, kit: true,
});
const recus = (programme = 64): SoundFontAttic => ({ presets: [
  { nom: "Nappe", banque: 64, programme, relachement: 0.1,
    source: { zones: [{ racine: 57, basse: 0, haute: 127, audio: sinus(220) }], racineSource: 57, largeur: 2, noteBasse: 0, noteHaute: 127 } },
  { nom: "Kit Attic", banque: 128, programme: 64, relachement: 0, source: kit([[36, 110], [38, 330]]) },
] });

/** Un SoundFont chargé d'essai : un piano à 441 Hz en 0.0, et un kit Standard en 128.0. */
function chargerBase(): StructureSF2 {
  const sinusInt = (periode: number, s: number) => Int16Array.from({ length: Math.round(s * 44100) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / periode)));
  g.__attic_sf2__ = analyserSF2(ecrireSF2(
    [{ nom: "Piano", donnees: sinusInt(100, 1), taux: 44100, noteOriginale: 69 }, { nom: "Kick", donnees: sinusInt(441, 1), taux: 44100, noteOriginale: 36 }],
    [{ nom: "Piano", zones: [[[43, plage(0, 127)], [53, 0]]] }, { nom: "Kick", zones: [[[43, plage(36, 36)], [53, 1]]] }],
    [{ nom: "Piano", programme: 0, banque: 0, zones: [[[41, 0]]] }, { nom: "Standard", programme: 0, banque: 128, zones: [[[41, 1]]] }],
  ));
  return g.__attic_sf2__;
}

/** La fréquence d'un son pur, par ses passages à zéro montants, entre deux instants. */
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
}
const la = (banque: number, programme: number) => notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.6 }], 120, 0, banque, programme);
const frappes = () => notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.1 }, { note: 38, velocite: 100, debut: 0.5, fin: 0.6 }], 120, 9);

describe("le point d'écoute MIDI et les presets reçus", () => {
  it("JOUE LE PRESET MÉLODIQUE que le fichier désigne par sa banque et son programme", async () => {
    const r = await lancerFiche(F, {}, { entrees: [la(64, 64), recus()] });
    expect(r.levee).toBeNull();
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(440, 0);
    expect(r.message).toBe("2 presets reçus : 64.64 « Nappe », 128.64 « Kit Attic »");
  });

  it("JOUE LE KIT REÇU SUR LE CANAL 10 quand « Instrument » l'impose, chaque frappe à sa note", async () => {
    const r = await lancerFiche(F, { Instrument: 128 * 128 + 64 }, { entrees: [frappes(), recus()] });
    const audio = r.valeurs[0] as AudioBuffer;
    expect(frequence(audio, 0.02, 0.45)).toBeCloseTo(110, 0);
    expect(frequence(audio, 1.05, 1.4)).toBeCloseTo(330, 0);
  });

  it("NE TOUCHE PAS LE SOUNDFONT CHARGÉ, dont le piano joue ce qu'il jouait", async () => {
    const base = chargerBase();
    const presetsAvant = base.presets;
    const r = await lancerFiche(F, {}, { entrees: [la(0, 0), recus()] });
    expect(g.__attic_sf2__).toBe(base);
    expect(base.presets).toBe(presetsAvant);
    expect(base.presets.length).toBe(2);
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(441, 0);
  });

  it("AVEC UN SOUNDFONT CHARGÉ, JOUE LES PRESETS REÇUS et non ses replis", async () => {
    chargerBase();
    // La nappe, 64.64, manque au SoundFont chargé, qui jouerait son premier preset, le piano à 441 Hz.
    const nappe = await lancerFiche(F, {}, { entrees: [la(64, 64), recus()] });
    expect(frequence(nappe.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(440, 0);
    // Le kit 128.64 aussi, où le canal 10 retomberait sur le Standard chargé, à 100 Hz.
    const kitRecu = await lancerFiche(F, { Instrument: 128 * 128 + 64 }, { entrees: [frappes(), recus()] });
    expect(frequence(kitRecu.valeurs[0] as AudioBuffer, 0.02, 0.45)).toBeCloseTo(110, 0);
  });

  it("REND SANS CÂBLE CE QU'IL RENDAIT, à l'échantillon près, sans message", async () => {
    chargerBase();
    const midi = la(0, 0);
    const r = await lancerFiche(F, {}, { entrees: [midi, null] });
    const attendu = await rendreMidi(midi, "SoundFont", 80, -1, -1, { reverbe: 0, taille: 50, duree: 2 });
    expect((r.valeurs[0] as AudioBuffer).getChannelData(0)).toEqual(attendu.getChannelData(0));
    expect(r.message).toBe("");
  });

  it("DIT EN FM que les presets reçus ne sont pas joués", async () => {
    const r = await lancerFiche(F, { Synthèse: "fm" }, { entrees: [la(64, 64), recus()] });
    expect(r.message).toBe("FM : les 2 presets reçus ne servent pas (64.64 « Nappe », 128.64 « Kit Attic »)");
  });

  it("CHANGE L'EMPREINTE DU CÂBLE avec le preset, et pas autrement", () => {
    expect(empreinteValeur(recus(64))).toBe(empreinteValeur(recus(64)));
    expect(empreinteValeur(recus(64))).not.toBe(empreinteValeur(recus(3)));
  });
});
