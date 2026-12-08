// plugins/lire-soundfont.test.ts — Un fichier .sf2 sur un câble « SoundFont », et son voyage.
//
// CE QUE CE FICHIER TIENT (lot 2 de la fusion de SoundFont, 2026-12-04 : les fichiers entrent aussi).
//  · « Lire un SoundFont » pose un fichier lu par l'application de bureau, ou le SoundFont chargé
//    sans le recopier ; ce qui n'est pas un SoundFont 2 est refusé, et le message dit pourquoi.
//  · Un fichier et des presets faits de sons se fusionnent en un fichier, que le point d'écoute MIDI
//    joue : chaque preset à sa banque et à son programme, à sa hauteur.
//  · L'export écrit un fichier reçu sans le réécrire, sa banque renommée ; un preset s'ajoute à un
//    fichier reçu en amont, et un rang déjà pris y est refusé. Un fichier en amont qui n'est qu'en
//    seize bits y ramène le preset, écrit en vingt-quatre, et le message le dit (2026-12-07).
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { analyserSF2, type StructureSF2 } from "../audio/soundfont";
import { ecrireSF2, plage } from "../audio/sf2-essai";
import { ecrirePresetsAttic } from "../audio/sf2-presets";
import { rangsDe, type SoundFontAttic } from "../audio/soundfont-attic";
import { valeurDeFichier } from "../audio/soundfont-attic-ecrit";

const def = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const lire = def("lire-soundfont"), fusion = def("fusion-soundfont"), ecoute = def("point-ecoute-midi"), preset = def("preset-soundfont");
const g = globalThis as { window?: unknown; __attic_sf2__?: StructureSF2 | null; __attic_sf2_nom__?: string };
afterEach(() => { g.__attic_sf2__ = null; g.__attic_sf2_nom__ = ""; delete g.window; });

const SR = 44100;
/** Un fichier d'un piano en 0.0 : un son pur de 441 Hz, posé sur la touche 69. */
const fichier = () => ecrireSF2(
  [{ nom: "Piano", donnees: Int16Array.from({ length: SR }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100))), taux: SR, noteOriginale: 69 }],
  [{ nom: "Piano", zones: [[[43, plage(0, 127)], [53, 0]]] }],
  [{ nom: "Piano", programme: 0, banque: 0, zones: [[[41, 0]]] }],
  { nom: "Banque" },
);
function sinus(hz: number, secondes = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * 48000), sampleRate: 48000 });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * hz * i) / 48000);
  return a;
}
/** Un câble d'un preset fait d'un son pur de 220 Hz, posé sur la touche 57, en 64.64. */
const nappe = (): SoundFontAttic => ({ presets: [{
  nom: "Nappe", banque: 64, programme: 64, relachement: 0.1,
  source: { zones: [{ racine: 57, basse: 0, haute: 127, audio: sinus(220) }], racineSource: 57, largeur: 2, noteBasse: 0, noteHaute: 127 },
}] });

/** L'application de bureau : les fichiers qu'elle lit, par chemin, et ceux qu'elle écrit. */
function bureau(fichiers: Record<string, ArrayBuffer>) {
  const ecrits = new Map<string, Uint8Array>();
  g.window = { api: {
    lireBinaire: vi.fn(async (c: string) => (fichiers[c] ? { donnees: new Uint8Array(fichiers[c]), nom: c.split("/").pop()! } : null)),
    ecrireFichier: vi.fn(async (c: string, o: Uint8Array) => { ecrits.set(c, o); return c; }),
  } };
  return ecrits;
}
const rangs = (v: unknown) => rangsDe(v as SoundFontAttic).map((r) => `${r.banque}.${r.programme} ${r.nom}`);
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
}
const joue = async (sf: unknown, note: number, banque: number, programme: number) => {
  const midi = notesVersFichierMidi([{ note, velocite: 100, debut: 0, fin: 0.6 }], 120, 0, programme, banque);
  return (await lancerFiche(ecoute, {}, { entrees: [midi, sf] })).valeurs[0] as AudioBuffer;
};

