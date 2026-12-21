// Ce que l'apprentissage fait sans carte graphique : le corpus, l'écriture en signes, la grammaire, la
// boucle et la composition. Les gradients de la carte se prouvent dans Electron
// (`tests-e2e/apprentissage-moteur.spec.ts`).
import { describe, expect, it } from "vitest";
import { creerAleatoire } from "../../core/hasard";
import type { PieceDuCorpus } from "../corpus";
import { corpusDExercice, MESURES } from "./corpus-exercice";
import { etiqueter, mesurerSurGrille, motsDe, phraseDesEtiquettes, type Langue } from "./etiquettes";
import { grilleVersSequence, instrumentsDesVoix, poserSurGrille, versDo, type PieceSurGrille } from "./grille";
import { Codeur, FIN, SUITE, vocabulaireDuCorpus, type PieceAEcrire } from "./vocabulaire";
import { Grammaire } from "./grammaire";
import { aEcrire, decouper, ecrireExtrait, enSignes, monterLot, MUETTE, ordreDeLaPasse, type Lot, type PieceEnSignes } from "./suites";
import { ceQueDit, lexiqueDuCorpus } from "./lexique";
import { formerUnJuge, clesJugeables, justesseDu } from "./juge";
import { composer, Lecteur, pertesDe, reprise } from "./composition";
import { etendreLesPoids, nombreDePoids, poidsDeDepart, type FormeModele } from "./configuration";
import {
  apprendre, ApprentissageDiverge, planifier, tauxDuPas, validationRemonte, type MoteurApprenant, type PointDeCourbe, type ReglagesDApprentissage,
} from "./boucle";

const PETIT: FormeModele = { largeur: 16, couches: 1, tetes: 2, contexte: 192 };

function preparer(n: number, langue: Langue = "fr", graine = 5) {
  const pieces = corpusDExercice(n, graine, langue).pieces.map((p) => etiqueter(p, langue));
  const ecrites = pieces.map(aEcrire);
  const co = new Codeur(vocabulaireDuCorpus(ecrites, pieces.flatMap((p) => p.phrases ?? [])));
  return { pieces, ecrites, co, signes: pieces.map((p, i) => enSignes(co, p, ecrites[i])) };
}

/** Une pièce telle qu'un transformeur simple l'écrit : à sa place et à sa nuance, sans la force exacte ni le retard. */
const sansJeu = (g: PieceSurGrille): PieceSurGrille => ({ ...g, barres: g.barres.map((b) => b.map(({ jeu: _, ...n }) => n)) });

describe("le corpus d'exercice", () => {
  it("se refait à l'identique, et demander plus de pièces garde les premières", () => {
    const a = corpusDExercice(20, 3, "fr"), b = corpusDExercice(30, 3, "fr");
    expect(b.pieces.slice(0, 20)).toEqual(a.pieces);
    expect(corpusDExercice(20, 4, "fr").pieces).not.toEqual(a.pieces);
  });

  it("se relit tel qu'il a été voulu : les notes disent le tempo, le mode, l'instrument et la batterie", () => {
    for (const langue of ["fr", "en"] as const) {
      for (const p of corpusDExercice(400, 1, langue).pieces) {
        const lues = mesurerSurGrille(poserSurGrille(p), langue), solo = p.sequence.voix![0];
        expect(lues.instrument).toBe(solo.nom);
        expect(lues.mode).toBe({ fr: { majeur: "majeur", mineur: "mineur" }, en: { majeur: "major", mineur: "minor" } }[langue][p.tonalite!.mode as "majeur" | "mineur"]);
        expect(lues.batterie).toBe(p.sequence.voix!.some((v) => v.batterie) ? { fr: "avec batterie", en: "with drums" }[langue] : { fr: "sans batterie", en: "without drums" }[langue]);
        expect(lues.mesure).toBe(p.metrique);
        expect(poserSurGrille(p).barres).toHaveLength(MESURES);
      }
    }
  });

  it("chaque première phrase dit tout ce qui se mesure, et le lexique le retrouve", () => {
    for (const langue of ["fr", "en"] as const) {
      const { pieces } = preparer(600, langue);
      const lexique = lexiqueDuCorpus(pieces.map((p) => ({ etiquettes: p.etiquettes!, phrases: p.phrases })));
      for (const p of pieces.slice(0, 200)) {
        const { genre, tempo, mode, instrument, batterie } = p.etiquettes!;
        expect(ceQueDit(lexique, p.phrases![0]), p.phrases![0]).toMatchObject({ genre, tempo, mode, instrument, batterie });
      }
      // Un mot de liaison ne dit rien.
      expect(lexique[langue === "en" ? "the" : "un"]).toBeUndefined();
    }
  });
});

