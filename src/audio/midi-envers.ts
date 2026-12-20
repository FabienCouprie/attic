// audio/midi-envers.ts — Un fichier MIDI entier, joué à l'envers.
//
// POURQUOI CE MODULE EXISTE. « Rétrograde et palindrome » retourne un motif : il relit les notes et les
// réécrit sur un seul canal. Un morceau à plusieurs instruments y perd ses programmes, ses pistes et ses
// tempos, et sa grosse caisse devient un do grave. Ici on retourne le FICHIER, en tics : ses pistes, ses
// canaux et ses noms restent, et la grille des mesures tombe juste. Demande de Fabien du 2026-12-19. Le
// module est pur : ni React, ni i18n, ni contexte de nœud. La fiche est dans `plugins/midi-envers.ts`.
//
// UNE NOTE SE RETOURNE, UN RÉGLAGE NON. Une note occupe [s, e[ ; à l'envers elle occupe [T − e, T − s[, où
// T est l'axe. Un tempo, un programme, un volume ou un pitch bend, lui, vaut à partir de son instant :
// retourner cet instant le ferait valoir sur le passage d'avant. C'est l'ÉTAT qui se retourne. Un
// réglage posé en t laisse donc en T − t la valeur qu'il avait remplacée, et le début du fichier reçoit
// la valeur de la fin. L'état se tient et se réémet par `zones-midi-etat.ts`, déjà écrit pour l'extraction.
//
// TROIS CHOSES SONT LUES À L'ATTAQUE, et se retournent autrement :
// - LE PROGRAMME ET SA BANQUE. Une note garde l'instrument de son attaque, même si le canal en change
//   pendant qu'elle sonne : 23 fichiers sur 791 relevés le 2026-12-19, neuf sur dix du Lakh MIDI Dataset.
//   Chaque note reçoit donc l'instrument que la lecture lui donne dans l'original (`instrumentsDuCanal`),
//   réémis devant elle quand il change : la banque, puis le programme, sans lequel elle n'agit pas.
// - UNE FRAPPE DU CANAL 10, dont la durée écrite n'est pas une durée entendue : 0,12 noire en médiane sur
//   837 356 frappes. Retournée par sa fin, elle tomberait hors de la grille d'autant, et 30 % des frappes
//   simultanées (66 732 sur 225 479) se sépareraient, n'ayant pas la même fin. Elle se retourne donc par
//   son attaque : une frappe en s tombe en T − s, et un temps fort reste un temps fort.
// - LES RÉGLAGES DE CE CANAL 10, pour la même raison : chaque frappe reçoit ceux de son attaque.
//
// L'AXE EST UNE BARRE DE MESURE, celle qui ferme la mesure où la musique finit, ou la dernière mesure pleine
// du fichier quand un silence suit. Les barres retombent ainsi sur des barres, et les silences se
// retournent avec le reste : celui de la fin vient en tête. C'est ce qui fait que retourner deux fois rend
// les instants de départ, silence de tête compris, que 328 des 791 fichiers ont d'une mesure ou plus.
// Une mesure incomplète, une levée suivie d'une signature, n'a pas de place en fin de fichier : elle est
// complétée, et le second retournement rend alors le morceau un peu plus tard (4 fichiers sur 790).
//
// LA PÉDALE DE MAINTIEN EST UN RÉGLAGE COMME UN AUTRE : elle est enfoncée sur les mêmes passages. La
// convertir en durées ferait partir ensemble toutes les notes d'un arpège tenu, puisqu'elles finissent ensemble.

import { writeMidi } from "midi-file";
import { parseMidi } from "./lire-midi";
import { CANAL_PERCUSSIONS } from "./midi-pitch-bend-ecriture";
import { comparerEvenementsMidi } from "./midi-ordre";
import { instrumentAuTick, instrumentsParCanal, type ReglageInstrument } from "./midi-programmes";
import type { EvenementTick } from "./midi-recouvrement";
import { appliquerEtat, etatVide, rappelEtat, type EtatPiste, type Reglage } from "./zones-midi-etat";

/** Un événement à son tick et dans sa piste. */
type Place = EvenementTick & { piste: number };

/** Une note lue : ses deux événements, et ce qu'elle occupe, en tics. */
interface Note { on: EvenementTick; off: EvenementTick; debut: number; fin: number; canal: number; piste: number }

