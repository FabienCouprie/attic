// audio/suivi-temps.ts — Les temps d'un enregistrement, suivis hors ligne par un modèle bayésien discret.
//
// CE QUE CE MODULE REND. Les instants des temps, un par battement, et non un seul tempo pour tout le
// fichier. Un tempo unique pose une grille qui dérive dès que le jeu ralentit ou presse ; les temps
// suivis épousent la courbe réelle, et c'est d'eux que se tirent la courbe de tempo et, plus tard, une
// quantification sur la pulsation jouée.
//
// LE MODÈLE est l'espace d'états de Florian Krebs, Sebastian Böck et Gerhard Widmer, « An Efficient
// State-Space Model for Joint Tempo and Meter Tracking », ISMIR 2015. Un état est un couple (période,
// position dans la période), la période comptée en trames entières ; la position avance d'une trame à
// chaque trame, et la période ne change qu'au passage du temps, avec une probabilité proportionnelle à
// exp(−λ |P'/P − 1|). L'observation est la force d'attaque o, entre zéro et un : dans la zone du temps,
// une part de la période centrée sur lui, sa vraisemblance vaut o ; ailleurs, (1 − o) / (1/zone − 1).
// Le décodage est celui de Viterbi, sur tout le fichier : chaque temps est décidé en voyant la suite.
// Un écart au modèle de l'article : la loi a priori du tempo pèse aussi à chaque temps (voir `MODELE`).
//
// LA FORCE D'ATTAQUE est le flux spectral du logarithme du module, redressé, à cent trames par seconde,
// sa moyenne locale retranchée, ramené dans [0, 1] par son 99e centile.
//
// POURQUOI LA CADENCE EXACTE EST `sr / saut` ET NON CENT. Le saut est un nombre entier d'échantillons :
// à 22 050 Hz il vaut 221, non 220,5, et compter les trames à cent par seconde ferait dériver chaque
// temps de 0,2 %, soit 0,14 s au bout d'une minute.
//
// LE MODÈLE NE GARDE EN MÉMOIRE QUE LE PRÉDÉCESSEUR DU PASSAGE DU TEMPS. Entre deux temps, la position
// avance d'une trame de façon certaine : seul le choix de la période, à chaque temps, a besoin d'être
// noté pour remonter le chemin. La mémoire vaut une case par trame et par période, et non par état.
//
// LES CONSTANTES DE `MODELE` ONT ÉTÉ RÉGLÉES sur une moitié d'un corpus de piano annoté et jugées sur
// l'autre, le 2026-12-24 ; les chiffres sont dans le fragment `changelog.d/2026-12-24-suivi-des-temps.md`.

import { fft } from "./fft";
import type { Courbe } from "./courbe";
import type { Sequence } from "./sequence";

/** La cadence voulue de la force d'attaque, en trames par seconde. */
const TRAMES_PAR_SECONDE = 100;
/** La durée visée de la fenêtre d'analyse, en secondes. */
const FENETRE_S = 0.046;
/**
 * La fenêtre d'analyse, en échantillons : la puissance de deux la plus proche de `FENETRE_S`, en
 * échelle logarithmique, soit 2 048 à 44,1 et 48 kHz. Fixée en échantillons, elle durerait 128 ms à
 * 16 kHz, et une attaque s'y étalerait.
 */
const tailleFenetre = (sr: number): number => 2 ** Math.max(6, Math.round(Math.log2(sr * FENETRE_S)));
/** Le haut de la bande observée, en hertz. */
const HAUT_HZ = 16000;
/** La demi-largeur de la moyenne locale retranchée, en secondes. */
const DEMI_FENETRE_S = 0.1;

/** La force d'attaque d'un son, trame par trame. */
export interface ForceAttaque {
  /** Une valeur par trame, entre 0 et 1. */
  o: Float64Array;
  /** Les trames par seconde, exactes : la fréquence divisée par le saut entier. */
  fps: number;
  /** L'instant de la trame zéro, en secondes : le centre de la première fenêtre. */
  decalage: number;
}