describe("la grille", () => {
  it("ramène la tonique à do par le plus court chemin", () => {
    expect([0, 1, 6, 7, 11].map(versDo)).toEqual([0, -1, -6, 5, 1]);
  });

  it("rend une séquence qui se repose à l'identique, une voix par instrument", () => {
    for (const p of preparer(60).pieces) {
      const g = poserSurGrille(p), s = grilleVersSequence(g, 3, String);
      expect(poserSurGrille({ sequence: s, source: "x", tonalite: { tonique: 3, mode: "majeur", origine: "armure" }, metrique: g.mesure })).toEqual(g);
      expect(s.voix!.every((v) => v.batterie || Number.isInteger(v.programme))).toBe(true);
    }
  });

  it("tient une note du canal des percussions pour un tambour, même sans voix déclarée", () => {
    const instrument = instrumentsDesVoix({ notes: [], voix: [{ numero: 0, programme: 40 }] });
    expect([instrument({ voix: 0 }), instrument({ voix: 0, canal: 9 }), instrument({ voix: 7 })]).toEqual([40, -1, 0]);
  });

  it("porte le triolet aussi bien que la double croche, et une mesure à cinq temps", () => {
    const p: PieceDuCorpus = {
      source: "t", tonalite: null, metrique: "5/4",
      sequence: { tempo: 60, notes: [0, 1 / 3, 2 / 3, 1, 1.25, 5].map((debut) => ({ note: 60, velocite: 64, debut, fin: debut + 0.25 })) },
    };
    expect(poserSurGrille(p).barres.map((b) => b.map((n) => n.pos))).toEqual([[0, 4, 8, 12, 15], [0]]);
  });
});

describe("l'écriture en signes", () => {
  it("se relit sans rien perdre, fiche comprise", () => {
    const { signes, ecrites, co } = preparer(80);
    signes.forEach((s, i) => {
      const lue = co.relire([...s.tete, ...s.barres.flat(), FIN]);
      expect(lue.finie).toBe(true);
      expect(lue.grille).toEqual(sansJeu(ecrites[i].grille));
      const { mesure: _, ...fiche } = ecrites[i].etiquettes;
      expect(lue.etiquettes).toEqual(fiche);
      expect(s.perdus).toBe(0);
    });
  });

  it("ne connaît que ce que le corpus contient, et nomme les mots qu'il ignore comme ils sont tapés", () => {
    const { co } = preparer(200);
    expect(co.rang("INST_60")).toBeUndefined();
    expect(co.inconnus("Une VALSE lente et Mystérieuse, à la flute")).toEqual(["Une", "lente", "et", "Mystérieuse"].filter((m) => co.rang(`mot:${motsDe(m)[0]}`) === undefined));
    expect(co.inconnus("valse modere")).toEqual([]);
  });

  it("agrandir un vocabulaire garde les numéros d'avant", () => {
    const a = preparer(30).co.voc, plus = preparer(120, "en");
    const b = vocabulaireDuCorpus(plus.ecrites, plus.pieces.flatMap((p) => p.phrases ?? []), a);
    expect(b.signes.slice(0, a.signes.length)).toEqual(a.signes);
    expect(new Set(b.signes).size).toBe(b.signes.length);
    expect(b.cles).toEqual(a.cles);
  });

  it("une pièce au signe inconnu perd ses notes, et non sa mesure", () => {
    const { co, ecrites } = preparer(30);
    const p: PieceAEcrire = structuredClone(ecrites[0]);
    p.grille.barres[1].push({ inst: 60, pos: 40, dur: 3, hauteur: 60, nuance: 2 });
    const s = co.piece(p);
    expect(s.barres).toHaveLength(p.grille.barres.length);
    expect(co.relire([...s.tete, ...s.barres.flat()]).grille.barres[1]).toEqual(sansJeu(ecrites[0].grille).barres[1]);
    expect(s.barres.flat().every(Number.isInteger)).toBe(true);
  });
});

