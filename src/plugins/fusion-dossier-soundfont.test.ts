// plugins/fusion-dossier-soundfont.test.ts — Un dossier de SoundFont, ses sous-dossiers compris, réuni en un fichier.
//
// CE QUE CE FICHIER TIENT (demande et décisions de Fabien du 2026-12-08).
//  · Le nœud demande au pont les .sf2 du dossier ET de ses sous-dossiers, les lit dans l'ordre de
//    leurs chemins, et écrit dans le dossier de sortie un fichier qui se relit : chaque preset à son
//    rang final, sous son nom.
//  · Chaque option de « En cas de doublon » rend ce qu'elle annonce, et le journal dit où est allé
//    chaque preset, ou pourquoi il n'y est pas.
//  · Un fichier identique à un autre n'entre qu'une fois, un fichier illisible est écarté, tous deux
//    nommés ; un dossier de sortie sous le dossier d'entrée est refusé avant toute lecture.
//  · Le point d'écoute MIDI joue, au rang neuf d'un preset déplacé, le son de ce preset.
//  · Un fichier fusionné qui se relit sans un preset attendu n'est pas écrit, et ce preset seul est
//    nommé : la fusion est faussée ici pour en perdre un en silence.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type * as Octets from "../audio/sf2-fusion-octets";

const faussee = vi.hoisted(() => ({ perdre: false }));
vi.mock("../audio/sf2-fusion-octets", async (original) => {
  const m = await original<typeof Octets>();
  return {
    ...m,
    // Le second fichier retenu perd son premier preset, sans que le plan le sache.
    fusionnerPlusieursOctetsSF2: (parts: Octets.PartDeFusion[], nom: string) => m.fusionnerPlusieursOctetsSF2(
      faussee.perdre ? parts.map((p, k) => (k === 1 ? { ...p, retires: new Set([...(p.retires ?? []), 0]) } : p)) : parts, nom),
  };
});
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { ctxDEssai } from "../core/contexte-essai";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { ecrireSF2, plage } from "../audio/sf2-essai";
import { analyserSF2 } from "../audio/soundfont";
import { dansLeDossier } from "./fusion-dossier-soundfont";

const fusion = registre.trouverDef("fusion-dossier-soundfont")!;
const ecoute = registre.trouverDef("point-ecoute-midi") as unknown as FicheLancable;
const g = globalThis as { window?: unknown };
afterEach(() => { delete g.window; faussee.perdre = false; });

const SR = 44100;
const sinus = (periode: number) => Int16Array.from({ length: SR / 2 }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / periode)));
/** Un fichier de presets en banque 0, un son par preset, de la période donnée. */
const sf2 = (...presets: Array<[string, number, number]>) => ecrireSF2(
  presets.map(([nom, , periode]) => ({ nom, donnees: sinus(periode), taux: SR, noteOriginale: 69 })),
  presets.map(([nom], k) => ({ nom, zones: [[[43, plage(0, 127)], [53, k]]] })),
  presets.map(([nom, programme], k) => ({ nom, programme, banque: 0, zones: [[[41, k]]] })),
);
const piano = sf2(["Piano", 0, 80]);
/** Le dossier « E:/sf » : un preset en 0.0 dans trois fichiers, une copie et un fichier abîmé. */
const DOSSIER: Record<string, ArrayBuffer> = {
  "c.sf2": sf2(["Cor", 0, 120]),
  "copie/Piano.sf2": piano.slice(0),
  "b/Orgue.sf2": sf2(["Orgue", 0, 100], ["Flûte", 1, 60]),
  "a/Piano.sf2": piano,
  "casse.sf2": new ArrayBuffer(64),
};

/** Le disque : le dossier en lecture, rendu dans le désordre, et chaque fichier écrit, par son chemin. */
function disque() {
  const ecrits = new Map<string, Uint8Array>();
  const lireDossier = vi.fn(async (chemin: string) => Object.keys(DOSSIER).map((relatif) => ({ nom: relatif.split("/").pop()!, chemin: `${chemin}/${relatif}`, relatif })));
  const lireBinaire = vi.fn(async (chemin: string) => {
    const o = DOSSIER[chemin.slice("E:/sf/".length)];
    return o ? { donnees: new Uint8Array(o), nom: chemin.split("/").pop() } : null;
  });
  const ecrireFichier = vi.fn(async (c: string, o: Uint8Array) => { ecrits.set(c, o); return c; });
  g.window = { api: { lireDossier, lireBinaire, ecrireFichier } };
  return { ecrits, lireDossier };
}
async function fusionner(reglages: Record<string, string> = {}) {
  const d = disque();
  const r = await fusion.executer(ctxDEssai([], { "Dossier d'entrée": "E:/sf", "Dossier de sortie": "D:/sortie", ...reglages }, { ficheId: "fusion-dossier-soundfont" }) as never) as
    { valeurs: unknown[]; message?: string; erreur?: boolean };
  const octets = d.ecrits.get("D:/sortie/fusion.sf2");
  const relu = octets ? analyserSF2(octets.buffer.slice(octets.byteOffset, octets.byteOffset + octets.byteLength) as ArrayBuffer) : null;
  return { r, ...d, relu, rangs: relu?.presets.map((p) => `${p.banque}.${p.programme} ${p.nom}`) };
}

