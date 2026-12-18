// audio/openutau/partition.ts — Une séquence et des paroles deviennent une partition à chanter.
//
// CE QUE CE MODULE NE FAIT PAS. Il n'ouvre aucun modèle et n'appelle aucun binaire : il écrit les
// notes, les silences et les paroles, et c'est le pont du processus principal qui compte les
// syllabes, donne sa parole à chaque note (`electron/openutau-syllabes.cjs`), puis écrit le document
// JSON que lit `OpenUtau.Cli ustx`. La conversion est donc pure, et se vérifie sans Electron ni voix
// sur le disque.
//
// LES TEMPS. Une séquence d'Attic porte des secondes depuis le début de la pièce ; OpenUtau compte
// en tics, 480 par noire. Le tempo retenu est celui de la séquence, 120 BPM quand elle n'en déclare
// aucun. Le premier son est ramené au début de la partition, et l'écart entre deux notes voisines
// devient un silence écrit (`{"rest": n}`) : un silence initial de la séquence n'est pas repris,
// car le rendu d'OpenUtau commence au premier phonème chanté.
//
// LES PAROLES. Des mots séparés par les blancs, comme dans OpenUtau ; les espaces entre crochets
// d'une indication phonétique (`mot[p h o n e m e s]`) ne coupent pas le mot. Elles partent telles
// quelles, à côté des notes : le nombre de syllabes d'un mot n'est connu que de la voix. Quand il y a
// plus de mots que de notes, la conversion refuse plutôt que de perdre un mot en silence. Un `+` en
// tête, qui prolongerait une syllabe que rien ne précède, est refusé aussi.
//
// LA POLYPHONIE EST REFUSÉE. Une piste OpenUtau porte une seule ligne chantée : une séquence à deux
// voix, ou dont deux notes se chevauchent, ne peut pas être rendue par ce chemin. L'utilisateur
// choisit sa voix en amont (« Extraire une voix ») plutôt que de laisser le composant en perdre une.

import { estSequence, type Sequence } from "../sequence";

/** Les phonémiseurs de la voix CHiAKi, avec l'identifiant exact que rend `OpenUtau.Cli phonemizers`. */
export const PHONEMISEURS = {
  fr: "OpenUtau.Core.DiffSinger.DiffSingerFrenchMillfeuillePhonemizer",
  en: "OpenUtau.Core.DiffSinger.DiffSingerEnglishPhonemizer",
} as const;

export type LangueChant = keyof typeof PHONEMISEURS;

/** Les valeurs de langue offertes par le composant, dans l'ordre de ses options. */
export const LANGUES_CHANT: readonly LangueChant[] = ["fr", "en"];

/** Une note à chanter, en tics, ou un silence. Sa parole lui vient du pont. */
export type EvenementMelodie = [tone: number, durationTicks: number] | { rest: number };

export interface PartitionOpenUtau {
  name: string;
  bpm: number;
  start: number;
  singer: string;
  phonemizer: string;
  notes: EvenementMelodie[];
  /** Les mots dans l'ordre, et les `+` que l'utilisateur a écrits : jamais plus que de notes. */
  paroles: string[];
}

export type CodeErreurPartition =
  | "sequence-absente"
  | "sequence-vide"
  | "plusieurs-voix"
  | "notes-chevauchantes"
  | "note-invalide"
  | "paroles-vides"
  | "prolongation-en-tete"
  | "trop-de-paroles"
  | "langue-inconnue";

export type ResultatPartition =
  | {
    ok: true;
    partition: PartitionOpenUtau;
    notes: number;
    microtons: number;
    horsTessiture: number;
    dureeSec: number;
  }
  | {
    ok: false;
    code: CodeErreurPartition;
    paroles?: number;
    notes?: number;
    langue?: string;
  };

/** La tessiture que la voix CHiAKi tient le mieux, en numéros MIDI : do3 à sol5. */
export const TESSITURE_CHIAKI: readonly [number, number] = [48, 79];