describe("« Lire un SoundFont »", () => {
  it("POSE LE FICHIER LU, tel qu'il est, avec ses rangs", async () => {
    const octets = fichier();
    bureau({ "D:/sons/Banque.sf2": octets });
    const r = await lancerFiche(lire, { Fichier: "D:/sons/Banque.sf2" }, {});
    const v = r.valeurs[0] as SoundFontAttic;
    expect(new Uint8Array(v.fichier!.octets)).toEqual(new Uint8Array(octets));
    expect([rangs(v), v.fichier!.nom, v.presets.length]).toEqual([["0.0 Piano"], "Banque.sf2", 0]);
    expect(r.message).toBe("Banque.sf2 · 1 preset · 0,1 Mo");
  });

  it("POSE LE SOUNDFONT CHARGÉ SANS LE RECOPIER", async () => {
    g.__attic_sf2__ = analyserSF2(fichier());
    g.__attic_sf2_nom__ = "Chargé.sf2";
    const v = (await lancerFiche(lire, { Source: "charge" }, {})).valeurs[0] as SoundFontAttic;
    expect(v.fichier!.octets).toBe(g.__attic_sf2__.bufferOriginal);
    expect([v.fichier!.nom, rangs(v)]).toEqual(["Chargé.sf2", ["0.0 Piano"]]);
  });

  it("REFUSE ce qui n'est pas un SoundFont 2, un fichier absent, et rien de chargé", async () => {
    bureau({ "D:/faux.sf2": new ArrayBuffer(64) });
    const faux = await lancerFiche(lire, { Fichier: "D:/faux.sf2" }, {});
    expect([faux.erreurRendue, faux.message]).toEqual([true, "faux.sf2 n'est pas un fichier SoundFont 2 lisible : pas un fichier SoundFont 2"]);
    expect((await lancerFiche(lire, { Fichier: "D:/absent.sf2" }, {})).message).toBe("Lecture impossible : D:/absent.sf2");
    expect((await lancerFiche(lire, {}, {})).message).toBe("Aucun fichier désigné.");
    expect((await lancerFiche(lire, { Source: "charge" }, {})).message).toBe("Aucun SoundFont chargé.");
  });
});