export interface MidiEnvers {
  octets: Uint8Array;
  /** Les messages système exclusifs venus après la première note, retirés. */
  exclusifs: number;
}

/** Ce qui nomme ou prépare une piste, sans instant propre : gardé au début. */
const IDENTITE = new Set([
  "trackName", "instrumentName", "copyrightNotice", "sequenceNumber", "channelPrefix", "portPrefix",
  "smpteOffset", "sequencerSpecific", "unknownMeta",
]);
/** Les mots posés sur un instant : ils suivent la note qu'ils accompagnent. */
const MOTS = new Set(["lyrics", "text", "cuePoint"]);
const EXCLUSIFS = new Set(["sysEx", "endSysEx"]);

/** Les contrôleurs dont la valeur d'avant tout réglage est connue. Les autres n'en reçoivent pas d'inventée. */
const DEPART_CONNU = new Set([1, 5, 7, 8, 10, 11, 64, 65, 66, 67]);

const estFrappe = (n: Note): boolean => n.canal === CANAL_PERCUSSIONS;
/** Tout réglage sauf le programme et sa banque, que `reglerInstruments` écrit note par note. */
const horsInstrument = (cle: string): boolean => !/^(prog:\d+|cc:\d+:(0|32))$/.test(cle);
/** Les pédales qui tiennent des notes : jamais relâchée, une pédale les tiendrait jusqu'au bout. */
const estPedale = (cle: string): boolean => /^cc:\d+:(64|66)$/.test(cle);

/**
 * Les notes d'une piste et le reste, en tics absolus.
 *
 * L'APPARIEMENT EST CELUI D'`analyserMidi`, qui est aussi celui d'un synthétiseur : rejouer une hauteur
 * ouverte la referme, et le premier note-off éteint. Ce qu'on retourne est donc ce qu'on entendait.
 * Deux attaques d'une hauteur au même tic n'en font qu'une, la dernière. Une note sans durée en reçoit
 * une d'un tic : retournée telle quelle, elle se fermerait avant de s'ouvrir, et ne se fermerait plus.
 */
function lirePiste(brute: readonly Record<string, unknown>[], piste: number): { notes: Note[]; reste: Place[]; fin: number } {
  const lues: Note[] = [], reste: Place[] = [];
  const ouvertes = new Map<string, EvenementTick>();
  let tick = 0;
  const fermer = (cle: string, off?: EvenementTick): void => {
    const on = ouvertes.get(cle);
    if (!on) return;
    ouvertes.delete(cle);
    const { channel, noteNumber } = on;
    lues.push({ on, off: off ?? { type: "noteOff", tick, channel, noteNumber, velocity: 0 }, debut: on.tick, fin: tick, canal: Number(channel), piste });
  };
  for (const e of brute) {
    const { deltaTime, running: _, ...r } = e as { deltaTime: number; running?: boolean; type: string };
    tick += deltaTime;
    const evt: EvenementTick = { ...r, tick };
    const cle = `${evt.channel}/${evt.noteNumber}`;
    if (evt.type === "noteOn" && Number(evt.velocity) > 0) {
      fermer(cle);
      ouvertes.set(cle, evt);
    } else if (evt.type === "noteOff" || evt.type === "noteOn") {
      fermer(cle, evt);
    } else if (evt.type !== "endOfTrack") {
      reste.push({ ...evt, piste });
    }
  }
  for (const cle of [...ouvertes.keys()]) fermer(cle);
  // Une note sans durée reprise au même tic par la même hauteur est cette reprise : elle ne compte pas.
  const place = (n: Note): string => `${n.canal}/${n.on.noteNumber}/${n.debut}`;
  const derniere = new Map(lues.map((n) => [place(n), n]));
  const notes = lues.filter((n) => n.fin > n.debut || derniere.get(place(n)) === n);
  return { notes: notes.map((n) => ({ ...n, fin: Math.max(n.fin, n.debut + 1) })), reste, fin: tick };
}

