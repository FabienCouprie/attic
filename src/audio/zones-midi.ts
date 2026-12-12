// audio/zones-midi.ts — Extraire d'un fichier MIDI les passages que désignent des zones en secondes.
//
// POURQUOI CE MODULE EXISTE. Aucun nœud ne coupait une plage de temps dans un MIDI : on savait le
// filtrer par canal, le boucler, le joindre, pas en garder un passage. « Extraire zones MIDI
// (sélecteur) » le fait sur les zones du sélecteur multi-zones, celles qu'on trace sur le rendu
// audio du même MIDI (étude et décisions D1 à D12 de Fabien, 2026-12-12). Le module est pur : ni
// React, ni i18n, ni contexte de nœud. La fiche est dans `plugins/zones-midi.ts`.
//
// LES ZONES SONT EN SECONDES, LE FICHIER EN TICKS (D2). On passe de l'un à l'autre par la carte des
// tempos du fichier reçu, lue comme `analyserMidi` la lit, c'est-à-dire comme l'application rend le
// MIDI : une zone tracée sur le rendu tombe ainsi sur les notes qu'on y entend.
//
// ON COUPE DANS LE TEMPS, ET DANS LE TEMPS SEULEMENT (D6) : toutes les pistes et tous les canaux
// sont gardés, le format, le nombre de pistes et la division aussi. Ce qui n'est pas une note et
// tombe dans une zone y reste à son instant ; ce qui précède la zone est rappelé à son début
// (`zones-midi-etat.ts`, D7) ; le reste est jeté. La pédale de maintien enfoncée à la fin d'une zone
// y est relâchée, sans quoi elle tiendrait les notes de la zone suivante.
//
// LES NOTES À CHEVAL SUR UN BORD SUIVENT UNE RÈGLE (D4) :
// - raccourcies : une note appartient à la zone de son attaque ; sa fin est coupée au bord ;
// - entières : même appartenance, longueur d'origine, quitte à déborder sur la suite ;
// - coupées aux bords : tout ce qui sonne dans la zone, une note commencée avant étant rattaquée à
//   son début ;
// - contenues : seulement les notes entièrement dans la zone.
//
// LE PLACEMENT (D5) : bout à bout, chaque zone repart où la précédente finit et l'extrait commence à
// zéro ; à leur place, chaque passage garde son instant, et le silence entre eux. À leur place, deux
// zones qui se recouvrent ne peuvent pas occuper deux fois le même instant : elles sont réunies.
// Bout à bout, elles sont prises dans l'ordre reçu et un recouvrement répète le passage (D8).

import { parseMidi, writeMidi } from "midi-file";
import { resoudreRecouvrements, type EvenementTick } from "./midi-recouvrement";
import { complementZones, fusionnerZones } from "./zones";
import type { Zone } from "./dosage";
import { appliquerEtat, canauxDe, etatVide, pedaleDe, rappelEtat, type EtatPiste } from "./zones-midi-etat";

export type NotesACheval = "raccourcies" | "entieres" | "coupees" | "contenues";
export type PlacementZones = "bout-a-bout" | "a-leur-place";

export interface OptionsZonesMidi {
  /** Les zones reçues, ou ce qui reste entre elles. */
  mode: "selected" | "unselected";
  notesACheval: NotesACheval;
  placement: PlacementZones;
  /** 0 : toutes les zones ; k : la k-ième seule, comptée à partir de un. */
  zone: number;
}

export type ExtraitMidi =
  | { ok: true; octets: Uint8Array; zones: Zone[]; duree: number; notes: number }
  | { ok: false; raison: "aucune-zone" } | { ok: false; raison: "zone-absente"; nombre: number };

/** Un changement de tempo, à son tick et à sa seconde. */
type Changement = { tick: number; us: number; sec: number };

/**
 * La carte des tempos de toutes les pistes, comme `analyserMidi` la lit : 120 à la noire au départ,
 * puis chaque `setTempo` de chaque piste, triés par tick, à `ticksPerBeat` ou 480 ticks la noire.
 */
export function carteDesTempos(pistes: readonly EvenementTick[][], tpm: number): { versSec: (t: number) => number; versTick: (s: number) => number } {
  const bruts = [{ tick: 0, us: 500000 }];
  for (const piste of pistes) for (const e of piste) if (e.type === "setTempo") bruts.push({ tick: e.tick, us: Number(e.microsecondsPerBeat) });
  bruts.sort((a, b) => a.tick - b.tick);
  const carte: Changement[] = [];
  let sec = 0;
  for (const [i, c] of bruts.entries()) {
    if (i > 0) sec += ((c.tick - bruts[i - 1].tick) / tpm) * (bruts[i - 1].us / 1e6);
    carte.push({ ...c, sec });
  }
  // LE DERNIER CHANGEMENT QUI PRÉCÈDE fait foi, et à égalité le dernier posé : deux tempos au même
  // tick, celui par défaut et celui du fichier, ne valent que le second.
  const avant = (cle: "tick" | "sec", v: number) => carte.reduce((p, c) => (c[cle] <= v ? c : p), carte[0]);
  return {
    versSec: (t) => { const c = avant("tick", t); return c.sec + ((t - c.tick) / tpm) * (c.us / 1e6); },
    versTick: (s) => { const c = avant("sec", s); return c.tick + ((s - c.sec) * 1e6 / c.us) * tpm; },
  };
}

