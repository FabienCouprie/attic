// audio/boucle-midi-assemblage.ts — Réunir les tours d'une boucle MIDI : bout à bout, ou empilés.
//
// POURQUOI CE MODULE EXISTE. Les fins de boucle ne savaient réunir que du son. Lot 1 du plan « Les
// mêmes boucles pour l'audio, la séquence et le MIDI », validé par Fabien le 2026-12-19. Le module est
// pur : ni React, ni i18n, ni contexte de nœud. Les fiches sont dans `plugins/boucle-graphe-midi.ts`.
//
// BOUT À BOUT, CHAQUE TOUR GARDE SES TICKS ET SES TEMPOS. Un fichier MIDI compte en ticks, et ce que
// vaut un tick vient du tempo : recopier les deux ensemble rend à chaque tour ses secondes exactes, sans
// aucune conversion. Des résolutions différentes se ramènent à leur plus petit multiple commun, ce qui
// n'arrondit rien non plus.
//
// CE QU'UN TOUR RÈGLE NE DÉTEINT PAS SUR LE SUIVANT. Deux fichiers joués l'un après l'autre partent
// chacun d'un synthétiseur neuf ; mis bout à bout, le second hérite du programme, du volume, de la
// molette et du tempo que le premier a laissés. Au départ de chaque tour, ce que les précédents ont
// touché et que ce tour ne règle pas lui-même revient donc à sa valeur de départ, par la table d'état
// des zones MIDI (`zones-midi-etat.ts`). La pédale tenue à la fin d'un tour y est relâchée.
//
// EMPILER EST LE TRAVAIL DU MÉLANGEUR, et `melange-midi.ts` le fait : les instants en secondes vers le
// tempo du premier tour, une piste par tour. Ce module ne choisit que le canal de chacun.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { melangerMidis, type EntreeMelange } from "./melange-midi";
import { resoudreRecouvrements, type EvenementTick } from "./midi-recouvrement";
import { CANAL_BATTERIE } from "./repartition-midi";
import { carteDesTempos } from "./zones-midi";
import { appliquerEtat, canauxDe, etatVide, pedaleDe, rappelEtat } from "./zones-midi-etat";

/** Où un tour finit : à la fin de son fichier, ou à la fin de la mesure où il s'arrête. */
export type FinDeTour = "fichier" | "mesure";
/** Les canaux des tours empilés : un par tour quand c'est possible, ou ceux de chaque tour. */
export type CanauxDesTours = "automatique" | "gardes";

/** Ce qui empêche la réunion, et le tour en cause : la fiche le dit dans la langue de l'interface. */
export class RefusDeTour extends Error {
  readonly raison: "illisible" | "smpte";
  /** Le tour, à partir de 0. */
  readonly rang: number;
  constructor(raison: RefusDeTour["raison"], rang: number) {
    super(`tour MIDI refuse : ${raison} (tour ${rang + 1})`);
    this.raison = raison;
    this.rang = rang;
  }
}

/** Les canaux qu'un tour empilé peut recevoir : tous, sauf celui de la batterie. */
export const CANAUX_MELODIQUES: readonly number[] = Array.from({ length: 16 }, (_, c) => c).filter((c) => c !== CANAL_BATTERIE);
/** La plus grande résolution qu'un en-tête MIDI écrit. */
const RESOLUTION_MAX = 32767;

export const estOuverture = (e: EvenementTick) => e.type === "noteOn" && Number(e.velocity ?? 0) > 0;
const estFermeture = (e: EvenementTick) => e.type === "noteOff" || (e.type === "noteOn" && Number(e.velocity ?? 0) === 0);

/** Un fichier MIDI lu : ses pistes aux ticks absolus, notes toutes refermées, et la fin de la plus longue. */
export type Tour = { pistes: EvenementTick[][]; resolution: number; fin: number };