describe("« Fusion d'un dossier de SoundFont »", () => {
  it("DEMANDE LES .sf2 DE TOUS LES SOUS-DOSSIERS, et écrit un fichier qui se relit, chaque fichier dans sa banque", async () => {
    const { r, rangs, relu, lireDossier } = await fusionner();
    expect(lireDossier).toHaveBeenCalledWith("E:/sf", { extensions: [".sf2"], recursif: true });
    expect(rangs).toEqual(["0.0 Piano", "1.0 Orgue", "1.1 Flûte", "2.0 Cor"]);
    expect(relu!.nom).toBe("fusion");
    expect(r.valeurs[1]).toBe("D:/sortie/fusion.sf2");
    expect(r.message).toBe("fusion.sf2 écrit · 4 presets de 3 fichiers · 3 déplacés · 1 fichier identique ignoré : copie/Piano.sf2 · 1 illisible : casse.sf2 (pas un fichier SoundFont 2) · 0,2 Mo");
    expect(String(r.valeurs[2]).split("\n")).toEqual([
      "a/Piano.sf2 · 0.0 « Piano »",
      "b/Orgue.sf2 · 0.0 « Orgue » → 1.0",
      "b/Orgue.sf2 · 0.1 « Flûte » → 1.1",
      "c.sf2 · 0.0 « Cor » → 2.0",
      "casse.sf2 · illisible : pas un fichier SoundFont 2",
      "copie/Piano.sf2 · identique à a/Piano.sf2, ignoré",
    ]);
  });

  it("« Déplacer le preset » NE DÉPLACE QUE LE PRESET PRIS, au premier rang libre", async () => {
    const { rangs } = await fusionner({ "En cas de doublon": "preset" });
    expect(rangs).toEqual(["0.0 Piano", "0.2 Orgue", "0.1 Flûte", "0.3 Cor"]);
  });

  it("« Le premier l'emporte » ÉCARTE LE PRESET PRIS, et le nomme", async () => {
    const { r, rangs } = await fusionner({ "En cas de doublon": "premier" });
    expect(rangs).toEqual(["0.0 Piano", "0.1 Flûte"]);
    expect(r.message).toContain("2 écartés : b/Orgue.sf2 « Orgue », c.sf2 « Cor »");
    expect(String(r.valeurs[2])).toContain("b/Orgue.sf2 · 0.0 « Orgue » écarté, rang tenu par a/Piano.sf2");
  });

  it("« Refuser » NE REND RIEN, n'écrit rien, et nomme le rang pris", async () => {
    const { r, ecrits } = await fusionner({ "En cas de doublon": "refuser" });
    expect([r.erreur, r.valeurs, ecrits.size]).toEqual([true, [null, null, null], 0]);
    expect(r.message).toBe("Refusé : 1 rang déjà pris, 0.0.");
  });

  it("REFUSE UN DOSSIER DE SORTIE SOUS LE DOSSIER D'ENTRÉE, avant toute lecture", async () => {
    const { r, lireDossier, ecrits } = await fusionner({ "Dossier de sortie": "e:\\sf\\sorties\\" });
    expect([r.erreur, lireDossier.mock.calls.length, ecrits.size]).toEqual([true, 0, 0]);
    expect([dansLeDossier("E:/sf", "E:\\sf\\"), dansLeDossier("E:/sf2", "E:/sf"), dansLeDossier("E:/sf/x", "E:/sf")]).toEqual([true, false, true]);
  });

  it("N'ÉCRIT PAS UN FICHIER QUI SE RELIT SANS UN PRESET ATTENDU, et ne nomme que celui-là", async () => {
    faussee.perdre = true;
    const { r, ecrits } = await fusionner();
    expect([r.erreur, r.valeurs, ecrits.size]).toEqual([true, [null, null, null], 0]);
    expect(r.message).toBe("Non écrit : le fichier se relit sans 1.0 « Orgue ».");
  });

  it("FAIT JOUER AU POINT D'ÉCOUTE, AU RANG NEUF D'UN PRESET DÉPLACÉ, LE SON DE CE PRESET", async () => {
    const { r } = await fusionner();
    const hauteur = async (banque: number, programme: number) => {
      const midi = notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.4 }], 120, 0, banque, programme);
      const joue = (await lancerFiche(ecoute, {}, { entrees: [midi, r.valeurs[0]] })).valeurs[0] as AudioBuffer;
      const x = joue.getChannelData(0), sr = joue.sampleRate, p: number[] = [];
      for (let i = Math.round(0.05 * sr); i < Math.round(0.35 * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
      return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
    };
    // 44 100 / 100 = 441 Hz pour l'orgue, 44 100 / 120 = 367,5 Hz pour le cor, 551,25 Hz pour le piano.
    expect(await hauteur(1, 0)).toBeCloseTo(441, 0);
    expect(await hauteur(2, 0)).toBeCloseTo(367.5, 0);
    expect(await hauteur(0, 0)).toBeCloseTo(551.25, 0);
  });
});