describe("un fichier sur le câble « SoundFont »", () => {
  it("SE FUSIONNE AVEC DES PRESETS FAITS DE SONS, et le point d'écoute joue chacun à sa hauteur", async () => {
    bureau({ "D:/Banque.sf2": fichier() });
    const v = (await lancerFiche(lire, { Fichier: "D:/Banque.sf2" }, {})).valeurs[0];
    const r = await lancerFiche(fusion, {}, { entrees: [nappe(), v] });
    expect(rangs(r.valeurs[0])).toEqual(["64.64 Nappe", "0.0 Piano"]);
    // Le fichier n'est qu'en seize bits : la nappe, écrite en vingt-quatre, y est ramenée.
    expect(r.message).toBe("2 presets : 1 de « SoundFont 1 », 1 de « SoundFont 2 » · un fichier .sf2 · échantillons de 24 bits ramenés à 16");
    expect(frequence(await joue(r.valeurs[0], 69, 64, 64), 0.05, 0.5)).toBeCloseTo(440, 0);
    expect(frequence(await joue(r.valeurs[0], 69, 0, 0), 0.05, 0.5)).toBeCloseTo(441, 0);
  });

  it("FAIT DIRE AU POINT D'ÉCOUTE SES HUIT PREMIERS PRESETS, et combien il en tait", async () => {
    const dix = ecrireSF2(
      [{ nom: "Un", donnees: Int16Array.from({ length: 4410 }, (_, i) => Math.round(8192 * Math.sin(i / 10))), taux: SR, noteOriginale: 60 }],
      [{ nom: "Un", zones: [[[43, plage(0, 127)], [53, 0]]] }],
      Array.from({ length: 10 }, (_, k) => ({ nom: `P${k}`, programme: k, banque: 0, zones: [[[41, 0]]] as Array<Array<[number, number]>> })),
    );
    const midi = notesVersFichierMidi([{ note: 60, velocite: 100, debut: 0, fin: 0.1 }], 120, 0, 0, 0);
    const r = await lancerFiche(ecoute, {}, { entrees: [midi, valeurDeFichier("Dix.sf2", dix)] });
    const huit = Array.from({ length: 8 }, (_, k) => `0.${k} « P${k} »`).join(", ");
    expect(r.message).toBe(`10 presets reçus : ${huit}, et 2 autres`);
  });

  it("TRANCHE UN DOUBLON entre un fichier et des presets, et nomme celui qu'elle écarte", async () => {
    const piano: SoundFontAttic = { presets: [{ ...nappe().presets[0], nom: "Autre", banque: 0, programme: 0 }] };
    bureau({ "D:/Banque.sf2": fichier() });
    const v = (await lancerFiche(lire, { Fichier: "D:/Banque.sf2" }, {})).valeurs[0];
    const r = await lancerFiche(fusion, { "En cas de doublon": "deux" }, { entrees: [v, piano] });
    expect(rangs(r.valeurs[0])).toEqual(["0.0 Autre"]);
    expect(r.message).toContain("0.0 « Piano » de « SoundFont 1 » écarté");
    expect(frequence(await joue(r.valeurs[0], 57, 0, 0), 0.05, 0.5)).toBeCloseTo(220, 0);
  });

  it("S'ÉCRIT PAR L'EXPORT SANS ÊTRE RÉÉCRIT, sa banque au nom du fichier", async () => {
    const ecrits = bureau({});
    const v = (await lancerFiche(fusion, {}, { entrees: [nappe(), valeurDeFichier("B.sf2", fichier())] })).valeurs[0];
    const exportSf2 = registre.trouverDef("export-sf2")!;
    const r = await exportSf2.executer(ctxDEssai([v as never], { Nom: "Mes sons" }, { ficheId: "export-sf2", repertoireTravail: "D:/t" }) as never) as { valeurs: unknown[]; message?: string };
    const o = ecrits.get(r.valeurs[0] as string)!;
    const relu = analyserSF2(o.buffer.slice(o.byteOffset, o.byteOffset + o.byteLength) as ArrayBuffer);
    expect([relu.nom, relu.presets.map((p) => `${p.banque}.${p.programme} ${p.nom}`)]).toEqual(["Mes sons", ["64.64 Nappe", "0.0 Piano"]]);
    expect(r.message).toMatch(/^Mes sons\.sf2 écrit · 2 presets \(64\.64, 0\.0\) · 2 échantillons · 0,\d\d Mo$/);
  });

  it("REÇOIT UN PRESET EN AMONT DE SON FICHIER, et refuse un rang déjà pris", async () => {
    bureau({ "D:/Banque.sf2": fichier() });
    const v = (await lancerFiche(lire, { Fichier: "D:/Banque.sf2" }, {})).valeurs[0];
    const sons = [null, sinus(220)];
    const ok = await lancerFiche(preset, { Nom: "Nappe" }, { entrees: [v, ...sons] });
    expect(rangs(ok.valeurs[0])).toEqual(["0.0 Piano", "64.64 Nappe"]);
    expect((ok.valeurs[0] as SoundFontAttic).fichier).toBeDefined();
    const pris = await lancerFiche(preset, { Nom: "Nappe", "Numéro de banque": 0, Programme: 0 }, { entrees: [v, ...sons] });
    expect([pris.erreurRendue, pris.message]).toEqual([true, "Un preset en amont occupe déjà 0.0."]);
  });

  it("RAMÈNE À SEIZE BITS UN PRESET AJOUTÉ À UN FICHIER QUI N'EST QU'EN SEIZE, et le dit ; en vingt-quatre, il le reste", async () => {
    const sons = [null, sinus(220)];
    const seize = await lancerFiche(preset, { Nom: "Nappe" }, { entrees: [valeurDeFichier("Banque.sf2", fichier()), ...sons] });
    expect(seize.message).toBe("Preset 64.64 « Nappe » : 1 zone, racine 57 · ramené à 16 bits, comme le fichier en amont · 1 preset en amont");
    expect(analyserSF2((seize.valeurs[0] as SoundFontAttic).fichier!.octets).sm24).toBeUndefined();

    const attic = valeurDeFichier("Attic.sf2", ecrirePresetsAttic(nappe().presets, "Attic").octets);
    const vingtQuatre = await lancerFiche(preset, { Nom: "Nappe", Programme: 65 }, { entrees: [attic, ...sons] });
    expect(vingtQuatre.message).toBe("Preset 64.65 « Nappe » : 1 zone, racine 57 · 1 preset en amont");
    expect(analyserSF2((vingtQuatre.valeurs[0] as SoundFontAttic).fichier!.octets).sm24).toBeDefined();
  });
});