/** Une note appariée dans une piste, en ticks : son attaque, sa fin, et les deux événements. */
type Appariee = { on: EvenementTick; off: EvenementTick; s: number; e: number };

const estOuverture = (e: EvenementTick) => e.type === "noteOn" && Number(e.velocity ?? 0) > 0;
const estFermeture = (e: EvenementTick) => e.type === "noteOff" || (e.type === "noteOn" && Number(e.velocity ?? 0) === 0);

/**
 * Les notes d'une piste, appariées premier entré premier sorti par canal et hauteur, comme
 * `resoudreRecouvrements` les apparie. Une note jamais refermée finit avec la piste.
 */
function apparier(piste: readonly EvenementTick[], finPiste: number): Appariee[] {
  const ouvertes = new Map<string, EvenementTick[]>();
  const notes: Appariee[] = [];
  for (const e of piste) {
    const cle = `${e.channel ?? 0}/${e.noteNumber}`;
    if (estOuverture(e)) ouvertes.set(cle, [...(ouvertes.get(cle) ?? []), e]);
    else if (estFermeture(e)) {
      const on = ouvertes.get(cle)?.shift();
      if (on) notes.push({ on, off: e, s: on.tick, e: e.tick });
    }
  }
  for (const reste of ouvertes.values()) {
    for (const on of reste) notes.push({ on, off: { type: "noteOff", tick: finPiste, channel: on.channel, noteNumber: on.noteNumber, velocity: 0 }, s: on.tick, e: finPiste });
  }
  return notes;
}

/** Les bornes que garde une note dans la zone `[a, b[`, ou `null` si elle n'y est pas. */
function bornesDansZone(n: Appariee, a: number, b: number, regle: NotesACheval): [number, number] | null {
  const attaqueDedans = n.s >= a && n.s < b;
  let bornes: [number, number] | null = null;
  if (regle === "raccourcies" && attaqueDedans) bornes = [n.s, Math.min(n.e, b)];
  else if (regle === "entieres" && attaqueDedans) bornes = [n.s, n.e];
  else if (regle === "contenues" && attaqueDedans && n.e <= b) bornes = [n.s, n.e];
  else if (regle === "coupees" && (attaqueDedans || (n.s < a && n.e > a))) bornes = [Math.max(n.s, a), Math.min(n.e, b)];
  // UNE NOTE DE DURÉE NULLE NE SE RÉÉCRIT PAS : son note-off se rangerait avant son note-on dans le
  // même tick, et l'ouverture ne se refermerait plus. Elle ne sonnait pas.
  return bornes && bornes[1] > bornes[0] ? bornes : null;
}

/** Une piste lue en ticks absolus, ses notes appariées et sa fin. */
type PisteLue = { evenements: EvenementTick[]; reglages: EvenementTick[]; notes: Appariee[]; fin: number };

function lirePiste(piste: readonly Record<string, unknown>[]): PisteLue {
  let tick = 0;
  const evenements: EvenementTick[] = [];
  for (const brut of piste) {
    const { deltaTime, ...reste } = brut as { deltaTime: number; type: string };
    tick += deltaTime;
    if (reste.type !== "endOfTrack") evenements.push({ ...reste, tick });
  }
  const reglages = evenements.filter((e) => !estOuverture(e) && !estFermeture(e));
  return { evenements, reglages, notes: apparier(evenements, tick), fin: tick };
}

/** Les métas qui font la carte des temps, gardées partout quand les passages restent à leur place. */
const METAS_DU_TEMPS = new Set(["setTempo", "timeSignature", "keySignature"]);

/**
 * Le passage `[a, b[` d'une piste, posé à partir de `ou` : le rappel de l'état, ce qui y tombe, les
 * notes selon la règle, et la pédale relâchée à la fin. `touches` reçoit ce que la zone a réglé.
 */
function passage(p: PisteLue, a: number, b: number, ou: number, regle: NotesACheval, touches: Set<string>): EvenementTick[] {
  const place = (t: number) => ou + (t - a);
  const etat: EtatPiste = etatVide();
  for (const e of p.reglages) if (e.tick < a) appliquerEtat(etat, e);
  const sortie: EvenementTick[] = rappelEtat(etat, touches).map((r) => ({ ...r, tick: ou }) as EvenementTick);
  for (const e of p.reglages) {
    if (e.tick < a || e.tick >= b) continue;
    appliquerEtat(etat, e);
    sortie.push({ ...e, tick: place(e.tick) });
  }
  for (const n of p.notes) {
    const bornes = bornesDansZone(n, a, b, regle);
    if (!bornes) continue;
    sortie.push({ ...n.on, tick: place(bornes[0]) }, { ...n.off, tick: place(bornes[1]) });
  }
  for (const canal of canauxDe(etat)) {
    if (pedaleDe(etat, canal) >= 64) sortie.push({ type: "controller", channel: canal, controllerType: 64, value: 0, tick: place(b) });
  }
  for (const cle of etat.keys()) touches.add(cle);
  return sortie;
}