/** L'axe du retournement, et le plus loin qu'une frappe peut durer dans le retourné, en tics : voir l'en-tête. */
function axeDuRetournement(notes: readonly Note[], globaux: readonly Place[], fin: number, tpm: number): { axe: number; borne: number } {
  const mesures = [{ tick: 0, pas: tpm * 4 }];
  for (const e of globaux) {
    const pas = (tpm * 4 * Number(e.numerator)) / Number(e.denominator);
    if (e.type !== "timeSignature" || !(pas > 0) || !Number.isFinite(pas)) continue;
    // UNE SIGNATURE ÉCRITE À QUELQUES TICS D'UNE BARRE EST SUR CETTE BARRE : des séquenceurs posent la
    // première au tic 3, et toute la grille suivrait ce décalage.
    const { tick: debut, pas: avant } = mesures[mesures.length - 1];
    const proche = debut + Math.round((e.tick - debut) / avant) * avant;
    mesures.push({ tick: Math.abs(e.tick - proche) <= tpm / 8 ? proche : e.tick, pas });
  }
  const barre = (tick: number, arrondi: (x: number) => number): number => {
    const i = mesures.findLastIndex((m) => m.tick <= tick);
    const { tick: debut, pas } = mesures[i];
    return Math.min(mesures[i + 1]?.tick ?? Infinity, debut + arrondi((tick - debut) / pas) * pas);
  };
  const musique = notes.reduce((m, n) => Math.max(m, estFrappe(n) ? n.debut : n.fin), 1);
  const axe = Math.round(Math.max(barre(musique, Math.ceil), barre(fin, Math.floor)));
  // LA QUEUE D'UNE FRAPPE PEUT PASSER L'AXE, mais pas d'une mesure : elle passerait pour un silence de fin,
  // et un second retournement décalerait tout le morceau.
  return { axe, borne: axe + Math.ceil(mesures.findLast((m) => m.tick === 0)!.pas) - 1 };
}

/** Fait passer un événement dans l'état : ce que `appliquerEtat` sait, les repères et la pression d'une touche. */
function appliquer(etat: EtatPiste, e: EvenementTick): void {
  const { tick: _, piste: __, ...r } = e;
  if (e.type === "marker") etat.set("repere", r as Reglage);
  else if (e.type === "noteAftertouch") etat.set(`touche:${e.channel}:${e.noteNumber}`, r as Reglage);
  else appliquerEtat(etat, e);
}

/** Les clés dont la valeur diffère de l'un à l'autre. Une sélection de paramètre ne règle rien seule. */
function differences(a: EtatPiste, b: EtatPiste): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((cle) =>
    !cle.startsWith("sel:") && a.get(cle) !== b.get(cle) && JSON.stringify(a.get(cle)) !== JSON.stringify(b.get(cle)));
}

/** Les événements qui mettent les clés `cles` à leur valeur dans `etat`, ou à leur valeur de départ connue. */
function mettre(etat: EtatPiste, cles: readonly string[]): Reglage[] {
  const voulues = cles.filter((cle) => etat.has(cle) || !cle.startsWith("cc:") || DEPART_CONNU.has(Number(cle.split(":")[2])));
  // Un paramètre RPN s'écrit en le sélectionnant : la sélection est refermée après lui.
  for (const cle of cles) if (cle.startsWith("par:")) voulues.push(`sel:${cle.split(":")[1]}`);
  const mis = rappelEtat(new Map([...etat].filter(([cle]) => voulues.includes(cle) && !cle.startsWith("sel:"))), new Set(voulues));
  // Une touche jamais pressée est une touche à zéro : `rappelEtat` n'en connaît pas le départ.
  for (const cle of cles) {
    const [genre, channel, noteNumber] = cle.split(":");
    if (genre === "touche" && !etat.has(cle)) mis.push({ type: "noteAftertouch", channel: Number(channel), noteNumber: Number(noteNumber), amount: 0 });
  }
  return mis;
}

type Poser = (piste: number, tick: number, r: Reglage) => void;

/**
 * Rejoue à l'envers l'état que tiennent des réglages rangés dans l'ordre du temps.
 *
 * SEUL CE QUI SONNE COMPTE, de `debut` à `fin`. Le début du fichier reçoit l'état de `fin` ; un réglage
 * posé à `debut` ou avant ne laisse rien derrière lui, parce que la valeur qu'il a remplacée n'a jamais
 * été entendue. Sans cette borne, un canal finirait sur les valeurs d'avant son premier réglage.
 */
