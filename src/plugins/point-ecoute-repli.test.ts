// plugins/point-ecoute-repli.test.ts — Le point d'écoute MIDI devant un rang absent du SoundFont.
//
// CE QUE CE FICHIER TIENT (défaut relevé le 2026-12-04 sur FluidR3, règle de Fabien du même jour).
//  · Un rang absent s'entend joué par son remplaçant General MIDI, mesuré à sa hauteur, et non par
//    le premier preset du SoundFont d'essai, un « Gun Shot » comme celui de FluidR3.
//  · Le message nomme chaque rang absent, son canal compté de 1, et ce qui l'a joué ; il s'ajoute à
//    celui des presets reçus, et se tait en FM.
//  · Le rendu de séquence joue le même remplaçant, et son message le nomme.
//  · « Sortie MIDI » et « Lecteur MIDI », qui rendent par le même chemin, le disent aussi.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { ecrireSF2, plage } from "../audio/sf2-essai";
import { analyserSF2, type StructureSF2 } from "../audio/soundfont";
import type { SoundFontAttic } from "../audio/soundfont-attic";
import { ctxDEssai } from "../core/contexte-essai";
import { fiches } from "./sorties";

const F = registre.trouverDef("point-ecoute-midi") as unknown as FicheLancable;
const g = globalThis as { __attic_sf2__?: StructureSF2 | null };
afterEach(() => { g.__attic_sf2__ = null; });

/** Un SoundFont d'essai, chaque preset un sinus de période propre : 882, 441, 220,5 et 110,25 Hz à 44,1 kHz. */
const PRESETS = [
  { nom: "Gun Shot", banque: 0, programme: 127, periode: 50 },
  { nom: "Piano", banque: 0, programme: 0, periode: 100 },
  { nom: "Standard", banque: 128, programme: 0, periode: 200 },
  { nom: "TR-808", banque: 128, programme: 25, periode: 400 },
];
function charger(noms: readonly string[]): void {
  const choisis = PRESETS.filter((x) => noms.includes(x.nom));
  const sinusInt = (periode: number) => Int16Array.from({ length: 44100 }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / periode)));
  g.__attic_sf2__ = analyserSF2(ecrireSF2(
    choisis.map((x) => ({ nom: x.nom, donnees: sinusInt(x.periode), taux: 44100, noteOriginale: x.banque >= 128 ? 36 : 69 })),
    choisis.map((x, i) => ({ nom: x.nom, zones: [[[43, plage(0, 127)], [53, i]]] })),
    choisis.map(({ nom, banque, programme }, i) => ({ nom, banque, programme, zones: [[[41, i]]] })),
  ));
}

/** La fréquence d'un son pur, par ses passages à zéro montants, entre deux instants. */
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
}
const la = (banque: number, programme: number) => notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.6 }], 120, 0, banque, programme);
const frappe = () => notesVersFichierMidi([{ note: 36, velocite: 100, debut: 0, fin: 0.6 }], 120, 9);
const nappe = (): SoundFontAttic => ({ presets: [{ nom: "Nappe", banque: 64, programme: 64, relachement: 0.1,
  source: { zones: [{ racine: 69, basse: 0, haute: 127, audio: new AudioBuffer({ numberOfChannels: 1, length: 4800, sampleRate: 48000 }) }],
    racineSource: 69, largeur: 2, noteBasse: 0, noteHaute: 127 } }] });

