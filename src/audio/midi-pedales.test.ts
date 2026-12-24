// audio/midi-pedales.test.ts — Les pédales de maintien (CC 64) et tonale (CC 66) tiennent-elles le son
// d'une note comme FluidSynth le tient, sans rien changer aux notes que lisent les partitions ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-24 en mesurant le suivi des temps sur le corpus ASAP :
// le rendu MIDI ignorait la pédale. `analyserMidi` ne gardait des contrôleurs que 7, 10, 11, 91 et 121, et
// chaque note s'éteignait au relâchement de sa touche. Dans ASAP, 46,7 % des notes sont relâchées pédale
// enfoncée : un piano rendu sonnait sec, chaque note coupée là où le pianiste la laissait sonner.
//
// Les règles viennent du source de FluidSynth : voir l'en-tête de `midi-pedales.ts`.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { analyserMidi, type ChangementControleur } from "./midi";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { PEDALE_DE_MAINTIEN, PEDALE_TONALE, notesTenuesParLesPedales } from "./midi-pedales";
import { ecrireSF2 } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

type N = { note: number; canal: number; debut: number; fin: number };
const note = (n: number, debut: number, fin: number, canal = 0): N => ({ note: n, canal, debut, fin });
const cc = (instant: number, controleur: number, valeur: number): ChangementControleur => ({ instant, controleur, valeur });
const maintien = (instant: number, valeur: number) => cc(instant, PEDALE_DE_MAINTIEN, valeur);
const tonale = (instant: number, valeur: number) => cc(instant, PEDALE_TONALE, valeur);
/** Les fins de son des notes, sous les changements du canal 0, le fichier finissant à 10 s. */
const fins = (notes: N[], changements: ChangementControleur[], finDuFichier = 10) =>
  notesTenuesParLesPedales(notes, new Map([[0, changements]]), finDuFichier).map((n) => n.fin);

describe("la pédale de maintien (CC 64)", () => {
  it("UNE TOUCHE RELÂCHÉE PÉDALE ENFONCÉE SONNE JUSQU'AU RELÈVEMENT DE LA PÉDALE : fluid_voice_noteoff", () => {
    expect(fins([note(60, 0, 0.5), note(64, 0.2, 1.5)], [maintien(0.1, 127), maintien(1, 0)])).toEqual([1, 1.5]);
  });

  it("ELLE NE TIENT QUE CE QU'ELLE TROUVE RELÂCHÉ PENDANT QU'ELLE EST ENFONCÉE, touche d'abord à instant égal", () => {
    // Relâchée avant l'appui, au même instant que l'appui, au même instant que le relèvement : rien ne change.
    expect(fins([note(60, 0, 0.1), note(62, 0, 0.2), note(64, 0, 1)], [maintien(0.2, 127), maintien(1, 0)])).toEqual([0.1, 0.2, 1]);
  });

  it("UNE TOUCHE REFRAPPÉE NE COUPE PAS LA NOTE QUE LA PÉDALE TIENT : les deux sonnent jusqu'au relèvement", () => {
    // `fluid_synth_release_voice_on_same_note_LOCAL`, « synth.note-cut » à 0.
    expect(fins([note(60, 0, 0.2), note(60, 0.5, 0.7)], [maintien(0, 127), maintien(2, 0)])).toEqual([2, 2]);
  });

  it("ELLE EST ENFONCÉE À 64 ET AU-DESSUS, sans demi-pédale : fluid_channel_sustained", () => {
    const sous = (valeur: number) => fins([note(60, 0, 0.5)], [maintien(0, valeur), maintien(1, 0)])[0];
    expect([sous(63), sous(64), sous(100)]).toEqual([0.5, 1, 1]);
    // Une valeur intermédiaire sous 64 la relève, comme 0.
    expect(fins([note(60, 0, 0.5)], [maintien(0, 90), maintien(0.8, 40), maintien(1, 0)])).toEqual([0.8]);
  });

  it("LA REMISE À ZÉRO DES CONTRÔLEURS (CC 121) LA RELÈVE", () => {
    expect(fins([note(60, 0, 0.5)], [maintien(0, 127), cc(0.75, 121, 0), maintien(2, 0)])).toEqual([0.75]);
  });

  it("UNE PÉDALE QUE LE FICHIER NE RELÈVE PAS SE RELÈVE À SA FIN", () => {
    expect(fins([note(60, 0, 0.5)], [maintien(0.25, 127)], 3.5)).toEqual([3.5]);
  });

  it("ELLE NE TIENT QUE LES NOTES DE SON CANAL", () => {
    const tenues = notesTenuesParLesPedales([note(60, 0, 0.5, 0), note(60, 0, 0.5, 1)],
      new Map([[1, [maintien(0, 127), maintien(1, 0)]]]), 10);
    expect(tenues.map((n) => n.fin)).toEqual([0.5, 1]);
  });

  it("SANS PÉDALE, LES NOTES REÇUES REVIENNENT TELLES QUELLES, le même tableau : un rendu identique au bit près", () => {
    const notes = [note(60, 0, 0.5)];
    expect(notesTenuesParLesPedales(notes, new Map([[0, [cc(0, 7, 90)]]]), 10)).toBe(notes);
    expect(notesTenuesParLesPedales(notes, new Map([[0, [maintien(0.6, 127), maintien(1, 0)]]]), 10)).toBe(notes);
  });
});

