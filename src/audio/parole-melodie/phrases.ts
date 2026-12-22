// audio/parole-melodie/phrases.ts — La mélodie à dire : ses phrases, et la hauteur où la voix les porte.
//
// LES PHRASES D'UNE MÉLODIE SONT CE QUE SES SILENCES SÉPARENT. Une parole respire là où la musique se
// tait, et un mot coupé par un silence ne se comprend plus : le texte se répartit donc entre des
// phrases, et non note à note d'un bout à l'autre (`repartition.ts`).
//
// UN JEU DÉTACHÉ N'EST PAS UNE SUITE DE PHRASES D'UNE NOTE. Entre deux notes piquées, le silence est
// partout le même ; celui qui sépare deux phrases tranche sur les autres. Le seuil est donc le double
// du silence médian, et jamais moins de 80 ms, en dessous desquels une oreille entend une articulation.
//
// ET UNE MÉLODIE LIÉE D'UN BOUT À L'AUTRE N'EST PAS UNE SEULE PHRASE. Écrite sans silence, comme le
// rend souvent une partition convertie, elle n'en aurait qu'une, et un texte court s'y étalerait sur
// toute sa durée. Au-delà de seize notes sans silence, elle se coupe donc encore après ses notes
// longues, celles qui durent au moins le double des autres et plus que la suivante : « Au clair de la
// lune » liée se coupe ainsi après « lune » et après « Pierrot ».
//
// LE REGISTRE DE LA VOIX, RELEVÉ LE 2026-12-21 en relisant la hauteur du son rendu. En bas, une hauteur
// constante imposée à la voix Siwis est suivie depuis MIDI 36. En haut, une même phrase transposée douze
// fois : son sommet est atteint à moins d'un demi-ton jusqu'à 67, et tombe d'une octave dès 68. Sa
// hauteur médiane en parlant est 55. Au-dessus de 67, une mélodie ne donnerait pas une voix aiguë mais
// une voix cassée : elle descend donc par octaves entières, qui gardent ses notes et son accord avec la
// musique.
import type { Note } from "../note";

/** Une note à dire, en secondes depuis le début de la séquence. */
export interface NoteADire { debut: number; fin: number; midi: number }

export type CodeDeMelodie = "sequence-vide" | "plusieurs-voix" | "notes-chevauchantes" | "note-invalide";

/** Ce que la voix tient, en numéros MIDI, et la hauteur où elle parle. */
export const REGISTRE = { bas: 36, haut: 67, centre: 55 } as const;

/** Le silence le plus court qui puisse séparer deux phrases, en secondes. */
const SILENCE_DE_PHRASE = 0.08;
/** Le nombre de notes au-delà duquel une phrase sans silence se coupe encore, et ce qu'il en reste au moins. */
const PHRASE_LONGUE = 16, PHRASE_COURTE = 4;
/** Le recouvrement qu'un jeu lié laisse entre deux notes d'une même voix, en secondes. */
const RECOUVREMENT_LIE = 0.06;

const mediane = (v: readonly number[]): number =>
  (v.length === 0 ? 0 : [...v].sort((a, b) => a - b)[v.length >> 1]);

/** Les notes d'une séquence, dans l'ordre, ou ce qui empêche de les dire. */
export function notesADire(notes: readonly Note[]): NoteADire[] | CodeDeMelodie {
  if (notes.length === 0) return "sequence-vide";
  if (new Set(notes.map((n) => n.voix ?? 0)).size > 1) return "plusieurs-voix";
  const out = notes.map((n) => ({ debut: n.debut, fin: n.fin, midi: n.note })).sort((a, b) => a.debut - b.debut);
  for (const n of out) {
    if (![n.debut, n.fin, n.midi].every(Number.isFinite) || n.debut < 0 || n.fin <= n.debut) return "note-invalide";
  }
  for (let i = 1; i < out.length; i++) {
    const trop = out[i - 1].fin - out[i].debut;
    if (trop <= 0) continue;
    if (trop > RECOUVREMENT_LIE || out[i].debut <= out[i - 1].debut) return "notes-chevauchantes";
    out[i - 1].fin = out[i].debut;
  }
  return out;
}