function retournerEtat(reglages: readonly Place[], debut: number, fin: number, axe: number, poser: Poser, garder = (_cle: string) => true): void {
  const etat = etatVide();
  const pisteDe = new Map<string, number>();
  for (let i = 0; i < reglages.length && reglages[i].tick < fin;) {
    const { tick, piste } = reglages[i];
    const avant: EtatPiste = new Map(etat);
    for (; i < reglages.length && reglages[i].tick === tick; i++) appliquer(etat, reglages[i]);
    const cles = differences(avant, etat).filter(garder);
    for (const cle of cles) pisteDe.set(cle, piste);
    for (const r of mettre(avant, cles.filter((cle) => tick > debut || estPedale(cle)))) poser(piste, axe - tick, r);
  }
  for (const piste of new Set(pisteDe.values())) {
    const cles = [...pisteDe.keys()].filter((cle) => pisteDe.get(cle) === piste);
    for (const r of mettre(etat, cles)) poser(piste, 0, r);
  }
}

/** Un instrument tel que le fichier l'écrit. Un genre de réglage que le canal n'écrit jamais reste absent. */
type Instrument = { [genre in ReglageInstrument["genre"]]?: number };

/** Les événements d'un instrument, dans l'ordre où ils s'écrivent : la banque, puis le programme. */
const EN_EVENEMENT: readonly [ReglageInstrument["genre"], (channel: number, valeur: number) => Reglage][] = [
  ["msb", (channel, value) => ({ type: "controller", channel, controllerType: 0, value })],
  ["lsb", (channel, value) => ({ type: "controller", channel, controllerType: 32, value })],
  ["programme", (channel, programNumber) => ({ type: "programChange", channel, programNumber })],
];

/**
 * L'instrument que joue une note d'un canal, d'après le tic de son attaque.
 *
 * LA RÈGLE EST CELLE DE LA LECTURE (`midi-programmes.ts`), appelée et non redite : les notes d'avant le
 * premier programme jouent ce premier, une banque attend le programme qui la suit, et celle qui suit le
 * dernier programme s'applique à lui. Redite ici, elle avait manqué ces trois points, et 21 032 notes sur
 * 17,3 millions changeaient d'instrument en se retournant (119 des 4 428 fichiers lus du Lakh MIDI Dataset,
 * un sur quarante, le 2026-12-19).
 *
 * @param reglages ceux du canal, dans l'ordre du FICHIER : piste après piste, comme la lecture les prend.
 */
function instrumentsDuCanal(reglages: readonly EvenementTick[], canal: number): (tick: number) => Instrument {
  const lus: ReglageInstrument[] = [];
  for (const e of reglages) {
    if (e.type === "programChange") lus.push({ tick: e.tick, canal, genre: "programme", valeur: Number(e.programNumber) });
    else if (e.type === "controller" && e.controllerType === 0) lus.push({ tick: e.tick, canal, genre: "msb", valeur: Number(e.value) });
    else if (e.type === "controller" && e.controllerType === 32) lus.push({ tick: e.tick, canal, genre: "lsb", valeur: Number(e.value) });
  }
  const dernier = (genre: ReglageInstrument["genre"]) => lus.findLast((r) => r.genre === genre)?.valeur;
  const duCanal: Instrument = { msb: dernier("msb"), lsb: dernier("lsb"), programme: dernier("programme") };
  // Les deux octets de la banque tiennent dans un nombre, pour les retrouver tels que le fichier les écrit.
  const liste = instrumentsParCanal(lus, (msb, lsb) => msb * 256 + lsb).get(canal);
  if (!liste) return () => duCanal;
  return (tick) => {
    const { programme, banque } = instrumentAuTick(liste, tick);
    return { msb: duCanal.msb === undefined ? undefined : banque >> 8, lsb: duCanal.lsb === undefined ? undefined : banque & 255, programme };
  };
}

/**
 * Écrit devant les notes d'un canal l'instrument que chacune jouait.
 *
 * LE PROGRAMME SE RÉÉMET DÈS QUE LA BANQUE CHANGE, même quand il reste le même : une banque seule n'agit pas.
 * Le premier instrument s'écrit au début du fichier, pour qu'il soit prêt.
 *
 * UN SEUL INSTRUMENT PAR TIC, parce qu'un canal n'en joue qu'un à la fois, et sur la première piste qui y
 * joue : un lecteur qui prend les pistes l'une après l'autre l'a ainsi reçu avant la première note.
 *
 * CE QUI SE PERD ENCORE : des notes d'un même canal qui finissaient ensemble, avec deux instruments, partent
 * ensemble dans le retourné. Elles jouent alors toutes le plus demandé des deux : 217 notes, dans 23 des
 * 4 428 fichiers relevés.
 *
 * @param notes celles du canal, piste après piste.
 */
