// audio/enveloppe-de-note.test.ts — Une note courte s'éteint-elle sans claquer ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-20 sur « Billard sonore » : un choc de deux billes
// faisait entendre leurs deux fréquences et un clic. Une note de 120 ms au timbre sinus, dont le
// relâchement en dure 150, tombait de 0,252 à 0,082 en un échantillon, à 70 ms.
//
// LES RENDUS SONT MESURÉS, ET NON LA SEULE ENVELOPPE : la même formule vivait en quatre exemplaires, et
// une enveloppe juste que personne n'appelle ne corrige rien.
import { describe, expect, it } from "vitest";

import { enveloppeDeNote, type Adsr } from "./enveloppe-de-note";
import { notesVersFichierMidi } from "./midi-ecriture";
import { rendreMidiDepuisBytes } from "./midi-montage";
import { rendreSequence } from "./midi-sequence";
import { rendreReservoirAudio, type ConfigReservoir } from "./reservoir";

/**
 * Le do 0, 16,35 Hz. SI GRAVE QUE SA PENTE NE CACHE PAS UN SAUT : sur un la 2, la modulation des timbres
 * « Brillante » et « Percutante » monte aussi vite que la coupure, et le test restait vert sur le défaut.
 */
const NOTE = 12;
const FREQUENCE = 16.3516;
const DEBUT = 0.02;
/** De 10 ms à 300 ms par pas de 10 ms : en dessous et au-dessus de toutes les enveloppes du dépôt. */
const DUREES = Array.from({ length: 30 }, (_, i) => (i + 1) * 0.01);

/** Le plus grand écart entre deux échantillons voisins, rapporté à la crête. */
function plusGrandPas(tampon: AudioBuffer): number {
  const x = tampon.getChannelData(0);
  let crete = 1e-9, pas = 0;
  for (let i = 0; i < x.length; i++) {
    crete = Math.max(crete, Math.abs(x[i]));
    if (i > 0) pas = Math.max(pas, Math.abs(x[i] - x[i - 1]));
  }
  return pas / crete;
}

/**
 * Le plus grand pas qu'une note sans saut puisse faire, rapporté à sa crête : la pente de son onde, et
 * celle de son enveloppe, qui ne varie pas plus vite que de 0 à 1 en `attaque` secondes. Le double, parce
 * qu'une note très courte n'atteint pas son plein niveau.
 */
const pasPermis = (indice: number, rapport: number, attaque: number, sr: number) =>
  2 * ((2 * Math.PI * FREQUENCE * (1 + indice * rapport)) / sr + 1 / (attaque * sr));

describe("une note courte de la synthèse locale", () => {
  it.each([
    ["pur", 0, 1, 0.005],
    ["douce", 0.7, 1, 0.005],
    ["brillante", 3, 2, 0.005],
    ["percutante", 5, 2, 0.001],
  ] as const)("ne saute à aucune durée au timbre « %s »", async (caractere, indice, rapport, attaque) => {
    const sauts: string[] = [];
    for (const duree of DUREES) {
      // Le silence qui suit est rendu aussi : une note coupée avant de s'éteindre saute à sa fin.
      const tampon = await rendreSequence(
        [{ note: NOTE, velocite: 100, debut: DEBUT, fin: DEBUT + duree }],
        "FM/Oscillateurs", 80, undefined, undefined, undefined, caractere, DEBUT + duree + 0.01,
      );
      const pas = plusGrandPas(tampon);
      if (pas > pasPermis(indice, rapport, attaque, tampon.sampleRate)) sauts.push(`${Math.round(duree * 1000)} ms : ${pas.toFixed(3)}`);
    }
    expect(sauts).toEqual([]);
  });

  it("ne saute pas non plus quand elle vient d'un fichier MIDI", async () => {
    const sauts: string[] = [];
    for (const duree of DUREES) {
      const fichier = notesVersFichierMidi([{ note: NOTE, velocite: 100, debut: DEBUT, fin: DEBUT + duree }], 120);
      const tampon = await rendreMidiDepuisBytes(new Uint8Array(await fichier.arrayBuffer()), "FM/Oscillateurs", 80);
      const pas = plusGrandPas(tampon);
      if (pas > pasPermis(3, 2, 0.005, tampon.sampleRate)) sauts.push(`${Math.round(duree * 1000)} ms : ${pas.toFixed(3)}`);
    }
    expect(sauts).toEqual([]);
  });

  it("ne saute pas non plus dans un réservoir", () => {
    const sauts: string[] = [];
    for (const duree of DUREES) {
      const tampon = rendreReservoirAudio(
        [
          { note: NOTE, velocite: 100, debut: DEBUT, duree, silence: false },
          { note: NOTE, velocite: 100, debut: DEBUT + duree, duree: 0.01, silence: true },
        ], { volume: 80, timbre: "Sinus" } as ConfigReservoir,
      );
      const pas = plusGrandPas(tampon);
      if (pas > pasPermis(0, 1, 0.005, tampon.sampleRate)) sauts.push(`${Math.round(duree * 1000)} ms : ${pas.toFixed(3)}`);
    }
    expect(sauts).toEqual([]);
  });
});

