// audio/souffle-de-rendu.test.ts — Un traitement coupé en tranches fait-il le travail d'un seul tenant ?
//
// LA RÉFÉRENCE NE CONNAÎT PAS LES TRANCHES : un compte de passages, et les versions d'un seul tenant de
// `midi-soundfont.ts`. Un rendu sans options n'en fait pas non plus, ce qu'un cas tient ici : c'est ce qui
// permet à `plugins/rendu-cooperatif-synthes.test.ts` de comparer un rendu coupé au même rendu sans options.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { mixerCouche, mixerCoucheAsync, normaliserBuffer, normaliserBufferAsync } from "./midi-soundfont";
import { SouffleDeRendu } from "./souffle-de-rendu";

/** Un souffle qui cède à chaque regard, et le compte de ses pauses. */
function quiCede() {
  const etat = { pauses: 0 };
  return { etat, souffle: new SouffleDeRendu({ respirer: async () => { etat.pauses++; }, delaiMs: 0 }) };
}

function bruit(longueur: number, graine: number, gain: number): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 2, length: longueur, sampleRate: 44100 });
  const hasard = creerAleatoire(graine);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < longueur; i++) d[i] = gain * (hasard() * 2 - 1);
  }
  return b;
}

const octets = (b: AudioBuffer, c: number) => Buffer.from(b.getChannelData(c).slice().buffer);
const identiques = (a: AudioBuffer, b: AudioBuffer) =>
  a.length === b.length && [0, 1].every((c) => octets(a, c).equals(octets(b, c)));

describe("un traitement coupé en tranches", () => {
  it("PASSE UNE FOIS ET UNE SEULE SUR CHAQUE ÉCHANTILLON, dans l'ordre, et jamais au-delà", async () => {
    for (const longueur of [0, 1, 65_535, 65_536, 65_537, 200_000]) {
      const passages = new Uint8Array(longueur);
      let rang = 0;
      await quiCede().souffle.parTranches(longueur, (de, a) => {
        expect(de).toBe(rang);
        expect(a).toBeLessThanOrEqual(longueur);
        for (let i = de; i < a; i++) passages[i]++;
        rang = a;
      });
      expect(rang).toBe(longueur);
      expect(passages.every((n) => n === 1)).toBe(true);
    }
  });

  it("REND LA MAIN ENTRE DEUX TRANCHES, et jamais sans options", async () => {
    const { etat, souffle } = quiCede();
    await souffle.parTranches(200_000, () => {});
    expect(etat.pauses).toBeGreaterThanOrEqual(3);
    expect(new SouffleDeRendu(undefined).presse()).toBe(false);
  });

  it("SANS OPTIONS, IL N'Y A PAS DE TRANCHES : un seul appel, d'un bout à l'autre, et aucun pour rien", async () => {
    for (const longueur of [0, 1, 200_000]) {
      const appels: [number, number][] = [];
      await new SouffleDeRendu(undefined).parTranches(longueur, (de, a) => { appels.push([de, a]); }, 1000);
      expect(appels).toEqual(longueur === 0 ? [] : [[0, longueur]]);
    }
  });

  it("S'ARRÊTE QUAND ON LE DEMANDE PENDANT UNE PAUSE, sans traiter la suite", async () => {
    let arrete = false, traites = 0;
    const souffle = new SouffleDeRendu({
      respirer: async () => { arrete = true; }, delaiMs: 0, verifier: () => { if (arrete) throw new Error("arrêt"); },
    });
    await expect(souffle.parTranches(200_000, () => { traites++; })).rejects.toThrow("arrêt");
    expect(traites).toBe(1);
  });

  it("LE MÉLANGE COUPÉ EST CELUI D'UN SEUL TENANT, au bit près, couche plus courte, égale ou plus longue", async () => {
    for (const longueur of [100_000, 150_000, 200_000]) {
      const couche = bruit(longueur, 2, 0.9);
      const entier = mixerCouche(bruit(150_000, 1, 0.9), couche);
      const coupe = await mixerCoucheAsync(bruit(150_000, 1, 0.9), couche, quiCede().souffle);
      expect(entier.length).toBe(Math.max(150_000, longueur));
      expect(identiques(coupe, entier)).toBe(true);
    }
  });

  it("LA NORMALISATION COUPÉE EST CELLE D'UN SEUL TENANT, au bit près, au-dessus et au-dessous du plafond", async () => {
    for (const gain of [0.5, 3]) {
      const entier = bruit(200_000, 3, gain), coupe = bruit(200_000, 3, gain);
      normaliserBuffer(entier);
      await normaliserBufferAsync(coupe, quiCede().souffle);
      expect(identiques(coupe, entier)).toBe(true);
      expect(identiques(entier, bruit(200_000, 3, gain))).toBe(gain < 1);
    }
  });

  it("UNE CRÊTE SEULE, DANS LA DERNIÈRE TRANCHE, est ramenée au plafond, et le reste avec elle", async () => {
    const b = new AudioBuffer({ numberOfChannels: 2, length: 200_000, sampleRate: 44100 });
    b.getChannelData(0).fill(0.5);
    b.getChannelData(1)[199_999] = 4;
    await normaliserBufferAsync(b, quiCede().souffle);
    expect(b.getChannelData(1)[199_999]).toBe(1);
    expect(b.getChannelData(0).every((v) => v === 0.125)).toBe(true);
  });
});
