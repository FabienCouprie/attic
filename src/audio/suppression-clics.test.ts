// audio/suppression-clics.test.ts — Une musique sans clic sort intacte, et des clics plantés s'en vont.
//
// LE PREMIER CAS EST LE DÉFAUT CORRIGÉ LE 2026-12-24. La version d'avant comparait l'écart entre deux
// échantillons voisins à sa moyenne sur TOUT le fichier, puis effaçait cinq millisecondes de chaque
// côté du dépassement. Une phrase forte après une phrase douce dépasse cette moyenne partout, et
// chaque attaque aussi : sur ce son sans clic, elle réécrivait plus du tiers des échantillons.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../core/hasard";
import { supprimerClics, supprimerClicsVoie } from "./suppression-clics";

const SR = 44100;
/** Les réglages par défaut de la fiche « Suppression de clics ». */
const SEUIL = 5, FENETRE = 5;

/**
 * Une phrase douce puis une phrase forte, trente décibels plus haut : des notes de quatre partielles,
 * chacune attaquée en deux millisecondes, sur un souffle léger.
 */
function musique(secondes = 1.6): Float32Array {
  const n = Math.round(secondes * SR), x = new Float32Array(n), hasard = creerAleatoire(7);
  const notes = [220, 330, 262, 392, 247, 294, 440, 349];
  const duree = Math.floor(n / notes.length);
  notes.forEach((f, k) => {
    const niveau = k < notes.length / 2 ? 0.02 : 0.6;
    for (let i = 0; i < duree; i++) {
      // Une note qui s'arrêterait net ferait un vrai clic, et une montée en ligne droite un angle :
      // elle monte en deux millisecondes et s'éteint en dix, par des quarts de sinus au carré.
      const t = i / SR, montee = Math.min(1, t / 0.002), fin = Math.min(1, (duree - i) / (0.01 * SR));
      const env = Math.sin((Math.PI / 2) * montee) ** 2 * Math.sin((Math.PI / 2) * fin) ** 2 * Math.exp(-t * 3);
      let v = 0;
      for (let h = 1; h <= 4; h++) v += Math.sin(2 * Math.PI * f * h * t) / h;
      x[k * duree + i] = niveau * env * v * 0.5;
    }
  });
  for (let i = 0; i < n; i++) x[i] += (hasard() - 0.5) * 2e-4;
  return x;
}

/** Des clics plantés : une impulsion qui décroît, de 3 à 20 échantillons, tous les 50 ms. */
function planter(x: Float32Array, amplitude = 0.3): { y: Float32Array; positions: number[] } {
  const y = Float32Array.from(x), hasard = creerAleatoire(11), positions: number[] = [];
  for (let p = 2000; p < x.length - 2000; p += Math.round(0.05 * SR)) {
    const L = 3 + Math.floor(hasard() * 18), a = amplitude * (0.3 + 0.7 * hasard()) * (hasard() < 0.5 ? -1 : 1);
    for (let j = 0; j < L; j++) y[p + j] += a * Math.exp((-3 * j) / L);
    positions.push(p);
  }
  return { y, positions };
}

function energie(a: Float32Array, b: Float32Array): number {
  let e = 0;
  for (let i = 0; i < a.length; i++) e += (a[i] - b[i]) ** 2;
  return e;
}

function tampon(x: Float32Array): AudioBuffer {
  const b = new AudioBuffer({ numberOfChannels: 1, length: x.length, sampleRate: SR });
  b.getChannelData(0).set(x);
  return b;
}

describe("une musique sans clic", () => {
  it("sort intacte aux réglages par défaut, phrase forte et attaques comprises", () => {
    const x = musique();
    const y = supprimerClics(tampon(x), SEUIL, FENETRE).getChannelData(0);
    let touches = 0;
    for (let i = 0; i < x.length; i++) if (y[i] !== x[i]) touches++;
    expect(touches / x.length, "part des échantillons réécrits dans une musique sans clic").toBeLessThan(0.001);
    expect(10 * Math.log10(energie(x, new Float32Array(x.length)) / Math.max(energie(x, y), 1e-30)))
      .toBeGreaterThan(40);
  });
});

describe("des clics plantés", () => {
  it("s'en vont, et presque toute leur énergie avec eux", () => {
    const x = musique(), { y, positions } = planter(x);
    const r = supprimerClicsVoie(y, { seuil: SEUIL, fenetreMs: FENETRE, sr: SR });
    const avant = energie(y, x), apres = energie(r.signal, x);
    expect(10 * Math.log10(avant / apres), "gain en décibels sur l'erreur").toBeGreaterThan(12);
    expect(r.clics).toBeGreaterThanOrEqual(Math.floor(0.8 * positions.length));
    expect(r.echantillons / x.length, "la réparation reste brève").toBeLessThan(0.02);
  });

  it("une courbe de seuil les laisse là où elle est haute, et les ôte là où elle est basse", () => {
    const x = musique(), { y } = planter(x), n = x.length, moitie = n >> 1;
    const seuil = new Float32Array(n).map((_, i) => (i < moitie ? 1e6 : SEUIL));
    const r = supprimerClicsVoie(y, { seuil, fenetreMs: FENETRE, sr: SR }).signal;
    // Une marge d'un bloc de détection : le modèle de la seconde moitié lit un peu de la première.
    const borne = moitie - 2048;
    expect(energie(r.subarray(0, borne), y.subarray(0, borne)), "première moitié : rien ne bouge").toBe(0);
    expect(energie(r.subarray(moitie), x.subarray(moitie)))
      .toBeLessThan(0.1 * energie(y.subarray(moitie), x.subarray(moitie)));
  });
});
