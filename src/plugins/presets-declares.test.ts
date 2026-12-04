// plugins/presets-declares.test.ts — Le choix d'un preset fait de sons d'Attic, dans tout le MIDI.
//
// CE QUE CE FICHIER TIENT (lot 4 des sons d'Attic dans le SoundFont, 2026-12-04).
//  · Le preset qu'un nœud déclare par ses réglages est celui que la fiche rend : banque, programme,
//    nom. La lecture nomme les réglages par leur nom, et ce cas la confronte à la fiche elle-même.
//  · Le sélecteur offre les presets du graphe, à la place d'un preset chargé de même rang, et montre
//    absente une valeur que rien ne porte, au lieu du premier preset de la liste.
//  · « Kit Attic » écrit le programme 64 sur le canal 10, et le point d'écoute qui reçoit le kit fait
//    de sons y joue ce kit ; sans câble, le canal 10 ne le joue pas.
import "node-web-audio-api/polyfill.js";
import { parseMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import { registre } from "../audio/adaptateur";
import "./catalogue-pret";
import { lancerFiche, type FicheLancable } from "../audio/lancer-fiche";
import { estSoundFontAttic } from "../audio/soundfont-attic";
import { optionsDuSelecteur } from "../vues-domaine/options-instrument-sf2";
import { presetDeclare, presetsDeclares } from "./presets-declares";

const fiche = (id: string) => registre.trouverDef(id) as unknown as FicheLancable;
const SR = 48000;
function sinus(hz: number, secondes = 1): AudioBuffer {
  const a = new AudioBuffer({ numberOfChannels: 1, length: Math.round(secondes * SR), sampleRate: SR });
  const d = a.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / SR);
  return a;
}
const sons = (...a: AudioBuffer[]) => [null, null, ...Array.from({ length: 8 }, (_, i) => a[i] ?? null)];
function frequence(a: AudioBuffer, debut: number, fin: number): number {
  const x = a.getChannelData(0), sr = a.sampleRate, p: number[] = [];
  for (let i = Math.round(debut * sr); i < Math.round(fin * sr); i++) if (x[i] <= 0 && x[i + 1] > 0) p.push(i + x[i] / (x[i] - x[i + 1]));
  return p.length > 2 ? ((p.length - 1) * sr) / (p[p.length - 1] - p[0]) : 0;
}

describe("les presets déclarés par les nœuds", () => {
  it("SONT CEUX QUE LA FICHE REND, banque, programme et nom", async () => {
    const essais: Record<string, string | number>[] = [{}, { "Numéro de banque": 10, Programme: 3, Nom: "Cloche" }, { Mode: "batterie", Programme: 7, Nom: "Kit" }];
    for (const parametres of essais) {
      const r = await lancerFiche(fiche("preset-soundfont"), parametres, { entrees: sons(sinus(220), sinus(330)) });
      expect(estSoundFontAttic(r.valeurs[0]), r.message).toBe(true);
      const [rendu] = (r.valeurs[0] as { presets: { banque: number; programme: number; nom: string }[] }).presets;
      expect(presetDeclare(parametres)).toEqual({ banque: rendu.banque, programme: rendu.programme, nom: rendu.nom });
    }
  });

  it("SE LISENT SUR LES SEULS NŒUDS DE PRESET, un par rang, rangés", () => {
    const noeuds = [
      { data: { ficheId: "preset-soundfont", parametres: { Mode: "batterie" } } },
      { data: { ficheId: "oscillateur", parametres: { Programme: 1 } } },
      { data: { ficheId: "preset-soundfont", parametres: { Programme: 2, Nom: "Nappe" } } },
      { data: { ficheId: "preset-soundfont", parametres: { Programme: 2, Nom: "Doublon" } } },
    ];
    expect(presetsDeclares(noeuds)).toEqual([
      { banque: 64, programme: 2, nom: "Nappe" }, { banque: 128, programme: 64, nom: "Sons d'Attic" },
    ]);
  });
});

describe("les options du sélecteur d'instrument", () => {
  const chargees = [{ valeur: 0, banque: 0, programme: 0, nom: "Piano" }, { valeur: 128 * 128, banque: 128, programme: 0, nom: "Standard" }];

  it("OFFRENT LES PRESETS DU GRAPHE, à la place d'un preset chargé de même rang", () => {
    const { options } = optionsDuSelecteur(chargees, [{ banque: 64, programme: 64, nom: "Nappe" }, { banque: 0, programme: 0, nom: "Mon piano" }], -1);
    expect(options.map((o) => [o.valeur, o.nom, o.origine])).toEqual([
      [-1, "", "suivre"], [0, "Mon piano", "graphe"], [64 * 128 + 64, "Nappe", "graphe"], [128 * 128, "Standard", "sf2"],
    ]);
  });

  it("MONTRENT ABSENTE une valeur que rien ne porte, au lieu du premier preset", () => {
    const { options, choisie } = optionsDuSelecteur(chargees, [], 128 * 128 + 64);
    expect(choisie).toBe(128 * 128 + 64);
    expect(options.at(-1)).toEqual({ valeur: 128 * 128 + 64, banque: 128, programme: 64, nom: "", origine: "absent" });
    expect(optionsDuSelecteur(chargees, [], -1).options.some((o) => o.origine === "absent")).toBe(false);
  });
});

describe("« Kit Attic »", () => {
  it("ÉCRIT LE PROGRAMME 64 SUR LE CANAL 10, et le point d'écoute qui reçoit le kit le joue", async () => {
    const h = (await lancerFiche(fiche("harmonie-motifs"), { "Motifs d'accords": "Am/16", Mesures: 2 }, { entrees: [] })).valeurs[0];
    const midi = (await lancerFiche(fiche("batterie-motifs"), { Kit: "64", Lignes: "36 batterie 0,-,-,-" }, { entrees: [h, null, null, null, null, null] })).valeurs[0] as File;
    const programmes = parseMidi(new Uint8Array(await midi.arrayBuffer())).tracks.flat()
      .filter((e) => e.type === "programChange").map((e) => [(e as { channel: number }).channel, (e as { programNumber: number }).programNumber]);
    expect(programmes).toEqual([[9, 64]]);
    const kit = (await lancerFiche(fiche("preset-soundfont"), { Mode: "batterie" }, { entrees: sons(sinus(110)) })).valeurs[0];
    const joue = (await lancerFiche(fiche("point-ecoute-midi"), {}, { entrees: [midi, kit] })).valeurs[0] as AudioBuffer;
    expect(frequence(joue, 0.02, 0.4)).toBeCloseTo(110, 0);
    const sansCable = (await lancerFiche(fiche("point-ecoute-midi"), {}, { entrees: [midi, null] })).valeurs[0] as AudioBuffer;
    expect(Math.abs(frequence(sansCable, 0.02, 0.4) - 110)).toBeGreaterThan(1);
  });
});
