// plugins/points-ecoute-duree.test.ts — Les points d'écoute n'ajoutent-ils ni silence initial ni
// silence final à ce qu'ils reçoivent ?
//
// LE DÉFAUT COMMUN ÉTAIT UN PLANCHER D'UNE DEMI-SECONDE. `rendreSequence` l'avait pour « Point
// d'écoute séquence » ; `rendreMidiDepuisBytes` et `rendreAvecSF2` l'avaient aussi pour « Point
// d'écoute MIDI », qui rallongeait une note de 0,2 s à 0,5 s. Un tampon AudioBuffer ne peut pas être
// vide, d'où un seul échantillon seulement pour une durée nulle.
import "node-web-audio-api/polyfill.js";
import { afterEach, describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import type { StructureSF2 } from "../audio/soundfont";
import { fiches as fichesSorties } from "./sorties";
import { fiches as fichesConversion } from "./sortie-conversion";

const pointEcoute = fichesConversion.find((f) => f.id === "point-ecoute")!;
const sortieAudio = fichesSorties.find((f) => f.id === "sortie-audio")!;
const pointMidi = fichesSorties.find((f) => f.id === "point-ecoute-midi")!;

const g = globalThis as { __attic_sf2__?: StructureSF2 | null };
afterEach(() => { g.__attic_sf2__ = null; });

const bornes = (x: Float32Array, seuil = 1e-7) => {
  let debut = 0;
  while (debut < x.length && Math.abs(x[debut]) <= seuil) debut++;
  let fin = x.length - 1;
  while (fin >= 0 && Math.abs(x[fin]) <= seuil) fin--;
  return { debut, fin, silenceFin: x.length - 1 - fin };
};

/** Le seuil du SoundFont suit son gain général : plus bas, la queue d'un relâchement passe plus tôt sous un seuil fixe. */
const SEUIL_SF2 = 5e-8;

const sinusBordsPleins = (duree: number, sr = 44100) => {
  const b = new AudioBuffer({ numberOfChannels: 1, length: Math.ceil(duree * sr), sampleRate: sr });
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = 0.25 * Math.cos((2 * Math.PI * 440 * i) / sr);
  return b;
};

/** Un SoundFont d'essai : une note d'un dixième de seconde, sans boucle, à son relâchement par défaut. */
function sf2Court(): StructureSF2 {
  const smpl = Int16Array.from({ length: 44100 }, (_, i) => Math.round(8192 * Math.sin((2 * Math.PI * i) / 100)));
  return {
    programme: 0, nom: "factice", smpl, bufferOriginal: new ArrayBuffer(0),
    echantillons: [{
      nom: "Piano", debut: 0, fin: 44100, debutBoucle: 0, finBoucle: 0,
      taux: 44100, noteOriginale: 69, correction: 0, type: 1,
    }],
    instruments: [{
      nom: "Piano", zones: [{
        noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, echantillonId: 0,
        boucleActive: false, rootKey: 69,
      }],
    }],
    presets: [{
      nom: "Piano", programme: 0, banque: 0, zones: [{
        noteMin: 0, noteMax: 127, velMin: 0, velMax: 127, instrumentIdx: 0,
      }],
    }],
  };
}

const midi = (debut: number, fin: number) =>
  notesVersFichierMidi([{ note: 69, velocite: 100, debut, fin }], 120, 0);

const jouerMidi = (fichier: File, parametres: Record<string, string | number>) =>
  pointMidi.executer(ctxDEssai([fichier, null], parametres, { ficheId: "point-ecoute-midi" }) as never);

describe("les points d'écoute audio", () => {
  it("POINT D'ÉCOUTE ET SORTIE AUDIO NE CHANGENT NI LA DURÉE NI LES BORDS", async () => {
    const source = sinusBordsPleins(0.2);
    const r1 = await pointEcoute.executer(ctxDEssai([source], {}, { ficheId: "point-ecoute" }) as never);
    const audio1 = r1.valeurs[0] as AudioBuffer;
    expect(audio1).toBe(source);
    const r2 = await sortieAudio.executer(ctxDEssai([source], { Volume: 50 }, { ficheId: "sortie-audio" }) as never);
    const audio2 = r2.valeurs[0] as AudioBuffer;
    expect(audio2.duration).toBeCloseTo(0.2, 5);
    expect(audio2.length).toBe(source.length);
    const b2 = bornes(audio2.getChannelData(0));
    expect(b2.debut).toBe(0);
    expect(b2.silenceFin).toBe(0);
  });
});

describe("le point d'écoute MIDI", () => {
  // DÉFAUT REPLANTÉ en remettant le plancher de 0,5 s dans `midi-montage.ts` ou `midi-soundfont.ts` :
  // les cas FM et SoundFont tombent.
  it("EN FM, UNE NOTE COURTE GARDE SA DURÉE EXACTE, sans silence final ajouté", async () => {
    const audio = (await jouerMidi(midi(0, 0.2), { Synthèse: "FM/Oscillateurs", Volume: 80 })).valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.2, 5);
    const b = bornes(audio.getChannelData(0));
    expect(b.debut).toBeLessThan(4);
    expect(b.silenceFin).toBeLessThan(4);
  });

  it("EN FM, UNE NOTE DÉCALÉE COMMENCE À SA PLACE ET FINIT À LA SIENNE", async () => {
    const audio = (await jouerMidi(midi(0.3, 0.45), { Synthèse: "FM/Oscillateurs", Volume: 80 })).valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.45, 5);
    const b = bornes(audio.getChannelData(0));
    // Le silence de 0,3 s est celui de la note ; aucun silence n'est ajouté après elle.
    expect(b.debut / audio.sampleRate).toBeCloseTo(0.3, 3);
    expect(b.silenceFin).toBeLessThan(4);
  });

  it("AU SOUNDFONT, UNE NOTE COURTE GARDE SA DURÉE ET SON RELÂCHEMENT, sans plancher à 0,5 s", async () => {
    g.__attic_sf2__ = sf2Court();
    const audio = (await jouerMidi(midi(0, 0.2), { Synthèse: "SoundFont", Volume: 80 })).valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeGreaterThan(0.2);
    expect(audio.duration).toBeLessThan(0.25);
    const b = bornes(audio.getChannelData(0), SEUIL_SF2);
    expect(b.debut).toBeLessThan(4);
    expect(b.silenceFin).toBeLessThan(4);
  });

  it("AU SOUNDFONT, UNE NOTE DÉCALÉE COMMENCE À SA PLACE ET FINIT À LA SIENNE", async () => {
    g.__attic_sf2__ = sf2Court();
    const audio = (await jouerMidi(midi(0.3, 0.45), { Synthèse: "SoundFont", Volume: 80 })).valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeGreaterThan(0.45);
    expect(audio.duration).toBeLessThan(0.5);
    const b = bornes(audio.getChannelData(0), SEUIL_SF2);
    expect(b.debut / audio.sampleRate).toBeCloseTo(0.3, 3);
    expect(b.silenceFin).toBeLessThan(4);
  });
});