/** Les blancs qui séparent deux paroles, hors des crochets d'une indication phonétique. */
export function decouperParoles(texte: string): string[] {
  const paroles: string[] = [];
  let courant = "";
  let crochets = 0;
  for (const caractere of texte.trim()) {
    if (caractere === "[") crochets += 1;
    else if (caractere === "]" && crochets > 0) crochets -= 1;
    if (crochets === 0 && /\s/u.test(caractere)) {
      if (courant) { paroles.push(courant); courant = ""; }
      continue;
    }
    courant += caractere;
  }
  if (courant) paroles.push(courant);
  return paroles;
}

/** Convertit une séquence monophonique et ses paroles en score JSON pour `OpenUtau.Cli`. */
export function construirePartition(entree: {
  sequence: unknown;
  paroles: unknown;
  langue: unknown;
}): ResultatPartition {
  if (!estSequence(entree.sequence) || entree.sequence.notes.length === 0) {
    return { ok: false, code: estSequence(entree.sequence) ? "sequence-vide" : "sequence-absente" };
  }
  const sequence = entree.sequence as Sequence;
  const langue = typeof entree.langue === "string" ? entree.langue : "";
  if (!Object.prototype.hasOwnProperty.call(PHONEMISEURS, langue)) {
    return { ok: false, code: "langue-inconnue", langue };
  }

  const notes = [...sequence.notes].map((note) => ({ ...note }));
  const voix = new Set(notes.map((note) => note.voix ?? 0));
  if (voix.size > 1) return { ok: false, code: "plusieurs-voix" };

  for (const note of notes) {
    const hauteur = Math.round(note.note);
    if (!Number.isFinite(note.note) || hauteur < 0 || hauteur > 127) {
      return { ok: false, code: "note-invalide" };
    }
    if (!Number.isFinite(note.fin) || note.fin <= note.debut) {
      return { ok: false, code: "note-invalide" };
    }
  }

  notes.sort((a, b) => a.debut - b.debut || a.fin - b.fin);
  for (let i = 1; i < notes.length; i++) {
    if (notes[i].debut < notes[i - 1].fin - 1e-9) {
      return { ok: false, code: "notes-chevauchantes" };
    }
  }

  const paroles = typeof entree.paroles === "string" ? decouperParoles(entree.paroles) : [];
  if (paroles.length === 0) return { ok: false, code: "paroles-vides" };
  if (paroles[0].startsWith("+")) return { ok: false, code: "prolongation-en-tete" };
  if (paroles.length > notes.length) {
    return { ok: false, code: "trop-de-paroles", paroles: paroles.length, notes: notes.length };
  }

  const bpm = Number.isFinite(sequence.tempo) && (sequence.tempo as number) > 0 ? sequence.tempo as number : 120;
  const ticksParSeconde = bpm / 60 * 480;
  const origine = notes[0].debut;
  const evenements: EvenementMelodie[] = [];
  let finPrecedente = 0;
  let microtons = 0;
  let horsTessiture = 0;
  let dureeSec = 0;

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const debutTicks = Math.round((note.debut - origine) * ticksParSeconde);
    const finTicks = Math.round((note.fin - origine) * ticksParSeconde);
    const dureeTicks = finTicks - debutTicks;
    if (dureeTicks < 1) return { ok: false, code: "note-invalide" };
    if (!Number.isInteger(note.note)) microtons += 1;
    const hauteur = Math.round(note.note);
    if (hauteur < TESSITURE_CHIAKI[0] || hauteur > TESSITURE_CHIAKI[1]) horsTessiture += 1;
    const silence = debutTicks - finPrecedente;
    if (silence > 0) evenements.push({ rest: silence });
    evenements.push([hauteur, dureeTicks]);
    finPrecedente = finTicks;
    dureeSec = Math.max(dureeSec, (finTicks - 0) / ticksParSeconde);
  }

  return {
    ok: true,
    partition: {
      name: "attic-chanter-melodie",
      bpm,
      start: 1920,
      singer: "Chiaki",
      phonemizer: PHONEMISEURS[langue as LangueChant],
      notes: evenements,
      paroles,
    },
    notes: notes.length,
    microtons,
    horsTessiture,
    dureeSec,
  };
}