/** Lit un tour ; lève `RefusDeTour` quand il ne se lit pas ou compte son temps en images SMPTE. */
export function lireTour(octets: Uint8Array, rang: number): Tour {
  let midi: { header: { ticksPerBeat?: number }; tracks: ({ deltaTime: number; type: string } & Record<string, unknown>)[][] };
  try {
    midi = parseMidi(octets) as unknown as typeof midi;
  } catch {
    throw new RefusDeTour("illisible", rang);
  }
  const resolution = midi.header.ticksPerBeat;
  if (!resolution || resolution <= 0) throw new RefusDeTour("smpte", rang);
  let fin = 0;
  const pistes = midi.tracks.map((piste) => {
    let tick = 0;
    const lus: EvenementTick[] = [];
    for (const { deltaTime, ...evt } of piste) {
      tick += deltaTime;
      if (evt.type !== "endOfTrack") lus.push({ ...evt, tick });
    }
    fin = Math.max(fin, tick);
    return fermerLesNotes(lus, tick);
  });
  return { pistes, resolution, fin };
}

/** Une piste dont les notes jamais refermées finissent avec elle, comme l'application les lit. */
function fermerLesNotes(piste: EvenementTick[], fin: number): EvenementTick[] {
  const ouvertes = new Map<string, { channel?: number; noteNumber?: number; n: number }>();
  for (const e of piste) {
    const cle = `${e.channel ?? 0}/${e.noteNumber}`;
    const avant = ouvertes.get(cle)?.n ?? 0;
    if (estOuverture(e)) ouvertes.set(cle, { channel: e.channel, noteNumber: e.noteNumber, n: avant + 1 });
    else if (estFermeture(e) && avant > 0) ouvertes.set(cle, { channel: e.channel, noteNumber: e.noteNumber, n: avant - 1 });
  }
  const closes = [...ouvertes.values()].flatMap(({ n, ...note }) =>
    Array.from({ length: n }, (): EvenementTick => ({ type: "noteOff", ...note, velocity: 0, tick: fin })));
  return closes.length > 0 ? [...piste, ...closes] : piste;
}

const pgcd = (a: number, b: number): number => (b === 0 ? a : pgcd(b, a % b));

/** La résolution où tous les tours gardent leurs ticks entiers ; la plus fine si elle ne tient pas. */
export function resolutionCommune(resolutions: readonly number[]): number {
  const commune = resolutions.reduce((a, b) => (a / pgcd(a, b)) * b, resolutions[0]);
  return commune <= RESOLUTION_MAX ? commune : Math.max(...resolutions);
}

/**
 * La fin de la mesure où `fin` tombe, en ticks, par les signatures du tour ; 4/4 tant qu'aucune n'est lue.
 *
 * UN SEIZIÈME DE NOIRE DE TOLÉRANCE : une dernière note qui déborde la barre de quelques ticks, par un
 * arrondi ou par le jeu, n'ajoute pas une mesure vide.
 *
 * UNE SIGNATURE RÉPÉTÉE NE RECOMMENCE PAS LE COMPTE. Une boucle dans une autre en écrit une au départ de
 * chacun de ses tours, au milieu d'une mesure quand ils sont plus courts qu'elle. Relevé dans
 * l'application le 2026-12-19 : deux secondes de 4/4 à 120, une mesure juste, en rendaient trois.
 */
function finDeMesure(pistes: readonly EvenementTick[][], fin: number, resolution: number): number {
  let base = 0, mesure = 4 * resolution, enVigueur = "4/4";
  const signatures = pistes.flat().filter((e) => e.type === "timeSignature" && e.tick < fin).sort((a, b) => a.tick - b.tick);
  for (const s of signatures) {
    const longueur = (Number(s.numerator) * 4 * resolution) / Number(s.denominator);
    const nom = `${s.numerator}/${s.denominator}`;
    if (longueur > 0 && nom !== enVigueur) { base = s.tick; mesure = longueur; enVigueur = nom; }
  }
  const mesures = Math.ceil((fin - base - resolution / 16) / mesure);
  // UN FICHIER PLUS COURT QUE LA TOLÉRANCE occupe tout de même sa première mesure.
  return Math.round(base + Math.max(mesures, base === 0 && fin > 0 ? 1 : 0) * mesure);
}

