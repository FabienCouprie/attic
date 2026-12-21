// plugins/molette-noeuds.test.ts — Chaque nœud d'instrument passe la molette d'une note MIDI à son moteur.
//
// LE MANQUE, RELEVÉ LE 2026-12-20 : chaque nœud qui joue un MIDI calculait la fréquence d'une note à son
// attaque, et la molette qui tournait ensuite n'arrivait pas au moteur. Chaque cas joue un la tenu deux
// secondes, la molette poussée à un dixième de seconde, puis le même fichier où elle reste au centre :
// avant la poussée, le son est le même à une échelle près (plusieurs moteurs ramènent la note entière à
// une crête) ; après, il change. La hauteur elle-même est mesurée moteur par moteur dans
// `audio/molette-moteurs.test.ts`.
import "node-web-audio-api/polyfill.js";
import { writeMidi } from "midi-file";
import { describe, expect, it } from "vitest";

import { lancerFiche, type FicheLancable, type Reglages } from "../audio/lancer-fiche";
import { fiches as fichesKarplus } from "./karplus-strong";
import { fiches as fichesPhysiques } from "./modeles-physiques";
import { fiches as fichesExotiques } from "./syntheses-exotiques";
import { fiches as fichesTone } from "./tone-synths";
import { fiches as fichesToneFm } from "./tone-synths-fm";

const TOUTES = [...fichesKarplus, ...fichesPhysiques, ...fichesExotiques, ...fichesTone, ...fichesToneFm];
const fiche = (id: string) => TOUTES.find((f) => f.id === id) as unknown as FicheLancable;

/** Le la tenu deux secondes, à 120 à la noire et 480 tics par noire ; la molette à `valeur` à 0,1 s. */
function fichier(valeur: number): File {
  const piste = [
    { deltaTime: 0, type: "setTempo", microsecondsPerBeat: 500000 },
    { deltaTime: 0, type: "noteOn", channel: 0, noteNumber: 69, velocity: 100 },
    { deltaTime: 96, type: "pitchBend", channel: 0, value: valeur },
    { deltaTime: 1824, type: "noteOff", channel: 0, noteNumber: 69, velocity: 0 },
    { deltaTime: 0, type: "endOfTrack" },
  ];
  const octets = writeMidi({ header: { format: 0, numTracks: 1, ticksPerBeat: 480 }, tracks: [piste] } as never);
  return new File([new Uint8Array(octets)], "la.mid");
}

const NOEUDS: [string, Reglages][] = [
  ["karplus-strong", { Graine: 77 }], ["vent-guide-onde", { Graine: 77 }], ["barre-modale", {}],
  ["synthese-scanning", {}], ["terrain-onde", {}], ["voyelle-fof", { Graine: 77 }],
  // À sa résonance par défaut, 0,7 par période, la corde de Pluck se tait avant la poussée de la molette.
  ["membrane-synth", {}], ["metal-synth", {}], ["poly-synth", {}], ["fm-synth", {}], ["pluck-synth", { Graine: 77, Resonance: 0.99 }],
];

/**
 * Le plus grand écart entre `avec` et la droite `a·sans + b` la plus proche, sur `[de, a[` : une note
 * ramenée à une crête change d'échelle, et le terrain d'onde retire en plus sa moyenne.
 */
function ecartAffine(avec: Float32Array, sans: Float32Array, de: number, jusque: number): number {
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = de; i < jusque; i++) { n++; sx += sans[i]; sy += avec[i]; sxx += sans[i] * sans[i]; sxy += sans[i] * avec[i]; }
  const pente = (n * sxy - sx * sy) / (n * sxx - sx * sx), origine = (sy - pente * sx) / n;
  let m = 0;
  for (let i = de; i < jusque; i++) m = Math.max(m, Math.abs(avec[i] - (pente * sans[i] + origine)));
  return m;
}

describe("chaque nœud d'instrument suit la molette de la note", () => {
  for (const [id, reglages] of NOEUDS) {
    it(id, async () => {
      const rendre = async (valeur: number) => {
        const r = await lancerFiche(fiche(id), reglages, { entrees: [fichier(valeur)] });
        expect(r.levee, "le nœud a levé").toBeNull();
        expect(r.erreurRendue, r.message).toBe(false);
        const b = r.valeurs[0] as AudioBuffer;
        return { x: b.getChannelData(0).slice(), sr: b.sampleRate };
      };
      const [avec, sans] = [await rendre(4096), await rendre(0)];
      const borne = Math.floor(0.1 * avec.sr) - 1, fin = Math.min(Math.floor(0.5 * avec.sr), avec.x.length, sans.x.length);
      const crete = avec.x.slice(0, borne).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(crete).toBeGreaterThan(0);
      expect(ecartAffine(avec.x, sans.x, 0, borne)).toBeLessThan(1e-4 * crete);
      expect(ecartAffine(avec.x, sans.x, borne + 512, fin)).toBeGreaterThan(1e-2 * crete);
    }, 60_000);
  }
});
