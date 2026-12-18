// audio/metadonnees-champs.ts — Les libellés des métadonnées, et ceux qu'on sait écrire.
//
// LES LIBELLÉS SONT PARTAGÉS entre le lecteur (`metadonnees-audio.ts`, qui les affiche) et
// l'écrivain (`ecrire-metadonnees-audio.ts`, qui les relit depuis le texte corrigé). Les recopier
// d'un côté aurait fait diverger, en silence, le texte que le lecteur rend et celui que l'écrivain
// reconnaît.
//
// UNE LIGNE DU TEXTE PORTE « Libellé : valeur », dans l'une ou l'autre langue. Seuls les champs
// qui ont une destination dans le conteneur sont écrits : RIFF `LIST/INFO` (WAV), bloc `bext`
// (WAV BWF) et trames ID3v2 (MP3, et bloc `id3 ` d'un WAV). Les lignes techniques du lecteur
// (format, fréquence, durée, débit, pochette, sonie, champs iXML sans équivalent d'écriture)
// restent ignorées : un fichier n'écrit pas sa durée dans une étiquette.

import { nettoyerTexte } from "./metadonnees-id3";

/** Les libellés affichés par le lecteur, dans l'ordre des deux langues. */
export const LIBELLES_METADONNEES: Record<string, [string, string]> = {
  format: ["Format", "Format"],
  encodage: ["Encodage", "Encoding"],
  frequence: ["Fréquence", "Sample rate"],
  canaux: ["Canaux", "Channels"],
  profondeur: ["Profondeur", "Bit depth"],
  duree: ["Durée", "Duration"],
  debit: ["Débit", "Bitrate"],
  debitMoyen: ["Débit moyen", "Average bitrate"],
  etiquette: ["Étiquette", "Tag"],
  titre: ["Titre", "Title"],
  artiste: ["Artiste", "Artist"],
  artisteAlbum: ["Artiste de l'album", "Album artist"],
  album: ["Album", "Album"],
  annee: ["Année", "Year"],
  genre: ["Genre", "Genre"],
  piste: ["Piste", "Track"],
  disque: ["Disque", "Disc"],
  compositeur: ["Compositeur", "Composer"],
  commentaire: ["Commentaire", "Comment"],
  logiciel: ["Logiciel", "Software"],
  copyright: ["Copyright", "Copyright"],
  editeur: ["Éditeur", "Publisher"],
  bpm: ["BPM", "BPM"],
  langue: ["Langue", "Language"],
  sousTitre: ["Sous-titre", "Subtitle"],
  groupe: ["Groupe", "Group"],
  chefOrchestre: ["Chef d'orchestre", "Conductor"],
  remixeur: ["Remixeur", "Remixer"],
  artisteOriginal: ["Artiste original", "Original artist"],
  encodeur: ["Encodeur", "Encoder"],
  parolier: ["Parolier", "Lyricist"],
  isrc: ["ISRC", "ISRC"],
  albumSortie: ["Album de sortie", "Release album"],
  titreSortie: ["Titre de sortie", "Release title"],
  humeur: ["Humeur", "Mood"],
  pochette: ["Pochette", "Cover"],
  description: ["Description", "Description"],
  origine: ["Origine", "Originator"],
  referenceOrigine: ["Référence d'origine", "Originator reference"],
  dateOrigine: ["Date d'origine", "Origination date"],
  heureOrigine: ["Heure d'origine", "Origination time"],
  umid: ["UMID", "UMID"],
  historique: ["Historique de codage", "Coding history"],
  sonie: ["Sonie", "Loudness"],
  note: ["Note", "Note"],
  uid: ["Identifiant", "File UID"],
  fichierOrigine: ["Nom d'origine", "Original filename"],
  fichierParent: ["Fichier parent", "Parent filename"],
  projet: ["Projet", "Project"],
  scene: ["Scène", "Scene"],
  prise: ["Prise", "Take"],
  bande: ["Bande", "Tape"],
  pistes: ["Pistes", "Tracks"],
  ingenieurs: ["Ingénieur", "Engineer"],
  ingenieur: ["Ingénieur", "Engineer"],
  sujet: ["Sujet", "Subject"],
  motsCles: ["Mots-clés", "Keywords"],
};

/** Où un champ textuel s'écrit : identifiant RIFF INFO, trame ID3, champ du bloc bext. */
export interface ChampEcrit {
  cle: string;
  /** Identifiant de sous-bloc `LIST/INFO` d'un WAV. */
  info?: string;
  /** Trame ID3v2 principale, écrite pour un MP3 et pour le bloc `id3 ` d'un WAV. */
  id3?: string;
  /** Autres trames que ce champ remplace, quand plusieurs portent la même information. */
  id3Remplaces?: readonly string[];
  /** Champ du bloc `bext` d'un WAV BWF. */
  bext?: "description" | "origine" | "referenceOrigine" | "dateOrigine" | "heureOrigine" | "historique";
}

