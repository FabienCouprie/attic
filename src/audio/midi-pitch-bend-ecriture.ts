// audio/midi-pitch-bend-ecriture.ts — Écrire dans un fichier MIDI un écart de hauteur plus fin que le
// demi-ton, par le pitch bend de chaque canal.
//
// POURQUOI. Un numéro de note est entier : une transposition de 2,38 demi-tons s'écrit 2 sur les notes
// et 0,38 sur la molette de hauteur de leur canal. La lecture (`midi-pitch-bend.ts`) rend cet écart à
// chaque note, et FluidSynth l'entend. Décisions de Fabien du 2026-12-05 :
//
// - UN CANAL SANS BEND reçoit au départ une étendue de deux demi-tons écrite par le RPN 0, celle que
//   tout lecteur suppose, puis un bend qui vaut la fraction. L'écrire plutôt que la supposer protège
//   d'un lecteur réglé autrement.
// - UN CANAL QUI PORTE DÉJÀ DES BENDS voit son étendue élargie d'un demi-ton, puis chacun de ses bends
//   réécrit à la nouvelle échelle et décalé de la fraction : un bend à fond monte encore de toute
//   l'étendue d'origine, plus la fraction, sans saturer.
// - LE CANAL 10 n'est ni transposé ni désaccordé : ses numéros de note choisissent des instruments.
//
// L'ÉCART SE TIENT PAR-DELÀ LES RÉGLAGES DU FICHIER. Un réglage d'étendue est réécrit à la nouvelle
// échelle, et suivi d'un bend recalculé ; une remise à zéro des contrôleurs (CC 121), qui recentre la
// molette, est suivie d'un bend qui rend la fraction.

import { ETENDUE_PAR_DEFAUT } from "./midi-pitch-bend";
import type { ChangementEcart } from "./note";

/** Le canal des percussions, en base zéro. */
export const CANAL_PERCUSSIONS = 9;

/** Un événement de `midi-file`, réduit à ce que ce module lit et écrit. */
export interface EvenementMidi {
  deltaTime: number;
  type: string;
  channel?: number;
  controllerType?: number;
  value?: number;
  velocity?: number;
  [champ: string]: unknown;
}

/** Ce que le désaccord a fait, pour le message du composant. */
export interface Desaccord {
  /** Les canaux désaccordés, en base zéro. */
  canaux: number[];
  /** Ceux dont l'étendue a été élargie d'un demi-ton, parce qu'ils portaient déjà des bends. */
  elargis: number[];
  /** Les bends qui sortaient de la molette et ont été ramenés à son bord. */
  bornes: number;
}

interface Place { tick: number; rang: number; evt: EvenementMidi }

const bend = (canal: number, value: number): EvenementMidi =>
  ({ deltaTime: 0, type: "pitchBend", channel: canal, value });
const cc = (canal: number, controllerType: number, value: number): EvenementMidi =>
  ({ deltaTime: 0, type: "controller", channel: canal, controllerType, value });

/**
 * Désaccorde de `fraction` demi-ton chaque canal qui porte des notes, sauf le canal 10, en réécrivant
 * les pistes en place. `fraction` est la part qui reste après l'arrondi au demi-ton : de −0,5 à 0,5.
 *
 * Les événements ajoutés au départ d'un canal vont dans la piste de sa première note, avant tout
 * événement du tick zéro ; ceux qui suivent un réglage vont juste après lui, dans sa piste.
 */
