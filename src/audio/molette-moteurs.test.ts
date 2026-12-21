// audio/molette-moteurs.test.ts — Les moteurs des instruments font entendre la molette d'une note.
//
// LE MANQUE, RELEVÉ LE 2026-12-20 : la corde pincée, le vent, la barre, le balayage, le terrain d'onde,
// les formants et les synthés de Tone.js recevaient une fréquence, fixée à l'attaque. Chaque cas rend
// une note avec la molette à +1 demi-ton à un instant, puis la même sans : avant l'instant, le son est
// le même au bit près ; après, la hauteur monte de cent cents. Les modèles physiques ont leur propre
// accord, et la tolérance y est de trois cents.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { calculerCordePincee } from "./corde-pincee";
import { synthetiserVent } from "./guides-onde";
import { barre, synthetiserBarre } from "./barre-modale";
import { synthetiserScanning } from "./scanning";
import { synthetiserTerrain } from "./terrain-onde";
import { laVoyelle, synthetiserFof } from "./fof";
import { genererMembraneSynth, genererMetalSynth, genererModulationSynth, genererPolySynth } from "./tone-synths";
import { picLePlusFort } from "./pic-en-cents-essai";

const SR = 44100;
/** La molette à +1 demi-ton à partir de `instant`, en rapport de fréquence. */
const glisse = (instant: number) => (t: number) => (t >= instant ? 2 ** (1 / 12) : 1);
/** Un hasard à graine fixe, le même à chaque rendu. */
const hasard = () => { let s = 12345; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); };

/** La hauteur de la raie la plus forte entre 380 et 540 Hz d'une tranche, en cents au-dessus de 440 Hz. */
const hauteur = (x: Float32Array, de: number, a: number) =>
  picLePlusFort(x.slice(Math.floor(de * SR), Math.floor(a * SR)), SR, 440, 380, 540);

/**
 * Rend avec et sans molette, vérifie que la tranche `avant` a la même hauteur, et rend ce que la molette
 * change à la hauteur de la tranche `apres`, en cents.
 *
 * LA HAUTEUR, ET NON LES ÉCHANTILLONS : le vent, le terrain et le synthé polyphonique ramènent la note
 * entière à une crête ou à une moyenne, de sorte qu'une molette qui change la fin change l'échelle du
 * début, sans changer sa raie.
 */
async function ecart(rendre: (avec: boolean) => Float32Array | Promise<Float32Array>, avant: [number, number], apres: [number, number]): Promise<number> {
  const [avec, sans] = [await rendre(true), await rendre(false)];
  expect(Math.abs(hauteur(avec, ...avant) - hauteur(sans, ...avant))).toBeLessThan(0.01);
  return hauteur(avec, ...apres) - hauteur(sans, ...apres);
}
const AVANT: [number, number] = [0.25, 0.75], APRES: [number, number] = [1.25, 1.75];
const pres = (cents: number, tolerance: number) => expect(Math.abs(cents - 100), `${cents.toFixed(3)} cents`).toBeLessThan(tolerance);

