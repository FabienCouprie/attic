// audio/zones-passages.ts — Des zones reçues aux passages qu'on garde : la règle commune au MIDI et à la séquence.
//
// POURQUOI CE MODULE EXISTE. « Extraire zones MIDI (sélecteur) » coupait un fichier MIDI ; il coupe
// aussi une séquence depuis le lot 4 (D10 de l'étude, Fabien, 2026-12-12). Les deux flux n'ont ni la
// même unité ni les mêmes événements, ticks et contrôleurs d'un côté, secondes et notes nues de
// l'autre ; mais le choix des passages et le sort d'une note qui franchit un bord sont une seule et
// même règle, écrite ici une fois sur des nombres nus. Les deux extracteurs la lisent sans la
// recopier : `zones-midi.ts` en ticks, `zones-sequence.ts` en secondes.
//
// UNE ZONE PEUT BORNER LES HAUTEURS (D6 C, lot 4). Elle porte alors `basse` et `haute`, en numéros
// de note, bornes comprises : c'est la forme choisie par Fabien le 2026-12-12, dans la zone même, et
// non un sous-type à part. Ce qui n'est pas une note, contrôleur ou tempo, suit le temps du passage
// sans regarder la plage. Une zone sans plage prend toutes les hauteurs, comme avant.
// - Zones gardées : une zone bornée ne prend que les notes de sa plage. Deux zones qui se recouvrent
//   à leur place forment un passage, où chacune prend ce qui lui revient.
// - Mode inverse : le temps d'une zone bornée n'est pas retiré, seulement ses notes, celles de sa
//   plage dont l'attaque tombe dans sa durée. Le reste de ce temps sonne.
//
// RIEN ICI NE SUPPOSE UNE UNITÉ. Les zones arrivent déjà dans celle de l'appelant, ramenées au
// fichier ou à la séquence, et les passages en repartent dans la même.

import type { Zone } from "./dosage";
import { complementZones, fusionnerZones } from "./zones";

export type NotesACheval = "raccourcies" | "entieres" | "coupees" | "contenues";
export type PlacementZones = "bout-a-bout" | "a-leur-place";

export interface OptionsZones {
  /** Les zones reçues, ou ce qui reste entre elles. */
  mode: "selected" | "unselected";
  notesACheval: NotesACheval;
  placement: PlacementZones;
  /** 0 : toutes les zones ; k : la k-ième seule, comptée à partir de un. */
  zone: number;
}

export type EchecZones = { ok: false; raison: "aucune-zone" } | { ok: false; raison: "zone-absente"; nombre: number };

/** Une zone, et peut-être une plage de hauteurs, en numéros de note, bornes comprises. */
export interface ZoneHauteurs extends Zone {
  basse?: number;
  haute?: number;
}

/**
 * La plage d'une zone, ou `null` si elle n'en porte pas une valable : elle prend alors toutes les hauteurs.
 * La zone est un objet quelconque, puisqu'elle arrive d'un câble et que la plage y est facultative.
 */
export function plageDe(z: object): { basse: number; haute: number } | null {
  const { basse, haute } = z as { basse?: unknown; haute?: unknown };
  if (typeof basse !== "number" || typeof haute !== "number" || !Number.isFinite(basse) || !Number.isFinite(haute)) return null;
  return { basse: Math.min(basse, haute), haute: Math.max(basse, haute) };
}

/** La zone posée à `debut` pour `duree`, avec la plage de `z` si elle en a une. */
export function avecPlage(z: object, debut: number, duree: number): ZoneHauteurs {
  const p = plageDe(z);
  return p ? { debut, duree, ...p } : { debut, duree };
}

/** Un passage gardé : sa place dans la source, l'instant où il commence dans l'extrait, et ce qu'il prend. */
export interface Passage extends Zone {
  depart: number;
  /** Ce que le passage prend, chacun sur ses propres bords : sans plage, tout ce qui y sonne. */
  membres: ZoneHauteurs[];
  /** Ce qu'il écarte, en mode inverse : les notes de la plage attaquées dans la durée. */
  exclusions: ZoneHauteurs[];
}

/** Les passages, dans l'ordre où ils s'écrivent, et la fin de l'extrait. */
export interface PlanDesPassages {
  passages: Passage[];
  fin: number;
}

const copies = (zones: readonly Zone[]) => zones.map((z) => ({ debut: z.debut, duree: z.duree }));
const dedans = (z: Zone, g: Zone) => z.debut >= g.debut && z.debut + z.duree <= g.debut + g.duree;

/**
 * Les passages que gardent des zones déjà ramenées dans `[0, fin]`, selon le mode, la zone choisie et
 * le placement, ou la raison de n'en avoir aucun.
 *
 * BOUT À BOUT, les zones sont prises dans l'ordre reçu, et un recouvrement répète le passage (D8) ;
 * chacune part où la précédente finit. À LEUR PLACE, deux zones qui se recouvrent ne peuvent pas
 * occuper deux fois le même instant : elles forment un seul passage, qui part de son propre instant.
 */