export function desaccorderParBend(pistes: EvenementMidi[][], fraction: number): Desaccord {
  const placees: Place[][] = pistes.map((piste) => {
    let tick = 0;
    return piste.map((evt, rang) => ({ tick: (tick += evt.deltaTime), rang, evt }));
  });
  const accueil = new Map<number, { piste: number; tick: number }>();
  const avecBends = new Set<number>();
  placees.forEach((piste, p) => piste.forEach(({ tick, evt }) => {
    if (evt.channel === undefined || evt.channel === CANAL_PERCUSSIONS) return;
    if (evt.type === "pitchBend") avecBends.add(evt.channel);
    if (evt.type === "noteOn" && (evt.velocity ?? 0) > 0) {
      const a = accueil.get(evt.channel);
      if (!a || tick < a.tick) accueil.set(evt.channel, { piste: p, tick });
    }
  }));
  const canaux = [...accueil.keys()].sort((a, b) => a - b);
  const bilan: Desaccord = { canaux: [], elargis: [], bornes: 0 };
  if (fraction === 0) return bilan;
  bilan.canaux = canaux;
  bilan.elargis = canaux.filter((c) => avecBends.has(c));

  const ajouts: Place[][] = pistes.map(() => []);
  for (const canal of canaux) {
    const elargi = avecBends.has(canal);
    // L'état d'origine du canal, comme le lit `ecartsParCanal`, et l'étendue qu'on écrit à sa place.
    const etat = { bend: 0, demiTons: ETENDUE_PAR_DEFAUT, cents: 0, msb: 127, lsb: 127 };
    const ecrite = () => (elargi
      ? { demiTons: Math.min(127, etat.demiTons + 1), cents: etat.cents }
      : { demiTons: ETENDUE_PAR_DEFAUT, cents: 0 });
    const valeur = () => {
      const e = ecrite();
      const ecart = (etat.bend / 8192) * (etat.demiTons + etat.cents / 100) + fraction;
      const visee = Math.round((ecart / (e.demiTons + e.cents / 100)) * 8192);
      const v = Math.max(-8192, Math.min(8191, visee));
      if (v !== visee) bilan.bornes++;
      return v;
    };

    const e0 = ecrite();
    const depart = [
      cc(canal, 101, 0), cc(canal, 100, 0), cc(canal, 6, e0.demiTons), cc(canal, 38, e0.cents),
      cc(canal, 101, 127), cc(canal, 100, 127), bend(canal, valeur()),
    ];
    ajouts[accueil.get(canal)!.piste].push(...depart.map((evt, i) => ({ tick: 0, rang: i - depart.length, evt })));

    // Les réglages du canal dans l'ordre où un lecteur les rencontre : tick, puis piste, puis rang.
    const reglages = placees
      .flatMap((piste, q) => piste
        .filter(({ evt }) => evt.channel === canal && (evt.type === "pitchBend" || evt.type === "controller"))
        .map((pl) => ({ ...pl, q })))
      .sort((a, b) => a.tick - b.tick || a.q - b.q || a.rang - b.rang);
    for (const { tick, rang, evt, q } of reglages) {
      if (evt.type === "pitchBend") {
        etat.bend = evt.value ?? 0;
        evt.value = valeur();
        continue;
      }
      const rpnZero = etat.msb === 0 && etat.lsb === 0;
      const n = evt.controllerType, v = evt.value ?? 0;
      let rebend = false;
      if (n === 101) etat.msb = v;
      else if (n === 100) etat.lsb = v;
      else if (n === 99 || n === 98) { etat.msb = 127; etat.lsb = 127; }
      else if (n === 6 && rpnZero) { etat.demiTons = v; evt.value = ecrite().demiTons; rebend = true; }
      else if (n === 38 && rpnZero) { etat.cents = v; evt.value = ecrite().cents; rebend = true; }
      else if (n === 121) { etat.bend = 0; etat.msb = 127; etat.lsb = 127; rebend = true; }
      if (rebend) ajouts[q].push({ tick, rang: rang + 0.5, evt: bend(canal, valeur()) });
    }
  }

  pistes.forEach((piste, p) => {
    const toutes = [...placees[p], ...ajouts[p]].sort((a, b) => a.tick - b.tick || a.rang - b.rang);
    let precedent = 0;
    piste.length = 0;
    for (const { tick, evt } of toutes) {
      evt.deltaTime = tick - precedent;
      precedent = tick;
      piste.push(evt);
    }
  });
  return bilan;
}

/**
 * Une note à écrire sur un canal : ses ticks, l'écart que sa touche entière ne porte pas, et la courbe
 * de cet écart après l'attaque (`Note.molette`), chaque changement à son tick.
 */
export interface NoteAEcrire { debut: number; fin: number; ecart: number; molette?: readonly { tick: number; ecart: number }[] }

/**
 * La note ramenée sur le clavier MIDI, de 0 à 127, quand sa touche ou sa hauteur jouée en sort ;
 * telle quelle sinon. Une note ramenée perd son écart et sa molette : elle sonne à la borne.
 *
 * UN NUMÉRO DE NOTE TIENT EN SEPT BITS, et `midi-file` écrit l'octet sans le vérifier : 130 partait
 * en 0x82, que la relecture prend pour un octet de statut, et le fichier se lisait de travers à partir
 * de là. La règle est celle de « Transposition de séquence » (`transposerNotes`).
 */
export function bornerAuClavier<T extends { note: number; ecart?: number; molette?: readonly ChangementEcart[] }>(n: T): T {
  const touche = Math.round(n.note), jouee = n.note + (n.ecart ?? 0);
  if (touche >= 0 && touche <= 127 && jouee >= 0 && jouee <= 127) return n;
  const { ecart: _, molette: __, ...sans } = n;
  return { ...sans, note: Math.min(127, Math.max(0, jouee)) } as T;
}

/**
 * La molette d'une note à écrire : chaque changement à son tick, l'écart augmenté de ce que la touche
 * ne porte pas, comme `ecartAEcrire`. Rien sans courbe, ni pour une note ramenée au clavier.
 */
