// Le jeu d'un transformeur probabiliste, sans carte graphique : la loi normale, le corpus joué à la main,
// ce que les lots en portent, et ce que la composition en tire. Que la carte apprenne cette loi se prouve
// dans `tests-e2e/apprentissage-moteur.spec.ts`.
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../../core/hasard";
import { composer, Lecteur, pertesDe } from "./composition";
import { etendreLesPoids, nombreDePoids, poidsDeDepart, type FormeModele } from "./configuration";
import { corpusDExercice, loiDuJeu } from "./corpus-exercice";
import { etiqueter } from "./etiquettes";
import { grilleVersSequence, poserSurGrille } from "./grille";
import { ecartsEquivalents, PLANCHERS, reduire, SANS_JEU, SORTIES_DU_JEU, surpriseDuJeu, tirerLeJeu, variationDuJeu, type JeuDeNote } from "./jeu";
import { aEcrire, decouper, ecrireExtrait, enSignes, monterLot } from "./suites";
import { Codeur, vocabulaireDuCorpus } from "./vocabulaire";

const FORME: FormeModele = { largeur: 16, couches: 1, tetes: 2, contexte: 192, jeu: true };

function preparer(n: number, aLaMain = true) {
  const pieces = corpusDExercice(n, 5, "fr", aLaMain).pieces.map((p) => etiqueter(p, "fr")), ecrites = pieces.map(aEcrire);
  const co = new Codeur(vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? []), undefined, true));
  return { pieces, ecrites, co, signes: pieces.map((p, i) => enSignes(co, p, ecrites[i])) };
}

const moyenneEtEcart = (l: readonly number[]): [number, number] => {
  const m = l.reduce((s, x) => s + x, 0) / l.length;
  return [m, Math.sqrt(l.reduce((s, x) => s + (x - m) ** 2, 0) / l.length)];
};
/** Ce que le modèle rend pour une loi donnée, sur 127 et en pas : l'écart brut est celui que l'exponentielle ramène à `e`. */
const sortieDe = (force: [number, number], retard: [number, number]): number[] =>
  [(force[0] - 64) / 32, Math.log(force[1] / 32 - PLANCHERS[0]), retard[0] * 2, Math.log(retard[1] * 2 - PLANCHERS[1])];

