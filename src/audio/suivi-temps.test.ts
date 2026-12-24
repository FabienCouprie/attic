// audio/suivi-temps.test.ts — Les temps suivis sur une pulsation dont on a fabriqué le tempo.
//
// CE QUE CES CAS TIENNENT. Un tempo unique ne dit rien d'un jeu qui ralentit ou presse ; ce module
// existe pour rendre les temps là où ils tombent. Le cas qui compte est donc une pulsation dont le
// tempo VARIE selon une courbe connue, de 70 à 130 battements par minute : les temps rendus doivent
// tomber sur les temps imposés, et le tempo de chaque intervalle suivre la courbe. Un modèle qui
// poserait une grille régulière, même à la meilleure phase, s'en écarte de plusieurs centaines de
// millisecondes au bout de vingt secondes.
//
// DEUX FRÉQUENCES, ET LA SECONDE N'EST PAS LÀ PAR HASARD. À 22 050 Hz, le saut de cent trames par
// seconde est de 221 échantillons et non 220,5 : compter les trames à cent par seconde ferait dériver
// les temps de 0,2 %, soit 90 ms au bout de quarante secondes. À 44 100 Hz le saut tombe juste, et
// cette faute y resterait invisible.
//
// LES SEUILS : écart absolu moyen sous 15 ms, aucun temps au-delà de 35 ms. Relevé sur ces signaux :
// de 8 à 10 ms de moyenne, 28 ms au plus. Sans le décalage du centre de la fenêtre, l'écart moyen passe
// à une trentaine de millisecondes, et le premier seuil le refuse.
import { describe, expect, it } from "vitest";
import {
  courbeDeTempo, forceAttaque, sequenceDesTemps, suivreTemps, tempoMedian, HAUTEUR_DES_TEMPS,
} from "./suivi-temps";

/** Une frappe brève et grave à chaque temps d'une courbe de tempo donnée. */
function pulsation(sr: number, secondes: number, bpmDe: (t: number) => number): { x: Float32Array; temps: number[] } {
  const x = new Float32Array(Math.round(secondes * sr));
  const temps: number[] = [];
  for (let t = 0.5; t < secondes - 0.5; t += 60 / bpmDe(t)) temps.push(t);
  for (const t of temps) {
    const d = Math.round(t * sr);
    for (let i = 0; i < Math.round(0.04 * sr) && d + i < x.length; i++) {
      x[d + i] += Math.exp(-i / (0.006 * sr)) * Math.sin((2 * Math.PI * 180 * i) / sr);
    }
  }
  return { x, temps };
}

/** Le tempo imposé : 100 battements par minute, ±30, sur une période de quarante secondes. */
const COURBE = (t: number) => 100 + 30 * Math.sin((2 * Math.PI * t) / 40);

/** L'écart signé, en secondes, de chaque temps imposé au temps rendu le plus proche. */
const ecarts = (imposes: number[], rendus: number[]) => imposes.map((v) => {
  let m = Infinity;
  for (const e of rendus) if (Math.abs(e - v) < Math.abs(m)) m = e - v;
  return m;
});