describe("les modèles physiques et les synthèses du lot 3 suivent la molette", () => {
  it("la corde pincée", async () => {
    pres(await ecart((avec) => calculerCordePincee({
      frequence: 440, sampleRate: SR, duree: 2, bruit: 0.005, coupure: 10000, resonance: 1, debutRelache: 2, relache: 0,
      volume: 1, aleatoire: hasard(), ...(avec ? { glisse: glisse(1) } : {}),
    }), AVANT, APRES), 3);
  });

  it("le vent", async () => {
    pres(await ecart((avec) => synthetiserVent({
      instrument: "clarinette", frequence: 440, duree: 2, frequenceEch: SR, pression: 1, souffle: 0, vibrato: 0,
      frequenceVibrato: 5, attaque: 0.05, extinction: 0.05, ...(avec ? { glisse: glisse(1) } : {}),
    }, hasard()).signal, AVANT, APRES), 3);
  });

  it("la barre", async () => {
    pres(await ecart((avec) => synthetiserBarre({
      barre: barre("vibraphone"), frequence: 440, duree: 2, frequenceEch: SR, durete: 0.5, amortissement: 0, tremolo: 0,
      frequenceTremolo: 5, ...(avec ? { glisse: glisse(1) } : {}),
    }), AVANT, APRES), 3);
  });

  it("le balayage", async () => {
    pres(await ecart((avec) => synthetiserScanning({
      frequence: 440, duree: 2, frequenceEch: SR, masses: 64, cadence: 50, tension: 0.3, rappel: 0.1, amortissement: 0.01,
      excitation: "pincee", force: 1, ...(avec ? { glisse: glisse(1) } : {}),
    }, hasard()).signal, AVANT, APRES), 0.5);
  });

  it("le terrain d'onde", async () => {
    pres(await ecart((avec) => synthetiserTerrain({
      terrain: "classique", orbite: "cercle", frequence: 440, duree: 2, frequenceEch: SR, rayon: 0.5, aplatissement: 1,
      rapportX: 1, rapportY: 1, derive: 0, centreX: 0.3, centreY: 0.2, ...(avec ? { glisse: glisse(1) } : {}),
    }).signal, AVANT, APRES), 0.5);
  });

  it("les formants", async () => {
    pres(await ecart((avec) => synthetiserFof({
      voyelle: laVoyelle("a"), frequence: 440, duree: 2, frequenceEch: SR, attaque: 0.003, facteurLargeur: 1,
      decalageFormants: 0, vibrato: 0, frequenceVibrato: 5, jitter: 0, ...(avec ? { glisse: glisse(1) } : {}),
    }, hasard()).signal, AVANT, APRES), 1);
  });
});

describe("les synthés de Tone.js suivent la molette par leur désaccord", () => {
  const desaccords = (avec: boolean, instant: number) => (avec ? { desaccords: [{ instant, cents: 100 }] } : {});
  const gauche = async (b: Promise<AudioBuffer>) => (await b).getChannelData(0).slice();

  it("le synthé à modulation", async () => {
    pres(await ecart((avec) => gauche(genererModulationSynth({
      note: "A4", duree: 2, volume: 80, mode: "AM", sustain: 1, release: 0.1, sampleRate: SR, ...desaccords(avec, 1),
    })), AVANT, APRES), 0.5);
  });

  it("le synthé polyphonique", async () => {
    pres(await ecart((avec) => gauche(genererPolySynth({
      notes: ["A4"], dureeNote: 2, volume: 80, waveform: "sine", sustain: 1, sampleRate: SR, ...desaccords(avec, 1),
    })), AVANT, APRES), 0.5);
  });

  it("la membrane", async () => {
    pres(await ecart((avec) => gauche(genererMembraneSynth({
      note: "A4", duree: 1, volume: 80, decay: 2, release: 2, sampleRate: SR, ...desaccords(avec, 0.15),
    })), [0.06, 0.14], [0.2, 0.45]), 1);
  });

  it("le métal : rien ne change avant l'instant, tout après", async () => {
    // Un son inharmonique, sans raie à mesurer : le cas tient seulement que le désaccord agit à son instant.
    const rendre = (avec: boolean) => gauche(genererMetalSynth({ note: "A4", duree: 0.5, volume: 80, sampleRate: SR, ...desaccords(avec, 0.05) }));
    const [avec, sans] = [await rendre(true), await rendre(false)];
    const borne = Math.floor(0.05 * SR) - 1;
    // LE SYNTHÉ RAMÈNE SA CRÊTE À UNE VALEUR FIXE sur toute la note : le début change d'échelle, pas de forme.
    let fort = 0;
    for (let i = 1; i < borne; i++) if (Math.abs(sans[i]) > Math.abs(sans[fort])) fort = i;
    const echelle = avec[fort] / sans[fort];
    const plusGrandEcart = (de: number, a: number) => { let m = 0; for (let i = de; i < a; i++) m = Math.max(m, Math.abs(avec[i] - echelle * sans[i])); return m; };
    const crete = Math.abs(avec[fort]);
    expect(plusGrandEcart(0, borne)).toBeLessThan(1e-4 * crete);
    expect(plusGrandEcart(borne + 256, borne + 4096)).toBeGreaterThan(0.1 * crete);
  });
});