export interface ToursBoutABout {
  octets: Uint8Array;
  notes: number;
  /** La durée du fichier rendu, silence de fin compris, en secondes. */
  duree: number;
  /** L'instant où chaque tour commence, en secondes. */
  departs: number[];
}

/** Met les tours bout à bout, chacun commençant à la fin du précédent. Il en faut un au moins. */
export function mettreToursBoutABout(
  fichiers: readonly Uint8Array[], o: { silence: number; finDeTour: FinDeTour },
): ToursBoutABout {
  const tours = fichiers.map(lireTour);
  const resolution = resolutionCommune(tours.map((t) => t.resolution));
  const rendues: EvenementTick[][] = Array.from({ length: Math.max(1, ...tours.map((t) => t.pistes.length)) }, () => []);
  /** Les réglages que les tours déjà posés ont touchés, par leur clé d'état. */
  const touches = new Set<string>();
  const departsEnTicks: number[] = [];
  let depart = 0;

  for (const [rang, tour] of tours.entries()) {
    const facteur = resolution / tour.resolution;
    const pistes = tour.pistes.map((p) => p.map((e) => ({ ...e, tick: Math.round(e.tick * facteur) })));
    const finLue = Math.round(tour.fin * facteur);
    const fin = o.finDeTour === "mesure" ? finDeMesure(pistes, finLue, resolution) : finLue;
    departsEnTicks.push(depart);
    poserUnTour(rendues, { pistes, depart, fin, dernier: rang === tours.length - 1 }, touches);

    depart += fin;
    if (o.silence > 0 && rang < tours.length - 1) {
      // LE SILENCE EST EN SECONDES : il s'écrit au tempo où le tour finit.
      const carte = carteDesTempos(pistes, resolution);
      depart += Math.round(carte.versTick(carte.versSec(fin) + o.silence)) - fin;
    }
  }

  const { versSec, ...ecrites } = ecrirePistes(rendues, depart, resolution);
  return { ...ecrites, departs: departsEnTicks.map(versSec) };
}

/** Un tour prêt à poser : ses pistes comptées depuis son départ, dans la résolution du fichier rendu. */
export interface TourAPoser {
  pistes: readonly EvenementTick[][];
  /** Son départ dans le fichier rendu, et sa durée, en ticks. */
  depart: number;
  fin: number;
  /** Vrai quand rien ne joue après lui : ce qu'il règle à sa fin ne gêne alors personne. */
  dernier: boolean;
}

/**
 * Pose un tour à son départ, en remettant d'abord ce que les tours déjà posés ont réglé, et le relâche à
 * sa fin. Sa piste `i` va dans la piste `base + i` du fichier rendu. `touches` retient les réglages que les
 * tours posés ont touchés, par leur clé d'état : il est lu, puis complété.
 */
export function poserUnTour(rendues: EvenementTick[][], { pistes, depart, fin, dernier }: TourAPoser, touches: Set<string>, base = 0): void {
  const enOrdre = pistes.flat().sort((a, b) => a.tick - b.tick);
  const auDepart = etatVide(), aLaFin = etatVide();
  for (const e of enOrdre) {
    if (e.tick === 0) appliquerEtat(auDepart, e);
    appliquerEtat(aLaFin, e);
  }
  // AVANT TOUT ÉVÉNEMENT DU TOUR : l'ordre d'insertion compte, les tris qui suivent sont stables.
  const aRemettre = new Set([...touches].filter((cle) => !auDepart.has(cle)));
  for (const r of rappelEtat(etatVide(), aRemettre)) rendues[base].push({ ...r, tick: depart } as EvenementTick);
  for (const [i, piste] of pistes.entries()) {
    // RIEN NE DÉBORDE SUR LE TOUR SUIVANT, une fin ramenée à la barre pouvant laisser quelques ticks.
    // Un réglage posé à la fin même d'un tour n'agit sur aucune de ses notes, et agirait sur le suivant.
    for (const e of piste) {
      if (e.tick >= fin && !estFermeture(e) && (!dernier || estOuverture(e))) continue;
      rendues[base + i].push({ ...e, tick: depart + Math.min(e.tick, fin) });
    }
  }
  for (const canal of canauxDe(aLaFin)) {
    if (pedaleDe(aLaFin, canal) >= 64) rendues[base].push({ type: "controller", channel: canal, controllerType: 64, value: 0, tick: depart + fin });
  }
  for (const cle of aLaFin.keys()) touches.add(cle);
}

