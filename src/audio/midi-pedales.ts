// audio/midi-pedales.ts — Jusqu'où la pédale de maintien (CC 64) et la pédale tonale (CC 66) tiennent
// le son d'une note.
//
// ═══ LA FIN D'UNE NOTE N'EST PAS LA FIN DE SON SON ═══
//
// `analyserMidi` rend chaque note de l'enfoncement de sa touche à son relâchement : c'est ce que lisent
// les partitions, les transcriptions et les écrivains MIDI, et cela ne change pas. Ce module dit, au
// rendu seulement, jusqu'où les pédales de son canal tiennent le son de chaque note. Avant le
// 2026-12-24, le rendu les ignorait, et un MIDI de piano s'éteignait à chaque relâchement de touche.
// Sur le corpus ASAP (235 interprétations de concours, leurs 60 premières secondes), 227 pièces jouent
// de la pédale, elle est enfoncée 46 % du temps, et 46,7 % des notes sont relâchées pédale enfoncée.
//
// CE QUI EST REPRIS DU SOURCE DE FLUIDSYNTH, lu sur sa branche principale le 2026-12-24 (version 2.6.4) :
// - `fluid_voice_noteoff` : au relâchement de sa touche, une voix est tenue par la pédale tonale si
//   celle-ci est enfoncée et s'est enfoncée après le départ de la voix (`sostenuto_orderid > voice->id`) ;
//   sinon par la pédale de maintien, si elle est enfoncée ; sinon elle part dans son relâchement.
// - `fluid_channel_sustained`, `fluid_channel_sostenuto` : une pédale est enfoncée à 64 et au-dessus.
//   Il n'y a pas de demi-pédale : 93 % des changements de CC 64 d'ASAP sont des valeurs intermédiaires,
//   lues en tout ou rien.
// - `fluid_synth_damp_voices_by_sustain_LOCAL` : relever la pédale de maintien relâche les voix qu'elle
//   tient, et elles seules ; celles que tient la pédale tonale restent.
// - `fluid_synth_damp_voices_by_sostenuto_LOCAL` : relever la pédale tonale passe ses voix à la pédale
//   de maintien si celle-ci est enfoncée, et les relâche sinon.
// - `fluid_synth_release_voice_on_same_note_LOCAL` : UNE TOUCHE REFRAPPÉE NE COUPE PAS LA NOTE QU'ELLE
//   TENAIT. L'ancienne voix reçoit un relâchement ordinaire, donc reste tenue si une pédale l'est, et les
//   deux sonnent ensemble. C'est le réglage « synth.note-cut » à 0, le défaut, que la documentation de
//   FluidSynth dit conforme au SF2. Une voix que tient la pédale tonale passe son rang à la frappe qui la
//   refrappe (`storeid`), que la pédale tonale tiendra donc à son tour.
// - `fluid_channel_init_ctrl`, appelé par la remise à zéro des contrôleurs (CC 121) : les deux pédales
//   reviennent à 0, et leurs voix sont relâchées.
//
// TROIS ÉCARTS, DITS :
// - À INSTANT ÉGAL, LA TOUCHE PASSE AVANT LA PÉDALE. Une pédale ne tient que les touches relâchées
//   strictement entre son enfoncement et son relèvement, et la pédale tonale tient une note frappée à
//   l'instant même où elle s'enfonce. FluidSynth suit l'ordre du fichier, que les instants ne gardent pas.
//   Dans ASAP, 1 101 relâchements de touche sur 652 813 tombent au même tick qu'un enfoncement.
// - UNE PÉDALE ENCORE ENFONCÉE À LA FIN DU FICHIER S'Y RELÈVE, et le relâchement de ses voix sonne
//   au-delà, comme celui de toute note. 23 pièces d'ASAP sur 235 finissent ainsi.
// - LA MOLETTE D'UNE NOTE TENUE ne suit que ses changements jusqu'à une seconde après le relâchement de
//   sa touche, comme `moletteDeNote` les recueille.

import type { ChangementControleur } from "./midi";

/** La pédale de maintien, ou « sustain » : elle tient toute touche relâchée pendant qu'elle est enfoncée. */
export const PEDALE_DE_MAINTIEN = 64;
/** La pédale tonale, ou « sostenuto » : elle ne tient que les touches enfoncées avant elle. */
export const PEDALE_TONALE = 66;
const REMISE_A_ZERO = 121;
/** Une pédale est enfoncée à cette valeur et au-dessus. */
const ENFONCEE = 64;

