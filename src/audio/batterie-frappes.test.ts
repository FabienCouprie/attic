// audio/batterie-frappes.test.ts — Chaque frappe de la batterie synthétisée, mesurée sur ce qu'elle rend.
//
// DÉCISION 8 DU PLAN DE LA BATTERIE (Fabien, 2026-12-03, « Option A ») : chaque pièce mesurée sur ce que le
// nœud rend, et chaque garde vu rouge sur une faute plantée. Ce fichier tient les frappes seules ; le
// morceau (coupures, places, contrôleurs, vélocité) est tenu par `batterie-synthetisee.test.ts`.
//
// LES HAUTEURS ATTENDUES SONT ÉCRITES ICI, et non lues dans la table des frappes : lues là, une table fausse
// servirait d'attendu à elle-même.

import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { fft } from "./fft";
import { DECLINS, GROUPES, type Groupe, type ReglagesFrappes, type ReglagesGroupe, synthetiserFrappe } from "./batterie-frappes";

const SR = 44100;
const DEFAUT: ReglagesFrappes = {
  groupes: Object.fromEntries(GROUPES.map((g) => [g, { niveau: 0.8, accord: 0, declin: DECLINS[g] }])) as Record<Groupe, ReglagesGroupe>,
  glissement: 1.5, clic: 0.4, timbre: 0.55,
};
const regle = (g: Groupe, p: Partial<ReglagesGroupe>, autres: Partial<ReglagesFrappes> = {}): ReglagesFrappes =>
  ({ ...DEFAUT, ...autres, groupes: { ...DEFAUT.groupes, [g]: { ...DEFAUT.groupes[g], ...p } } });
const frappe = (note: number, r: ReglagesFrappes = DEFAUT) => synthetiserFrappe(note, r, SR, creerAleatoire(7));

/** La hauteur d'un son presque sinusoïdal, par ses passages à zéro montants, interpolés, entre deux instants. */
function hauteur(x: Float32Array, de: number, a: number): number {
  const passages: number[] = [];
  for (let i = Math.round(de * SR); i < Math.min(x.length - 1, Math.round(a * SR)); i++) {
    if (x[i] <= 0 && x[i + 1] > 0) passages.push(i + x[i] / (x[i] - x[i + 1]));
  }
  return ((passages.length - 1) * SR) / (passages[passages.length - 1] - passages[0]);
}

/** Le niveau en dB, fenêtre par fenêtre. */
function niveaux(x: Float32Array, fenetre: number): { t: number; db: number }[] {
  const n = Math.round(fenetre * SR), out: { t: number; db: number }[] = [];
  for (let i = 0; i + n <= x.length; i += n) {
    let s = 0;
    for (let k = i; k < i + n; k++) s += x[k] * x[k];
    out.push({ t: (i + n / 2) / SR, db: 10 * Math.log10(s / n + 1e-30) });
  }
  return out;
}

/** Le temps de 60 dB, par la pente de la droite qui passe au mieux entre 6 et 36 dB sous le plus fort. */
function t60(x: Float32Array, fenetre = 0.005): number {
  const l = niveaux(x, fenetre);
  const haut = Math.max(...l.map((p) => p.db));
  const iMax = l.findIndex((p) => p.db === haut);
  const pts = l.slice(iMax).filter((p) => p.db <= haut - 6 && p.db >= haut - 36);
  const mt = pts.reduce((s, p) => s + p.t, 0) / pts.length, md = pts.reduce((s, p) => s + p.db, 0) / pts.length;
  const pente = pts.reduce((s, p) => s + (p.t - mt) * (p.db - md), 0) / pts.reduce((s, p) => s + (p.t - mt) ** 2, 0);
  return -60 / pente;
}

/** La part de l'énergie au-dessus d'une fréquence, sur les 8 192 premiers échantillons au plus, fenêtrés en Hann. */
function partAuDessus(x: Float32Array, frequence: number): number {
  const N = 8192, n = Math.min(N, x.length), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im, false);
  let tout = 0, haut = 0;
  for (let k = 1; k < N / 2; k++) {
    const e = re[k] ** 2 + im[k] ** 2;
    tout += e;
    if ((k * SR) / N >= frequence) haut += e;
  }
  return haut / tout;
}

/** Les deux pics les plus forts d'un spectre, en hertz, séparés d'au moins 50 Hz. */
function deuxPics(x: Float32Array): number[] {
  const N = 16384, re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < Math.min(N, x.length); i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  fft(re, im, false);
  const m = Array.from({ length: N / 2 }, (_, k) => ({ f: (k * SR) / N, e: re[k] ** 2 + im[k] ** 2 }));
  const pics = m.filter((p, k) => k > 0 && k < N / 2 - 1 && p.e > m[k - 1].e && p.e >= m[k + 1].e).sort((a, b) => b.e - a.e);
  return [pics[0].f, pics.find((p) => Math.abs(p.f - pics[0].f) > 50)!.f].sort((a, b) => a - b);
}