describe("la pédale tonale (CC 66)", () => {
  it("ELLE NE TIENT QUE LES TOUCHES ENFONCÉES QUAND ELLE S'ENFONCE : sostenuto_orderid > voice->id", () => {
    // Enfoncée à 0,1 s : la note frappée avant est tenue, la note frappée après ne l'est pas, ni celle
    // relâchée avant ; celle frappée à l'instant même où elle s'enfonce l'est.
    expect(fins([note(48, 0, 0.5), note(64, 0.2, 0.4), note(67, 0, 0.05), note(52, 0.1, 0.3)],
      [tonale(0.1, 127), tonale(1.2, 0)])).toEqual([1.2, 0.4, 0.05, 1.2]);
  });

  it("RELEVER LA PÉDALE DE MAINTIEN NE RELÂCHE PAS CE QUE TIENT LA PÉDALE TONALE", () => {
    expect(fins([note(48, 0, 0.5), note(64, 0.2, 0.4)],
      [tonale(0.1, 127), maintien(0.3, 127), maintien(0.8, 0), tonale(1.2, 0)])).toEqual([1.2, 0.8]);
  });

  it("RELEVÉE, ELLE PASSE SES NOTES À LA PÉDALE DE MAINTIEN SI CELLE-CI EST ENFONCÉE, et les relâche sinon", () => {
    expect(fins([note(48, 0, 0.5)], [tonale(0.1, 127), maintien(1, 127), tonale(1.2, 0), maintien(2, 0)])).toEqual([2]);
    expect(fins([note(48, 0, 0.5)], [tonale(0.1, 127), maintien(1, 127), maintien(1.1, 0), tonale(1.2, 0)])).toEqual([1.2]);
  });

  it("UNE TOUCHE QU'ELLE TIENT, REFRAPPÉE, EST TENUE À SON TOUR : la frappe hérite du rang de la voix (storeid)", () => {
    // La première frappe est tenue ; la seconde, frappée après l'appui sur la touche tenue, l'est aussi.
    // Une autre touche frappée après l'appui ne l'est pas.
    expect(fins([note(48, 0, 0.3), note(48, 0.6, 0.8), note(50, 0.6, 0.8)], [tonale(0.1, 127), tonale(1.5, 0)]))
      .toEqual([1.5, 1.5, 0.8]);
  });
});

