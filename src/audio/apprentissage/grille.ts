// audio/apprentissage/grille.ts — Une pièce posée sur la grille des mesures, et ramenée à do.
//
// POURQUOI UNE GRILLE. Un modèle prédit des signes en nombre fini : un instant en secondes n'en est pas
// un, « le troisième temps de la mesure » en est un. La grille compte douze pas par noire, le plus petit
// nombre qui porte à la fois la double croche (trois pas) et le triolet de croches (quatre pas).
//
// POURQUOI DO. Une même valse en ré et en fa est la même musique : écrite deux fois, elle s'apprend deux
// fois. L'essai du 2026-12-21 atteignait la même perte en moitié moins de temps une fois les pièces
// ramenées à do. La tonalité se remet en composant.
//
// L'INSTRUMENT ACCOMPAGNE CHAQUE NOTE, et non la voix : deux voix du même instrument n'en font qu'une ici.

import type { PieceDuCorpus } from "../corpus";
import type { InfoVoix, Sequence } from "../sequence";
import { CANAL_PERCUSSION } from "../batterie-midi";
import { lireSignature } from "../signatures";
import type { JeuDeNote } from "./jeu";

/** Les pas de la grille dans une noire. */
export const PAS_PAR_NOIRE = 12;
/** L'instrument d'une note de batterie, à la place d'un programme. */
export const BATTERIE = -1;
/** Les durées qu'une note peut prendre, en pas : au-delà d'une noire, elles s'espacent. */
export const DUREES: readonly number[] = [1, 2, 3, 4, 6, 8, 9, 12, 15, 18, 21, 24, 30, 36, 42, 48, 60, 72, 96, 144, 192];
export const NUANCES = 8;
export const TEMPO_MIN = 20, TEMPO_MAX = 300, PAS_DE_TEMPO = 5;

export interface NoteSurGrille {
  /** Le programme General MIDI, ou `BATTERIE`. */
  inst: number;
  /** La place dans la mesure et la durée, en pas. */
  pos: number;
  dur: number;
  hauteur: number;
  /** La nuance, de 0 à 7. */
  nuance: number;
  /** Ce que la grille arrondit : la force exacte et le retard. Absent, la note est à sa place et au milieu de sa nuance. */
  jeu?: JeuDeNote;
}

export interface PieceSurGrille {
  tempo: number;
  mesure: string;
  barres: NoteSurGrille[][];
}

/** Combien de pas compte une mesure, ou `null` si la grille ne la porte pas. */
export function pasDeLaMesure(mesure: string): number | null {
  const s = lireSignature(mesure);
  if (!s) return null;
  const pas = (s.num * 4 * PAS_PAR_NOIRE) / s.den;
  return Number.isInteger(pas) && pas > 0 && pas <= 192 ? pas : null;
}

const plusProche = (liste: readonly number[], x: number): number =>
  liste.reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m), liste[0]);

const borner = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** La nuance d'une force de 0 à 127. */
export const nuanceDe = (force: number): number => borner(Math.floor(force / (128 / NUANCES)), 0, NUANCES - 1);

/** Le tempo ramené à son échelon : cinq battements d'écart ne s'entendent guère, et font un signe. */
export const tempoSurGrille = (bpm: number): number =>
  borner(Math.round(bpm / PAS_DE_TEMPO) * PAS_DE_TEMPO, TEMPO_MIN, TEMPO_MAX);

/** De combien monter ou descendre une pièce pour que sa tonique tombe sur do, par le plus court chemin. */
export const versDo = (tonique: number): number => (tonique <= 6 ? 0 : 12) - tonique;

/** La première mesure écrite d'une pièce, « 4/4 » sans elle ou si la grille ne la porte pas. */
export function mesureDeLaPiece(p: PieceDuCorpus): string {
  const ecrite = p.metrique?.split(",")[0].trim() ?? "";
  return pasDeLaMesure(ecrite) ? ecrite : "4/4";
}

/** L'instrument de chaque voix d'une séquence, tel qu'elle le déclare. */
export function instrumentsDesVoix(s: Sequence): (n: { voix?: number; canal?: number }) => number {
  const parVoix = new Map<number, number>();
  for (const v of s.voix ?? []) parVoix.set(v.numero, v.batterie ? BATTERIE : v.programme ?? 0);
  return (n) => (n.canal === CANAL_PERCUSSION ? BATTERIE : parVoix.get(n.voix ?? 0) ?? 0);
}