function reglerInstruments(canal: number, instrumentDe: (tick: number) => Instrument, notes: readonly Note[], depart: (n: Note) => number, poser: Poser): void {
  const departs = new Map<number, Note[]>();
  for (const n of notes) {
    const ensemble = departs.get(depart(n));
    if (ensemble) ensemble.push(n); else departs.set(depart(n), [n]);
  }
  let courant: Instrument | null = null;
  for (const [tick, ensemble] of [...departs].sort((a, b) => a[0] - b[0])) {
    const voulu = lePlusDemande(ensemble.map((n) => instrumentDe(n.debut))), avant = courant;
    const differe = ([genre]: (typeof EN_EVENEMENT)[number]): boolean => voulu[genre] !== avant?.[genre];
    if (!EN_EVENEMENT.some(differe)) continue;
    for (const reglage of EN_EVENEMENT) {
      const [genre, evenement] = reglage, valeur = voulu[genre];
      if (valeur !== undefined && (genre === "programme" || differe(reglage))) poser(ensemble[0].piste, avant ? tick : 0, evenement(canal, valeur));
    }
    courant = voulu;
  }
}

/** L'instrument que le plus de notes demandent ; le premier rencontré à égalité. */
function lePlusDemande(demandes: readonly Instrument[]): Instrument {
  const voix = new Map<string, { instrument: Instrument; nombre: number }>();
  for (const instrument of demandes) {
    const cle = `${instrument.msb}/${instrument.lsb}/${instrument.programme}`;
    const v = voix.get(cle);
    if (v) v.nombre++; else voix.set(cle, { instrument, nombre: 1 });
  }
  return [...voix.values()].reduce((a, b) => (b.nombre > a.nombre ? b : a)).instrument;
}

/**
 * Donne à chaque frappe, devant elle, les réglages en vigueur à son attaque d'origine, hors l'instrument.
 *
 * Rien n'est réémis tant que l'état demandé ne change pas. La première frappe reçoit les siens au début du
 * fichier. Deux frappes qui partent ensemble ont la même attaque, donc les mêmes réglages.
 */
function reglerAuxAttaques(reglages: readonly Place[], notes: readonly Note[], depart: (n: Note) => number, poser: Poser): void {
  const etats = new Map<number, EtatPiste>();
  const etat = etatVide();
  let vu: EtatPiste = new Map();
  let i = 0;
  for (const attaque of [...new Set(notes.map((n) => n.debut))].sort((a, b) => a - b)) {
    const avant = i;
    for (; i < reglages.length && reglages[i].tick <= attaque; i++) appliquer(etat, reglages[i]);
    if (i > avant) vu = new Map([...etat].filter(([cle]) => horsInstrument(cle)));
    etats.set(attaque, vu);
  }
  let courant: EtatPiste | null = null;
  for (const n of [...notes].sort((a, b) => depart(a) - depart(b))) {
    const voulu = etats.get(n.debut)!;
    if (voulu === courant) continue;
    for (const r of mettre(voulu, differences(courant ?? new Map(), voulu))) poser(n.piste, courant ? depart(n) : 0, r);
    courant = voulu;
  }
}

/** Remet une piste en temps relatifs, sa fin posée à `fin` ou sur son dernier événement. */
function enDeltas(evenements: readonly EvenementTick[], fin: number): Record<string, unknown>[] {
  let avant = 0;
  const piste: Record<string, unknown>[] = evenements.map(({ tick, ...r }) => {
    const deltaTime = tick - avant;
    avant = tick;
    return { ...r, deltaTime };
  });
  piste.push({ type: "endOfTrack", meta: true, deltaTime: Math.max(0, fin - avant) });
  return piste;
}