export interface PistesEcrites {
  octets: Uint8Array;
  notes: number;
  /** La durée du fichier, silence de fin compris, en secondes. */
  duree: number;
  /** L'instant d'un tick du fichier, en secondes. */
  versSec: (tick: number) => number;
}

/** Écrit un fichier de format 1 dont toutes les pistes finissent à `fin`, les notes répétées sur elles-mêmes départagées. */
export function ecrirePistes(pistes: readonly EvenementTick[][], fin: number, resolution: number): PistesEcrites {
  const tries = pistes.map((piste) => resoudreRecouvrements(piste));
  const tracks = tries.map((piste) => {
    let avant = 0;
    const evts: Record<string, unknown>[] = piste.map(({ tick, ...evt }) => {
      const relatif = { ...evt, deltaTime: tick - avant };
      avant = tick;
      return relatif;
    });
    evts.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, fin - avant) });
    return evts;
  });
  const { versSec } = carteDesTempos(tries, resolution);
  return {
    octets: new Uint8Array(writeMidi({ header: { format: 1, numTracks: tracks.length, ticksPerBeat: resolution }, tracks } as never)),
    notes: tries.reduce((n, piste) => n + piste.filter(estOuverture).length, 0),
    duree: versSec(fin), versSec,
  };
}

export interface ToursEmpiles {
  octets: Uint8Array;
  notes: number;
  /** Vrai quand deux tours jouent sur un même canal, celui de la batterie mis à part. */
  partages: boolean;
}

/**
 * Empile les tours, tous à l'instant zéro, une piste chacun.
 *
 * EN « AUTOMATIQUE », LA RÈGLE DU MÉLANGEUR MIDI : un tour dont les notes tiennent sur un canal prend
 * celui de son rang, la batterie garde le dixième, et un tour qui en occupe plusieurs les garde. Les
 * canaux mélodiques sont quinze : passé ce nombre, ils resservent.
 */
export function empilerTours(fichiers: readonly Uint8Array[], canaux: CanauxDesTours): ToursEmpiles {
  let deplaces = 0, partages = false;
  const pris = new Set<number>();
  const entrees = fichiers.map((octets, rang): EntreeMelange => {
    const tour = lireTour(octets, rang);
    const siens = new Set(tour.pistes.flat().filter(estOuverture).map((e) => e.channel ?? 0));
    const deplace = canaux === "automatique" && siens.size === 1 && !siens.has(CANAL_BATTERIE);
    const canal = deplace ? CANAUX_MELODIQUES[deplaces++ % CANAUX_MELODIQUES.length] : "garder";
    for (const c of canal === "garder" ? siens : [canal]) {
      // LA BATTERIE SE PARTAGE SANS DOMMAGE : chaque note y est un son, et non une hauteur d'un instrument.
      if (c !== CANAL_BATTERIE && pris.has(c)) partages = true;
      pris.add(c);
    }
    return { rang, octets, velocite: 1, transposition: 0, canal };
  });
  const m = melangerMidis(entrees);
  return { octets: m.octets, notes: m.bilans.reduce((n, b) => n + b.notes, 0), partages };
}
