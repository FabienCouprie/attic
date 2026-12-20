// audio/synthe-soustractif.test.ts — Le synthétiseur soustractif, mesuré sur ce qu'il rend.
//
// DÉCISION 8 DU PLAN DU SYNTHÉ (Fabien, 2026-12-02, « Option A ») : le repliement sous −60 dB jusqu'à
// 20 kHz, les temps des enveloppes à 5 % près, la vitesse et la profondeur du LFO, la largeur, et les
// contrôleurs 7, 10 et 11 sous la loi du rendu du SoundFont. Le filtre est mesuré à part
// (`filtre-echelle.test.ts`).

import { describe, expect, it } from "vitest";
import { fft } from "./fft";
import type { ChangementControleur, NoteMidi } from "./midi";
import { attenuationDesControleurs, modulationDePanoramique } from "./sf2-controleurs";
import { type ReglagesSynthe, rendreSynthe } from "./synthe-soustractif";

const SR = 44100;

/** Un son droit : le premier oscillateur seul, le filtre ouvert et sans enveloppe, ni unisson ni LFO. */
const DROIT: ReglagesSynthe = {
  onde1: "sine", onde2: "square", largeurImpulsion: 0.5, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 0,
  melange: 0, bruit: 0, unisson: 1, desaccordUnisson: 0, largeur: 0,
  coupure: 20000, resonance: 0, pente: 24, suivi: 0, quantite: 0,
  enveloppeFiltre: { attaque: 0, declin: 0, maintien: 1, relachement: 0 },
  enveloppeVolume: { attaque: 0, declin: 0, maintien: 1, relachement: 0.01 },
  velociteVolume: 0, velociteFiltre: 0, lfoOnde: "sine", lfoVitesse: 1, lfoHauteur: 0, lfoCoupure: 0, volume: 1,
};
const note = (hauteur: number, debut: number, fin: number, velocite = 127): NoteMidi => ({ note: hauteur, velocite, debut, fin, canal: 0 });
const rendre = (r: Partial<ReglagesSynthe>, notes: NoteMidi[], controleurs = new Map<number, ChangementControleur[]>()) =>
  rendreSynthe(notes, controleurs, { ...DROIT, ...r }, SR, () => 0.5);
const efficace = (x: Float32Array, de: number, a: number) => {
  let s = 0;
  for (let i = de; i < a; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, a - de));
};

/**
 * L'amplitude d'un sinus, échantillon par échantillon, par la quadrature : le sinus et sa dérivée centrée,
 * ramenée par le sinus du pas. LA CRÊTE PAR PÉRIODE NE SUFFISAIT PAS : un échantillon manque le sommet de
 * 0,05 % à 440 Hz, autant que le seuil d'un millième du chemin. LE CARRÉ SE MOYENNE SUR UNE PÉRIODE : quand
 * l'enveloppe bouge, sa pente entre dans la dérivée, à 0,6 % au début d'un déclin de 0,2 s, et ce terme
 * s'annule sur une période.
 */
function amplitudes(x: Float32Array, frequence: number): { t: number; a: number }[] {
  const s = 2 * Math.sin((2 * Math.PI * frequence) / SR);
  const carres = new Float64Array(x.length);
  for (let i = 1; i + 1 < x.length; i++) carres[i] = x[i] ** 2 + ((x[i + 1] - x[i - 1]) / s) ** 2;
  const periode = Math.round(SR / frequence), demi = periode >> 1;
  const out: { t: number; a: number }[] = [];
  let somme = 0;
  for (let i = 0; i < periode; i++) somme += carres[i];
  for (let i = demi; i + periode - demi < x.length; i++) {
    out.push({ t: i / SR, a: Math.sqrt(somme / periode) });
    somme += carres[i + periode - demi] - carres[i - demi];
  }
  return out;
}