/** Pose une pièce sur la grille, ramenée à do quand on connaît sa tonique. */
export function poserSurGrille(p: PieceDuCorpus): PieceSurGrille {
  const mesure = mesureDeLaPiece(p), pas = pasDeLaMesure(mesure)!;
  const tempo = p.sequence.tempo && p.sequence.tempo > 0 ? p.sequence.tempo : 120;
  const parSeconde = (tempo / 60) * PAS_PAR_NOIRE;
  const instrument = instrumentsDesVoix(p.sequence);
  const decalage = p.tonalite ? versDo(p.tonalite.tonique) : 0;
  const barres: NoteSurGrille[][] = [];
  for (const n of p.sequence.notes) {
    const exact = Math.max(0, n.debut * parSeconde), debut = Math.round(exact);
    const inst = instrument(n);
    const m = Math.floor(debut / pas);
    while (barres.length <= m) barres.push([]);
    barres[m].push({
      inst, pos: debut - m * pas,
      dur: inst === BATTERIE ? 1 : plusProche(DUREES, Math.max(1, (n.fin - n.debut) * parSeconde)),
      hauteur: borner(Math.round(n.note) + (inst === BATTERIE ? 0 : decalage), 0, 127),
      nuance: nuanceDe(n.velocite),
      // Au millième de pas : au-delà, ce ne serait que le bruit du calcul en secondes.
      jeu: { force: borner(Math.round(n.velocite), 1, 127), retard: Math.round((exact - debut) * 1000) / 1000 || 0 },
    });
  }
  const registre = registres(barres);
  return { tempo: tempoSurGrille(tempo), mesure, barres: barres.map((b) => ranger(b, registre)) };
}

/** La hauteur moyenne de chaque instrument dans la pièce. */
function registres(barres: readonly NoteSurGrille[][]): Map<number, number> {
  const sommes = new Map<number, [number, number]>();
  for (const b of barres) for (const n of b) {
    const s = sommes.get(n.inst) ?? [0, 0];
    sommes.set(n.inst, [s[0] + n.hauteur, s[1] + 1]);
  }
  return new Map([...sommes].map(([i, [s, n]]) => [i, i === BATTERIE ? -1 : s / n]));
}

/**
 * Les notes d'une mesure dans l'ordre où elles s'écrivent : la place, la batterie d'abord, puis les
 * instruments du plus grave au plus aigu, puis les hauteurs. La basse vient ainsi avant la mélodie, qui
 * se choisit en la connaissant. Deux notes identiques n'en font qu'une, la plus longue.
 */
function ranger(barre: NoteSurGrille[], registre: Map<number, number>): NoteSurGrille[] {
  const ordre = [...barre].sort((a, b) => a.pos - b.pos
    || registre.get(a.inst)! - registre.get(b.inst)! || a.inst - b.inst || a.hauteur - b.hauteur || b.dur - a.dur);
  return ordre.filter((n, i) => {
    const q = ordre[i - 1];
    return !q || q.pos !== n.pos || q.inst !== n.inst || q.hauteur !== n.hauteur;
  });
}

/**
 * Une pièce de la grille rendue en séquence, une voix par instrument, à la tonique voulue.
 *
 * `decalage` compte les demi-tons au-dessus ou au-dessous de do ; les tambours ne bougent pas.
 */
export function grilleVersSequence(
  p: PieceSurGrille, decalage: number, nommer: (inst: number) => string, titre?: string,
): Sequence {
  const pas = pasDeLaMesure(p.mesure) ?? 48, secondes = 60 / p.tempo / PAS_PAR_NOIRE;
  const presents = registres(p.barres);
  const instruments = [...presents.keys()].sort((a, b) => presents.get(b)! - presents.get(a)! || a - b);
  const voix: InfoVoix[] = instruments.map((inst, numero) => ({
    numero, nom: nommer(inst), ...(inst === BATTERIE ? { batterie: true } : { programme: inst }),
  }));
  const notes = p.barres.flatMap((barre, m) => barre.map((n) => {
    const debut = Math.max(0, m * pas + n.pos + (n.jeu?.retard ?? 0));
    return {
      note: n.inst === BATTERIE ? n.hauteur : borner(n.hauteur + decalage, 0, 127),
      velocite: n.jeu?.force ?? Math.round((n.nuance + 0.5) * (128 / NUANCES)),
      debut: debut * secondes,
      fin: (debut + n.dur) * secondes,
      voix: instruments.indexOf(n.inst),
      ...(n.inst === BATTERIE ? { canal: CANAL_PERCUSSION } : {}),
    };
  }));
  return { notes, tempo: p.tempo, voix, ...(titre ? { titre } : {}), duree: p.barres.length * pas * secondes };
}