/** Le flux spectral redressé du logarithme du module, moyenne locale retranchée, ramené dans [0, 1]. */
export function forceAttaque(x: Float32Array, sr: number): ForceAttaque {
  const TAILLE = tailleFenetre(sr);
  const saut = Math.max(1, Math.round(sr / TRAMES_PAR_SECONDE));
  const fps = sr / saut;
  const nT = x.length >= TAILLE ? Math.floor((x.length - TAILLE) / saut) + 1 : 0;
  const han = new Float64Array(TAILLE);
  for (let i = 0; i < TAILLE; i++) han[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / TAILLE);
  const nb = TAILLE / 2 + 1;
  const bMax = Math.min(nb, Math.round((HAUT_HZ * TAILLE) / sr));
  const prec = new Float64Array(nb);
  const flux = new Float64Array(nT);
  const re = new Float64Array(TAILLE), im = new Float64Array(TAILLE);
  for (let t = 0; t < nT; t++) {
    const debut = t * saut;
    for (let i = 0; i < TAILLE; i++) { re[i] = x[debut + i] * han[i]; im[i] = 0; }
    fft(re, im, false);
    let s = 0;
    for (let b = 1; b < bMax; b++) {
      const m = Math.log1p(100 * Math.sqrt(re[b] * re[b] + im[b] * im[b]));
      const d = m - prec[b];
      if (d > 0 && t > 0) s += d;
      prec[b] = m;
    }
    flux[t] = s;
  }
  // La moyenne locale, par une somme glissante sur ±DEMI_FENETRE_S.
  const w = Math.round(DEMI_FENETRE_S * fps);
  const o = new Float64Array(nT);
  let somme = 0, a = 0, b = -1;
  for (let t = 0; t < nT; t++) {
    const hautT = Math.min(nT - 1, t + w), basT = Math.max(0, t - w);
    while (b < hautT) somme += flux[++b];
    while (a < basT) somme -= flux[a++];
    o[t] = Math.max(0, flux[t] - somme / (b - a + 1));
  }
  const tri = o.slice().sort();
  const max = nT > 0 ? tri[nT - 1] : 0;
  const p99 = nT > 0 ? tri[Math.floor(0.99 * (nT - 1))] : 0;
  const echelle = p99 > 0 ? p99 : max > 0 ? max : 1;
  for (let t = 0; t < nT; t++) o[t] = Math.min(1, o[t] / echelle);
  return { o, fps, decalage: TAILLE / 2 / sr };
}

/** Les constantes du modèle. */
export interface ModeleSuivi {
  /** Le λ des transitions de tempo : plus il est grand, plus la période résiste au changement. */
  lambda: number;
  /** La part de la période, centrée sur le temps, où une attaque est attendue. */
  zone: number;
  /** Le tempo le plus probable a priori, en battements par minute. */
  tempoPrior: number;
  /** L'écart type de la loi a priori, en logarithme naturel de la période. */
  largeurPrior: number;
  /** Le poids de la loi a priori à chaque temps ; à zéro, elle ne pèse que sur le premier. */
  poidsPrior: number;
  /** Le plancher des vraisemblances, qui borne ce qu'une trame peut coûter. */
  plancher: number;
}

/**
 * Les constantes réglées le 2026-12-24 sur les pièces de rang pair d'ASAP, rendues au piano.
 *
 * λ VAUT 20 ET NON 100, la valeur de Krebs : à 100, le tempo résiste trop au rubato d'un pianiste. Le
 * plateau va de 15 à 30, et la zone d'un seizième de période, celle de Krebs, y est en son milieu.
 *
 * LA LOI A PRIORI PÈSE À CHAQUE TEMPS, ET NON SUR LE SEUL PREMIER. Posée sur l'état initial, elle ne
 * changeait rien, à deux dixièmes de point près sous vingt-quatre centres et largeurs : la vraisemblance
 * de soixante secondes d'observation l'efface. À chaque temps, avec un poids de 0,3, elle préfère les
 * tempos lents, et départage deux niveaux métriques que l'observation ne sépare pas. Un poids de 2
 * gagnait un point de plus sous 80-160 mais en perdait sept sous 40-240 : le poids retenu tient sur les
 * deux plages.
 *
 * LE PLANCHER N'A PAS ÉTÉ RÉGLÉ : 0,03 est la valeur de l'exploration.
 */
