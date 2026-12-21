// audio/corpus.ts — Un corpus : des pièces à voix, chacune avec sa source et sa tonalité lue.
//
// CE QUI MANQUAIT. Aucun flux ne portait plusieurs séquences : une boucle par créneaux les fondait en
// une seule, une boucle de collection n'écrivait que du son. Apprendre une harmonie demande des
// pièces séparées, chacune avec ses voix, et de quoi les ramener à une même tonalité.
//
// UNE PIÈCE GARDE SES VOIX DANS SA SÉQUENCE, voix par voix (`Note.voix` et `Sequence.voix`), comme
// toute séquence du dépôt. Le corpus n'ajoute que ce qui vaut pour la pièce entière : d'où elle vient,
// et dans quelle tonalité elle est, quand on l'a lue.
//
// CE MODULE EST PUR : la tonalité se lit ailleurs (`audio/corpus-tonalite.ts`), parce que son calcul
// passe par `audio/accords.ts`, qui touche à `AudioBuffer`.

import { estSequence, type Sequence } from "./sequence";
import type { ModeChoral } from "./choral-regles";

/**
 * Le mode d'une tonalité lue : ceux du juge des chorals. Les trois modes anciens ne se lisent que
 * dans ce que la pièce écrit (`audio/corpus-mode.ts`) ; l'estimation sur les notes ne rend que le
 * majeur et le mineur.
 */
export type ModeLu = ModeChoral;

/** Une tonalité, et d'où on la tient. */
export interface TonaliteLue {
  /** Classe de hauteur de la tonique, 0 = do ; en mode ancien, la finale. */
  tonique: number;
  mode: ModeLu;
  /**
   * `armure` : écrite dans la pièce, ou lue sur son armure et sa finale ; `notes` : estimée sur les
   * durées par classe de hauteur.
   */
  origine: "armure" | "notes";
}

/** Une pièce du corpus. */
export interface PieceDuCorpus {
  sequence: Sequence;
  /** Le fichier lu, ou le nom donné à la pièce fabriquée. */
  source: string;
  tonalite: TonaliteLue | null;
  /**
   * La mesure écrite dans le fichier du corpus (« 4/4 », « 4/4, 3/4 » quand elle change), quand il
   * en porte une. Un style appris en a besoin pour écrire les barres et les temps.
   */
  metrique?: string;
  /**
   * Ce qu'on sait de la pièce, étiquette par étiquette : « genre » vaut « valse », « tempo » vaut
   * « lent ». Mesurées sur les notes (`audio/apprentissage/etiquettes.ts`) ou données par la personne.
   * C'est ce qu'un modèle apprend à lier aux mots d'une demande.
   */
  etiquettes?: Record<string, string>;
  /** Des façons de demander cette pièce, en mots ordinaires. */
  phrases?: string[];
  /** Les versions d'une même œuvre portent le même groupe, et un partage ne les sépare jamais. */
  groupe?: string;
  /** Le corpus d'où vient la pièce, quand plusieurs ont été réunis. */
  provenance?: string;
}

/** Un corpus : des pièces dans un ordre fixe, celui de la lecture ou de la fabrication. */
export interface Corpus {
  pieces: PieceDuCorpus[];
  /**
   * Présent quand le corpus est encore en fabrication : la passe d'une boucle qui n'est pas la
   * dernière rend les pièces faites jusqu'à elle. Ce qui coûte, un apprentissage, peut l'attendre.
   */
  enCours?: { piece: number; pieces: number };
  /** Le nom du corpus, quand il en a un : celui de son dossier, ou de sa fabrication. */
  nom?: string;
  /** La langue des étiquettes et des phrases. Absente, le français. */
  langue?: "fr" | "en";
  /** La part d'un corpus partagé que celui-ci est : ce qui sert à apprendre, à surveiller ou à éprouver. */
  part?: "apprentissage" | "validation" | "test";
}

export function estCorpus(valeur: unknown): valeur is Corpus {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return false;
  const pieces = (valeur as Corpus).pieces;
  return Array.isArray(pieces) && pieces.every((p) =>
    !!p && typeof p === "object" && typeof p.source === "string" && estSequence(p.sequence)
    && (p.tonalite === null || (typeof p.tonalite === "object" && Number.isInteger(p.tonalite.tonique))));
}

/** Le nombre de voix d'une pièce, lu sur ses notes. */
export function voixDeLaPiece(p: PieceDuCorpus): number {
  return new Set(p.sequence.notes.map((n) => n.voix ?? 0)).size;
}
