// plugins/fusion-soundfont.test.ts — Deux câbles « SoundFont » en un, et le doublon tranché.
//
// CE QUE CE FICHIER TIENT (demande de Fabien du 2026-12-04, lot 1).
//  · Sans doublon, la sortie porte les presets des deux entrées, ceux de la première d'abord.
//  · Un doublon de banque et de programme suit « En cas de doublon » : l'entrée 1 l'emporte, l'entrée
//    2 l'emporte, ou la fusion est refusée ; le message nomme le preset écarté ou le rang en double.
//  · Le point d'écoute MIDI qui reçoit la sortie joue le preset retenu, à sa hauteur.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import type { SoundFontAttic } from "../audio/soundfont-attic";

const fusion = registre.trouverDef("fusion-soundfont") as unknown as FicheLancable;
const ecoute = registre.trouverDef("point-ecoute-midi") as unknown as FicheLancable;
const SR = 48000;
function sinus(hz: number, secondes = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.4 * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
/** Un câble d'un preset mélodique à un rang, fait d'un son pur posé sur la touche 57. */
const cable = (nom: string, banque: number, programme: number, hz: number): SoundFontAttic => ({ presets: [{
  nom, banque, programme, relachement: 0.1,
  source: { zones: [{ racine: 57, basse: 0, haute: 127, audio: sinus(hz) }], racineSource: 57, largeur: 2, noteBasse: 0, noteHaute: 127 },
}] });
const rangs = (v: unknown) => (v as SoundFontAttic).presets.map((p) => `${p.banque}.${p.programme} ${p.nom}`);
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return ((p.length - 1) * sr) / (p[p.length - 1] - p[0]);
}

describe("« Fusion de SoundFont »", () => {
  it("RÉUNIT LES PRESETS DES DEUX ENTRÉES, ceux de la première d'abord", async () => {
    const r = await lancerFiche(fusion, {}, { entrees: [cable("Nappe", 64, 64, 220), { presets: [...cable("Cloche", 64, 1, 330).presets, ...cable("Basse", 0, 33, 110).presets] }] });
    expect(rangs(r.valeurs[0])).toEqual(["64.64 Nappe", "64.1 Cloche", "0.33 Basse"]);
    expect(r.message).toBe("3 presets : 1 de « SoundFont 1 », 2 de « SoundFont 2 »");
  });

  it("GARDE LE PRESET DE « SOUNDFONT 1 » EN CAS DE DOUBLON, par défaut, et nomme celui qu'elle écarte", async () => {
    const r = await lancerFiche(fusion, {}, { entrees: [cable("Nappe", 64, 64, 220), cable("Orgue", 64, 64, 330)] });
    expect(rangs(r.valeurs[0])).toEqual(["64.64 Nappe"]);
    expect(r.message).toBe("1 preset : 1 de « SoundFont 1 », 0 de « SoundFont 2 » · 64.64 « Orgue » de « SoundFont 2 » écarté");
  });

  it("GARDE CELUI DE « SOUNDFONT 2 » quand le réglage le dit", async () => {
    const r = await lancerFiche(fusion, { "En cas de doublon": "deux" }, { entrees: [cable("Nappe", 64, 64, 220), cable("Orgue", 64, 64, 330)] });
    expect(rangs(r.valeurs[0])).toEqual(["64.64 Orgue"]);
    expect(r.message).toContain("64.64 « Nappe » de « SoundFont 1 » écarté");
  });

  it("REFUSE UN DOUBLON quand le réglage le dit, et nomme le rang", async () => {
    const r = await lancerFiche(fusion, { "En cas de doublon": "refuser" }, { entrees: [cable("Nappe", 64, 64, 220), cable("Orgue", 64, 64, 330)] });
    expect([r.erreurRendue, r.valeurs[0]]).toEqual([true, null]);
    expect(r.message).toBe("Refusé : les deux entrées portent 64.64.");
  });

  it("FAIT JOUER AU POINT D'ÉCOUTE LE PRESET RETENU, à sa hauteur", async () => {
    const la = notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.6 }], 120, 0, 64, 64);
    for (const [regle, attendu] of [["un", 440], ["deux", 660]] as const) {
      const sortie = (await lancerFiche(fusion, { "En cas de doublon": regle }, { entrees: [cable("Nappe", 64, 64, 220), cable("Orgue", 64, 64, 330)] })).valeurs[0];
      const joue = (await lancerFiche(ecoute, {}, { entrees: [la, sortie] })).valeurs[0] as AudioBuffer;
      expect(frequence(joue, 0.05, 0.5), regle).toBeCloseTo(attendu, 0);
    }
  });
});
