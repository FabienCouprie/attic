// L'idée d'un transformeur variationnel, sans carte graphique : son échelle, ses places dans un lot, ce qu'elle
// touche et ce qu'elle laisse, et d'où elle vient à la composition. Que la carte l'apprenne se prouve dans
// `tests-e2e/apprentissage-moteur.spec.ts`.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../../core/hasard";
import { composer, Lecteur, pertesDe } from "./composition";
import { etendreLesPoids, nombreDePoids, poidsDeDepart, vuesDesPoids, type FormeModele } from "./configuration";
import { corpusDExercice } from "./corpus-exercice";
import { etiqueter } from "./etiquettes";
import { aLEchelle, appuyer, autourDe, BRUIT, LARGEUR_LUE, ouvreLesNotes, placesDesNotes, PRIX_D_UN_NOMBRE, signesDits, tirerDesIdees } from "./idee";
import type { ModeleQuiSait } from "./modele";
import { modeleMidiDEssai } from "./modele-essai";
import { aEcrire, decouper, ecrireExtrait, enSignes, monterLot, MUETTE } from "./suites";
import { composerUnePiece, ideeVoulue, lireLIdeeDe, perteSur, preparerModele } from "./usage";
import { BARRE, Codeur, vocabulaireDuCorpus } from "./vocabulaire";

const K = 6, FORME: FormeModele = { largeur: 16, couches: 1, tetes: 2, contexte: 192, idee: K };
const pieces = corpusDExercice(12, 5, "fr").pieces.map((p) => etiqueter(p, "fr")), ecrites = pieces.map(aEcrire);
const co = new Codeur(vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? []))), signes = pieces.map((p, i) => enSignes(co, p, ecrites[i]));
/** Des poids assez grands pour que l'idée compte : ceux du départ sont presque nuls. */
const poids = poidsDeDepart(FORME, co.taille, 4).map((x) => (Math.abs(x) < 0.5 ? x * 6 : x));
const extrait = (i: number) => ecrireExtrait(co, signes[i], decouper([signes[i]], FORME.contexte)[0]);

const essai = (): ModeleQuiSait => {
  const m = modeleMidiDEssai(), forme = { ...m.forme, largeur: 32, couches: 1, tetes: 2, idee: K };
  return { ...m, forme, appris: { ...m.appris, poids: poidsDeDepart(forme, m.appris.vocabulaire.signes.length, 1).map((x) => (Math.abs(x) < 0.5 ? x * 6 : x)) } };
};

describe("l'échelle de l'idée", () => {
  it("range les pièces là où l'on tire : ensemble, elles font la loi normale centrée, et chaque nombre porte un bit", () => {
    // Deux nombres lus dans des milliers de pièces, loin de zéro, de largeurs très différentes, et qui se répètent.
    const N = 20_000, a = tirerDesIdees(2 * N, 1), bruit = tirerDesIdees(2 * N, 2), echelle = [40, -3, 0.02 ** 2, 0.02 * 7 * 0.8, 0.02 * 7 * 0.8, 49];
    const ideeDe = (i: number) => aLEchelle(Float32Array.of(40 + 0.02 * a[2 * i], -3 + 7 * (0.8 * a[2 * i] + 0.6 * a[2 * i + 1])), echelle);
    const tirees = Array.from({ length: N }, (_, i) => autourDe(ideeDe(i), bruit.subarray(2 * i, 2 * i + 2)));
    for (const k of [0, 1]) {
      const m = tirees.reduce((s, z) => s + z[k], 0) / N, l = Math.sqrt(tirees.reduce((s, z) => s + (z[k] - m) ** 2, 0) / N);
      expect(Math.abs(m)).toBeLessThan(0.03);
      expect(Math.abs(l - 1)).toBeLessThan(0.03);
    }
    expect(Math.abs(tirees.reduce((s, z) => s + z[0] * z[1], 0) / N), "les deux nombres ne se répètent plus").toBeLessThan(0.03);
    // Le prix : la moyenne, sur les pièces, de l'écart entre la loi où l'on tire et la loi centrée.
    expect(LARGEUR_LUE ** 2 + BRUIT ** 2).toBeCloseTo(1, 12);
    expect(0.5 * (LARGEUR_LUE ** 2 + BRUIT ** 2 - 1 - Math.log(BRUIT ** 2))).toBeCloseTo(PRIX_D_UN_NOMBRE, 12);
  });

  it("une idée neuve vient de la loi normale centrée, et la même graine rend la même", () => {
    const z = tirerDesIdees(20_000, 8), m = z.reduce((s, x) => s + x, 0) / z.length;
    expect(Math.abs(m)).toBeLessThan(0.03);
    expect(Math.abs(Math.sqrt(z.reduce((s, x) => s + (x - m) ** 2, 0) / z.length) - 1)).toBeLessThan(0.03);
    expect(tirerDesIdees(K, 8)).toEqual(tirerDesIdees(K, 8));
    expect(tirerDesIdees(K, 8)).not.toEqual(tirerDesIdees(K, 9));
  });
});

