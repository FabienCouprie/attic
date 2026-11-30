// audio/reverbe-temps.test.ts — La durée de la queue que rend la « Réverbération », mesurée sur le son.
//
// CE QUE CE FICHIER GARDE, ET POURQUOI IL EXISTE. Jusqu'au 2026-11-30, le réglage « Decay » se
// documentait « Temps de déclin de la réverbération », en secondes, alors que le calcul s'en sert
// comme exposant de l'enveloppe de la réponse : plus il est grand, plus la queue est COURTE. Le
// compositeur dosait sa réverbération sur cette étiquette. Fabien a décidé le même jour de garder
// « Decay » au bit près, de dire vrai dans sa documentation, et d'ajouter à côté un vrai « Temps de
// réverbération », dont le zéro rend l'ancien son.
//
// LE GARDE MESURE LA QUEUE RENDUE, JAMAIS LE RÉGLAGE DEMANDÉ. La fiche est lancée par le chemin du
// moteur sur une impulsion, tout humide : sa sortie est la réponse elle-même. La courbe de Schroeder
// en est tirée (intégration rétrograde de l'énergie, ISO 3382-1), et le temps de réverbération se
// lit par régression de cette courbe entre deux niveaux, extrapolée à 60 dB : de 0 à −10 dB pour la
// décroissance initiale (EDT), de −5 à −25 dB pour le T20, de −5 à −35 dB pour le T30. Lire deux
// points au lieu d'une régression donne d'autres chiffres sur une chute courbe : 2,38 s au lieu de
// 2,53 s à taille 30 et decay 2.
//
// À ZÉRO, LES ANCRES SONT CELLES DU CALCUL D'AVANT, mesurées le 2026-11-30 sur master (b25b65e9)
// avant toute retouche, par la même mesure. Le bit près, lui, est tenu par l'empreinte du composant
// dans `tests-e2e/empreintes.json`, qu'une assertion écrite ici ne saurait pas porter d'une machine
// à l'autre.
import "node-web-audio-api/polyfill.js";
import { describe, expect, it } from "vitest";

import { fiches } from "../plugins/effets";
import { lancerFiche, type Reglages } from "./lancer-fiche";

const SR = 44100;
/** La durée de l'impulsion d'entrée : un échantillon à un, le reste à zéro. */
const ENTREE_S = 0.05;
const fiche = fiches.find((f) => f.id === "reverberation")!;

function impulsion(): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 2, length: Math.round(ENTREE_S * SR), sampleRate: SR });
  b.getChannelData(0)[0] = 1;
  b.getChannelData(1)[0] = 1;
  return b;
}

/** La réponse que rend la fiche, tout humide, sous ces réglages. */
async function reponse(reglages: Reglages): Promise<AudioBuffer> {
  const r = await lancerFiche(fiche as never, { Mix: 100, ...reglages }, { entrees: [impulsion()] });
  expect(r.levee ?? (r.erreurRendue ? r.message : null)).toBeNull();
  return r.valeurs[0] as AudioBuffer;
}

/** Ce qu'on lit d'une réponse : trois temps de réverbération, et la durée du son rendu. */
interface Mesure { edt: number; t20: number; t30: number; duree: number }

function mesurer(b: AudioBuffer): Mesure {
  const n = b.length;
  const energie = new Float64Array(n);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < n; i++) energie[i] += x[i] * x[i];
  }
  // La courbe de Schroeder : l'énergie qui reste à venir après chaque instant, en dB sous le total.
  const db = new Float64Array(n);
  let reste = 0;
  for (let i = n - 1; i >= 0; i--) { reste += energie[i]; db[i] = reste; }
  const total = db[0];
  for (let i = 0; i < n; i++) db[i] = 10 * Math.log10(db[i] / total);
  const temps = (haut: number, bas: number): number => {
    let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
    for (let i = 0; i < n && db[i] >= bas; i++) {
      if (db[i] > haut) continue;
      const x = i / SR;
      sx += x; sy += db[i]; sxx += x * x; sxy += x * db[i]; k++;
    }
    const pente = (k * sxy - sx * sy) / (k * sxx - sx * sx);
    return -60 / pente;
  };
  return { edt: temps(0, -10), t20: temps(-5, -25), t30: temps(-5, -35), duree: n / SR };
}

const ecart = (mesure: number, attendu: number) => Math.abs(mesure - attendu) / attendu;