export function moletteAEcrire(
  n: { note: number; ecart?: number; molette?: readonly ChangementEcart[]; debut: number }, versTick: (instant: number) => number,
): { molette?: { tick: number; ecart: number }[] } {
  const b = bornerAuClavier(n);
  if (!b.molette || b.molette.length === 0) return {};
  const fraction = b.note - Math.round(b.note);
  return { molette: b.molette.map((c) => ({ tick: versTick(b.debut + c.instant), ecart: Math.round((fraction + c.ecart) * 1e6) / 1e6 })) };
}

/** La touche qu'une note écrit : sa hauteur arrondie au demi-ton le plus proche, sur le clavier MIDI. */
export const toucheAEcrire = (n: { note: number; ecart?: number }): number => Math.round(bornerAuClavier(n).note);

/**
 * Ce que la touche d'une note ne porte pas, en demi-tons, au millionième : la part fractionnaire de
 * sa hauteur, et l'écart qu'elle tenait de son fichier (`Note.ecart`).
 */
export const ecartAEcrire = (n: { note: number; ecart?: number }): number => {
  const b = bornerAuClavier(n);
  return Math.round((b.note - Math.round(b.note) + (b.ecart ?? 0)) * 1e6) / 1e6;
};

/**
 * Les notes qu'un fichier écrit d'un seul canal ferait sonner à une autre hauteur que la leur, parce
 * qu'un bend posé pour une note voisine les déplace : ce qu'un composant dit dans son message. Les
 * instants sont ceux des notes, en secondes : ceux de leur molette s'y ajoutent.
 */
export function notesDeplacees(
  notes: readonly { note: number; ecart?: number; molette?: readonly ChangementEcart[]; debut: number; fin: number }[], canal = 0,
): number {
  return planDeMolette(notes.map((n) => ({ debut: n.debut, fin: n.fin, ecart: ecartAEcrire(n), ...moletteAEcrire(n, (t) => t) })), canal).deplacees;
}

/** Ce qu'il faut écrire sur un canal pour que ses notes sonnent à leur hauteur. */
export interface PlanDeMolette {
  /** L'étendue, puis les bends, chacun à son tick. Vide quand aucune note n'a d'écart. */
  evenements: (EvenementMidi & { tick: number })[];
  /** Les notes qu'un bend posé pour une autre a déplacées pendant qu'elles sonnaient. */
  deplacees: number;
}

/**
 * L'étendue et les bends d'un canal, d'après les écarts de ses notes : décision 7 de Fabien, du
 * 2026-12-05, « réécrire le bend ». Un canal n'a qu'une molette :
 *
 * - QUAND TOUTES SES NOTES ONT LE MÊME ÉCART, un seul bend, au tick zéro ;
 * - SINON UN BEND AVANT CHAQUE NOTE DONT L'ÉCART CHANGE. Une note qui sonne encore quand la molette
 *   tourne pour la suivante en prend la hauteur : la dernière l'emporte. Des notes qui partent
 *   ensemble prennent l'écart du plus grand nombre d'entre elles. `deplacees` compte les notes ainsi
 *   déplacées, pour que le message le dise.
 *
 * - LA MOLETTE D'UNE NOTE (`NoteAEcrire.molette`) S'ÉCRIT APRÈS SON DÉPART, changement par changement,
 *   depuis le 2026-12-20 : pendant sa tenue toujours, la dernière l'emportant ; après sa fin, dans son
 *   relâchement, seulement tant qu'aucune autre note du canal ne sonne. Une note qui sonne alors et qui
 *   vient du même canal porte ce même changement dans sa propre courbe ; une note venue d'ailleurs n'a
 *   pas à être déplacée par la queue d'une autre. Au même tick, le départ d'une note passe après les
 *   changements des courbes : il règle la molette pour elle.
 *
 * L'étendue est de deux demi-tons, ou du plus grand écart arrondi au-dessus quand il la dépasse ; elle
 * s'écrit par le RPN 0 dès qu'un bend s'écrit, pour qu'un lecteur réglé autrement l'entende.
 */