// Un fichier d'une piste, à 120 BPM et 480 ticks par noire : 960 ticks par seconde.
type Evt = { t: number; type: "on" | "off" | "cc"; n?: number; cc?: number; v?: number; canal?: number };
const fichier = (evenements: Evt[], fin?: number): Uint8Array => {
  let avant = 0;
  const piste: unknown[] = [];
  for (const e of [...evenements].sort((a, b) => a.t - b.t)) {
    const tick = Math.round(e.t * 960), deltaTime = tick - avant, channel = e.canal ?? 0;
    avant = tick;
    if (e.type === "cc") piste.push({ deltaTime, type: "controller", channel, controllerType: e.cc, value: e.v });
    else piste.push({ deltaTime, type: e.type === "on" ? "noteOn" : "noteOff", channel, noteNumber: e.n, velocity: e.type === "on" ? 100 : 0 });
  }
  piste.push({ deltaTime: fin === undefined ? 0 : Math.round(fin * 960) - avant, type: "endOfTrack", meta: true });
  return new Uint8Array(writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never));
};
const PEDALE: Evt[] = [{ t: 0, type: "cc", cc: 64, v: 127 }, { t: 1, type: "cc", cc: 64, v: 0 }];
const COURTE: Evt[] = [{ t: 0, type: "on", n: 69 }, { t: 0.1, type: "off", n: 69 }];
const LONGUE: Evt[] = [{ t: 0, type: "on", n: 69 }, { t: 1, type: "off", n: 69 }];

describe("la lecture d'un fichier qui joue des pédales", () => {
  it("LES NOTES LUES RESTENT CELLES DES TOUCHES : ce que lisent partitions et transcriptions ne change pas", () => {
    const lu = analyserMidi(parseMidi(fichier([...COURTE, ...PEDALE, { t: 0.2, type: "cc", cc: 66, v: 127 }])));
    expect(lu.notes).toEqual(analyserMidi(parseMidi(fichier(COURTE))).notes);
    expect(lu.notes.map((n) => [n.debut, n.fin])).toEqual([[0, 0.1]]);
    expect(lu.dureeTotale).toBe(0.1);
    // Les deux pédales arrivent aux rendus, avec les autres contrôleurs.
    expect(lu.controleurs.get(0)).toEqual([
      { instant: 0, controleur: 64, valeur: 127 }, { instant: 0.2, controleur: 66, valeur: 127 }, { instant: 1, controleur: 64, valeur: 0 },
    ]);
  });

  it("LA FIN DU FICHIER EST SON DERNIER ÉVÉNEMENT, fin de piste comprise", () => {
    expect(analyserMidi(parseMidi(fichier(COURTE, 2.5))).finDuFichier).toBe(2.5);
    expect(analyserMidi(parseMidi(fichier([...COURTE, ...PEDALE]))).finDuFichier).toBe(1);
  });
});

describe("le rendu d'un fichier qui joue de la pédale", () => {
  const SR = 44100;
  const SF2 = analyserSF2(ecrireSF2(
    [{ nom: "Sinus", donnees: Int16Array.from({ length: Math.round(1.2 * SR) }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100))), taux: SR, noteOriginale: 69 }],
    [{ nom: "Sinus", zones: [[[53, 0]]] }],
    [{ nom: "Plein", programme: 0, banque: 0, zones: [[[41, 0]]] }],
  ));
  const rendre = (octets: Uint8Array, mode: "SoundFont" | "FM/Oscillateurs") =>
    rendreMidiDepuisBytes(octets, mode, 100, undefined, undefined, undefined, SF2);

  it.each(["SoundFont", "FM/Oscillateurs"] as const)(
    "EN %s, UNE TOUCHE D'UN DIXIÈME DE SECONDE SOUS LA PÉDALE SONNE COMME UNE TOUCHE TENUE JUSQU'AU RELÈVEMENT",
    async (mode) => {
      const pedale = await rendre(fichier([...COURTE, ...PEDALE]), mode);
      const tenue = await rendre(fichier(LONGUE), mode);
      expect(pedale.length).toBe(tenue.length);
      expect(pedale.getChannelData(0)).toEqual(tenue.getChannelData(0));
      expect(pedale.getChannelData(1)).toEqual(tenue.getChannelData(1));
      // Et non comme la touche seule : au-delà de 0,2 s, la note sans pédale est éteinte.
      const seule = await rendre(fichier(COURTE), mode);
      expect(seule.length).toBeLessThan(Math.round(0.2 * seule.sampleRate));
    },
  );
});
