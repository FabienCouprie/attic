// audio/fm-midi.test.ts — Un fichier MIDI joué par les six opérateurs, mesuré sur ce qu'il rend.
//
// DÉCISION 7 DU PLAN (Fabien, 2026-12-03, notes partagées `fm-six-operateurs-midi-2026-12-03.md`) : la note
// à sa place et à sa hauteur, le relâchement à −60 dB à 5 % près, la loi de la vélocité sur le niveau et sur
// l'indice, la polyphonie, et les contrôleurs face au synthé soustractif. Chaque prédiction est écrite en
// clair, sans la fonction éprouvée. Le son sans MIDI, au bit près, est tenu par `plugins/fm-operateurs.test.ts`.

import { describe, expect, it } from "vitest";
import { fft } from "./fft";
import { ALGORITHMES, OPERATEURS, type Operateur } from "./fm-operateurs";
import { type ReglagesFmMidi, rendreFmMidi } from "./fm-midi";
import type { ChangementControleur, NoteMidi } from "./midi";
import { type ReglagesSynthe, rendreSynthe } from "./synthe-soustractif";

const SR = 44100;

const ops = (p: Partial<Operateur>[] = []): Operateur[] =>
  Array.from({ length: OPERATEURS }, (_, i) => ({ rapport: 1, niveau: i === 0 ? 1 : 0, declin: 100, ...p[i] }));

/** Un son droit : le premier opérateur seul, un sinus sans déclin audible, sans vélocité, au volume plein. */
const DROIT: ReglagesFmMidi = {
  algorithme: "additif", operateurs: ops(), retroaction: 0, relachement: 0.3, velociteVolume: 0, velociteIndice: 0, volume: 1,
};
const note = (hauteur: number, debut: number, fin: number, velocite = 127, canal = 0): NoteMidi => ({ note: hauteur, velocite, debut, fin, canal });
const rendre = (r: Partial<ReglagesFmMidi>, notes: NoteMidi[], controleurs = new Map<number, ChangementControleur[]>()) =>
  rendreFmMidi(notes, controleurs, { ...DROIT, ...r }, SR);

const efficace = (x: Float32Array, de: number, a: number) => {
  let s = 0;
  for (let i = de; i < a; i++) s += (x[i] ?? 0) ** 2;
  return Math.sqrt(s / Math.max(1, a - de));
};
const crete = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** Le plus grand écart échantillon par échantillon ; un tampon plus court compte pour des zéros. */
const ecart = (x: Float32Array, y: Float32Array) => {
  let e = 0;
  for (let i = 0; i < Math.max(x.length, y.length); i++) e = Math.max(e, Math.abs((x[i] ?? 0) - (y[i] ?? 0)));
  return e;
};

/** La fréquence d'un sinus, par ses passages montants à zéro, interpolés entre deux échantillons. */
function frequenceMesuree(x: Float32Array, de: number, a: number): number {
  const passages: number[] = [];
  for (let i = de; i < a; i++) if (x[i] < 0 && x[i + 1] >= 0) passages.push(i + x[i] / (x[i] - x[i + 1]));
  return ((passages.length - 1) * SR) / (passages[passages.length - 1] - passages[0]);
}

/**
 * L'amplitude d'un sinus, échantillon par échantillon, par la quadrature : le sinus et sa dérivée centrée,
 * ramenée par le sinus du pas, le carré moyenné sur une période.
 */
function amplitudes(x: Float32Array, frequence: number): Float64Array {
  const s = 2 * Math.sin((2 * Math.PI * frequence) / SR);
  const periode = Math.round(SR / frequence), demi = periode >> 1;
  const carres = new Float64Array(x.length);
  for (let i = 1; i + 1 < x.length; i++) carres[i] = x[i] ** 2 + ((x[i + 1] - x[i - 1]) / s) ** 2;
  const a = new Float64Array(x.length);
  let somme = 0;
  for (let i = 0; i < periode; i++) somme += carres[i];
  for (let i = demi; i + periode - demi < x.length; i++) {
    a[i] = Math.sqrt(somme / periode);
    somme += carres[i + periode - demi] - carres[i - demi];
  }
  return a;
}