/** Une longue suite de notes sans silence, coupée après celles qui durent au moins le double des autres. */
function auxNotesLongues(phrase: NoteADire[]): NoteADire[][] {
  if (phrase.length <= PHRASE_LONGUE) return [phrase];
  const duree = phrase.map((n, i) => (phrase[i + 1]?.debut ?? n.fin) - n.debut), longue = 2 * mediane(duree) - 1e-9;
  const phrases: NoteADire[][] = [[]];
  phrase.forEach((n, i) => {
    phrases[phrases.length - 1].push(n);
    // De deux longues qui se suivent, c'est la dernière qui finit la phrase.
    const finit = duree[i] >= longue && duree[i] > duree[i + 1] + 1e-9;
    if (finit && phrases[phrases.length - 1].length >= PHRASE_COURTE && phrase.length - i - 1 >= PHRASE_COURTE) phrases.push([]);
  });
  return phrases;
}

/** Les phrases d'une mélodie, séparées par ses silences, puis par ses notes longues où ils manquent. */
export function phrasesMusicales(notes: readonly NoteADire[]): NoteADire[][] {
  const silences = notes.slice(1).map((n, i) => n.debut - notes[i].fin);
  const seuil = Math.max(SILENCE_DE_PHRASE, 2 * mediane(silences)) - 1e-9;
  const phrases: NoteADire[][] = [];
  notes.forEach((n, i) => {
    if (i === 0 || silences[i - 1] >= seuil) phrases.push([]);
    phrases[phrases.length - 1].push(n);
  });
  return phrases.flatMap(auxNotesLongues);
}

export interface MelodieAuRegistre {
  notes: NoteADire[];
  /** De combien d'octaves la mélodie entière a bougé. */
  octaves: number;
  /** Combien de notes ont dû, seules, changer encore d'octave. */
  repliees: number;
}

/**
 * La mélodie, à la hauteur où la voix la porte.
 *
 * `intervalles` RESSERRE LA MÉLODIE AUTOUR DE SA HAUTEUR MÉDIANE : à 1 ses intervalles sont ceux de la
 * musique, à 0 elle se dit sur une seule hauteur. Il s'applique avant de compter ce qui déborde, une
 * mélodie resserrée débordant moins.
 */
export function auRegistreDeLaVoix(notes: readonly NoteADire[], intervalles: number): MelodieAuRegistre {
  // Chaque note pèse son temps : une broderie rapide ne dit pas où se tient la mélodie.
  const parHauteur = [...notes].sort((a, b) => a.midi - b.midi);
  const moitie = notes.reduce((s, n) => s + n.fin - n.debut, 0) / 2;
  let cumul = 0;
  const milieu = (parHauteur.find((n) => (cumul += n.fin - n.debut) >= moitie - 1e-9) ?? parHauteur[0]).midi;
  const serrees = notes.map((n) => ({ ...n, midi: milieu + (n.midi - milieu) * intervalles }));

  const dehors = (m: number) => m < REGISTRE.bas || m > REGISTRE.haut;
  const debord = (k: number) => serrees.reduce((s, n) => s + (dehors(n.midi + 12 * k) ? n.fin - n.debut : 0), 0);
  let octaves = 0, mieux = [Infinity, Infinity];
  for (let k = -10; k <= 10; k++) {
    const note = [debord(k), Math.abs(milieu + 12 * k - REGISTRE.centre)];
    if (note[0] < mieux[0] - 1e-9 || (Math.abs(note[0] - mieux[0]) <= 1e-9 && note[1] < mieux[1] - 1e-9)) { octaves = k; mieux = note; }
  }
  let repliees = 0;
  const out = serrees.map((n) => {
    let midi = n.midi + 12 * octaves;
    if (dehors(midi)) repliees++;
    while (midi > REGISTRE.haut) midi -= 12;
    while (midi < REGISTRE.bas) midi += 12;
    return { ...n, midi };
  });
  return { notes: out, octaves, repliees };
}