export const MODELE: ModeleSuivi = {
  lambda: 20, zone: 1 / 16, tempoPrior: 70, largeurPrior: 0.35, poidsPrior: 0.3, plancher: 0.03,
};

/**
 * Les temps, en indices de trame, par le décodage de Viterbi de l'espace d'états entre `bpmMin` et
 * `bpmMax`. La loi a priori est log-normale sur la période : sur l'état initial, répartie sur toutes
 * les positions ; à chaque passage du temps, ajoutée à la transition avec le poids `poidsPrior`.
 */
export function viterbiTemps(o: Float64Array, fps: number, bpmMin: number, bpmMax: number, m: ModeleSuivi = MODELE): number[] {
  const nT = o.length;
  if (nT === 0) return [];
  const pMin = Math.max(1, Math.round((60 / bpmMax) * fps));
  const pMax = Math.max(pMin, Math.round((60 / bpmMin) * fps));
  const nP = pMax - pMin + 1;
  const off = new Int32Array(nP + 1);
  for (let k = 0; k < nP; k++) off[k + 1] = off[k] + pMin + k;
  const nS = off[nP];
  // Les états de la zone du temps.
  const zone = new Uint8Array(nS);
  for (let k = 0; k < nP; k++) {
    const p = pMin + k;
    for (let q = 0; q < p; q++) zone[off[k] + q] = q === 0 || Math.min(q, p - q) < (p * m.zone) / 2 ? 1 : 0;
  }
  // La loi a priori, en logarithme, par période.
  const lp0 = Math.log((60 / m.tempoPrior) * fps);
  const prior = new Float64Array(nP);
  for (let k = 0; k < nP; k++) prior[k] = -0.5 * ((Math.log(pMin + k) - lp0) / m.largeurPrior) ** 2;
  // Les transitions de période, normalisées ligne par ligne, plus la loi a priori pondérée.
  const logT = new Float64Array(nP * nP);
  for (let a = 0; a < nP; a++) {
    let s = 0;
    for (let k = 0; k < nP; k++) s += Math.exp(-m.lambda * Math.abs((pMin + k) / (pMin + a) - 1));
    for (let k = 0; k < nP; k++) {
      logT[a * nP + k] = -m.lambda * Math.abs((pMin + k) / (pMin + a) - 1) - Math.log(s) + m.poidsPrior * prior[k];
    }
  }
  let d = new Float64Array(nS), nd = new Float64Array(nS);
  for (let k = 0; k < nP; k++) {
    const p = pMin + k, v = prior[k] - Math.log(p);
    for (let q = 0; q < p; q++) d[off[k] + q] = v;
  }
  const bp = nP <= 256 ? new Uint8Array(nT * nP) : new Uint16Array(nT * nP);
  const nonTemps = 1 / m.zone - 1;
  for (let t = 0; t < nT; t++) {
    const lB = Math.log(Math.max(o[t], m.plancher));
    const lN = Math.log(Math.max(1 - o[t], m.plancher) / nonTemps);
    for (let k = 0; k < nP; k++) {
      const base = off[k], p = pMin + k;
      for (let q = 1; q < p; q++) nd[base + q] = d[base + q - 1] + (zone[base + q] ? lB : lN);
      let meilleur = -Infinity, arg = 0;
      for (let a = 0; a < nP; a++) {
        const v = d[off[a + 1] - 1] + logT[a * nP + k];
        if (v > meilleur) { meilleur = v; arg = a; }
      }
      nd[base] = meilleur + lB;
      bp[t * nP + k] = arg;
    }
    const echange = d; d = nd; nd = echange;
  }
  let meilleur = -Infinity, k = 0, q = 0;
  for (let a = 0; a < nP; a++) {
    for (let r = 0; r < pMin + a; r++) if (d[off[a] + r] > meilleur) { meilleur = d[off[a] + r]; k = a; q = r; }
  }
  const temps: number[] = [];
  for (let t = nT - 1; t >= 0; t--) {
    if (q === 0) { temps.push(t); k = bp[t * nP + k]; q = pMin + k - 1; } else q--;
  }
  return temps.reverse();
}

