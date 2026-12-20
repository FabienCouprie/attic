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
// ON COUPE DANS LE TEMPS (D6 A), ET DANS LES HAUTEURS QUAND UNE ZONE LES BORNE (D6 C, lot 4) : toutes
// les pistes et tous les canaux sont gardés, le format, le nombre de pistes et la division aussi.
// Une plage ne trie que les notes, par leur numéro de note. Ce qui n'est pas une note et
// tombe dans une zone y reste à son instant ; ce qui précède la zone est rappelé à son début
// (`zones-midi-etat.ts`, D7) ; le reste est jeté. La pédale de maintien enfoncée à la fin d'une zone
// y est relâchée, sans quoi elle tiendrait les notes de la zone suivante.
//
// LES NOTES À CHEVAL SUR UN BORD (D4), LE PLACEMENT (D5) ET LE CHOIX DES PASSAGES (D8) sont la règle
// commune au MIDI et à la séquence, écrite dans `zones-passages.ts` ; ce module la lit en ticks.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { resoudreRecouvrements, type EvenementTick } from "./midi-recouvrement";
import type { Zone } from "./dosage";
import { appliquerEtat, canauxDe, etatVide, pedaleDe, rappelEtat, type EtatPiste } from "./zones-midi-etat";
import {
  avecPlage, bornesDansPassage, planDesPassages, type EchecZones, type NotesACheval, type OptionsZones, type Passage, type ZoneHauteurs,
} from "./zones-passages";

export type { NotesACheval, PlacementZones } from "./zones-passages";
export type OptionsZonesMidi = OptionsZones;

export type ExtraitMidi = { ok: true; octets: Uint8Array; zones: Zone[]; duree: number; notes: number } | EchecZones;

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
export function apparier(piste: readonly EvenementTick[], finPiste: number): Appariee[] {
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
function passage(p: PisteLue, z: Passage, regle: NotesACheval, touches: Set<string>): EvenementTick[] {
  const a = z.debut, b = z.debut + z.duree, ou = z.depart;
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
    const bornes = bornesDansPassage(n.s, n.e, Number(n.on.noteNumber), z, regle);
    if (!bornes) continue;
    sortie.push({ ...n.on, tick: place(bornes[0]) }, { ...n.off, tick: place(bornes[1]) });
  }
  for (const canal of canauxDe(etat)) {
    if (pedaleDe(etat, canal) >= 64) sortie.push({ type: "controller", channel: canal, controllerType: 64, value: 0, tick: place(b) });
  }
  for (const cle of etat.keys()) touches.add(cle);
  return sortie;
}

/**
 * Les zones reçues en secondes, ramenées en ticks entiers dans `[0, fin]`, leur plage de hauteurs
 * gardée ; celles qui y sont vides tombent.
 */
function zonesEnTicks(zonesSec: readonly ZoneHauteurs[], fin: number, versTick: (s: number) => number): ZoneHauteurs[] {
  const borne = (s: number) => Math.min(fin, Math.max(0, Math.round(versTick(s))));
  const recues: ZoneHauteurs[] = [];
  for (const z of zonesSec) {
    const a = borne(z.debut), b = borne(z.debut + z.duree);
    if (b > a) recues.push(avecPlage(z, a, b - a));
  }
  return recues;
}

/** Remet une piste en temps relatifs, avec sa fin de piste. */
export function enDeltas(evenements: readonly EvenementTick[], fin: number): Record<string, unknown>[] {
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
export function extraireZonesMidi(octets: Uint8Array, zonesSec: readonly ZoneHauteurs[], o: OptionsZonesMidi): ExtraitMidi {
  const midi = parseMidi(octets);
  const tpm = midi.header.ticksPerBeat ?? 480;
  const pistes = midi.tracks.map((t) => lirePiste(t as unknown as Record<string, unknown>[]));
  const carte = carteDesTempos(pistes.map((p) => p.evenements), tpm);
  const fin = Math.max(0, ...pistes.map((p) => p.fin));
  const plan = planDesPassages(zonesEnTicks(zonesSec, fin, carte.versTick), fin, o);
  if (!("passages" in plan)) return plan;
  const { passages, fin: finRendue } = plan;

  const rendues = pistes.map((p) => {
    const touches = new Set<string>();
    // L'ORDRE D'INSERTION COMPTE : le tri est stable, et à un même tick la pédale relâchée à la fin
    // d'une zone doit passer avant le rappel de la suivante, qui l'enfonce peut-être à nouveau.
    const evenements = passages.flatMap((z) => passage(p, z, o.notesACheval, touches));
    if (o.placement === "a-leur-place") {
      // LA CARTE DES TEMPS RESTE ENTIÈRE, pour que chaque passage garde sa seconde et sa mesure.
      for (const e of p.reglages) if (METAS_DU_TEMPS.has(e.type) && !passages.some((z) => e.tick >= z.debut && e.tick < z.debut + z.duree)) evenements.push({ ...e });
    }
    return resoudreRecouvrements(evenements);
  });

  const tracks = rendues.map((evts) => enDeltas(evts, Math.max(finRendue, evts.length ? evts[evts.length - 1].tick : 0)));
  const sortie = new Uint8Array(writeMidi({ header: { ...midi.header, numTracks: tracks.length }, tracks } as never));
  const carteRendue = carteDesTempos(rendues, tpm);
  const zonesRendues = passages.map((z) => {
    const debut = carteRendue.versSec(z.depart);
    return { debut, duree: carteRendue.versSec(z.depart + z.duree) - debut };
  });
  const notes = rendues.reduce((n, evts) => n + evts.filter(estOuverture).length, 0);
  return { ok: true, octets: sortie, zones: zonesRendues, duree: carteRendue.versSec(finRendue), notes };
}
