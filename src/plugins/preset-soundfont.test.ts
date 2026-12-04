// plugins/preset-soundfont.test.ts — « Preset SoundFont » lancé par le chemin du moteur.
//
// CE QUE CE FICHIER TIENT. Chaque réglage agit sur le preset écrit : « Mode », « Numéro de banque »,
// « Programme », « Relâchement », une « Note du son ». Le preset rendu se joue par le rendu
// SoundFont, sur le fichier écrit et relu, et chaque frappe ou zone y fait entendre le son branché à
// sa place. Les refus disent leur cause. La chaîne garde les presets d'amont.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { rendreAvecSF2 } from "../audio/midi-soundfont";
import { estSoundFontAttic, type SoundFontAttic } from "../audio/soundfont-attic";
import { structureDe } from "../audio/soundfont-attic-ecrit";
import { banqueDEssai, soundFontDEssai } from "../audio/valeurs-essai";
import { sonDEssai } from "../audio/lancer-fiche";

const F = registre.trouverDef("preset-soundfont") as unknown as FicheLancable;
const SR = 48000;
function sinus(hz: number, secondes = 0.6): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.exp((-3 * i) / SR) * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
/** Les dix entrées : « SoundFont », « Banque », puis « Son 1 » à « Son 8 ». */
const entrees = (o: { amont?: SoundFontAttic; banque?: unknown; sons?: AudioBuffer[] } = {}) =>
  [o.amont ?? null, o.banque ?? null, ...Array.from({ length: 8 }, (_, i) => o.sons?.[i] ?? null)];

/** La fréquence d'un son pur, par ses passages à zéro montants. */
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
}
const presetDe = (v: unknown) => { expect(estSoundFontAttic(v)).toBe(true); return v as SoundFontAttic; };

describe("en « Batterie »", () => {
  it("FAIT UN KIT DE LA BANQUE 128, chaque son sur la note de son réglage, et le rendu le joue", async () => {
    const r = await lancerFiche(F, { Mode: "batterie" }, { entrees: entrees({ sons: [sinus(100), sinus(300)] }) });
    expect(r.levee).toBeNull();
    const sf = presetDe(r.valeurs[0]);
    expect(sf.presets.map((p) => [p.banque, p.programme, p.nom])).toEqual([[128, 64, "Sons d'Attic"]]);
    const structure = structureDe(sf);
    expect(structure.instruments[0].zones.map((z) => z.noteMin)).toEqual([36, 38]);
    const caisse = rendreAvecSF2(structure, [{ note: 38, velocite: 100, debut: 0, fin: 0.05 }], 100, 64, 128);
    expect(frequence(caisse, 0.05, 0.5)).toBeCloseTo(300, 0);
    expect(r.message).toContain("Kit 128.64");
    expect(r.valeurs[1]).toBeInstanceOf(AudioBuffer);
  });

  it("DÉPLACE UN SON quand sa « Note du son » change", async () => {
    const r = await lancerFiche(F, { Mode: "batterie", "Note du son 2": "42" }, { entrees: entrees({ sons: [sinus(100), sinus(300)] }) });
    expect(structureDe(presetDe(r.valeurs[0])).instruments[0].zones.map((z) => z.noteMin)).toEqual([36, 42]);
  });

  it("REFUSE deux sons sur la même note, et les nomme", async () => {
    const r = await lancerFiche(F, { Mode: "batterie", "Note du son 2": "36" }, { entrees: entrees({ sons: [sinus(100), sinus(300)] }) });
    expect(r.erreurRendue).toBe(true);
    expect(r.valeurs).toEqual([null, null]);
    expect(r.message).toContain("36");
    expect(r.message).toContain("Son 1, Son 2");
  });

  it("GARDE LA BANQUE, sauf la zone qu'un son remplace", async () => {
    const kit = { zones: [36, 46].map((n) => ({ racine: n, basse: n, haute: n, audio: sinus(80 + n), suitLaTouche: false })),
      racineSource: 36, largeur: 0, noteBasse: 0, noteHaute: 127, kit: true };
    const r = await lancerFiche(F, { Mode: "batterie" }, { entrees: entrees({ banque: kit, sons: [sinus(100)] }) });
    expect(structureDe(presetDe(r.valeurs[0])).instruments[0].zones.map((z) => z.noteMin)).toEqual([36, 46]);
    expect(r.message).toContain("1 zone de la banque remplacée");
  });
});