describe("suivreTemps : une pulsation dont le tempo varie selon une courbe connue", () => {
  for (const sr of [44100, 22050]) {
    it(`À ${sr} HZ, LES TEMPS RENDUS TOMBENT SUR LES TEMPS IMPOSÉS`, () => {
      const { x, temps } = pulsation(sr, 40, COURBE);
      const rendus = suivreTemps(x, sr, { bpmMin: 60, bpmMax: 180 });
      expect(rendus.length, "un temps rendu par temps imposé").toBe(temps.length);
      const e = ecarts(temps, rendus).map(Math.abs);
      const moyen = e.reduce((a, b) => a + b, 0) / e.length;
      expect(moyen, "écart absolu moyen, en secondes").toBeLessThan(0.015);
      expect(Math.max(...e), "écart le plus grand, en secondes").toBeLessThan(0.035);
    });

    it(`à ${sr} Hz, le tempo rendu suit la courbe imposée, sur toute suite de quatre intervalles`, () => {
      const { x } = pulsation(sr, 40, COURBE);
      const rendus = suivreTemps(x, sr, { bpmMin: 60, bpmMax: 180 });
      const tempi = rendus.slice(1).map((t, i) => ({ milieu: (t + rendus[i]) / 2, bpm: 60 / (t - rendus[i]) }));
      // SUR QUATRE INTERVALLES ET NON UN SEUL. Chaque temps est arrondi à la trame, et un intervalle
      // porte l'arrondi de ses deux bouts : une ou deux trames de 10 ms, 2 à 4 % à 130 battements par
      // minute, quelle que soit la justesse du suivi. Sur quatre intervalles, l'arrondi pèse quatre fois
      // moins, et ce qui reste est l'écart du suivi à la courbe, lue au milieu de la fenêtre.
      const ecartsRelatifs = rendus.slice(4).map((t, i) => Math.abs(240 / (t - rendus[i]) / COURBE((t + rendus[i]) / 2) - 1));
      expect(Math.max(...ecartsRelatifs), "écart relatif au tempo imposé, sur quatre intervalles").toBeLessThan(0.03);
      expect(Math.min(...tempi.map((x) => x.bpm)), "le ralenti est suivi").toBeLessThan(75);
      expect(Math.max(...tempi.map((x) => x.bpm)), "l'accéléré est suivi").toBeGreaterThan(125);
    });
  }

  it("LES BORNES TIENNENT : chaque intervalle rendu reste dans la plage demandée", () => {
    const { x } = pulsation(44100, 40, COURBE);
    // La plage exclut le tempo joué : le suivi doit compter un temps sur deux, ou deux par temps.
    for (const [bpmMin, bpmMax] of [[140, 240], [40, 65]]) {
      const rendus = suivreTemps(x, 44100, { bpmMin, bpmMax });
      expect(rendus.length).toBeGreaterThan(10);
      const tempi = rendus.slice(1).map((t, i) => 60 / (t - rendus[i]));
      // Une trame d'arrondi sur la période la plus courte et la plus longue.
      expect(Math.min(...tempi), `plage ${bpmMin}-${bpmMax}`).toBeGreaterThan(bpmMin * 0.97);
      expect(Math.max(...tempi), `plage ${bpmMin}-${bpmMax}`).toBeLessThan(bpmMax * 1.03);
    }
  });

  it("des bornes réglées à l'envers se lisent dans l'ordre croissant", () => {
    const { x } = pulsation(22050, 20, () => 100);
    expect(suivreTemps(x, 22050, { bpmMin: 160, bpmMax: 80 })).toEqual(suivreTemps(x, 22050, { bpmMin: 80, bpmMax: 160 }));
  });

  it("un silence n'a aucun temps, ni un son plus court qu'une fenêtre", () => {
    expect(suivreTemps(new Float32Array(44100 * 5), 44100, { bpmMin: 80, bpmMax: 160 })).toEqual([]);
    expect(suivreTemps(new Float32Array(1000).fill(0.5), 44100, { bpmMin: 80, bpmMax: 160 })).toEqual([]);
  });

  it("la force d'attaque compte ses trames à la cadence exacte, la fréquence divisée par le saut entier", () => {
    expect(forceAttaque(new Float32Array(22050), 22050).fps).toBeCloseTo(22050 / 221, 9);
    expect(forceAttaque(new Float32Array(44100), 44100).fps).toBe(100);
  });
});

describe("la séquence et la courbe tirées des temps", () => {
  const temps = [1, 1.5, 2, 2.6, 3.4];

  it("une note par temps, à la même hauteur, tenue jusqu'au temps suivant", () => {
    const s = sequenceDesTemps(temps, 5);
    expect(s.notes.map((n) => n.debut)).toEqual(temps);
    expect(s.notes.every((n) => n.note === HAUTEUR_DES_TEMPS)).toBe(true);
    // La dernière tenue d'un intervalle de plus, celui qui la précède.
    [1.5, 2, 2.6, 3.4, 4.2].forEach((fin, i) => expect(s.notes[i].fin).toBeCloseTo(fin, 9));
    expect(s.duree).toBe(5);
    expect(s.tempo, "le tempo médian des intervalles").toBeCloseTo(tempoMedian(temps)!, 9);
  });

  it("le tempo médian est celui de l'intervalle médian", () => {
    // Intervalles 0,5 · 0,5 · 0,6 · 0,8 : médiane 0,55 s.
    expect(tempoMedian(temps)).toBeCloseTo(60 / 0.55, 9);
    expect(tempoMedian([1])).toBeUndefined();
  });

  it("LA COURBE VAUT ZÉRO À LA BORNE BASSE ET UN À LA BORNE HAUTE, intervalle par intervalle", () => {
    const c = courbeDeTempo(temps, 5, { bpmMin: 60, bpmMax: 140 }, 100)!;
    expect(c.cadence).toBe(100);
    expect(c.valeurs.length).toBe(500);
    const a = (bpm: number) => (bpm - 60) / 80;
    // Avant le premier temps, le premier intervalle ; puis chaque intervalle ; après le dernier, le dernier.
    expect(c.valeurs[50]).toBeCloseTo(a(120), 5);
    expect(c.valeurs[120]).toBeCloseTo(a(120), 5);
    expect(c.valeurs[220]).toBeCloseTo(a(100), 5);
    expect(c.valeurs[300]).toBeCloseTo(a(75), 5);
    expect(c.valeurs[450]).toBeCloseTo(a(75), 5);
  });

  it("la courbe est bornée à [0, 1], et absente sous deux temps", () => {
    const c = courbeDeTempo([0, 0.2, 2], 3, { bpmMin: 80, bpmMax: 160 }, 50)!;
    expect(Math.max(...c.valeurs)).toBe(1);
    expect(Math.min(...c.valeurs)).toBe(0);
    expect(courbeDeTempo([1], 3, { bpmMin: 80, bpmMax: 160 }, 50)).toBeNull();
  });
});