describe("le temps de réverbération, au-dessus de zéro", () => {
  for (const tr of [0.3, 1, 2.5, 6]) {
    it(`à ${tr} s, la queue rendue perd 60 dB en ${tr} s, sur toute sa chute`, async () => {
      const m = mesurer(await reponse({ "Temps de réverbération": tr }));
      // UNE CHUTE EXPONENTIELLE A LA MÊME PENTE PARTOUT : les trois mesures lisent le même nombre.
      for (const [nom, v] of [["EDT", m.edt], ["T20", m.t20], ["T30", m.t30]] as const) {
        expect(ecart(v, tr), `${nom} ${v.toFixed(3)} s pour ${tr} s`).toBeLessThan(0.05);
      }
      // La réponse s'arrête au temps de réverbération, et la sortie dure l'entrée, la réponse et une
      // seconde, comme la notice le dit.
      expect(m.duree, "durée de la sortie").toBeCloseTo(ENTREE_S + tr + 1, 2);
    }, 60_000);
  }

  it("« Taille » et « Decay » n'y agissent plus, comme leur documentation le dit", async () => {
    const a = await reponse({ "Temps de réverbération": 1.5, Taille: 10, Decay: 1 });
    const b = await reponse({ "Temps de réverbération": 1.5, Taille: 90, Decay: 7 });
    expect(b.length).toBe(a.length);
    for (let c = 0; c < a.numberOfChannels; c++) {
      expect(b.getChannelData(c), `canal ${c}`).toEqual(a.getChannelData(c));
    }
  }, 60_000);
});

describe("le temps de réverbération à zéro, son défaut", () => {
  // CE CAS TIENT LE DÉFAUT, ET NON L'ANCIEN CALCUL : la fiche sans le réglage lit son défaut, qui
  // doit être zéro. Que zéro rende l'ancien son au bit près, c'est l'empreinte qui le dit.
  it("son défaut est zéro : la fiche sans ce réglage rend la même réponse qu'à zéro", async () => {
    const sans = await reponse({ Taille: 30, Decay: 2 });
    const zero = await reponse({ Taille: 30, Decay: 2, "Temps de réverbération": 0 });
    expect(zero.getChannelData(0)).toEqual(sans.getChannelData(0));
  }, 60_000);

  // MESURÉ LE 2026-11-30 SUR LE CALCUL D'AVANT (master b25b65e9), T30 par régression.
  const ANCRES: [taille: number, decay: number, t30: number][] = [
    [30, 2, 2.53], [50, 2, 4.05], [15, 3, 1.21], [10, 4, 0.77], [30, 0.5, 3.02], [30, 8, 1.25],
  ];
  for (const [taille, decay, t30] of ANCRES) {
    it(`taille ${taille}, decay ${decay} : la queue garde le T30 d'avant, ${t30} s`, async () => {
      const m = mesurer(await reponse({ Taille: taille, Decay: decay }));
      expect(ecart(m.t30, t30), `T30 ${m.t30.toFixed(3)} s`).toBeLessThan(0.02);
    }, 60_000);
  }

  it("PLUS « DECAY » EST GRAND, PLUS LA QUEUE EST COURTE, de 0,5 à 8, et rien ne bouge au-delà", async () => {
    const t30 = async (decay: number) => mesurer(await reponse({ Taille: 30, Decay: decay })).t30;
    const suite = [];
    for (const d of [0.5, 1, 2, 4, 8]) suite.push(await t30(d));
    for (let i = 1; i < suite.length; i++) {
      expect(suite[i], `decay ${[0.5, 1, 2, 4, 8][i]} contre le précédent`).toBeLessThan(suite[i - 1] * 0.97);
    }
    // LES BORNES DE LA DOCUMENTATION SONT CELLES DU CALCUL : 0 rend 0,5, et 20 rend 8.
    expect(await t30(0)).toBe(suite[0]);
    expect(await t30(20)).toBe(suite.at(-1));
  }, 120_000);

  it("la chute n'y est pas exponentielle : sa pente est plus douce sur les dix premiers décibels", async () => {
    const m = mesurer(await reponse({ Taille: 30, Decay: 2 }));
    expect(m.edt, `EDT ${m.edt.toFixed(2)} s, T30 ${m.t30.toFixed(2)} s`).toBeGreaterThan(m.t30 * 1.3);
  }, 60_000);
});