/** Les zones en ticks, selon le mode, la zone choisie et le placement, ou la raison de n'en avoir aucune. */
function zonesEnTicks(zonesSec: readonly Zone[], fin: number, versTick: (s: number) => number, o: OptionsZonesMidi): Zone[] | ExtraitMidi {
  const borne = (s: number) => Math.min(fin, Math.max(0, Math.round(versTick(s))));
  const recues: Zone[] = [];
  for (const z of zonesSec) {
    const a = borne(z.debut), b = borne(z.debut + z.duree);
    if (b > a) recues.push({ debut: a, duree: b - a });
  }
  // DES COPIES À `fusionnerZones`, qui écrit dans la première zone de chaque groupe.
  let zones = o.mode === "unselected" ? complementZones(fusionnerZones(recues.map((z) => ({ ...z }))), fin) : recues;
  if (zones.length === 0) return { ok: false, raison: "aucune-zone" };
  if (o.zone > 0) {
    if (o.zone > zones.length) return { ok: false, raison: "zone-absente", nombre: zones.length };
    zones = [zones[o.zone - 1]];
  }
  return o.placement === "a-leur-place" ? fusionnerZones(zones.map((z) => ({ ...z }))) : zones;
}

/** Remet une piste en temps relatifs, avec sa fin de piste. */
function enDeltas(evenements: readonly EvenementTick[], fin: number): Record<string, unknown>[] {
  let avant = 0;
  const piste: Record<string, unknown>[] = evenements.map(({ tick, ...reste }) => { const e = { ...reste, deltaTime: tick - avant }; avant = tick; return e; });
  piste.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, fin - avant) });
  return piste;
}

/**
 * Extrait d'un fichier MIDI les passages de `zonesSec`.
 *
 * Un extrait dont les zones ne prennent aucune note reste un fichier valide, avec ses réglages : ce
 * n'est pas un échec. Les zones rendues sont celles des passages dans le fichier rendu, en secondes.
 */
export function extraireZonesMidi(octets: Uint8Array, zonesSec: readonly Zone[], o: OptionsZonesMidi): ExtraitMidi {
  const midi = parseMidi(octets);
  const tpm = midi.header.ticksPerBeat ?? 480;
  const pistes = midi.tracks.map((t) => lirePiste(t as unknown as Record<string, unknown>[]));
  const carte = carteDesTempos(pistes.map((p) => p.evenements), tpm);
  const fin = Math.max(0, ...pistes.map((p) => p.fin));
  const zones = zonesEnTicks(zonesSec, fin, carte.versTick, o);
  if (!Array.isArray(zones)) return zones;

  // BOUT À BOUT, chaque zone part où la précédente finit ; À LEUR PLACE, à son propre instant.
  const departs: number[] = [];
  let cumul = 0;
  for (const z of zones) { departs.push(o.placement === "a-leur-place" ? z.debut : cumul); cumul += z.duree; }
  const finRendue = o.placement === "a-leur-place" ? zones[zones.length - 1].debut + zones[zones.length - 1].duree : cumul;

  const rendues = pistes.map((p) => {
    const touches = new Set<string>();
    // L'ORDRE D'INSERTION COMPTE : le tri est stable, et à un même tick la pédale relâchée à la fin
    // d'une zone doit passer avant le rappel de la suivante, qui l'enfonce peut-être à nouveau.
    const evenements = zones.flatMap((z, k) => passage(p, z.debut, z.debut + z.duree, departs[k], o.notesACheval, touches));
    if (o.placement === "a-leur-place") {
      // LA CARTE DES TEMPS RESTE ENTIÈRE, pour que chaque passage garde sa seconde et sa mesure.
      for (const e of p.reglages) if (METAS_DU_TEMPS.has(e.type) && !zones.some((z) => e.tick >= z.debut && e.tick < z.debut + z.duree)) evenements.push({ ...e });
    }
    return resoudreRecouvrements(evenements);
  });

  const tracks = rendues.map((evts) => enDeltas(evts, Math.max(finRendue, evts.length ? evts[evts.length - 1].tick : 0)));
  const sortie = new Uint8Array(writeMidi({ header: { ...midi.header, numTracks: tracks.length }, tracks } as never));
  const carteRendue = carteDesTempos(rendues, tpm);
  const zonesRendues = zones.map((z, k) => {
    const debut = carteRendue.versSec(departs[k]);
    return { debut, duree: carteRendue.versSec(departs[k] + z.duree) - debut };
  });
  const notes = rendues.reduce((n, evts) => n + evts.filter(estOuverture).length, 0);
  return { ok: true, octets: sortie, zones: zonesRendues, duree: carteRendue.versSec(finRendue), notes };
}
