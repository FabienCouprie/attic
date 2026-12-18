// audio/skytnt/constantes.ts — Le vocabulaire du tokeniseur MIDITokenizerV2 de SkyTNT.
//
// Les identifiants sont alloués dans l'ordre du code de référence (`midi_tokenizer.py`, classe
// MIDITokenizerV2) : PAD, BOS, EOS, les six événements, puis les paramètres dans l'ordre de la
// table. Le modèle tv2o-medium emploie ce tokeniseur avec `optimise_midi` vrai.
export const EVENEMENTS = {
  note: ["time1", "time2", "track", "channel", "pitch", "velocity", "duration"],
  patch_change: ["time1", "time2", "track", "channel", "patch"],
  control_change: ["time1", "time2", "track", "channel", "controller", "value"],
  set_tempo: ["time1", "time2", "track", "bpm"],
  time_signature: ["time1", "time2", "track", "nn", "dd"],
  key_signature: ["time1", "time2", "track", "sf", "mi"],
} as const;

export type NomEvenement = keyof typeof EVENEMENTS;

export const TAILLES_PARAMETRES = {
  time1: 128, time2: 16, duration: 2048, track: 128, channel: 16, pitch: 128, velocity: 128,
  patch: 128, controller: 128, value: 128, bpm: 384, nn: 16, dd: 4, sf: 15, mi: 2,
} as const;

export type NomParametre = keyof typeof TAILLES_PARAMETRES;

function allouer(ids: number[], taille: number): number[] {
  const debut = ids.length === 0 ? 0 : ids[ids.length - 1] + 1;
  const out = Array.from({ length: taille }, (_, i) => debut + i);
  ids.push(...out);
  return out;
}

const ids = [0];
export const PAD_ID = ids[0];
export const BOS_ID = allouer(ids, 1)[0];
export const EOS_ID = allouer(ids, 1)[0];
export const ID_EVENEMENT = Object.fromEntries(
  (Object.keys(EVENEMENTS) as NomEvenement[]).map((nom) => [nom, allouer(ids, 1)[0]]),
) as Record<NomEvenement, number>;
export const ID_EVENEMENT_PAR_ID = Object.fromEntries(
  Object.entries(ID_EVENEMENT).map(([nom, id]) => [id, nom as NomEvenement]),
) as Record<number, NomEvenement>;
export const IDS_PARAMETRE = Object.fromEntries(
  (Object.keys(TAILLES_PARAMETRES) as NomParametre[]).map((nom) => [nom, allouer(ids, TAILLES_PARAMETRES[nom])]),
) as Record<NomParametre, number[]>;
export const TAILLE_VOCABULAIRE = ids.length;
export const MAX_TOKEN_SEQ = 8;

export const ORDRE_EVENEMENTS: Record<NomEvenement, number> = {
  time_signature: 0, key_signature: 1, set_tempo: 2, patch_change: 3, control_change: 4, note: 5,
};

/** Un événement de score MIDI tel que le tokeniseur le lit : nom, temps et paramètres. */
export type EvenementScore = [string, ...number[]];

/** Un score MIDI : tics par temps, puis une liste d'événements par piste. */
export type Score = [number, ...EvenementScore[][]];

/** Les canaux mélodiques, dans l'ordre où le modèle les reçoit : le canal 10 (index 9) est réservé à la batterie. */
export const CANAUX_INSTRUMENTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15] as const;

/** Les kits de batterie que l'application propose. */
export const BATTERIES = [
  { id: "none", fr: "Aucune", en: "None", programme: -1 },
  { id: "standard", fr: "Standard", en: "Standard", programme: 0 },
  { id: "room", fr: "Room", en: "Room", programme: 8 },
  { id: "power", fr: "Power", en: "Power", programme: 16 },
  { id: "electric", fr: "Électrique", en: "Electric", programme: 24 },
  { id: "jazz", fr: "Jazz", en: "Jazz", programme: 32 },
  { id: "orchestra", fr: "Orchestre", en: "Orchestra", programme: 48 },
] as const;

// Les trente armures que l'application de l'auteur propose, de sept bémols à sept dièses, dans
// l'ordre de leur liste `key_signatures` : la majeure puis sa relative mineure pour chaque `sf`.
// Ce n'est pas le domaine « clé » des douze toniques de `audio/cles.ts` : une armure porte aussi le
// mode (`mi`), d'où ses identifiants `sf:mi` que le garde des nomenclatures ne voit pas.
export const TONALITES = [
  { id: "auto", fr: "Automatique", en: "Automatic", sf: null },
  { id: "cb", fr: "Do bémol majeur", en: "C flat major", sf: -7, mi: 0 },
  { id: "abm", fr: "La bémol mineur", en: "A flat minor", sf: -7, mi: 1 },
  { id: "gb", fr: "Sol bémol majeur", en: "G flat major", sf: -6, mi: 0 },
  { id: "ebm", fr: "Mi bémol mineur", en: "E flat minor", sf: -6, mi: 1 },
  { id: "db", fr: "Ré bémol majeur", en: "D flat major", sf: -5, mi: 0 },
  { id: "bbm", fr: "Si bémol mineur", en: "B flat minor", sf: -5, mi: 1 },
  { id: "ab", fr: "La bémol majeur", en: "A flat major", sf: -4, mi: 0 },
  { id: "fm", fr: "Fa mineur", en: "F minor", sf: -4, mi: 1 },
  { id: "eb", fr: "Mi bémol majeur", en: "E flat major", sf: -3, mi: 0 },
  { id: "cm", fr: "Do mineur", en: "C minor", sf: -3, mi: 1 },
  { id: "bb", fr: "Si bémol majeur", en: "B flat major", sf: -2, mi: 0 },
  { id: "gm", fr: "Sol mineur", en: "G minor", sf: -2, mi: 1 },
  { id: "f", fr: "Fa majeur", en: "F major", sf: -1, mi: 0 },
  { id: "dm", fr: "Ré mineur", en: "D minor", sf: -1, mi: 1 },
  { id: "c", fr: "Do majeur", en: "C major", sf: 0, mi: 0 },
  { id: "am", fr: "La mineur", en: "A minor", sf: 0, mi: 1 },
  { id: "g", fr: "Sol majeur", en: "G major", sf: 1, mi: 0 },
  { id: "em", fr: "Mi mineur", en: "E minor", sf: 1, mi: 1 },
  { id: "d", fr: "Ré majeur", en: "D major", sf: 2, mi: 0 },
  { id: "bm", fr: "Si mineur", en: "B minor", sf: 2, mi: 1 },
  { id: "a", fr: "La majeur", en: "A major", sf: 3, mi: 0 },
  { id: "f#m", fr: "Fa dièse mineur", en: "F sharp minor", sf: 3, mi: 1 },
  { id: "e", fr: "Mi majeur", en: "E major", sf: 4, mi: 0 },
  { id: "c#m", fr: "Do dièse mineur", en: "C sharp minor", sf: 4, mi: 1 },
  { id: "b", fr: "Si majeur", en: "B major", sf: 5, mi: 0 },
  { id: "g#m", fr: "Sol dièse mineur", en: "G sharp minor", sf: 5, mi: 1 },
  { id: "f#", fr: "Fa dièse majeur", en: "F sharp major", sf: 6, mi: 0 },
  { id: "d#m", fr: "Ré dièse mineur", en: "D sharp minor", sf: 6, mi: 1 },
  { id: "c#", fr: "Do dièse majeur", en: "C sharp major", sf: 7, mi: 0 },
  { id: "a#m", fr: "La dièse mineur", en: "A sharp minor", sf: 7, mi: 1 },
] as const;