describe("le synthétiseur soustractif", () => {
  it("AUCUN REPLIEMENT AU-DESSUS DE −60 dB JUSQU'À 20 kHz, sur une dent de scie aiguë, filtre ouvert", async () => {
    for (const hauteur of [81, 93, 100]) {
      const f0 = 440 * 2 ** ((hauteur - 69) / 12);
      const { gauche } = await rendre({ onde1: "sawtooth" }, [note(hauteur, 0, 2)]);
      const N = 65536, re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        // Une fenêtre de Blackman-Harris à quatre termes : ses lobes tombent sous −92 dB.
        const w = 0.35875 - 0.48829 * Math.cos((2 * Math.PI * i) / N) + 0.14128 * Math.cos((4 * Math.PI * i) / N) - 0.01168 * Math.cos((6 * Math.PI * i) / N);
        re[i] = gauche[SR / 4 + i] * w;
      }
      fft(re, im, false);
      const mag = (k: number) => Math.hypot(re[k], im[k]);
      const kf0 = Math.round((f0 * N) / SR);
      let fondamentale = 0;
      for (let k = kf0 - 3; k <= kf0 + 3; k++) fondamentale = Math.max(fondamentale, mag(k));
      let pire = 0, ou = 0;
      for (let k = 10; k < (20000 * N) / SR; k++) {
        const f = (k * SR) / N, rang = Math.round(f / f0);
        if (Math.abs(f - rang * f0) < (6 * SR) / N) continue;
        if (mag(k) > pire) { pire = mag(k); ou = f; }
      }
      const db = 20 * Math.log10(pire / fondamentale);
      expect(db, `note ${hauteur} (${f0.toFixed(0)} Hz) : ${db.toFixed(1)} dB à ${ou.toFixed(0)} Hz`).toBeLessThan(-60);
    }
  });

  it("LES TEMPS DES ENVELOPPES À 5 % PRÈS : l'attaque au sommet, le déclin et le relâchement à 60 dB", async () => {
    const attaque = 0.1, declin = 0.2, maintien = 0.5, relachement = 0.3, fin = 1;
    const { gauche } = await rendre({ enveloppeVolume: { attaque, declin, maintien, relachement } }, [note(69, 0, fin)]);
    const cretes = amplitudes(gauche, 440);
    // LE MAINTIEN SE LIT SUR SA PLAGE, et le sommet s'en déduit par le réglage : lissée sur une période, la
    // courbe perd un peu et demi pour cent au coin de l'attaque et du déclin, et un sommet lu là faussait tout.
    const plage = cretes.filter((c) => c.t > 0.8 && c.t < 0.95).map((c) => c.a);
    const tenu = plage.reduce((s, a) => s + a, 0) / plage.length;
    const sommet = tenu / maintien;
    // L'ATTAQUE EST UNE DROITE : elle passe la moitié du sommet à la moitié de son temps.
    const miMontee = cretes.find((c) => c.a >= 0.5 * sommet)!.t;
    expect(Math.abs((2 * miMontee) / attaque - 1), `mi-montée à ${miMontee.toFixed(4)} s`).toBeLessThan(0.05);
    // LE DÉCLIN : l'écart au maintien tombe au millième de son chemin en son temps.
    const finDeclin = cretes.find((c) => c.t > attaque && c.a - tenu <= 0.001 * (sommet - tenu))!.t - attaque;
    expect(Math.abs(finDeclin / declin - 1), `déclin en ${finDeclin.toFixed(4)} s`).toBeLessThan(0.05);
    const finRelache = cretes.find((c) => c.t > fin && c.a <= 0.001 * tenu)!.t - fin;
    expect(Math.abs(finRelache / relachement - 1), `relâchement en ${finRelache.toFixed(4)} s`).toBeLessThan(0.05);
  });

  it("LE LFO VERS LA HAUTEUR : sa vitesse et sa profondeur à 5 % près, lues dans les passages à zéro", async () => {
    const vitesse = 2, cents = 100;
    const { gauche } = await rendre({ lfoVitesse: vitesse, lfoHauteur: cents }, [note(69, 0, 3)]);
    const passages: number[] = [];
    for (let i = 1; i < 3 * SR; i++) if (gauche[i - 1] < 0 && gauche[i] >= 0) passages.push(i - gauche[i] / (gauche[i] - gauche[i - 1]));
    const frequences = passages.slice(1).map((p, k) => ({ t: p / SR, f: SR / (p - passages[k]) }));
    const fMax = Math.max(...frequences.map((x) => x.f)), fMin = Math.min(...frequences.map((x) => x.f));
    const ecart = (1200 * Math.log2(fMax / fMin)) / 2;
    expect(Math.abs(ecart / cents - 1), `écart de ${ecart.toFixed(1)} cents`).toBeLessThan(0.05);
    // LA VITESSE : les sommets de hauteur se suivent à la période du LFO.
    const sommets = frequences.filter((x, k) => k > 0 && k + 1 < frequences.length && x.f >= frequences[k - 1].f && x.f > frequences[k + 1].f && x.f > 440 * 2 ** (cents / 2 / 1200));
    const periode = (sommets[sommets.length - 1].t - sommets[0].t) / (sommets.length - 1);
    expect(Math.abs(periode * vitesse - 1), `période de ${periode.toFixed(4)} s`).toBeLessThan(0.05);
  });

  // LE SEUIL DE 0,6 EST LE MIEN : la décision 8 dit « nettement décorrélés », sans chiffre. Cinq voix étalées de
  // la gauche à la droite en ont une au centre, commune aux deux côtés ; relevé du 2026-12-02 : 0,52.
  it("LA LARGEUR : les deux côtés identiques à largeur 0, nettement décorrélés à 100 %", async () => {
    const base = { onde1: "sawtooth" as const, unisson: 5, desaccordUnisson: 30 };
    // UN NOMBRE ET NON DEUX TABLEAUX : comparés entiers, deux côtés qui diffèrent font calculer un écart de
    // quatre-vingt-huit mille valeurs, et le garde tournait des minutes avant de rendre son rouge.
    const etroit = await rendre({ ...base, largeur: 0 }, [note(57, 0, 2)]);
    let ecart = 0;
    for (let i = 0; i < etroit.gauche.length; i++) ecart = Math.max(ecart, Math.abs(etroit.gauche[i] - etroit.droite[i]));
    expect(ecart).toBe(0);
    const large = await rendre({ ...base, largeur: 1 }, [note(57, 0, 2)]);
    let gd = 0, gg = 0, dd = 0;
    for (let i = SR / 2; i < (3 * SR) / 2; i++) { gd += large.gauche[i] * large.droite[i]; gg += large.gauche[i] ** 2; dd += large.droite[i] ** 2; }
    expect(gd / Math.sqrt(gg * dd)).toBeLessThan(0.6);
  });

  it("LE VOLUME, L'EXPRESSION ET LE PANORAMIQUE DU CANAL suivent la loi du rendu du SoundFont", async () => {
    const seul = await rendre({}, [note(69, 0, 1)]);
    const reference = efficace(seul.gauche, SR / 4, SR / 2);
    const cc = (controleur: number, valeur: number) => new Map([[0, [{ instant: 0, controleur, valeur }]]]);
    // Le volume à 64 retranche ce que la loi en centibels dit, par rapport au volume par défaut, 100.
    const volume = await rendre({}, [note(69, 0, 1)], cc(7, 64));
    const attendu = 10 ** (-(attenuationDesControleurs(64, 127) - attenuationDesControleurs(100, 127)) / 200);
    expect(efficace(volume.gauche, SR / 4, SR / 2) / reference).toBeCloseTo(attendu, 3);
    const expression = await rendre({}, [note(69, 0, 1)], cc(11, 90));
    expect(efficace(expression.gauche, SR / 4, SR / 2) / reference).toBeCloseTo(10 ** (-(attenuationDesControleurs(100, 90) - attenuationDesControleurs(100, 127)) / 200), 3);
    // Le panoramique se partage en racine : à 96, la place vaut la moitié du chemin vers la droite.
    const place = await rendre({}, [note(69, 0, 1)], cc(10, 96));
    const p = modulationDePanoramique(96) / 500;
    expect(efficace(place.droite, SR / 4, SR / 2) / efficace(place.gauche, SR / 4, SR / 2)).toBeCloseTo(Math.sqrt((1 + p) / (1 - p)), 3);
    expect(efficace((await rendre({}, [note(69, 0, 1)], cc(10, 0))).droite, SR / 4, SR / 2)).toBe(0);
  });

  it("LA VÉLOCITÉ COMMANDE LE VOLUME dans la part qu'on lui donne, et rien à 0 %", async () => {
    const niveau = async (sensibilite: number, velocite: number) => efficace((await rendre({ velociteVolume: sensibilite }, [note(69, 0, 1, velocite)])).gauche, SR / 4, SR / 2);
    expect(await niveau(1, 64) / await niveau(1, 127)).toBeCloseTo(64 / 127, 3);
    expect(await niveau(0.5, 64) / await niveau(0.5, 127)).toBeCloseTo(0.5 + 0.5 * (64 / 127), 3);
    expect(await niveau(0, 64)).toBeCloseTo(await niveau(0, 127), 6);
  });
});