/** Le centre de gravité du spectre, en hertz, sur une fenêtre de Hann. */
function centroide(x: Float32Array, de: number): number {
  const n = 16384, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[de + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im, false);
  let somme = 0, moment = 0;
  for (let k = 1; k < n / 2; k++) { const m = Math.hypot(re[k], im[k]); somme += m; moment += m * (k * SR) / n; }
  return moment / somme;
}

describe("un MIDI joué par les six opérateurs", () => {
  it("LA NOTE PART À SON INSTANT ET SONNE À SA HAUTEUR", async () => {
    for (const [hauteur, attendue] of [[69, 440], [60, 440 * 2 ** (-9 / 12)], [81, 880]] as const) {
      const { gauche } = await rendre({}, [note(hauteur, 0.25, 1.25)]);
      const debut = Math.floor(0.25 * SR);
      expect(crete(gauche.subarray(0, debut)), "rien avant la note").toBe(0);
      // Le filtre de décimation, centré, donne déjà une valeur au premier échantillon : un retard d'un seul se voit.
      expect(gauche[debut], "la note commence à son échantillon").not.toBe(0);
      expect(crete(gauche.subarray(debut, debut + 0.01 * SR)), "la note sonne dans ses dix premières millisecondes").toBeGreaterThan(0.1);
      const f = frequenceMesuree(gauche, debut + 0.1 * SR, debut + 0.9 * SR);
      expect(Math.abs(1200 * Math.log2(f / attendue)), `${hauteur} : ${f.toFixed(3)} Hz`).toBeLessThan(0.1);
    }
  });

  it("LE RELÂCHEMENT : 60 dB en son temps après la fin de la note, à 5 % près, et rien au-delà", async () => {
    // LES SEUILS SONT PRIS AVANT LA FIN DU TAMPON, qui s'arrête à la fin de la note plus son relâchement :
    // chercher le premier instant sous −60 dB tombait sur cette coupure quelle que soit la pente, et le garde
    // restait vert sous une descente de 40 dB. Vu le 2026-12-03, sur cette faute plantée.
    for (const relachement of [0.1, 0.4, 1.2]) {
      const { gauche } = await rendre({ relachement }, [note(69, 0, 0.5)]);
      const a = amplitudes(gauche, 440);
      const fin = Math.round(0.5 * SR);
      for (const db of [20, 40, 54]) {
        let i = fin;
        while (i < a.length && a[i] > a[fin] * 10 ** (-db / 20)) i++;
        const attendu = (relachement * db) / 60;
        expect(Math.abs((i - fin) / SR - attendu) / attendu, `relâchement ${relachement} s, −${db} dB`).toBeLessThan(0.05);
      }
      expect(gauche.length).toBeLessThanOrEqual(Math.ceil((0.5 + relachement) * SR) + 1);
    }
    // À zéro, la note se tait à sa fin : le tampon s'arrête là.
    expect((await rendre({ relachement: 0 }, [note(69, 0, 0.5)])).gauche.length).toBeLessThanOrEqual(Math.ceil(0.5 * SR) + 1);
  });

  it("UNE NOTE QUE SES PORTEUSES ONT ÉTEINTE avant sa fin s'arrête avec elles, à −60 dB", async () => {
    // Un déclin de 0,1 s perd 60 dB en 0,1 × ln 1000 s, soit 0,69 s : la note de deux secondes s'arrête là.
    const { gauche } = await rendre({ operateurs: ops([{ declin: 0.1 }]) }, [note(69, 0, 2)]);
    expect(gauche.length).toBeLessThanOrEqual(Math.ceil(0.1 * Math.log(1000) * SR) + 2);
  });

  it("LA VÉLOCITÉ VERS LE VOLUME commande le niveau dans la part qu'on lui donne, et rien à 0 %", async () => {
    const niveau = async (velociteVolume: number, velocite: number) => efficace((await rendre({ velociteVolume }, [note(69, 0, 1, velocite)])).gauche, SR / 4, SR / 2);
    expect(await niveau(1, 64) / await niveau(1, 127)).toBeCloseTo(64 / 127, 6);
    expect(await niveau(0.5, 64) / await niveau(0.5, 127)).toBeCloseTo(0.5 + 0.5 * (64 / 127), 6);
    expect(await niveau(0, 64)).toBe(await niveau(0, 127));
  });

  it("LA VÉLOCITÉ VERS L'INDICE multiplie les modulateurs, et eux seuls, par sa loi", async () => {
    const pile: Partial<ReglagesFmMidi> = { algorithme: "pile", operateurs: ops([{ niveau: 1 }, { niveau: 0.6, rapport: 2 }]), velociteIndice: 0.8 };
    const fort = (await rendre(pile, [note(57, 0, 1, 127)])).gauche;
    const doux = (await rendre(pile, [note(57, 0, 1, 40)])).gauche;
    // La prédiction en clair : le modulateur à 0,6 × (0,2 + 0,8 × 40 / 127), joué à pleine vélocité.
    const temoin = (await rendre({ ...pile, velociteIndice: 0, operateurs: ops([{ niveau: 1 }, { niveau: 0.6 * (0.2 + (0.8 * 40) / 127), rapport: 2 }]) }, [note(57, 0, 1, 127)])).gauche;
    expect(ecart(doux, temoin)).toBeLessThan(1e-6);
    // La crête de la note n'a pas bougé, son spectre si : la note forte est plus brillante.
    expect(crete(doux)).toBeCloseTo(crete(fort), 6);
    expect(centroide(fort, SR / 4)).toBeGreaterThan(1.3 * centroide(doux, SR / 4));
    // À 0 %, et sous « Six porteuses », qui n'a pas de modulateur, la vélocité ne change rien.
    expect(ecart((await rendre({ ...pile, velociteIndice: 0 }, [note(57, 0, 1, 40)])).gauche, (await rendre({ ...pile, velociteIndice: 0 }, [note(57, 0, 1, 127)])).gauche)).toBe(0);
    // LE SIXIÈME, PORTEUR ET RÉTROAGI, EST LE SEUL CAS OÙ TOUCHER UNE PORTEUSE S'ENTENDRAIT : ailleurs, la crête
    // ramenée à 0,5 efface tout facteur commun aux porteuses.
    const six: Partial<ReglagesFmMidi> = { ...pile, algorithme: "additif", retroaction: 0.6, operateurs: ops([{ niveau: 1 }, { niveau: 0.6, rapport: 2 }, {}, {}, {}, { niveau: 0.8, rapport: 3 }]) };
    expect(ecart((await rendre(six, [note(57, 0, 1, 40)])).gauche, (await rendre(six, [note(57, 0, 1, 127)])).gauche)).toBe(0);
  });

  it("DEUX NOTES QUI SE CHEVAUCHENT RENDENT LA SOMME DE CHACUNE SEULE", async () => {
    const r: Partial<ReglagesFmMidi> = { algorithme: "deux-piles", operateurs: ops([{ niveau: 1, declin: 1.5 }, { niveau: 0.45, rapport: 2, declin: 1 }, {}, { niveau: 0.7, declin: 0.5 }]) };
    const a = note(60, 0, 1), b = note(64, 0.3, 1.3, 90);
    const ensemble = await rendre(r, [a, b]), seuleA = await rendre(r, [a]), seuleB = await rendre(r, [b]);
    const somme = new Float32Array(ensemble.gauche.length);
    for (let i = 0; i < somme.length; i++) somme[i] = (seuleA.gauche[i] ?? 0) + (seuleB.gauche[i] ?? 0);
    expect(ecart(ensemble.gauche, somme)).toBeLessThan(1e-6);
    // Une même hauteur rejouée avant la fin de la précédente fait une seconde voix, et non une note coupée.
    const rejouee = (await rendre({}, [note(69, 0, 1), note(69, 0.5, 1.5)])).gauche;
    expect(efficace(rejouee, 0.6 * SR, 0.9 * SR)).toBeGreaterThan(1.2 * efficace(rejouee, 0.2 * SR, 0.45 * SR));
  });

  it("UNE NOTE PLEINE SORT À 0,5 × VOLUME, au centre à −3 dB de chaque côté, sous chaque branchement et à chaque hauteur", async () => {
    // Les réglages par défaut du nœud, recopiés, puis tous les niveaux pleins : c'est sur ce spectre dense
    // que le filtre de décimation portait la crête à 1,38 fois la moyenne des porteuses.
    const defauts = [[1, 100, 1.5], [2, 45, 1], [3, 30, 0.7], [1, 70, 0.5], [2, 40, 0.4], [3, 25, 0.3]]
      .map(([rapport, niveau, declin]) => ({ rapport, niveau: niveau / 100, declin }));
    const pleins = defauts.map((o) => ({ ...o, niveau: 1 }));
    for (const operateurs of [defauts, pleins]) {
      for (const a of ALGORITHMES) {
        for (const hauteur of [36, 60, 84]) {
          // Une note courte : la crête tombe dans l'attaque, et quarante-huit notes d'une seconde coûtaient 5 s.
          const { gauche, droite } = await rendre({ algorithme: a.id, operateurs, volume: 0.8, relachement: 0.05 }, [note(hauteur, 0, 0.3)]);
          // La part de chaque côté au centre, relevée sur FluidSynth 2.6.3 : 0,706552, soit −3,017 dB.
          expect(crete(gauche), `${a.fr} · ${hauteur}`).toBeCloseTo(0.5 * 0.8 * 0.706552, 6);
          expect(ecart(gauche, droite), a.fr).toBe(0);
        }
      }
    }
  });

  it("LE CANAL 10 N'EST PAS JOUÉ", async () => {
    expect(crete((await rendre({}, [note(36, 0, 0.5, 127, 9)])).gauche)).toBe(0);
  });
});