/** Les champs dont le texte peut modifier la valeur. Les autres lignes sont ignorées. */
export const CHAMPS_ECRITS: readonly ChampEcrit[] = [
  { cle: "titre", info: "INAM", id3: "TIT2" },
  { cle: "artiste", info: "IART", id3: "TPE1" },
  { cle: "artisteAlbum", id3: "TPE2" },
  { cle: "album", info: "IPRD", id3: "TALB" },
  { cle: "annee", info: "ICRD", id3: "TDRC", id3Remplaces: ["TYER", "TYE"] },
  { cle: "genre", info: "IGNR", id3: "TCON" },
  { cle: "piste", info: "ITRK", id3: "TRCK" },
  { cle: "disque", id3: "TPOS" },
  { cle: "compositeur", info: "IMUS", id3: "TCOM" },
  { cle: "commentaire", info: "ICMT", id3: "COMM" },
  { cle: "logiciel", info: "ISFT", id3: "TSSE" },
  { cle: "copyright", info: "ICOP", id3: "TCOP" },
  { cle: "editeur", id3: "TPUB" },
  { cle: "bpm", id3: "TBPM" },
  { cle: "langue", id3: "TLAN" },
  { cle: "sousTitre", id3: "TIT3" },
  { cle: "groupe", id3: "TIT1" },
  { cle: "chefOrchestre", id3: "TPE3" },
  { cle: "remixeur", id3: "TPE4" },
  { cle: "artisteOriginal", id3: "TOPE" },
  { cle: "encodeur", id3: "TENC" },
  { cle: "parolier", id3: "TEXT" },
  { cle: "isrc", id3: "TSRC" },
  { cle: "albumSortie", id3: "TSOA" },
  { cle: "titreSortie", id3: "TSOT" },
  { cle: "humeur", id3: "TMOO" },
  { cle: "sujet", info: "ISBJ" },
  { cle: "motsCles", info: "IKEY" },
  { cle: "ingenieur", info: "IENG" },
  { cle: "description", bext: "description" },
  { cle: "origine", bext: "origine" },
  { cle: "referenceOrigine", bext: "referenceOrigine" },
  { cle: "dateOrigine", bext: "dateOrigine" },
  { cle: "heureOrigine", bext: "heureOrigine" },
  { cle: "historique", bext: "historique" },
];

export const CHAMPS_PAR_CLE: ReadonlyMap<string, ChampEcrit> =
  new Map(CHAMPS_ECRITS.map((c) => [c.cle, c]));

function normaliserLibelle(texte: string): string {
  return texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Le libellé, français ou anglais, ramené à la clé canonique du champ. */
const LIBELLE_VERS_CLE = new Map<string, string>();
for (const c of CHAMPS_ECRITS) {
  const labels = LIBELLES_METADONNEES[c.cle];
  if (!labels) continue;
  LIBELLE_VERS_CLE.set(normaliserLibelle(labels[0]), c.cle);
  LIBELLE_VERS_CLE.set(normaliserLibelle(labels[1]), c.cle);
}

/**
 * Relit les lignes « Libellé : valeur » du texte.
 *
 * Une ligne vide, une ligne sans deux-points, un libellé technique ou inconnu et une valeur vide
 * sont ignorés : le champ correspondant reste tel qu'il était dans le fichier. Deux lignes pour le
 * même champ gardent la dernière.
 */
export function lireChampsMetadonnees(texte: string): Map<string, string> {
  const lus = new Map<string, string>();
  for (const ligne of texte.split(/\r?\n/)) {
    const sep = ligne.indexOf(":");
    if (sep <= 0) continue;
    const cle = LIBELLE_VERS_CLE.get(normaliserLibelle(ligne.slice(0, sep)));
    if (!cle) continue;
    const valeur = nettoyerTexte(ligne.slice(sep + 1));
    if (!valeur) continue;
    lus.set(cle, valeur);
  }
  return lus;
}

/** Les champs qui ont une destination dans ce format, dans l'ordre de `CHAMPS_ECRITS`. */
export function champsApplicables(
  format: "WAV" | "MP3", champs: ReadonlyMap<string, string>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const c of CHAMPS_ECRITS) {
    const v = champs.get(c.cle);
    if (v === undefined) continue;
    if (format === "WAV" ? !(c.info || c.id3 || c.bext) : !c.id3) continue;
    out.set(c.cle, v);
  }
  return out;
}