/** Le fichier joué à l'envers, ou `null` quand il ne porte aucune note. */
export function retournerMidi(octets: Uint8Array): MidiEnvers | null {
  const midi = parseMidi(octets);
  const pistes = midi.tracks.map((t, i) => lirePiste(t as unknown as Record<string, unknown>[], i));
  const notes = pistes.flatMap((p) => p.notes);
  if (notes.length === 0) return null;
  // Le tri est stable : au même tic, l'ordre des pistes puis celui du fichier.
  const reste = pistes.flatMap((p) => p.reste).sort((a, b) => a.tick - b.tick);
  const { axe, borne } = axeDuRetournement(notes,reste, Math.max(...pistes.map((p) => p.fin)), midi.header.ticksPerBeat ?? 480);
  const depart = (n: Note): number => axe - (estFrappe(n) ? n.debut : n.fin);

  const sorties: EvenementTick[][] = pistes.map(() => []);
  const poser: Poser = (piste, tick, r) => { sorties[piste].push({ ...r, tick } as EvenementTick); };

  // CE QUI OUVRE LE FICHIER PASSE AVANT TOUT RÉGLAGE : un message exclusif de tête remet souvent le
  // synthétiseur à zéro. Venu après la première note, il pose un état que rien ne dit comment défaire.
  const premiere = notes.reduce((m, n) => Math.min(m, n.debut), Infinity);
  const compagne = new Map<string, Note>();
  for (const n of notes) for (const cle of [`${n.piste}/${n.debut}`, `${n.debut}`]) if (!compagne.has(cle)) compagne.set(cle, n);
  let exclusifs = 0;
  for (const { piste, tick, ...r } of reste) {
    if (IDENTITE.has(r.type) || (r.type === "text" && tick === 0)) poser(piste, 0, r);
    else if (EXCLUSIFS.has(r.type)) { if (tick <= premiere) poser(piste, 0, r); else exclusifs++; }
    else if (MOTS.has(r.type)) {
      const n = compagne.get(`${piste}/${tick}`) ?? compagne.get(`${tick}`);
      poser(piste, n ? depart(n) : Math.max(0, axe - tick), r);
    }
  }

  retournerEtat(reste.filter((e) => e.type === "setTempo" || e.type === "timeSignature" || e.type === "marker"), 0, axe, axe, poser);
  for (const p of pistes) retournerEtat(p.reste.filter((e) => e.type === "keySignature"), 0, axe, axe, poser);

  for (const canal of new Set(notes.map((n) => n.canal))) {
    const siennes = notes.filter((n) => n.canal === canal);
    const reglages = reste.filter((e) => e.channel === canal && e.type !== "channelPrefix");
    const dansLeFichier = pistes.flatMap((p) => p.reste.filter((e) => e.channel === canal));
    reglerInstruments(canal, instrumentsDuCanal(dansLeFichier, canal), siennes, depart, poser);
    if (canal === CANAL_PERCUSSIONS) { reglerAuxAttaques(reglages, siennes, depart, poser); continue; }
    const debut = siennes.reduce((m, n) => Math.min(m, n.debut), Infinity);
    const fin = siennes.reduce((m, n) => Math.max(m, n.fin), 0);
    retournerEtat(reglages, debut, fin, axe, poser, horsInstrument);
  }

  // DEUX FRAPPES D'UN MÊME TAMBOUR peuvent se chevaucher, l'une gardant sa durée devant une autre plus proche :
  // la première s'arrête à la seconde. Les notes tenues, retournées par leur fin, ne se recouvrent jamais.
  // `resoudreRecouvrements` ne sert pas ici : il apparie les fins dans leur ordre d'arrivée, et donnerait à
  // la seconde frappe la durée de la première.
  const suivante = new Map<string, number>();
  for (const n of [...notes].sort((a, b) => depart(b) - depart(a))) {
    const tick = depart(n), tambour = `${n.piste}/${n.canal}/${n.on.noteNumber}`;
    const limite = suivante.get(tambour) ?? Math.max(borne, tick + 1);
    suivante.set(tambour, tick);
    sorties[n.piste].push({ ...n.on, tick }, { ...n.off, tick: Math.min(tick + n.fin - n.debut, limite) });
  }
  const tracks = sorties.map((s) => enDeltas(s.sort(comparerEvenementsMidi), axe));
  return { octets: new Uint8Array(writeMidi({ header: midi.header, tracks } as never)), exclusifs };
}