describe("la loi normale du jeu", () => {
  it("s'étonne le moins quand elle dit la vraie moyenne et le vrai écart", () => {
    const r = creerAleatoire(3), notes: JeuDeNote[] = Array.from({ length: 4000 }, () => tirerLeJeu(sortieDe([80, 9], [0.1, 0.08]), 1, r));
    const surprise = (force: [number, number], retard: [number, number]) => {
      const sortie = sortieDe(force, retard);
      return notes.reduce((s, n) => { const [a, b] = surpriseDuJeu(sortie, ...reduire(n)); return s + a + b; }, 0) / notes.length;
    };
    const vraie = surprise([80, 9], [0.1, 0.08]);
    for (const [f, t] of [[[86, 9], [0.1, 0.08]], [[74, 9], [0.1, 0.08]], [[80, 14], [0.1, 0.08]], [[80, 6], [0.1, 0.08]], [[80, 9], [0.16, 0.08]], [[80, 9], [0.1, 0.14]], [[80, 9], [0.1, 0.05]]] as [[number, number], [number, number]][]) {
      expect(surprise(f, t), `${f} ${t}`).toBeGreaterThan(vraie);
    }
  });

  it("se tire à la largeur voulue : à zéro la moyenne, à un son écart, à deux le double", () => {
    const sortie = sortieDe([80, 9], [0.1, 0.08]), r = creerAleatoire(5);
    const tirages = (largeur: number) => Array.from({ length: 4000 }, () => tirerLeJeu(sortie, largeur, r));
    expect(new Set(tirages(0).map((j) => `${j.force} ${j.retard.toFixed(6)}`))).toEqual(new Set(["80 0.100000"]));
    const [ef, er] = [9, 0.08];
    for (const [largeur, l] of [[1, tirages(1)], [2, tirages(2)]] as [number, JeuDeNote[]][]) {
      const [mf, sf] = moyenneEtEcart(l.map((j) => j.force)), [mr, sr] = moyenneEtEcart(l.map((j) => j.retard));
      expect(Math.abs(mf - 80)).toBeLessThan(0.8);
      expect(Math.abs(mr - 0.1)).toBeLessThan(0.008);
      expect(sf / (largeur * ef)).toBeGreaterThan(0.95);
      expect(sf / (largeur * ef)).toBeLessThan(1.05);
      expect(sr / (largeur * er)).toBeGreaterThan(0.95);
      expect(sr / (largeur * er)).toBeLessThan(1.05);
      expect(l[0].lois!.force).toEqual({ moyenne: 80, ecart: expect.closeTo(largeur * ef, 1) });
    }
  });

  it("rend sans écart ce qui a été appris sans écart, et presque tout l'écart dès le double du plancher", () => {
    const ecarts = (force: number, retard: number) => { const { force: f, retard: t } = tirerLeJeu([0, force, 0, retard], 1, () => 0.5).lois!; return [f.ecart, t.ecart]; };
    expect(ecarts(-20, -20)).toEqual([expect.closeTo(0, 2), expect.closeTo(0, 3)]);
    const [f, t] = ecarts(Math.log(PLANCHERS[0]), Math.log(PLANCHERS[1]));
    expect([f / (2 * PLANCHERS[0] * 32), t / PLANCHERS[1]]).toEqual([expect.closeTo(0.968, 3), expect.closeTo(0.968, 3)]);
  });

  it("reste dans ce qu'un clavier joue, et une note folle ne compte que par sa taille", () => {
    const r = creerAleatoire(1), fous = Array.from({ length: 500 }, () => tirerLeJeu([3, 3, 1, 3], 1.5, r));
    for (const j of fous) {
      expect(j.force).toBe(Math.round(j.force));
      expect(j.force >= 1 && j.force <= 127 && Math.abs(j.retard) <= 0.5).toBe(true);
    }
    const s = (force: number) => surpriseDuJeu([0, -20, 0, -20], force, 0)[0];
    expect(s(2) - s(1)).toBeCloseTo(s(3) - s(2), 6);
  });

  it("se dit en points de force et en pas : la surprise d'une loi bien réglée redonne son écart", () => {
    const e = ecartsEquivalents([Math.log(9 / 32 / PLANCHERS[0]) + 0.5, Math.log(0.16 / PLANCHERS[1]) + 0.5]);
    expect([e.force, e.retard]).toEqual([expect.closeTo(9, 6), expect.closeTo(0.08, 6)]);
  });
});