describe("le point d'écoute MIDI devant un rang absent", () => {
  it("JOUE LE MÊME PROGRAMME EN BANQUE 0, et le message nomme le rang et ce qui le joue", async () => {
    charger(["Gun Shot", "Piano", "Standard"]);
    const r = await lancerFiche(F, {}, { entrees: [la(8, 0), null] });
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(441, 0);
    expect(r.message).toBe("Rang absent du SoundFont : 8.0 au canal 1, joué par 0.0 « Piano »");
  });

  it("JOUE LE PREMIER PRESET À DÉFAUT DE REMPLAÇANT, et le message dit que c'est le premier", async () => {
    charger(["Gun Shot", "Piano", "Standard"]);
    const r = await lancerFiche(F, {}, { entrees: [la(8, 5), null] });
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(882, 0);
    expect(r.message).toBe("Rang absent du SoundFont : 8.5 au canal 1, joué par le premier preset du fichier, 0.127 « Gun Shot »");
  });

  it("JOUE LE KIT 128.0 POUR UN KIT ABSENT, sinon le premier kit, et le dit", async () => {
    charger(["Gun Shot", "Piano", "Standard", "TR-808"]);
    const impose = await lancerFiche(F, { Instrument: 128 * 128 + 40 }, { entrees: [frappe(), null] });
    expect(frequence(impose.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(220.5, 0);
    expect(impose.message).toBe("Rang absent du SoundFont : 128.40 au canal 10, joué par 128.0 « Standard »");
    charger(["Gun Shot", "Piano", "TR-808"]);
    const sansStandard = await lancerFiche(F, {}, { entrees: [frappe(), null] });
    expect(frequence(sansStandard.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(110.25, 0);
    expect(sansStandard.message).toBe("Rang absent du SoundFont : 128.0 au canal 10, joué par 128.25 « TR-808 »");
  });

  it("NOMME LE SYNTHÉTISEUR quand le SoundFont n'a aucun kit", async () => {
    charger(["Gun Shot", "Piano"]);
    const r = await lancerFiche(F, {}, { entrees: [frappe(), null] });
    expect(r.message).toBe("Rang absent du SoundFont : 128.0 au canal 10, joué par le synthétiseur de percussions");
  });

  it("AJOUTE LE MESSAGE À CELUI DES PRESETS REÇUS, et se tait en FM", async () => {
    charger(["Gun Shot", "Piano", "Standard"]);
    const r = await lancerFiche(F, {}, { entrees: [la(8, 0), nappe()] });
    expect(r.message).toBe("1 preset reçu : 64.64 « Nappe » · Rang absent du SoundFont : 8.0 au canal 1, joué par 0.0 « Piano »");
    const fm = await lancerFiche(F, { Synthèse: "FM/Oscillateurs" }, { entrees: [la(8, 0), null] });
    expect(fm.message).toBe("");
  });

  it("SE TAIT QUAND CHAQUE RANG EST DANS LE SOUNDFONT", async () => {
    charger(["Gun Shot", "Piano", "Standard"]);
    expect((await lancerFiche(F, {}, { entrees: [la(0, 0), null] })).message).toBe("");
    expect((await lancerFiche(F, {}, { entrees: [frappe(), null] })).message).toBe("");
  });

  it("LE DIT EN ANGLAIS dans l'interface anglaise", async () => {
    charger(["Gun Shot", "Piano"]);
    const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      value: { getItem: (c: string) => (c === "attic-lang" ? "en" : null), setItem: () => {} }, configurable: true, writable: true,
    });
    try {
      expect((await lancerFiche(F, {}, { entrees: [la(8, 5), null] })).message)
        .toBe("Rank missing from the SoundFont: 8.5 on channel 1, played by the file's first preset, 0.127 « Gun Shot »");
    } finally {
      if (avant) Object.defineProperty(globalThis, "localStorage", avant);
      else delete (globalThis as unknown as Record<string, unknown>).localStorage;
    }
  });
});

describe("le rendu de séquence devant un rang absent", () => {
  it("JOUE ET NOMME LE MÊME PROGRAMME EN BANQUE 0, marqué « (repli) »", async () => {
    charger(["Gun Shot", "Piano"]);
    const S = registre.trouverDef("rendu-sequence") as unknown as FicheLancable;
    const sequence = { notes: [{ note: 69, velocite: 100, debut: 0, fin: 0.6 }] };
    const r = await lancerFiche(S, { Synthèse: "SoundFont", Instrument: 8 * 128 }, { entrees: [sequence] });
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(441, 0);
    expect(r.message).toMatch(/^SoundFont · Piano \(repli\) · /);
  });
});

describe("« Sortie MIDI » et « Lecteur MIDI » devant un rang absent", () => {
  const ATTENDU = "Rang absent du SoundFont : 8.0 au canal 1, joué par 0.0 « Piano »";

  it("« SORTIE MIDI » JOUE LE MÊME PROGRAMME EN BANQUE 0, et le dit", async () => {
    charger(["Gun Shot", "Piano"]);
    const S = registre.trouverDef("sortie-midi") as unknown as FicheLancable;
    const r = await lancerFiche(S, {}, { entrees: [la(8, 0)] });
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(441, 0);
    expect(r.message).toBe(ATTENDU);
    expect((await lancerFiche(S, {}, { entrees: [la(0, 0)] })).message).toBe("");
  });

  it("« LECTEUR MIDI » JOUE LE MÊME PROGRAMME EN BANQUE 0, et le dit", async () => {
    charger(["Gun Shot", "Piano"]);
    const L = fiches.find((f) => f.id === "lecteur-midi")!;
    const lire = (midiFichier: File) => L.executer(ctxDEssai([], {}, { ficheId: "lecteur-midi", data: { midiFichier } }) as never);
    const r = await lire(la(8, 0));
    expect(frequence(r.valeurs[0] as AudioBuffer, 0.05, 0.5)).toBeCloseTo(441, 0);
    expect(r.message).toBe(ATTENDU);
    expect((await lire(la(0, 0))).message).toBeUndefined();
  });
});