export function planDesPassages(recues: readonly ZoneHauteurs[], fin: number, o: OptionsZones): PlanDesPassages | EchecZones {
  const pleines = recues.filter((z) => !plageDe(z));
  const bornees = recues.filter((z) => plageDe(z));
  // DES COPIES À `fusionnerZones`, qui écrit dans la première zone de chaque groupe.
  let zones: ZoneHauteurs[] = o.mode === "unselected" ? complementZones(fusionnerZones(copies(pleines)), fin) : [...recues];
  if (zones.length === 0) return { ok: false, raison: "aucune-zone" };
  if (o.zone > 0) {
    if (o.zone > zones.length) return { ok: false, raison: "zone-absente", nombre: zones.length };
    zones = [zones[o.zone - 1]];
  }
  const exclusions = (g: Zone) => (o.mode === "unselected" ? bornees.filter((b) => b.debut < g.debut + g.duree && b.debut + b.duree > g.debut) : []);

  if (o.placement === "a-leur-place") {
    const groupes = fusionnerZones(copies(zones));
    const passages = groupes.map((g): Passage => {
      const membres = zones.filter((z) => dedans(z, g));
      // LES ZONES PLEINES D'UN GROUPE SONT RÉUNIES ENTRE ELLES, et elles seules : une zone bornée qui
      // les prolonge n'étend pas aux autres hauteurs le temps qu'elle couvre.
      const pleinesDuGroupe = fusionnerZones(copies(membres.filter((z) => !plageDe(z))));
      return { ...g, depart: g.debut, membres: [...pleinesDuGroupe, ...membres.filter((z) => plageDe(z))], exclusions: exclusions(g) };
    });
    const derniere = groupes[groupes.length - 1];
    return { passages, fin: derniere.debut + derniere.duree };
  }
  let cumul = 0;
  const passages = zones.map((z): Passage => {
    const p = { debut: z.debut, duree: z.duree, depart: cumul, membres: [z], exclusions: exclusions(z) };
    cumul += z.duree;
    return p;
  });
  return { passages, fin: cumul };
}

/**
 * Les bornes que garde une note `[s, e[` dans la zone `[a, b[`, ou `null` si elle n'y est pas (D4) :
 * - raccourcies : une note appartient à la zone de son attaque ; sa fin est coupée au bord ;
 * - entières : même appartenance, longueur d'origine, quitte à déborder sur la suite ;
 * - coupées aux bords : tout ce qui sonne dans la zone, une note commencée avant étant rattaquée à
 *   son début ;
 * - contenues : seulement les notes entièrement dans la zone.
 *
 * `tolerance` ramène sur un bord un instant qui en est plus près qu'elle : des secondes calculées ne
 * tombent pas juste, des ticks si.
 */
export function bornesDansZone(s0: number, e0: number, a: number, b: number, regle: NotesACheval, tolerance = 0): [number, number] | null {
  const coller = (x: number) => (Math.abs(x - a) < tolerance ? a : Math.abs(x - b) < tolerance ? b : x);
  const s = coller(s0), e = coller(e0);
  const attaqueDedans = s >= a && s < b;
  let bornes: [number, number] | null = null;
  if (regle === "raccourcies" && attaqueDedans) bornes = [s, Math.min(e, b)];
  else if (regle === "entieres" && attaqueDedans) bornes = [s, e];
  else if (regle === "contenues" && attaqueDedans && e <= b) bornes = [s, e];
  else if (regle === "coupees" && (attaqueDedans || (s < a && e > a))) bornes = [Math.max(s, a), Math.min(e, b)];
  // UNE NOTE DE DURÉE NULLE NE SE RÉÉCRIT PAS : dans un fichier, son note-off se rangerait avant son
  // note-on dans le même tick, et l'ouverture ne se refermerait plus. Elle ne sonnait pas.
  return bornes && bornes[1] > bornes[0] ? bornes : null;
}

/**
 * Les bornes que garde dans un passage une note `[s, e[` de hauteur `h`, ou `null`.
 *
 * Chaque membre la juge sur ses propres bords, et sur sa plage s'il en a une ; deux membres qui la
 * prennent tous deux lui donnent l'union de leurs bornes. Une exclusion l'écarte si `h` est dans sa
 * plage et que l'attaque tombe dans sa durée.
 */
export function bornesDansPassage(s: number, e: number, h: number, p: Passage, regle: NotesACheval, tolerance = 0): [number, number] | null {
  for (const x of p.exclusions) {
    const pl = plageDe(x)!;
    if (h >= pl.basse && h <= pl.haute && s >= x.debut - tolerance && s < x.debut + x.duree - tolerance) return null;
  }
  let res: [number, number] | null = null;
  for (const m of p.membres) {
    const pl = plageDe(m);
    if (pl && (h < pl.basse || h > pl.haute)) continue;
    const b = bornesDansZone(s, e, m.debut, m.debut + m.duree, regle, tolerance);
    if (b) res = res ? [Math.min(res[0], b[0]), Math.max(res[1], b[1])] : b;
  }
  return res;
}
