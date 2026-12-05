// audio/midi-banque.test.ts — La banque qu'un fichier MIDI donne à un canal, lue de ses contrôleurs
// de sélection (CC 0 et CC 32), et le preset qu'elle fait jouer.
//
// LE DÉFAUT, RELEVÉ LE 2026-12-04 : la banque se lisait sur 14 bits, CC0 × 128 + CC32. Une variation
// GS (CC0 = 8) devenait 1024, un en-tête GM2 15488 (121) ou 15360 (120), un kit XG 16256 (127), et le
// repli de `sf2-repli.ts` jouait le kit 128.0 : sur FluidR3, la 8.4 « Detuned EP 1 » et un fichier
// GM2 entier sonnaient en batterie. FluidSynth 2.6.3, dans ses cinq modes de banque, jouait 8.4 ou
// 0.4, 0.0, et le kit 128.25 de ces fichiers ; aucun n'y jouait de batterie Standard.
//
// L'ÉCRITURE, SECOND TEMPS (décision de Fabien du 2026-12-05, « CC0 seul ») : Attic écrivait toute
// banque sur 14 bits, et FluidSynth, qui lit CC0 par défaut, jouait la nappe 64.64 en 0.64 ; une
// banque de 2 à 127 s'écrit désormais CC0 = banque, CC32 = 0, et le kit du canal dix par son seul
// programme, le seul encodage que les cinq modes de banque de FluidSynth 2.6.3 lisent tous.
import { parseMidi, writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";
import { lireMorceau, morceauVersMidi } from "./abc";
import { genererGrooveBox, type ConfigGrooveBox } from "./groove-box";
import { analyserMidi } from "./midi";
import { rangDemande, voieDuCanal } from "./midi-canal-percussion";
import { appliquerInstrumentMidi, appliquerInstrumentsParCanal, notesVersFichierMidi } from "./midi-ecriture";
import { presetDuRang } from "./sf2-repli";

/** Un fichier d'une note sur `canal`, précédée des contrôleurs donnés et d'un changement de programme. */
function lu(canal: number, controles: Array<[number, number]>, programme = 0) {
  const piste = [
    ...controles.map(([controllerType, value]) => ({ deltaTime: 0, type: "controller", channel: canal, controllerType, value })),
    { deltaTime: 0, type: "programChange", channel: canal, programNumber: programme },
    { deltaTime: 0, type: "noteOn", channel: canal, noteNumber: 60, velocity: 100 },
    { deltaTime: 480, type: "noteOff", channel: canal, noteNumber: 60, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack", meta: true },
  ];
  const octets = writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never);
  return analyserMidi(parseMidi(new Uint8Array(octets))).canauxInstrument.get(canal);
}

/** Les rangs d'un SoundFont rangé comme FluidR3 : la banque 0, une variation GS en banque 8, deux kits. */
const PRESETS = [
  { nom: "Piano", banque: 0, programme: 0 }, { nom: "Electric Piano 2", banque: 0, programme: 4 },
  { nom: "Detuned EP 1", banque: 8, programme: 4 },
  { nom: "Standard", banque: 128, programme: 0 }, { nom: "TR-808", banque: 128, programme: 25 },
];

describe("la banque d'un canal, lue de CC 0 et CC 32", () => {
  it("LIT SUR 14 BITS CE QU'ATTIC ÉCRIT, CC0 VALANT 0 OU 1 : aucun fichier écrit ne change de lecture", () => {
    expect(lu(0, [[0, 0], [32, 64]], 64)).toEqual({ programme: 64, banque: 64 });
    expect(lu(0, [[0, 0], [32, 8]], 4)).toEqual({ programme: 4, banque: 8 });
    expect(lu(0, [[0, 1], [32, 0]], 25)).toEqual({ programme: 25, banque: 128 });
    expect(lu(9, [[0, 1], [32, 0]], 64)).toEqual({ programme: 64, banque: 128 });
    expect(lu(0, [[0, 1]], 5)).toEqual({ programme: 5, banque: 128 });
    expect(lu(0, [[0, 0], [32, 0]], 5)).toEqual({ programme: 5, banque: 0 });
    expect(lu(0, [], 5)).toEqual({ programme: 5, banque: 0 });
  });

  it("LIT CC0 DE 2 OU PLUS COMME UNE VARIATION GS, CC32 IGNORÉ, dans l'ordre où ils arrivent", () => {
    expect(lu(0, [[0, 8], [32, 0]], 4)).toEqual({ programme: 4, banque: 8 });
    expect(lu(0, [[0, 8]], 4)).toEqual({ programme: 4, banque: 8 });
    // La « map » des cartes SC-88 et suivantes, en CC32, ne change pas la variation.
    expect(lu(0, [[0, 8], [32, 2]], 4)).toEqual({ programme: 4, banque: 8 });
    expect(lu(0, [[32, 2], [0, 8]], 4)).toEqual({ programme: 4, banque: 8 });
    expect(lu(0, [[0, 16], [32, 0]], 0)).toEqual({ programme: 0, banque: 16 });
    expect(lu(0, [[0, 2], [32, 0]], 0)).toEqual({ programme: 0, banque: 2 });
  });

  it("JOUE CE QUE JOUE FLUIDSYNTH SUR UNE VARIATION GS, UN EN-TÊTE GM2 ET UN KIT XG", () => {
    const gs = lu(0, [[0, 8], [32, 0]], 4)!;
    expect(presetDuRang(PRESETS, gs.programme, gs.banque)).toEqual({ preset: PRESETS[2], repli: null });

    // GM2, un canal mélodique : 121 n'est pas une banque du SoundFont, le même programme joue en banque 0.
    const gm2 = lu(0, [[0, 121], [32, 0]], 4)!;
    expect(presetDuRang(PRESETS, gm2.programme, gm2.banque)).toEqual({ preset: PRESETS[1], repli: "banque-0" });

    // GM2 (120) et XG (127) au canal dix : le kit que le programme désigne, et non le kit Standard.
    expect(voieDuCanal(PRESETS, 9, lu(9, [[0, 120], [32, 0]], 25)!)).toEqual({ voie: "soundfont", programme: 25, banque: 128 });
    expect(voieDuCanal(PRESETS, 9, lu(9, [[0, 127], [32, 0]], 25)!)).toEqual({ voie: "soundfont", programme: 25, banque: 128 });
  });
});

/** Les sélections de banque d'un canal et son premier changement de programme, dans l'ordre du fichier. */
function entete(octets: Uint8Array, canal: number): string[] {
  const vus: string[] = [];
  for (const e of parseMidi(octets).tracks.flat() as Array<{ type: string; channel?: number; controllerType?: number; value?: number; programNumber?: number }>) {
    if (e.channel !== canal) continue;
    if (e.type === "controller" && (e.controllerType === 0 || e.controllerType === 32)) vus.push(`CC${e.controllerType}=${e.value}`);
    if (e.type === "programChange") { vus.push(`PC${e.programNumber}`); break; }
  }
  return vus;
}

/** [cas, canal, banque, programme, ce qui s'écrit devant la première note]. */
const ECRITS: Array<[string, number, number, number, string[]]> = [
  ["une banque de 2 à 127 en CC0 seul, CC32 nul", 0, 64, 64, ["CC0=64", "CC32=0", "PC64"]],
  ["la variation GS 8.4", 0, 8, 4, ["CC0=8", "CC32=0", "PC4"]],
  ["la banque 2", 0, 2, 0, ["CC0=2", "CC32=0", "PC0"]],
  ["la banque 127", 3, 127, 5, ["CC0=127", "CC32=0", "PC5"]],
  ["la banque 1, sur 14 bits : CC0 = 1 désigne déjà le kit", 0, 1, 0, ["CC0=0", "CC32=1", "PC0"]],
  ["un kit hors du canal dix, sur 14 bits comme avant", 0, 128, 25, ["CC0=1", "CC32=0", "PC25"]],
  ["un kit au canal dix, par son seul programme", 9, 128, 25, ["PC25"]],
];
const NOTES = [{ note: 60, velocite: 100, debut: 0, fin: 0.5 }];
const octetsDe = async (f: File) => new Uint8Array(await f.arrayBuffer());
const GROOVE: ConfigGrooveBox = {
  cle: "C", gamme: "majeur", genre: "pop", progression: "I-V-vi-IV", extension: "aucune", tempo: 120, dureeAccord: 2,
  nbAccords: 4, styleRythme: "Pop dance", neurones: 10, connectivite: 0.3, memoire: 0.3, spectre: 0.9, octave: 4,
  densite: 0.7, repetition: 0.25, silence: 0.1, graine: 42,
};

describe("la banque qu'Attic écrit : CC0 seul, et le kit du canal dix par son programme", () => {
  it.each(ECRITS)("%s, par les trois écrivains de midi-ecriture.ts", async (_cas, canal, banque, programme, attendu) => {
    const parNotes = await octetsDe(notesVersFichierMidi(NOTES, 120, canal, banque, programme));
    const applique = await octetsDe(await appliquerInstrumentMidi(notesVersFichierMidi(NOTES, 120, canal), banque * 128 + programme, canal));
    const parCanal = appliquerInstrumentsParCanal(await octetsDe(notesVersFichierMidi(NOTES, 120, canal)), new Map([[canal, banque * 128 + programme]]));
    for (const octets of [parNotes, applique, parCanal]) {
      expect(entete(octets, canal)).toEqual(attendu);
      // Relu, il demande au SoundFont le rang voulu : au canal dix, `rangDemande` en fait le kit.
      expect(rangDemande(canal, analyserMidi(parseMidi(octets)).canauxInstrument.get(canal)!)).toEqual({ banque, programme });
    }
  });

  it("DE MÊME DANS UN MORCEAU ABC, dont la première voix va au premier canal", () => {
    for (const [, canal, banque, programme, attendu] of ECRITS.filter(([, c]) => c === 0)) {
      const morceau = lireMorceau("X:1\nT:Essai\nM:4/4\nL:1/4\nK:C\nCDEF|]");
      const { octets } = morceauVersMidi(morceau, { tempoParDefaut: 120, instrumentVoix: banque * 128 + programme, instrumentAccords: 0, jouerAccords: false });
      expect(entete(octets, canal)).toEqual(attendu);
    }
  });

  it("ET LA BOÎTE À GROOVE ÉCRIT SON KIT STANDARD PAR SON SEUL PROGRAMME, dans ses deux fichiers", () => {
    const r = genererGrooveBox(GROOVE);
    expect(entete(r.midiBytes, 9)).toEqual(["PC0"]);
    expect(entete(r.midiBatterie, 9)).toEqual(["PC0"]);
  });
});