describe("l'enveloppe d'une note", () => {
  const PUR: Adsr = { a: 0.02, d: 0.05, sVal: 1, r: 0.15 };
  const PERCUTANTE: Adsr = { a: 0.001, d: 0.06, sVal: 0.15, r: 0.03 };
  const LES_DEUX = [["pur", PUR], ["percutante", PERCUTANTE]] as const;

  /** La formule d'avant, mot pour mot : elle était juste dès que la note contenait son enveloppe. */
  const ancienne = (t: number, duree: number, { a, d, sVal, r }: Adsr) => {
    if (t < a) return t / a;
    if (t < a + d) return 1 - (1 - sVal) * ((t - a) / d);
    if (t < duree - r) return sVal;
    return sVal * (1 - (t - (duree - r)) / r);
  };

  it.each(LES_DEUX)("ne change rien à une note assez longue (%s)", (_nom, adsr) => {
    for (const duree of [0.2201, 0.25, 0.5, 1.7]) {
      const env = enveloppeDeNote(duree, adsr);
      let ecarts = 0;
      for (let i = 0; i < duree * 44100; i++) if (env(i / 44100) !== ancienne(i / 44100, duree, adsr)) ecarts++;
      expect(ecarts).toBe(0);
    }
  });

  it.each(LES_DEUX)("part de zéro, finit à zéro et ne saute jamais (%s)", (_nom, adsr) => {
    const total = adsr.a + adsr.d + adsr.r, n = 500;
    for (let duree = 0.002; duree < total * 1.2; duree += 0.001) {
      const env = enveloppeDeNote(duree, adsr);
      expect(env(0)).toBe(0);
      expect(env(duree)).toBeCloseTo(0, 9);
      // La pente la plus raide permise : celle de l'attaque, ou celle d'un relâchement sur la moitié de la note.
      const pente = (1 / Math.min(adsr.a, adsr.d, adsr.r, duree / 2)) * (duree / n) * 1.001;
      let avant = 0, raide = 0, hors = 0;
      for (let i = 1; i <= n; i++) {
        const ici = env((i / n) * duree);
        raide = Math.max(raide, Math.abs(ici - avant));
        if (ici < 0 || ici > 1) hors++;
        avant = ici;
      }
      expect(raide).toBeLessThanOrEqual(pente);
      expect(hors).toBe(0);
    }
  });

  it("atteint son plein niveau dès que la note contient deux fois l'attaque", () => {
    const env = enveloppeDeNote(0.12, PUR);
    expect(env(0.02)).toBeCloseTo(1, 12);
    expect(env(0.07)).toBeCloseTo(0.5, 12);
  });
});