describe("les places de l'idée", () => {
  it("vont de la première mesure au dernier signe utile, et leur moyenne pèse un", () => {
    const rangee = 160, extraits = decouper(signes, rangee).slice(0, 3), l = monterLot(co, signes, extraits, { rangee, lot: 4, poidsDeLaFiche: 30 });
    const { masque, moyenne, pleines } = placesDesNotes(l, rangee);
    expect([...pleines]).toEqual([1, 1, 1, 0]);
    for (let b = 0; b < 3; b++) {
      const ligne = [...masque.subarray(b * rangee, (b + 1) * rangee)], debut = ligne.indexOf(1), fin = ligne.lastIndexOf(1) + 1;
      expect(debut).toBeGreaterThan(5);
      expect(ouvreLesNotes(l.jetons[b * rangee + debut])).toBe(true);
      expect(l.jetons.subarray(b * rangee, b * rangee + debut).some(ouvreLesNotes)).toBe(false);
      expect(ligne.slice(debut, fin).every((x) => x === 1)).toBe(true);
      expect(l.cibles[b * rangee + fin - 1]).not.toBe(MUETTE);
      expect(moyenne.subarray(b * rangee, (b + 1) * rangee).reduce((s, x) => s + x, 0)).toBeCloseTo(1, 4);
    }
    // Une rangée vide, à la fin d'un lot : ni place, ni moyenne.
    expect(masque.subarray(3 * rangee).some((x) => x !== 0)).toBe(false);
    expect(moyenne.subarray(3 * rangee).every((x) => x === 0)).toBe(true);
  });

  it("ce qui est dit avant les notes se compte par mot, à une longueur de un, et rien des notes n'y entre", () => {
    const dits = signesDits([7, 9, 7, BARRE, 8, 9, 8, 8, 8, 8, 6, 0], 6, 12);
    expect([...dits.subarray(0, 12)].map((x) => +x.toFixed(4))).toEqual([0, 0, 0, 0, 0, 0, 0, 0.8944, 0, 0.4472, 0, 0]);
    expect(dits.subarray(12).every((x) => x === 0), "un extrait sans notes ne dit rien").toBe(true);
  });

  it("le hasard d'un lot change d'un pas à l'autre, et reste le même à la mesure", () => {
    const lot = (r?: () => number) => monterLot(co, signes, decouper(signes, 160).slice(0, 2), { rangee: 160, lot: 2, poidsDeLaFiche: 30 }, r).graine, r = creerAleatoire(1);
    expect(lot(r)).not.toBe(lot(r));
    expect(lot()).toBe(lot());
  });
});