/** Un appui de pédale : l'instant où elle s'enfonce et celui où elle se relève, en secondes. */
interface Appui { bas: number; haut: number }

/** Ce que les pédales demandent d'une note : sa hauteur, son canal, sa frappe et le relâchement de sa touche. */
type NoteTenable = { note: number; canal?: number; debut: number; fin: number };

/** Les appuis d'une pédale sur un canal ; un appui encore en cours à la fin du fichier y finit. */
function appuisDe(changements: readonly ChangementControleur[], pedale: number, finDuFichier: number): Appui[] {
  const appuis: Appui[] = [];
  let bas: number | null = null;
  for (const c of changements) {
    const enfoncee = c.controleur === pedale ? c.valeur >= ENFONCEE : c.controleur === REMISE_A_ZERO ? false : null;
    if (enfoncee === null) continue;
    if (enfoncee && bas === null) bas = c.instant;
    else if (!enfoncee && bas !== null) {
      appuis.push({ bas, haut: c.instant });
      bas = null;
    }
  }
  if (bas !== null) appuis.push({ bas, haut: Math.max(bas, finDuFichier) });
  return appuis;
}

/** L'appui pendant lequel une touche relâchée à `instant` est tenue : celui qui l'enserre strictement. */
const appuiA = (appuis: readonly Appui[], instant: number): Appui | undefined =>
  appuis.find((a) => a.bas < instant && instant < a.haut);

/** Les fins de son des notes d'un canal, dans l'ordre des notes reçues. */
function finsDuCanal(
  notes: readonly NoteTenable[], changements: readonly ChangementControleur[], finDuFichier: number,
): number[] {
  const maintien = appuisDe(changements, PEDALE_DE_MAINTIEN, finDuFichier);
  const tonale = appuisDe(changements, PEDALE_TONALE, finDuFichier);
  const fins = notes.map((n) => n.fin);
  if (maintien.length === 0 && tonale.length === 0) return fins;
  // Par touche, la dernière note que la pédale tonale tient : l'appui qui la tient, et le relâchement de sa touche.
  const tenueParTonale = new Map<number, { appui: Appui; relache: number }>();
  const ordre = notes.map((_, k) => k).sort((a, b) => notes[a].debut - notes[b].debut);
  for (const k of ordre) {
    const n = notes[k];
    const t = appuiA(tonale, n.fin);
    const avant = tenueParTonale.get(n.note);
    // Frappée avant l'appui, ou refrappant une touche qu'il tient déjà : `storeid` de FluidSynth.
    const heritee = t !== undefined && avant?.appui === t && avant.relache < n.debut;
    if (t && (n.debut <= t.bas || heritee)) {
      tenueParTonale.set(n.note, { appui: t, relache: n.fin });
      // Relevée, la pédale tonale passe la note à la pédale de maintien si celle-ci est enfoncée.
      fins[k] = appuiA(maintien, t.haut)?.haut ?? t.haut;
      continue;
    }
    const m = appuiA(maintien, n.fin);
    if (m) fins[k] = m.haut;
  }
  return fins;
}

/**
 * Les notes telles que le son les tient : la fin de chaque note que tient une pédale de son canal
 * reportée au relâchement de cette pédale. Les autres notes sont rendues telles quelles, et un fichier
 * sans pédale rend le tableau reçu lui-même, donc un rendu identique au bit près.
 *
 * `controleurs` est celui d'`analyserMidi`, rangé par canal et dans l'ordre du temps ; `finDuFichier`
 * est l'instant où se relève une pédale que le fichier ne relève pas.
 */
export function notesTenuesParLesPedales<N extends NoteTenable>(
  notes: readonly N[], controleurs: ReadonlyMap<number, readonly ChangementControleur[]>, finDuFichier: number,
): readonly N[] {
  const parCanal = new Map<number, number[]>();
  notes.forEach((n, k) => {
    const canal = n.canal ?? 0;
    const rangs = parCanal.get(canal);
    if (rangs) rangs.push(k); else parCanal.set(canal, [k]);
  });
  const fins = notes.map((n) => n.fin);
  let change = false;
  for (const [canal, rangs] of parCanal) {
    const changements = controleurs.get(canal);
    if (!changements?.length) continue;
    const finsCanal = finsDuCanal(rangs.map((k) => notes[k]), changements, finDuFichier);
    rangs.forEach((k, i) => {
      if (finsCanal[i] === fins[k]) return;
      fins[k] = finsCanal[i];
      change = true;
    });
  }
  return change ? notes.map((n, k) => (fins[k] === n.fin ? n : { ...n, fin: fins[k] })) : notes;
}