export function planDeMolette(notes: readonly NoteAEcrire[], canal: number): PlanDeMolette {
  const avecCourbe = notes.some((n) => n.molette !== undefined && n.molette.length > 0);
  if (canal === CANAL_PERCUSSIONS || (!avecCourbe && notes.every((n) => n.ecart === 0))) return { evenements: [], deplacees: 0 };
  // UNE RÉDUCTION ET NON `Math.max(...)` : cent mille changements passeraient la pile des arguments.
  const plusGrand = notes.reduce((m, n) => (n.molette ?? []).reduce((k, c) => Math.max(k, Math.abs(c.ecart)), Math.max(m, Math.abs(n.ecart))), 0);
  const etendue = Math.min(127, Math.max(ETENDUE_PAR_DEFAUT, Math.ceil(plusGrand)));
  const valeur = (ecart: number) => Math.max(-8192, Math.min(8191, Math.round((ecart / etendue) * 8192)));
  const a = (tick: number, evt: EvenementMidi) => ({ ...evt, tick });
  const evenements = [
    a(0, cc(canal, 101, 0)), a(0, cc(canal, 100, 0)), a(0, cc(canal, 6, etendue)), a(0, cc(canal, 38, 0)),
    a(0, cc(canal, 101, 127)), a(0, cc(canal, 100, 127)),
  ];
  if (!avecCourbe && notes.every((n) => n.ecart === notes[0].ecart)) {
    evenements.push(a(0, bend(canal, valeur(notes[0].ecart))));
    return { evenements, deplacees: 0 };
  }
  // La molette voulue à chaque départ : l'écart que portent le plus de notes qui y partent, celui de la
  // dernière reçue en cas d'égalité. Un accord dont une seule note sort du demi-ton garde ainsi les
  // autres à leur hauteur.
  const parDepart = new Map<number, Map<number, number>>();
  for (const n of [...notes].sort((x, y) => x.debut - y.debut)) {
    const compte = parDepart.get(n.debut) ?? new Map<number, number>();
    compte.set(n.ecart, (compte.get(n.ecart) ?? 0) + 1);
    parDepart.set(n.debut, compte);
  }
  const departs: { tick: number; ecart: number }[] = [];
  for (const [tick, compte] of parDepart) {
    let ecart = 0, plus = 0;
    // Une clé déjà vue garde sa place : l'égalité se tranche pour l'écart apparu le dernier.
    for (const [e, k] of compte) if (k >= plus) { ecart = e; plus = k; }
    departs.push({ tick, ecart });
  }
  const tours: { tick: number; ecart: number }[] = [];
  for (const t of avecCourbe ? avecLesCourbes(departs, notes) : departs) {
    if (t.ecart !== (tours.at(-1)?.ecart ?? 0)) tours.push(t);
  }
  for (const t of tours) evenements.push(a(t.tick, bend(canal, valeur(t.ecart))));
  // UNE NOTE EST DÉPLACÉE quand la molette, pendant qu'elle sonne, vaut autre chose que son écart :
  // à son départ, parce qu'une note partie au même instant l'a emporté, ou après, parce qu'une
  // note suivante l'a tournée. Une note à courbe se compare à sa courbe, instant par instant.
  const molette = (tick: number) => tours.reduce((v, t) => (t.tick <= tick ? t.ecart : v), 0);
  const voulu = (n: NoteAEcrire, tick: number) => (n.molette ?? []).reduce((v, c) => (c.tick <= tick ? c.ecart : v), n.ecart);
  const deplacees = notes.filter((n) => molette(n.debut) !== n.ecart
    || tours.some((t) => t.tick > n.debut && t.tick < n.fin && t.ecart !== voulu(n, t.tick))
    || (n.molette ?? []).some((c) => c.tick > n.debut && c.tick < n.fin && molette(c.tick) !== c.ecart)).length;
  return { evenements, deplacees };
}

/**
 * Les réglages de la molette d'un canal, dans l'ordre où elle les reçoit : les départs, et les
 * changements des courbes que `planDeMolette` garde. Au même tick, les changements avant les départs.
 */
function avecLesCourbes(departs: readonly { tick: number; ecart: number }[], notes: readonly NoteAEcrire[]): { tick: number; ecart: number }[] {
  const debuts = notes.map((n) => n.debut).sort((x, y) => x - y), fins = notes.map((n) => n.fin).sort((x, y) => x - y);
  // Le nombre de valeurs d'une liste triée qui sont au plus `tick`.
  const auPlus = (liste: number[], tick: number) => {
    let bas = 0, haut = liste.length;
    while (bas < haut) { const m = (bas + haut) >> 1; if (liste[m] <= tick) bas = m + 1; else haut = m; }
    return bas;
  };
  const reglages: { tick: number; ecart: number; rang: number }[] = departs.map((d) => ({ ...d, rang: 1 }));
  for (const n of notes) {
    for (const c of n.molette ?? []) {
      if (c.tick <= n.debut) continue;
      // Après sa fin, une note ne tourne la molette que si aucune autre ne sonne : une note sonne de son
      // départ, inclus, à sa fin, exclue.
      if (c.tick >= n.fin && auPlus(debuts, c.tick) - auPlus(fins, c.tick) > 0) continue;
      reglages.push({ tick: c.tick, ecart: c.ecart, rang: 0 });
    }
  }
  return reglages.sort((x, y) => x.tick - y.tick || x.rang - y.rang);
}