describe("l'idée dans le modèle", () => {
  it("ajoute ses poids à la fin, et le reste part des mêmes nombres qu'un modèle simple", () => {
    const { idee: _, ...simple } = FORME, a = poidsDeDepart(simple, co.taille, 4), b = poidsDeDepart(FORME, co.taille, 4);
    expect(b.length).toBeGreaterThan(a.length);
    expect(nombreDePoids(FORME, co.taille)).toBe(b.length);
    expect(b.slice(0, a.length)).toEqual(a);
  });

  it("ne redit pas la fiche : ce qu'elle faisait attendre en est retranché, et seulement chez les pièces qui le disent", () => {
    const mots = co.taille, w = poids.slice(), l = new Lecteur(FORME, mots, w), [a, b] = [extrait(0).suite, extrait(1).suite], [da, db] = [a, b].map((s) => signesDits(s, s.length, mots));
    const mot = da.findIndex((x, v) => x > 0 && db[v] === 0), avant = [l.resumer(a), l.resumer(b)];
    expect(mot).toBeGreaterThan(0);
    vuesDesPoids(FORME, mots, w).get("ideeAttendue")!.fill(3, mot * K, (mot + 1) * K);
    l.resumer(a).forEach((x, k) => expect(x).toBeCloseTo(avant[0][k] - 3 * da[mot], 4));
    expect(l.resumer(b)).toEqual(avant[1]);
  });

  it("un vocabulaire plus grand garde l'idée d'une pièce", () => {
    const grand = etendreLesPoids(FORME, co.taille, co.taille + 9, poids, 8), { suite } = extrait(2);
    const [avant, apres] = [new Lecteur(FORME, co.taille, poids), new Lecteur(FORME, co.taille + 9, grand)].map((l) => l.lireLIdee(suite));
    apres.forEach((x, k) => expect(x).toBeCloseTo(avant[k], 5));
  });

  it("change ce que le modèle attend des notes, et rien de ce qu'il écrit dans la fiche", () => {
    const l = new Lecteur(FORME, co.taille, poids), { suite } = extrait(0), debut = suite.findIndex(ouvreLesNotes);
    const lire = (idee: Float32Array | null) => { l.penser(idee); l.recommencer(); return suite.map((s) => [...l.lire(s)]); };
    const [sans, une, autre] = [lire(null), lire(tirerDesIdees(K, 1)), lire(tirerDesIdees(K, 2))];
    expect(une.slice(0, debut)).toEqual(sans.slice(0, debut));
    expect(autre.slice(0, debut)).toEqual(sans.slice(0, debut));
    expect(une[debut]).not.toEqual(autre[debut]);
    expect(une.at(-1)).not.toEqual(autre.at(-1));
    expect(lire(null)).toEqual(sans);
  });

  it("appuyée, ne départage que les signes plausibles : un signe improbable le reste, et ils gardent ensemble leur part", () => {
    const part = (notes: Float32Array) => { const e = [...notes].map((x) => Math.exp(x)), s = e.reduce((a, x) => a + x, 0); return e.map((x) => x / s); };
    // Trois signes plausibles, puis deux qui ne le sont pas, et une idée qui pousse surtout ces deux-là.
    const notes = Float32Array.of(4, 3.5, 3, 0, -2), avant = part(notes);
    appuyer(notes, Float32Array.of(-1, 0, 2, 9, 9));
    const apres = part(notes);
    [3, 4].forEach((v) => expect(apres[v]).toBeCloseTo(avant[v], 6));
    expect(avant.indexOf(Math.max(...avant))).toBe(0);
    expect(apres.indexOf(Math.max(...apres))).toBe(2);
    expect(Math.log(apres[2] / apres[0]) - Math.log(avant[2] / avant[0])).toBeCloseTo(3, 5);
  });

  it("à force un, pèse comme pendant l'apprentissage ; à force nulle, plus du tout ; au-delà, davantage", () => {
    const l = new Lecteur(FORME, co.taille, poids), { suite } = extrait(0), idee = tirerDesIdees(K, 1);
    const lire = (i: Float32Array | null, force?: number) => { l.penser(i, force); l.recommencer(); return suite.map((s) => [...l.lire(s)]); };
    expect(lire(idee, 1)).toEqual(lire(idee));
    expect(lire(idee, 0)).toEqual(lire(null));
    expect(lire(idee, 3).at(-1)).not.toEqual(lire(idee).at(-1));
  });

  it("se lit dans les notes : deux pièces ont deux idées, et la lecture ne dérange pas la composition en cours", () => {
    const l = new Lecteur(FORME, co.taille, poids), [a, b] = [extrait(0).suite, extrait(1).suite];
    expect(l.lireLIdee(a)).toHaveLength(K);
    expect(l.lireLIdee(a)).toEqual(l.lireLIdee(a));
    expect(l.lireLIdee(a)).not.toEqual(l.lireLIdee(b));
    const avant = pertesDe(l, a, 3);
    l.recommencer();
    for (const s of a.slice(0, 20)) l.lire(s);
    l.lireLIdee(b);
    expect(pertesDe(l, a, 3)).toEqual(avant);
  });

  it("une composition la suit d'un bout à l'autre, reprises comprises", () => {
    const l = new Lecteur({ ...FORME, contexte: 96 }, co.taille, poidsDeDepart({ ...FORME, contexte: 96 }, co.taille, 4).map((x) => (Math.abs(x) < 0.5 ? x * 6 : x)));
    const une = (graine: number) => composer(l, co, { phrase: "une valse", fantaisie: 0.9, vus: 96, contraintes: { fiche: {}, mesures: 12 }, idee: tirerDesIdees(K, graine) }, creerAleatoire(5)).suite;
    expect(une(1)).toEqual(une(1));
    expect(une(1)).not.toEqual(une(2));
  });
});