describe("les frappes de la batterie synthétisée", () => {
  it("LES 47 NOTES DE 35 À 81 SONNENT, finies, leur crête à 0,5 au plus ; 34 et 82 ne sonnent pas", () => {
    for (let n = 35; n <= 81; n++) {
      const x = frappe(n);
      expect(x.length, `note ${n}`).toBeGreaterThan(SR * 0.01);
      expect(x.every(Number.isFinite), `note ${n}`).toBe(true);
      const crete = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(crete, `note ${n}`).toBeGreaterThan(0.1);
      expect(crete, `note ${n}`).toBeLessThanOrEqual(0.5 + 1e-6);
    }
    expect([frappe(34).length, frappe(82).length]).toEqual([0, 0]);
  });

  it("LA GROSSE CAISSE : sa hauteur finale suit l'Accord à 5 % près, et son Glissement la fait partir plus haut", () => {
    const sansClic = (p: Partial<ReglagesGroupe>, glissement = 1.5) => frappe(36, regle("grosseCaisse", p, { clic: 0, glissement }));
    expect(hauteur(sansClic({}), 0.15, 0.4)).toBeGreaterThan(55 * 0.95);
    expect(hauteur(sansClic({}), 0.15, 0.4)).toBeLessThan(55 * 1.05);
    expect(hauteur(sansClic({ accord: 7 }), 0.15, 0.4) / hauteur(sansClic({}), 0.15, 0.4)).toBeCloseTo(2 ** (7 / 12), 1);
    // Sans glissement, la hauteur est la finale dès l'attaque ; à deux octaves, elle part bien au-dessus.
    expect(hauteur(sansClic({}, 0), 0, 0.06) / 55).toBeCloseTo(1, 1);
    expect(hauteur(sansClic({}, 2), 0, 0.06) / hauteur(sansClic({}, 0), 0, 0.06)).toBeGreaterThan(1.5);
  });

  it("LA GROSSE CAISSE : son Déclin à 5 % près, et son Clic dans l'aigu des premières millisecondes", () => {
    for (const declin of [0.5, 1.2]) {
      expect(t60(frappe(36, regle("grosseCaisse", { declin }, { clic: 0 })), 0.02) / declin, `déclin ${declin}`).toBeGreaterThan(0.95);
      expect(t60(frappe(36, regle("grosseCaisse", { declin }, { clic: 0 })), 0.02) / declin, `déclin ${declin}`).toBeLessThan(1.05);
    }
    const aigu = (clic: number) => {
      const x = frappe(36, regle("grosseCaisse", {}, { clic })).subarray(0, Math.round(0.005 * SR));
      return partAuDessus(Float32Array.from(x), 2000);
    };
    expect(aigu(1)).toBeGreaterThan(10 * aigu(0));
  });

  it("LA CAISSE CLAIRE : ses deux partiels à leurs accords, et la part du bruit qui suit le Timbre", () => {
    const pics = deuxPics(frappe(38, regle("caisseClaire", {}, { timbre: 0 })));
    expect(pics[0] / 185).toBeCloseTo(1, 1);
    expect(pics[1] / 329.3).toBeCloseTo(1, 1);
    const octave = deuxPics(frappe(38, regle("caisseClaire", { accord: 12 }, { timbre: 0 })));
    expect(octave[0] / 370).toBeCloseTo(1, 1);
    const bruit = (timbre: number) => partAuDessus(frappe(38, regle("caisseClaire", {}, { timbre })), 1000);
    expect(bruit(0.2)).toBeLessThan(bruit(0.5));
    expect(bruit(0.5)).toBeLessThan(bruit(0.8));
  });

  it("LES TOMS ET LES PEAUX S'ACCORDENT dans l'ordre de leurs notes, et l'Accord les décale tous", () => {
    const toms = [41, 43, 45, 47, 48, 50].map((n) => hauteur(frappe(n), 0.15, 0.3));
    expect([...toms].sort((a, b) => a - b)).toEqual(toms);
    expect(toms[0]).toBeGreaterThan(60);
    expect(toms[5]).toBeLessThan(250);
    const octave = [41, 50].map((n) => hauteur(frappe(n, regle("toms", { accord: 12 })), 0.15, 0.3));
    expect(octave[0] / toms[0]).toBeCloseTo(2, 1);
    expect(octave[1] / toms[5]).toBeCloseTo(2, 1);
    // Les bongos et les congas, plus aigus que les toms, se rangent aussi : le bongo aigu au-dessus du grave.
    expect(hauteur(frappe(60), 0.05, 0.12)).toBeGreaterThan(hauteur(frappe(61), 0.05, 0.12));
    expect(hauteur(frappe(63), 0.05, 0.2)).toBeGreaterThan(hauteur(frappe(64), 0.05, 0.2));
  });

  it("LES CHARLEYS ET LES CYMBALES ont leur énergie au-dessus de 5 kHz, et leurs déclins se rangent : fermé, ouvert, crash", () => {
    for (const n of [42, 44, 46, 49, 51, 52, 53, 55, 57, 59]) expect(partAuDessus(frappe(n), 5000), `note ${n}`).toBeGreaterThan(0.6);
    const [ferme, ouvert, crash] = [42, 46, 49].map((n) => t60(frappe(n), 0.002));
    expect(ferme).toBeLessThan(ouvert);
    expect(ouvert).toBeLessThan(crash);
    // Le Déclin des charleys est celui du fermé, à 10 % près : un bruit se mesure moins finement qu'un sinus.
    expect(ferme / 0.08).toBeGreaterThan(0.9);
    expect(ferme / 0.08).toBeLessThan(1.1);
  });

  it("LE CLAP : trois salves de bruit à 11 ms d'écart, puis une queue qui s'éteint", () => {
    // Le niveau d'une milliseconde, juste avant chaque reprise et juste après : chaque salve remonte de plus de 10 dB.
    const l = niveaux(frappe(39), 0.001);
    const a = (ms: number) => l[Math.floor(ms)].db;
    for (const reprise of [11, 22, 33]) expect(a(reprise) - a(reprise - 2), `reprise à ${reprise} ms`).toBeGreaterThan(10);
    expect(a(5) - a(0)).toBeLessThan(-6);
    expect(a(150)).toBeLessThan(a(40) - 10);
  });
});