describe("en « Mélodique »", () => {
  it("POSE CHAQUE SON À SA HAUTEUR, et la touche de sa racine la fait entendre", async () => {
    const r = await lancerFiche(F, {}, { entrees: entrees({ sons: [sinus(880), sinus(220)] }) });
    const sf = presetDe(r.valeurs[0]);
    expect([sf.presets[0].banque, sf.presets[0].programme]).toEqual([64, 64]);
    const structure = structureDe(sf);
    expect(structure.instruments[0].zones.map((z) => [z.noteMin, z.noteMax, z.rootKey])).toEqual([[0, 69, 57], [70, 127, 81]]);
    const la = rendreAvecSF2(structure, [{ note: 69, velocite: 100, debut: 0, fin: 0.5 }], 100, 64, 64);
    expect(frequence(la, 0.05, 0.4)).toBeCloseTo(440, 0);
    expect(r.message).toContain("racines 57, 81");
  });

  it("RANGE LE PRESET à son numéro de banque et à son programme, sous son nom", async () => {
    const r = await lancerFiche(F, { "Numéro de banque": 10, Programme: 3, Nom: "Cloche grave" }, { entrees: entrees({ sons: [sinus(220)] }) });
    expect(structureDe(presetDe(r.valeurs[0])).presets.map((p) => [p.banque, p.programme, p.nom])).toEqual([[10, 3, "Cloche grave"]]);
  });

  it("ÉCRIT SON RELÂCHEMENT dans chaque zone", async () => {
    const lire = async (ms: number) => structureDe(presetDe((await lancerFiche(F, { "Relâchement": ms }, { entrees: entrees({ sons: [sinus(220)] }) })).valeurs[0]))
      .instruments[0].zones[0].enveloppe!.relachement;
    expect(await lire(1000)).toBe(0);
    expect(await lire(300)).toBe(Math.round(1200 * Math.log2(0.3)));
  });

  it("PREND LES ZONES D'UNE BANQUE reçue", async () => {
    const banque = banqueDEssai(sonDEssai());
    const r = await lancerFiche(F, {}, { entrees: entrees({ banque }) });
    expect(structureDe(presetDe(r.valeurs[0])).instruments[0].zones.length).toBe(banque.zones.length * 2);
  });

  it("REFUSE la banque et les sons ensemble", async () => {
    const r = await lancerFiche(F, {}, { entrees: entrees({ banque: banqueDEssai(sonDEssai()), sons: [sinus(220)] }) });
    expect(r.erreurRendue).toBe(true);
  });

  it("REFUSE deux sons sur la même touche", async () => {
    const r = await lancerFiche(F, {}, { entrees: entrees({ sons: [sinus(220), sinus(221)] }) });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("57");
  });
});

/** Lance `f` sous l'interface dans une langue, comme `abc-reprise.test.ts`. */
async function avecLangue<T>(langue: string, f: () => Promise<T>): Promise<T> {
  const avant = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    value: { getItem: (c: string) => (c === "attic-lang" ? langue : null), setItem: () => {} }, configurable: true, writable: true,
  });
  try { return await f(); } finally {
    if (avant) Object.defineProperty(globalThis, "localStorage", avant);
    else delete (globalThis as unknown as Record<string, unknown>).localStorage;
  }
}

describe("le message", () => {
  it("SE DIT EN ANGLAIS dans l'interface anglaise, au singulier comme au pluriel", async () => {
    const kit = await avecLangue("en", () => lancerFiche(F, { Mode: "batterie" }, { entrees: entrees({ amont: soundFontDEssai(sonDEssai()), sons: [sinus(100), sinus(300)] }) }));
    expect(kit.message).toBe("Kit 128.64 « Sons d'Attic »: 2 hits, notes 36, 38 · 1 preset upstream");
    const nappe = await avecLangue("en", () => lancerFiche(F, {}, { entrees: entrees({ sons: [sinus(220)] }) }));
    expect(nappe.message).toBe("Preset 64.64 « Sons d'Attic »: 1 zone, root 57");
  });
});

describe("la chaîne", () => {
  it("AJOUTE LE PRESET À CEUX D'AMONT", async () => {
    const amont = soundFontDEssai(sonDEssai());
    const r = await lancerFiche(F, { Programme: 1 }, { entrees: entrees({ amont, sons: [sinus(220)] }) });
    expect(presetDe(r.valeurs[0]).presets.map((p) => `${p.banque}.${p.programme}`)).toEqual(["64.64", "64.1"]);
    expect(r.message).toContain("1 preset en amont");
  });

  it("REFUSE UN PRESET À LA BANQUE ET AU PROGRAMME D'UN PRESET D'AMONT", async () => {
    const r = await lancerFiche(F, {}, { entrees: entrees({ amont: soundFontDEssai(sonDEssai()), sons: [sinus(220)] }) });
    expect(r.erreurRendue).toBe(true);
    expect(r.message).toContain("64.64");
  });

  it("REFUSE de ne rien faire, faute de son et de banque", async () => {
    const r = await lancerFiche(F, {}, { entrees: entrees() });
    expect(r.erreurRendue).toBe(true);
  });
});