describe("la grammaire", () => {
  it("permet chaque signe de chaque pièce du corpus", () => {
    const { signes, co } = preparer(120);
    for (const s of signes) {
      const g = new Grammaire(co);
      for (const x of [...s.tete, ...s.barres.flat(), FIN]) { expect(g.permis(x), co.voc.signes[x]).toBe(true); g.avancer(x); }
    }
  });

  it("ne mène jamais à une impasse, même quand le vocabulaire est presque vide", () => {
    // LE VOCABULAIRE DU PREMIER EST LE PLUS ÉTROIT QUI SOIT, une hauteur et une frappe : c'est là que la
    // grammaire de l'essai butait, sur une nuance que plus rien ne pouvait suivre.
    const etroit = new Codeur({ cles: [], signes: ["FIN", "MUSIQUE", "INCONNU", "SUITE", "BARRE", "TEMPO_60", "MESURE_4/4", "POS_0", "POS_12", "INST_0", "INST_batterie", "NUANCE_1", "NUANCE_2", "H_60", "FRAPPE_38", "DUREE_3"] });
    const r = creerAleatoire(9);
    for (const co of [etroit, preparer(60).co]) for (let tour = 0; tour < 150; tour++) {
      const mesures = tour % 3 === 0 ? undefined : 1 + (tour % 5), g = new Grammaire(co, { mesures });
      let dernier = -1, n = 0;
      while (dernier !== FIN && n++ < 400) {
        const permis = co.voc.signes.flatMap((_, i) => (g.permis(i) ? [i] : []));
        expect(permis.length, `après ${co.voc.signes[dernier]}`).toBeGreaterThan(0);
        dernier = permis[Math.floor(r() * permis.length)];
        g.avancer(dernier);
      }
      if (mesures !== undefined && dernier === FIN) expect(g.ouvertes).toBe(mesures);
    }
  });

  it("impose la fiche demandée, et ignore une valeur que le modèle n'a jamais vue", () => {
    const { co } = preparer(200);
    const premiers = (fiche: Record<string, string>) => {
      const g = new Grammaire(co, { fiche, mesure: "3/4" }), suite: string[] = [];
      for (let i = 0; i < co.voc.cles.length + 2; i++) { const x = co.voc.signes.findIndex((_, k) => g.permis(k)); suite.push(co.voc.signes[x]); g.avancer(x); }
      return suite;
    };
    expect(premiers({ genre: "tango", mode: "mineur" })).toEqual(expect.arrayContaining(["fiche:genre=tango", "fiche:mode=mineur", "MESURE_3/4"]));
    expect(premiers({ genre: "polka" }).some((s) => s.startsWith("fiche:genre="))).toBe(true);
  });
});