describe("le corpus d'exercice joué à la main", () => {
  const grille = corpusDExercice(120, 5, "fr").pieces, main = corpusDExercice(120, 5, "fr", true).pieces;

  it("garde les mêmes notes, les mêmes étiquettes et les mêmes phrases ; seuls la force et le placement changent", () => {
    main.forEach((p, i) => {
      const notes = (q: typeof p) => poserSurGrille(q).barres.map((b) => b.map(({ inst, pos, dur, hauteur }) => [inst, pos, dur, hauteur]));
      expect(notes(p)).toEqual(notes(grille[i]));
      expect([p.phrases, p.etiquettes]).toEqual([grille[i].phrases, grille[i].etiquettes]);
    });
    const variation = (l: typeof main) => variationDuJeu(l.flatMap((p) => poserSurGrille(p).barres.flat()));
    expect(variation(grille).retard).toBe(0);
    expect(variation(main).retard).toBeGreaterThan(0.1);
    // L'écart d'un instrument à l'autre domine la variation : c'est au nombre des forces que la main se voit.
    const forces = (l: typeof main) => new Set(l.flatMap((p) => p.sequence.notes.map((n) => n.velocite))).size;
    expect(forces(grille)).toBeLessThanOrEqual(8);
    expect(forces(main)).toBeGreaterThan(60);
  });

  it("suit la loi qu'il annonce : le deuxième temps d'une valse en avance, la caisse claire d'un boogie en retard", () => {
    const releve = (genre: "valse" | "boogie", voix: number, pos: number) => main.filter((p) => p.etiquettes!.genre === genre).flatMap((p) => {
      const pas = (60 / p.sequence.tempo!) / 12, mesure = genre === "valse" ? 36 : 48;
      return p.sequence.notes.filter((n) => n.voix === voix).map((n) => n.debut / pas).filter((x) => Math.round(x) % mesure === pos * 3).map((x) => x - Math.round(x));
    });
    for (const [genre, voix, pos] of [["valse", 2, 4], ["boogie", 3, 4], ["boogie", 1, 4]] as const) {
      const [m, e] = moyenneEtEcart(releve(genre, voix, pos)), { retard } = loiDuJeu(genre, voix, 0, pos, 72);
      expect(Math.abs(m - retard.moyenne), `${genre} ${voix}`).toBeLessThan(0.012);
      expect(Math.abs(e - retard.ecart), `${genre} ${voix}`).toBeLessThan(0.01);
    }
  });

  it("se rejoue comme il a été joué : la grille garde la force exacte et le retard", () => {
    for (const p of main.slice(0, 20)) {
      const g = poserSurGrille(p), s = grilleVersSequence(g, 0, String), rapport = g.tempo / p.sequence.tempo!;
      const cle = (n: { debut: number; velocite: number }) => n.debut, debuts = s.notes.map(cle).sort((a, b) => a - b), attendus = p.sequence.notes.map((n) => n.debut / rapport).sort((a, b) => a - b);
      expect(debuts).toHaveLength(attendus.length);
      debuts.forEach((d, i) => expect(Math.abs(d - attendus[i])).toBeLessThan(1e-4));
      expect(s.notes.map((n) => n.velocite).sort((a, b) => a - b)).toEqual(p.sequence.notes.map((n) => n.velocite).sort((a, b) => a - b));
    }
  });
});

describe("l'écriture d'un transformeur probabiliste", () => {
  it("n'écrit aucune nuance en signes, et range le jeu de chaque note au signe qui la finit", () => {
    const { co, signes, ecrites } = preparer(40);
    expect(co.voc.jeu).toBe(true);
    expect(co.voc.signes.filter((s) => s.startsWith("NUANCE"))).toEqual([]);
    for (const [k, e] of decouper(signes, 400).entries()) {
      const { suite, jeux } = ecrireExtrait(co, signes[e.piece], e), attendus = ecrites[e.piece].grille.barres.slice(e.debut, e.fin).flat().map((n) => reduire(n.jeu!));
      const poses = suite.flatMap((_, i) => (jeux![2 * i] === SANS_JEU ? [] : [[i, jeux![2 * i], jeux![2 * i + 1]]]));
      expect(poses.map(([i]) => i), String(k)).toEqual(suite.flatMap((s, i) => (co.finitUneNote(s) ? [i] : [])));
      poses.forEach(([, f, d], n) => expect([f, d]).toEqual(attendus[n].map((x) => Math.fround(x))));
    }
  });

  it("monte des lots dont le jeu tombe en face des jetons", () => {
    const { co, signes } = preparer(6), { jetons, jeux } = monterLot(co, signes, decouper(signes, 448), { rangee: 448, lot: 2, poidsDeLaFiche: 30 });
    for (let i = 0; i < jetons.length; i++) if (jeux![2 * i] !== SANS_JEU) expect(co.finitUneNote(jetons[i])).toBe(true);
    expect(jeux!.filter((x) => x !== SANS_JEU).length).toBeGreaterThan(200);
  });
});

