// plugins/silences-generateurs.test.ts — Les générateurs qui sortent MIDI ou séquence n'ajoutent
// plus de silence final à leur audio.
//
// REVUE DES SORTIES MIDI ET SÉQUENCE, 2026-12-16. Quatre générateurs ajoutaient une constante fixe
// après leur dernière note (+0,5 s dans Pulsation, +1 s dans Mélodie aléatoire, +0,3 s dans les deux
// réservoirs), et le rendu des banques ajoutait +0,1 s après le relâchement. La batterie synthétisée
// gardait en plus 0,5 s de tampon au-delà de la dernière trace de son.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { ctxDEssai } from "../core/contexte-essai";
import { notesVersFichierMidi } from "../audio/midi-ecriture";
import { rendreBatterieMidi } from "../audio/tone-synths";
import { toutesLesFiches } from "./catalogue-pret";

const fiche = (id: string) => toutesLesFiches.find((f) => f.id === id)!;

const bornes = (x: Float32Array, seuil = 1e-7) => {
  let debut = 0;
  while (debut < x.length && Math.abs(x[debut]) <= seuil) debut++;
  let fin = x.length - 1;
  while (fin >= 0 && Math.abs(x[fin]) <= seuil) fin--;
  return { debut, fin, silenceFin: x.length - 1 - fin };
};

describe("les générateurs MIDI et séquence sans silence final ajouté", () => {
  it("PULSATION : la durée suit la longueur du battement, sans plancher à 0,5 s ni coupe à 0,6 s", async () => {
    const pulsation = fiche("pulsation");
    const entree = { notes: [{ note: 48, velocite: 110, debut: 0, fin: 0.03 }] };
    for (const [longueurMs, attendu] of [[120, 0.12], [600, 0.6]] as const) {
      const r = await pulsation.executer(ctxDEssai(
        [entree], { "Longueur du battement": longueurMs }, { ficheId: "pulsation" },
      ) as never);
      const seq = r.valeurs[0] as { notes: { fin: number }[]; duree?: number };
      const audio = r.valeurs[2] as AudioBuffer;
      expect(seq.duree).toBeCloseTo(attendu, 5);
      expect(seq.notes.at(-1)!.fin).toBeCloseTo(attendu, 5);
      expect(audio.duration).toBeCloseTo(attendu, 5);
      expect(bornes(audio.getChannelData(0)).silenceFin).toBeLessThan(4);
    }
  });

  it("MÉLODIE ALÉATOIRE : l'audio FM s'arrête à la mesure, sans la seconde finale", async () => {
    const r = await fiche("melodie-aleatoire").executer(ctxDEssai(
      [], { Graine: 7, Mesures: 1, Tempo: 120, Synthèse: "FM/Oscillateurs" }, { ficheId: "melodie-aleatoire" },
    ) as never);
    const audio = r.valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(2, 5);
  });

  it("RÉSERVOIR MUSICAL ET MULTI-RÉSERVOIRS : l'audio s'arrête à la dernière note, sans 0,3 s", async () => {
    for (const id of ["reservoir-musical", "multi-reservoirs"]) {
      const r = await fiche(id).executer(ctxDEssai(
        [], { Graine: 7, Synthèse: "FM/Oscillateurs" }, { ficheId: id },
      ) as never);
      const audio = r.valeurs[0] as AudioBuffer;
      expect(audio.duration, id).toBeCloseTo(8, 5);
    }
  });

  it("SAMPLER MULTI-ZONES : l'audio s'arrête au relâchement, sans 0,1 s de plus", async () => {
    const sr = 44100;
    const sample = new AudioBuffer({ numberOfChannels: 1, length: 4410, sampleRate: sr });
    const d = sample.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / sr);
    const banque = {
      zones: [{ racine: 69, basse: 0, haute: 127, audio: sample, boucle: { debut: 0, fin: 4409 } }],
      racineSource: 69, largeur: 12, noteBasse: 0, noteHaute: 127,
    };
    const midi = notesVersFichierMidi([{ note: 69, velocite: 100, debut: 0, fin: 0.2 }], 120);
    const r = await fiche("sampler-multizones").executer(ctxDEssai(
      [midi, banque], {}, { ficheId: "sampler-multizones" },
    ) as never);
    const audio = r.valeurs[0] as AudioBuffer;
    expect(audio.duration).toBeCloseTo(0.25, 5);
    expect(bornes(audio.getChannelData(0)).silenceFin).toBeLessThan(4);
  });

  it("BATTERIE SYNTHÉTISÉE : le tampon s'arrête à la dernière trace de son", async () => {
    const audio = await rendreBatterieMidi({
      notes: [{ note: 75, velocite: 100, debut: 0, fin: 0.1 }],
      volume: 80,
      sampleRate: 44100,
      graine: 1,
    });
    expect(audio.duration).toBeLessThan(0.6);
    expect(bornes(audio.getChannelData(0)).silenceFin).toBe(0);
  });
});