/** Les bornes du suivi, en battements par minute. */
export interface BornesSuivi {
  bpmMin: number;
  bpmMax: number;
}

/** Les deux bornes dans l'ordre croissant, quel que soit l'ordre où elles sont réglées. */
export const bornesOrdonnees = (a: number, b: number): BornesSuivi => ({ bpmMin: Math.min(a, b), bpmMax: Math.max(a, b) });

/** Les instants des temps d'un son, en secondes. Un son sans aucune attaque n'en a aucun. */
export function suivreTemps(mono: Float32Array, sr: number, bornes: BornesSuivi, m: ModeleSuivi = MODELE): number[] {
  const f = forceAttaque(mono, sr);
  let attaque = false;
  for (let t = 0; t < f.o.length && !attaque; t++) attaque = f.o[t] > 0;
  if (!attaque) return [];
  const { bpmMin, bpmMax } = bornesOrdonnees(bornes.bpmMin, bornes.bpmMax);
  return viterbiTemps(f.o, f.fps, bpmMin, bpmMax, m).map((t) => t / f.fps + f.decalage);
}

/** Le tempo médian des intervalles entre temps, en battements par minute ; indéfini sous deux temps. */
export function tempoMedian(temps: readonly number[]): number | undefined {
  if (temps.length < 2) return undefined;
  const ecarts: number[] = [];
  for (let i = 1; i < temps.length; i++) ecarts.push(temps[i] - temps[i - 1]);
  ecarts.sort((x, y) => x - y);
  const n = ecarts.length;
  const median = n % 2 ? ecarts[(n - 1) / 2] : (ecarts[n / 2 - 1] + ecarts[n / 2]) / 2;
  return 60 / median;
}

/** La hauteur des notes qui portent les temps : le do central. */
export const HAUTEUR_DES_TEMPS = 60;

/**
 * Les temps comme une séquence : une note par temps, toutes à la même hauteur, chacune tenue jusqu'au
 * temps suivant, la dernière d'un intervalle de plus ou jusqu'à la fin. Le tempo de la séquence est le
 * tempo médian des temps, pour qu'une gravure y lise des noires.
 */
export function sequenceDesTemps(temps: readonly number[], duree: number): Sequence {
  const notes = temps.map((t, i) => {
    const ecart = i + 1 < temps.length ? temps[i + 1] - t : i > 0 ? t - temps[i - 1] : duree - t;
    return { note: HAUTEUR_DES_TEMPS, velocite: 100, debut: t, fin: Math.min(duree, t + ecart) };
  });
  const tempo = tempoMedian(temps);
  return { notes, duree, ...(tempo !== undefined ? { tempo } : {}) };
}

/**
 * Le tempo de chaque intervalle entre deux temps, tenu jusqu'au temps suivant, en courbe : zéro vaut
 * `bpmMin`, un vaut `bpmMax`. Avant le premier temps et après le dernier, la courbe tient le tempo de
 * l'intervalle le plus proche. Sous deux temps, il n'y a pas d'intervalle, donc pas de courbe.
 */
export function courbeDeTempo(temps: readonly number[], duree: number, bornes: BornesSuivi, cadence: number): Courbe | null {
  if (temps.length < 2) return null;
  const { bpmMin, bpmMax } = bornesOrdonnees(bornes.bpmMin, bornes.bpmMax);
  const n = Math.max(1, Math.round(duree * cadence));
  const valeurs = new Float32Array(n);
  let i = 0;
  for (let j = 0; j < n; j++) {
    const t = j / cadence;
    while (i < temps.length - 2 && t >= temps[i + 1]) i++;
    const bpm = 60 / (temps[i + 1] - temps[i]);
    valeurs[j] = bpmMax > bpmMin ? Math.min(1, Math.max(0, (bpm - bpmMin) / (bpmMax - bpmMin))) : 0.5;
  }
  return { valeurs, cadence };
}