describe("la composition d'un transformeur probabiliste", () => {
  const { co, signes, pieces } = preparer(60);
  const poids = poidsDeDepart(FORME, co.taille, 1);
  const demande = (fantaisie = 1) => ({ phrase: pieces[0].phrases![0], contraintes: { mesures: 24 }, fantaisie, vus: 160 });

  it("a les poids d'un simple, et deux petites tables de plus, en dernier", () => {
    const simple: FormeModele = { ...FORME };
    delete simple.jeu;
    const sans = poidsDeDepart(simple, co.taille, 1);
    expect(poids).toHaveLength(sans.length + 2 * FORME.largeur + SORTIES_DU_JEU * FORME.largeur);
    expect(poids.slice(0, sans.length)).toEqual(sans);
    const grand = etendreLesPoids(FORME, co.taille, co.taille + 10, poids, 8), suite = signes[1].barres.flat().slice(0, 12);
    expect(grand).toHaveLength(nombreDePoids(FORME, co.taille + 10));
    const lois = (p: Float32Array, n: number) => { const l = new Lecteur(FORME, n, p); for (const s of suite) l.lire(s, 0.3, -0.2); return [...l.loisDuJeu]; };
    expect(lois(grand, co.taille + 10)).toEqual(lois(poids, co.taille));
  });

  it("joue chaque note dans sa loi, au-delà de ce que le modèle voit, et la même graine rend le même jeu", () => {
    const l = new Lecteur(FORME, co.taille, poids), { suite, jeux } = composer(l, co, demande(), creerAleatoire(4));
    expect(suite.length).toBeGreaterThan(160);
    expect(jeux!.flatMap((j, i) => (j ? [i] : []))).toEqual(suite.flatMap((s, i) => (co.finitUneNote(s) ? [i] : [])));
    const notes = co.relire(suite, jeux).grille.barres.flat();
    expect(notes.length).toBeGreaterThan(20);
    for (const n of notes) {
      expect(n.jeu!.lois!.force.ecart).toBeGreaterThan(0);
      expect(n.nuance).toBe(Math.floor(n.jeu!.force / 16));
    }
    expect(composer(l, co, demande(), creerAleatoire(4))).toEqual({ suite, jeux });
  });

  it("à fantaisie nulle, chaque note a sa moyenne", () => {
    const { jeux } = composer(new Lecteur(FORME, co.taille, poids), co, { ...demande(0), contraintes: { mesures: 2 } }, creerAleatoire(4));
    for (const j of jeux!) if (j) expect([j.lois!.force.ecart, j.force]).toEqual([0, Math.round(j.lois!.force.moyenne)]);
  });

  it("entend ce qu'il vient de jouer : la force d'une note change ce qu'il dit de la suite", () => {
    const lire = (force: number, retard: number) => {
      const l = new Lecteur(FORME, co.taille, poids);
      for (const s of signes[1].barres[0].slice(0, 9)) l.lire(s);
      return [...l.lire(signes[1].barres[0][9], force, retard)];
    };
    expect(lire(1, 0)).not.toEqual(lire(-1, 0));
    expect(lire(0, 0.5)).not.toEqual(lire(0, -0.5));
  });

  it("compte la surprise du jeu dans la perte, à la note et nulle part ailleurs", () => {
    const e = decouper(signes, FORME.contexte)[0], { suite, des, jeux } = ecrireExtrait(co, signes[0], e), l = new Lecteur(FORME, co.taille, poids);
    const avec = pertesDe(l, suite, des, jeux), sans = pertesDe(l, suite, des);
    // Avant la première note, rien n'a encore été joué : les deux pertes sont la même.
    avec.forEach((p, k) => { if (k + des - 1 < suite.findIndex((s) => co.finitUneNote(s))) expect(p).toBe(sans[k]); });
    expect(avec.reduce((s, x) => s + x, 0)).toBeGreaterThan(sans.reduce((s, x) => s + x, 0));
  });
});