describe("les contrôleurs du canal", () => {
  /** Le même son droit au synthé soustractif : un sinus, le filtre ouvert, sans enveloppe ni vélocité. */
  const SOUSTRACTIF: ReglagesSynthe = {
    onde1: "sine", onde2: "square", largeurImpulsion: 0.5, famille: "sinus-scie", position: 0.5, octave2: 0, desaccord2: 0,
    melange: 0, bruit: 0, unisson: 1, desaccordUnisson: 0, largeur: 0, coupure: 20000, resonance: 0, pente: 24, suivi: 0, quantite: 0,
    enveloppeFiltre: { attaque: 0, declin: 0, maintien: 1, relachement: 0 },
    enveloppeVolume: { attaque: 0, declin: 0, maintien: 1, relachement: 0.01 },
    velociteVolume: 0, velociteFiltre: 0, lfoOnde: "sine", lfoVitesse: 1, lfoHauteur: 0, lfoCoupure: 0, volume: 1,
  };

  it("LE VOLUME, L'EXPRESSION ET LE PANORAMIQUE : les mêmes décibels et la même place qu'au synthé soustractif", async () => {
    const partition = [note(69, 0, 1)];
    const cc = (changements: [number, number, number][]) =>
      new Map([[0, changements.map(([instant, controleur, valeur]) => ({ instant, controleur, valeur }))]]);
    const fm0 = await rendre({}, partition), sous0 = await rendreSynthe(partition, new Map(), SOUSTRACTIF, SR, () => 0.5);
    const cas: [number, number, number][][] = [[[0, 7, 64]], [[0, 11, 90]], [[0, 7, 20]], [[0, 10, 96]], [[0, 10, 0]], [[0, 10, 127]], [[0.5, 7, 40]], [[0.5, 10, 30]]];
    for (const changements of cas) {
      const fm = await rendre({}, partition, cc(changements));
      const sous = await rendreSynthe(partition, cc(changements), SOUSTRACTIF, SR, () => 0.5);
      for (const [de, a] of [[0.2, 0.45], [0.6, 0.95]]) {
        for (const cote of ["gauche", "droite"] as const) {
          const rapportFm = efficace(fm[cote], de * SR, a * SR) / efficace(fm0[cote], de * SR, a * SR);
          const rapportSous = efficace(sous[cote], de * SR, a * SR) / efficace(sous0[cote], de * SR, a * SR);
          expect(rapportFm, `${JSON.stringify(changements)} · ${cote} · ${de} s`).toBeCloseTo(rapportSous, 3);
        }
      }
    }
  });
});