describe("les extraits", () => {
  it("coupent une longue pièce entre deux mesures, sans en perdre ni en redire une", () => {
    const { signes, co } = preparer(5);
    const longue: PieceEnSignes = { ...signes[0], barres: Array.from({ length: 40 }, (_, i) => signes[0].barres[i % MESURES]) };
    const extraits = decouper([longue], 192);
    expect(extraits.length).toBeGreaterThan(3);
    expect(extraits.flatMap((e) => Array.from({ length: e.fin - e.debut }, (_, i) => e.debut + i))).toEqual(longue.barres.map((_, i) => i));
    const suites = extraits.map((e) => ecrireExtrait(co, longue, e).suite);
    for (const s of suites) expect(s.length).toBeLessThanOrEqual(192);
    expect(suites.map((s) => s.includes(SUITE))).toEqual(extraits.map((_, i) => i > 0));
    expect(suites.map((s) => s.at(-1) === FIN)).toEqual(extraits.map((_, i) => i === extraits.length - 1));
  });

  it("ne demandent pas de prédire la demande, et font peser la fiche", () => {
    const { signes, co } = preparer(5);
    const { jetons, cibles } = monterLot(co, signes, decouper(signes, 448), { rangee: 448, lot: 2, poidsDeLaFiche: 30 });
    const demande = co.demande(signes[0].phrases[0]).length;
    expect([...cibles.slice(0, demande - 1)].every((c) => c === MUETTE)).toBe(true);
    const premiere = cibles[demande - 1];
    expect([premiere >>> 16, co.voc.signes[premiere & 0xffff]]).toEqual([30, co.voc.signes[jetons[demande]]]);
    expect(cibles[demande + signes[0].tete.length - 1] >>> 16).toBe(0);
  });

  it("chaque passe lit tous les extraits une fois, dans un ordre qui se refait", () => {
    const a = ordreDeLaPasse(50, 3, 1);
    expect([...a].sort((x, y) => x - y)).toEqual(Array.from({ length: 50 }, (_, i) => i));
    expect(ordreDeLaPasse(50, 3, 1)).toEqual(a);
    expect(ordreDeLaPasse(50, 3, 2)).not.toEqual(a);
  });
});

describe("le juge des étiquettes libres", () => {
  it("reconnaît le genre du corpus d'exercice sur des pièces jamais vues", () => {
    const connues = preparer(300).ecrites, neuves = preparer(150, "fr", 77).ecrites;
    expect(clesJugeables(connues)).toEqual(["genre"]);
    const juge = formerUnJuge("genre", connues, neuves);
    expect(juge.valeurs).toEqual(["berceuse", "boogie", "marche", "tango", "valse"]);
    expect(juge.justesse).toBeGreaterThan(0.97);
  });

  it("avoue qu'il ne sait rien quand l'étiquette ne tient à rien", () => {
    const r = creerAleatoire(2), hasard = (l: PieceAEcrire[]) => l.map((p) => ({ ...p, etiquettes: { humeur: r() < 0.5 ? "bleue" : "verte" } }));
    const juge = formerUnJuge("humeur", hasard(preparer(300).ecrites), []);
    expect(juge.justesse).toBeNull();
    expect(justesseDu(juge, hasard(preparer(200, "fr", 77).ecrites))!).toBeLessThan(0.65);
  });
});

