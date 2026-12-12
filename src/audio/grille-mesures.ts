// audio/grille-mesures.ts — Les mesures et les temps d'un fichier MIDI, en secondes, et l'aimant.
//
// POURQUOI CE MODULE EXISTE. Le « Sélecteur multi-zones MIDI » trace des zones sur le rouleau d'un
// fichier, et une zone utile tombe sur une barre de mesure ou sur un temps, rarement entre deux. Le
// fichier dit où elles sont, en ticks : ses signatures et ses tempos. Ce module les traduit en
// secondes, l'unité des zones (D2 de l'étude du 2026-12-12), et ramène un instant au plus proche.
// Il est pur : ni React, ni i18n, ni contexte de nœud. La vue est `vues-domaine/SelecteurZonesMidi.tsx`.
//
// LES SECONDES SONT CELLES DU RENDU. Les ticks passent en secondes par `carteDesTempos`, celle que
// l'extracteur emploie pour revenir des secondes aux ticks : une zone aimantée à une barre retombe
// donc sur cette barre au tick près, et l'extraction coupe là où la vue montrait le trait.
//
// UN TEMPS EST L'UNITÉ DU DÉNOMINATEUR. À 4/4 c'est la noire, à 6/8 la croche, à 2/2 la blanche :
// c'est ce que le fichier écrit, et la seule lecture qui ne suppose rien du style. Une signature
// posée au milieu d'une mesure en ouvre une neuve à son tick, comme le font les séquenceurs.

import type { parseMidi } from "midi-file";
import { analyserMidi } from "./midi";
import type { EvenementTick } from "./midi-recouvrement";
import type { Sequence } from "./sequence";
import { carteDesTempos } from "./zones-midi";

type MidiLu = ReturnType<typeof parseMidi>;

export interface GrilleMesures {
  /** Le début de chaque mesure, en secondes, dans l'ordre. */
  mesures: number[];
  /** Chaque temps, en secondes, dans l'ordre, ceux qui ouvrent une mesure compris. */
  temps: number[];
  /** La fin du fichier en secondes : la plus tardive des fins de piste. */
  duree: number;
}

/** Où l'aimant ramène un instant : à la barre la plus proche, au temps le plus proche, ou nulle part. */
export type Aimant = "mesure" | "temps" | "libre";
export const AIMANTS: readonly Aimant[] = ["mesure", "temps", "libre"];

/**
 * Au-delà de ce nombre de temps, la grille s'arrête. Une heure à la croche et à 240 en compte 28 800 :
 * la borne tient tout fichier de musique, et garde un fichier aberrant (une division de 1, des
 * signatures à 1/64) d'emplir la mémoire de traits que personne ne verrait.
 */
export const TEMPS_MAX = 20000;

/** Les mesures et les temps d'un fichier lu, en secondes. Une signature illisible vaut 4/4. */
export function grilleDesMesures(midi: MidiLu): GrilleMesures {
  const tpm = midi.header.ticksPerBeat ?? 480;
  const tempos: EvenementTick[][] = [];
  const signatures = [{ tick: 0, num: 4, den: 4 }];
  let fin = 0;
  for (const piste of midi.tracks) {
    let tick = 0;
    const evts: EvenementTick[] = [];
    for (const e of piste) {
      tick += e.deltaTime;
      if (e.type === "setTempo") evts.push({ tick, type: "setTempo", microsecondsPerBeat: e.microsecondsPerBeat });
      if (e.type === "timeSignature") signatures.push({ tick, num: e.numerator, den: e.denominator });
    }
    tempos.push(evts);
    fin = Math.max(fin, tick);
  }
  // LE TRI EST STABLE, et la dernière signature posée à un tick l'emporte : celle par défaut cède à
  // celle du fichier, comme le tempo par défaut cède dans `carteDesTempos`.
  signatures.sort((a, b) => a.tick - b.tick);
  const tenues = signatures.filter((s, i) => i + 1 >= signatures.length || signatures[i + 1].tick !== s.tick);

  const carte = carteDesTempos(tempos, tpm);
  const mesures: number[] = [];
  const temps: number[] = [];
  for (const [i, s] of tenues.entries()) {
    const jusqua = i + 1 < tenues.length ? tenues[i + 1].tick : fin;
    const num = Number.isInteger(s.num) && s.num > 0 ? s.num : 4;
    const pas = (tpm * 4) / (Number.isFinite(s.den) && s.den > 0 ? s.den : 4);
    for (let k = 0; s.tick + k * pas < jusqua && temps.length < TEMPS_MAX; k++) {
      const sec = carte.versSec(s.tick + k * pas);
      temps.push(sec);
      if (k % num === 0) mesures.push(sec);
    }
  }
  // UN FICHIER SANS DURÉE A QUAND MÊME UNE PREMIÈRE BARRE, celle d'où l'on compte.
  if (mesures.length === 0) { mesures.push(0); temps.push(0); }
  return { mesures, temps, duree: carte.versSec(fin) };
}

/** L'indice du premier point au-delà de `t`, ou la longueur : une recherche par moitiés. */
function premierApres(points: readonly number[], t: number): number {
  let bas = 0;
  let haut = points.length;
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if (points[m] <= t) bas = m + 1;
    else haut = m;
  }
  return bas;
}

/**
 * L'instant que l'aimant retient pour `t`, ramené dans le fichier. La fin du fichier est toujours un
 * point d'aimant : une zone doit pouvoir finir où finit la pièce, qui ne tombe pas forcément sur une
 * barre.
 */
export function aimanter(t: number, g: GrilleMesures, aimant: Aimant): number {
  const borne = Math.max(0, Math.min(g.duree, Number.isFinite(t) ? t : 0));
  if (aimant === "libre") return borne;
  const points = aimant === "mesure" ? g.mesures : g.temps;
  const i = premierApres(points, borne);
  let meilleur = g.duree;
  for (const p of [points[i - 1], points[i]]) {
    if (p !== undefined && Math.abs(p - borne) < Math.abs(meilleur - borne)) meilleur = p;
  }
  return meilleur;
}

/**
 * La mesure et le temps où tombe un instant, comptés à partir de un, comme on les dit : « 3.2 » est
 * le deuxième temps de la troisième mesure. Un instant entre deux temps prend le temps commencé.
 */
export function positionMusicale(t: number, g: GrilleMesures): { mesure: number; temps: number } {
  const eps = 1e-6;
  const m = Math.max(1, premierApres(g.mesures, t + eps));
  const debut = g.mesures[m - 1];
  const temps = premierApres(g.temps, t + eps) - premierApres(g.temps, debut - eps);
  return { mesure: m, temps: Math.max(1, temps) };
}

/**
 * Ce que l'exécuteur désigne à la vue : les notes du fichier en secondes, une voix par canal pour
 * les couleurs, et sa grille. La durée de la séquence est celle du fichier, fin de piste comprise :
 * une zone peut couvrir le silence qui suit la dernière note.
 */
export function rouleauDuMidi(midi: MidiLu): { sequence: Sequence; grille: GrilleMesures } {
  const grille = grilleDesMesures(midi);
  const notes = analyserMidi(midi).notes.map((n) => ({ ...n, voix: n.canal }));
  const finNotes = notes.reduce((f, n) => Math.max(f, n.fin), 0);
  return { sequence: { notes, duree: Math.max(grille.duree, finNotes) }, grille: { ...grille, duree: Math.max(grille.duree, finNotes) } };
}
