// audio/zones-sequence.ts — Extraire d'une séquence les passages que désignent des zones en secondes.
//
// POURQUOI CE MODULE EXISTE. « Extraire zones MIDI (sélecteur) » ne coupait qu'un fichier MIDI. Une
// séquence a deux choses qu'un fichier n'a pas : des hauteurs continues, qu'un câble MIDI arrondit
// au demi-ton, et une durée voulue, qui garde le silence final qu'un fichier perd au rendu. Les
// couper passait donc par un détour qui perdait les deux. Lot 4 de l'étude, D10, Fabien 2026-12-12.
//
// LA RÈGLE EST CELLE DU MIDI, et elle n'est pas recopiée : le choix des passages, le placement et le
// sort des notes à cheval viennent de `zones-passages.ts`, ici en secondes au lieu de ticks.
//
// CE QUI N'A PAS D'ÉQUIVALENT. Une séquence n'a ni contrôleurs, ni programmes, ni tempo par
// événement : il n'y a rien à rappeler au début d'un passage. Une note garde tout ce qu'elle porte,
// canal, voix et écart de pitch bend compris.
//
// L'ÉCRITURE MESURÉE NE SUIT PAS. Un arbre rythmique décrit des attaques que la coupe déplace : gravé
// tel quel, il donnerait une partition fausse qui paraît juste. L'extrait perd donc `arbre`, et
// chaque voix le sien ; les voix gardent leur numéro et leur nom.

import type { Zone } from "./dosage";
import type { Note } from "./note";
import { dureeSequence, type InfoVoix, type Sequence } from "./sequence";
import { avecPlage, bornesDansPassage, planDesPassages, type EchecZones, type OptionsZones, type ZoneHauteurs } from "./zones-passages";

export type ExtraitSequence = { ok: true; sequence: Sequence; zones: Zone[]; duree: number; notes: number } | EchecZones;

/**
 * L'écart sous lequel deux instants sont tenus pour égaux : une microseconde.
 *
 * DES SECONDES CALCULÉES NE TOMBENT PAS JUSTE. Une zone aimantée au deuxième temps à 100 à la noire
 * vaut 0,6 s, et une note posée « au même instant » par un générateur peut valoir 0,6000000000000001 :
 * l'attaque passerait du mauvais côté du bord. Le sélecteur audio arrondit déjà ses zones à la
 * microseconde ; c'est la même finesse.
 */
const EGAL = 1e-6;

/**
 * Extrait d'une séquence les passages de `zonesSec`.
 *
 * Un extrait dont les zones ne prennent aucune note reste une séquence, de la durée des passages : ce
 * n'est pas un échec. Les zones rendues sont celles des passages dans l'extrait. Une plage de
 * hauteurs se lit sur la touche de la note, `note`, comme le numéro de note d'un fichier.
 */
export function extraireZonesSequence(seq: Sequence, zonesSec: readonly ZoneHauteurs[], o: OptionsZones): ExtraitSequence {
  const fin = dureeSequence(seq);
  const borne = (s: number) => Math.min(fin, Math.max(0, s));
  const recues: ZoneHauteurs[] = [];
  for (const z of zonesSec) {
    const a = borne(z.debut), b = borne(z.debut + z.duree);
    if (b - a >= EGAL) recues.push(avecPlage(z, a, b - a));
  }
  const plan = planDesPassages(recues, fin, o);
  if (!("passages" in plan)) return plan;

  const notes: Note[] = [];
  for (const p of plan.passages) {
    for (const n of seq.notes) {
      const bornes = bornesDansPassage(n.debut, n.fin, n.note, p, o.notesACheval, EGAL);
      if (bornes) notes.push({ ...n, debut: p.depart + (bornes[0] - p.debut), fin: p.depart + (bornes[1] - p.debut) });
    }
  }
  // LE TRI EST STABLE : à un même instant, l'ordre des passages puis celui de la source est gardé.
  notes.sort((x, y) => x.debut - y.debut);

  const sequence: Sequence = { notes, duree: plan.fin };
  if (seq.tempo !== undefined) sequence.tempo = seq.tempo;
  if (seq.titre !== undefined) sequence.titre = seq.titre;
  if (seq.voix) sequence.voix = seq.voix.map(({ numero, nom }): InfoVoix => (nom === undefined ? { numero } : { numero, nom }));
  const zones = plan.passages.map((p) => ({ debut: p.depart, duree: p.duree }));
  return { ok: true, sequence, zones, duree: plan.fin, notes: notes.length };
}