describe("la composition", () => {
  const { co, signes, pieces } = preparer(60);
  const poids = poidsDeDepart(PETIT, co.taille, 1);

  it("un modèle à blanc ne sait rien : il s'étonne de tout également", () => {
    const { suite, des } = ecrireExtrait(co, signes[0], decouper(signes, PETIT.contexte)[0]);
    const pertes = pertesDe(new Lecteur(PETIT, co.taille, poids), suite, des);
    expect(pertes).toHaveLength(suite.length - des);
    expect(pertes.reduce((s, x) => s + x, 0) / pertes.length).toBeCloseTo(Math.log(co.taille), 1);
  });

  it("ce qu'il prédit ne dépend que de ce qu'il a lu", () => {
    const l = new Lecteur(PETIT, co.taille, poids), suite = signes[1].barres.flat().slice(0, 20);
    const lire = (s: number[]) => { l.recommencer(); return s.map((x) => l.lire(x)).at(-1)!; };
    const a = lire(suite), autre = lire([...suite.slice(0, 5), 7, ...suite.slice(6)]);
    expect(lire(suite)).toEqual(a);
    expect(autre).not.toEqual(a);
  });

  it("compose au-delà de ce qu'il voit, et rend exactement les mesures demandées", () => {
    const l = new Lecteur(PETIT, co.taille, poids);
    const { suite, jeux } = composer(l, co, { phrase: pieces[0].phrases![0], contraintes: { mesures: 24, fiche: { genre: "valse" } }, fantaisie: 1, vus: 160 }, creerAleatoire(4));
    const lue = co.relire(suite);
    expect(lue.grille.barres).toHaveLength(24);
    expect(lue.etiquettes.genre).toBe("valse");
    expect(suite.length).toBeGreaterThan(160);
    expect(jeux).toBeUndefined();
    expect(composer(l, co, { phrase: pieces[0].phrases![0], contraintes: { mesures: 24, fiche: { genre: "valse" } }, fantaisie: 1, vus: 160 }, creerAleatoire(4)).suite).toEqual(suite);
  });

  it("la reprise garde la fiche, et repart à une mesure", () => {
    const s = signes[2], suite = [...s.tete, ...s.barres.flat()];
    const r = reprise(co, suite, 120).map((i) => suite[i] ?? SUITE), barre = co.rang("BARRE")!;
    expect(r.slice(0, s.tete.length)).toEqual(s.tete);
    expect(r.slice(s.tete.length, s.tete.length + 2)).toEqual([SUITE, barre]);
    expect(suite.slice(-(r.length - s.tete.length - 1))).toEqual(r.slice(s.tete.length + 1));
  });

  it("agrandir la table garde ce que le modèle disait des mots d'avant", () => {
    const grand = etendreLesPoids(PETIT, co.taille, co.taille + 10, poids, 8);
    expect(grand).toHaveLength(nombreDePoids(PETIT, co.taille + 10));
    const suite = signes[1].barres.flat().slice(0, 12);
    const lire = (l: Lecteur) => suite.map((x) => l.lire(x)).at(-1)!;
    expect(lire(new Lecteur(PETIT, co.taille + 10, grand)).slice(0, co.taille)).toEqual(lire(new Lecteur(PETIT, co.taille, poids)));
  });
});

/** Un moteur de papier : il note ce qu'on lui donne, et sa perte suit la courbe dictée. Une mesure lit deux lots d'apprentissage, puis un de validation. */
class MoteurDePapier implements MoteurApprenant {
  readonly carte = "papier";
  pas = 0;
  trace = 0;
  private readonly perte: (pas: number, validation: boolean) => number;
  private mesures = 0;
  constructor(perte: (pas: number, validation: boolean) => number = (p) => 5 / (1 + p), depart?: { pas: number; trace: number }) {
    this.perte = perte;
    if (depart) { this.pas = depart.pas; this.trace = depart.trace; }
  }
  async evaluer() { return { perte: this.perte(this.pas, this.mesures++ % 3 === 2) }; }
  apprendre({ jetons, cibles }: Lot, taux: number): void {
    this.pas++;
    let h = this.trace;
    for (const x of jetons) h = (Math.imul(h, 31) + x) >>> 0;
    for (const x of cibles) h = (Math.imul(h, 31) + x) >>> 0;
    this.trace = (Math.imul(h, 31) + Math.round(taux * 1e9)) >>> 0;
  }
  async souffler(): Promise<void> {}
  async lirePoids(): Promise<Float32Array> { return new Float32Array([this.pas]); }
  async lireReprise() { return { pas: this.pas, m: new Float32Array(1), v: new Float32Array(1) }; }
  fermer(): void {}
}