describe("d'où vient l'idée d'une pièce", () => {
  const m = essai(), pret = preparerModele(m), [a, b] = pieces;
  it("tirée de sa graine, lue dans une pièce, ou entre deux", () => {
    const tiree = ideeVoulue(m, pret, { graine: 5 }), deA = lireLIdeeDe(m, pret, a)!, deB = lireLIdeeDe(m, pret, b)!;
    expect(ideeVoulue(m, pret, { graine: 5 })).toEqual(tiree);
    expect(ideeVoulue(m, pret, { graine: 6 })).not.toEqual(tiree);
    expect(ideeVoulue(m, pret, { graine: 5, pieces: [a] })).toEqual(deA);
    const proche = (x: Float32Array, y: Float32Array) => x.forEach((v, i) => expect(v).toBeCloseTo(y[i], 5));
    proche(ideeVoulue(m, pret, { graine: 5, pieces: [a], part: 1 }), tiree);
    proche(ideeVoulue(m, pret, { graine: 5, pieces: [a, b], part: 1 }), deB);
    proche(ideeVoulue(m, pret, { graine: 5, pieces: [a, b], part: 0.25 }), deA.map((x, i) => 0.75 * x + 0.25 * deB[i]));
  });

  it("une même idée et une même graine rendent la même pièce, et la pièce dit la sienne", () => {
    const une = (graine: number, idee: number) => composerUnePiece(m, pret, { phrase: "une valse lente", fiche: {}, mesures: 4, fantaisie: 0.9, graine, idee: { graine: idee } });
    expect(une(3, 1)).toEqual(une(3, 1));
    expect(une(3, 1).grille).not.toEqual(une(3, 2).grille);
    expect(une(3, 1).fiche).toEqual(une(3, 2).fiche);
    expect(une(3, 1).idee).toHaveLength(K);
  });

  it("la perte du test compte ce que l'idée a dit d'avance : un bit par nombre et par pièce", () => {
    // Une idée qui ne pèse sur aucune note ne change rien à la surprise : il n'en reste que le prix.
    const vues = vuesDesPoids(m.forme, m.appris.vocabulaire.signes.length, m.appris.poids.slice());
    vues.get("ideeRendue")!.fill(0);
    const muet = { ...m, appris: { ...m.appris, poids: new Float32Array(vues.get("table")!.buffer) } }, sansIdee = { ...muet, forme: { ...m.forme, idee: undefined } };
    const pret2 = preparerModele(muet), trois = pieces.slice(0, 3), places = trois.reduce((s, p) => {
      const q = enSignes(pret2.codeur, p), e = ecrireExtrait(pret2.codeur, q, decouper([q], m.appris.vus)[0]);
      return s + pertesDe(pret2.lecteur, e.suite.slice(0, m.appris.vus), e.des, e.jeux).length;
    }, 0);
    expect(perteSur(muet, pret2, trois) - perteSur(sansIdee, pret2, trois)).toBeCloseTo((3 * K * Math.LN2) / places, 5);
  });
});