describe("la boucle d'apprentissage", () => {
  const { co, signes } = preparer(120);
  const app = signes.slice(0, 100), val = signes.slice(100, 108);
  const plan = { ...planifier(co, app, val, 512), lot: 8, pasParPasse: 13 };
  const reglages: ReglagesDApprentissage = { passes: 6, taux: 1.5e-3, poidsDeLaFiche: 30, arreterSiRemonte: true, graine: 2 };

  it("prend la plus petite rangée qui porte les extraits", () => {
    const p = planifier(co, app, val, 1024);
    expect(p.rangee).toBeLessThanOrEqual(448);
    expect(p.extraits).toHaveLength(100);
  });

  it("fait les passes demandées, mesure en chemin, et rend le meilleur point", async () => {
    const m = new MoteurDePapier(), points: PointDeCourbe[] = [];
    const r = await apprendre(m, co, app, val, plan, reglages, null, { point: (p) => points.push(p) });
    expect([r.fin, r.pas, m.pas]).toEqual(["passes", 78, 78]);
    expect(points.map((p) => p.pas)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 78]);
    expect(r.meilleur!.pas).toBe(78);
    expect(r.derniers).toEqual(new Float32Array([78]));
  });

  it("s'arrête au même endroit qu'un apprentissage d'une traite, quand on l'arrête et qu'on le reprend", async () => {
    const entier = new MoteurDePapier();
    await apprendre(entier, co, app, val, plan, reglages, null);
    const premier = new MoteurDePapier();
    const a = await apprendre(premier, co, app, val, plan, reglages, null, { arret: () => premier.pas >= 37 });
    expect([a.fin, a.pas]).toEqual(["arret", 37]);
    const second = new MoteurDePapier(undefined, { pas: 37, trace: premier.trace });
    const b = await apprendre(second, co, app, val, plan, reglages, a);
    expect([b.pas, second.trace]).toEqual([78, entier.trace]);
    expect(b.courbe.map((p) => p.pas)).toEqual([0, 10, 20, 30, 37, 40, 50, 60, 70, 78]);
  });

  it("s'arrête quand la validation remonte pour de bon, et garde le creux", async () => {
    const r = await apprendre(new MoteurDePapier((p, v) => (v ? 1 + Math.abs(p - 30) / 30 : 5 / (1 + p))), co, app, val, plan, { ...reglages, passes: 40 }, null);
    expect(r.fin).toBe("remonte");
    expect(r.meilleur!.pas).toBeLessThanOrEqual(39);
    expect(r.meilleur!.poids).toEqual(new Float32Array([r.meilleur!.pas]));
    expect(r.pas).toBeLessThan(40 * plan.pasParPasse);
    const libre = await apprendre(new MoteurDePapier((p, v) => (v ? 1 + Math.abs(p - 30) / 30 : 1)), co, app, val, plan, { ...reglages, arreterSiRemonte: false }, null);
    expect(libre.fin).toBe("passes");
  });

  it("dit que l'apprentissage diverge au lieu de rendre un modèle sans valeur", async () => {
    await expect(apprendre(new MoteurDePapier((p) => (p > 15 ? NaN : 1)), co, app, val, plan, reglages, null)).rejects.toBeInstanceOf(ApprentissageDiverge);
  });

  it("le taux monte, puis descend jusqu'au vingtième", () => {
    const t = Array.from({ length: 1001 }, (_, i) => tauxDuPas(i, 1000, 1));
    expect(Math.max(...t)).toBeGreaterThan(0.98);
    expect([t[0], t[1000]].map((x) => Math.round(x * 100) / 100)).toEqual([0.02, 0.05]);
  });

  it("un sursaut de la validation n'est pas une remontée", () => {
    const c = (l: number[]) => l.map((validation, pas): PointDeCourbe => ({ pas, passe: 0, secondes: 0, apprentissage: 0, validation }));
    expect(validationRemonte(c([5, 4, 3, 3.1, 3.2, 2.9, 2.8]))).toBe(false);
    expect(validationRemonte(c([5, 4, 3, 3.1, 3.2, 3.2, 3.3, 3.4, 3.5]))).toBe(true);
    expect(validationRemonte(c([5, 4, 3, 3, 3, 3, 3, 3, 3.01]))).toBe(false);
  });
});

describe("les mots", () => {
  it("se passent des accents, des majuscules et de la ponctuation, et gardent une fraction", () => {
    expect(motsDe("À l’orgue, MODÉRÉ : 3/4 !")).toEqual(["a", "l'", "orgue", "modere", "3/4"]);
    expect(phraseDesEtiquettes({ genre: "valse", tempo: "lent" })).toBe("valse, lent");
  });
});
