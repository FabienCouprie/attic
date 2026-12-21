// audio/sequence.ts — Des notes qui passent d'un nœud à l'autre sans traverser un octet.
//
// POURQUOI CE TYPE DE FLUX EXISTE. Entre deux nœuds, des notes ne voyageaient que sous la forme
// d'un fichier `.mid`. Le numéro de note y est un octet : une hauteur qui ne tombe pas sur un
// demi-ton n'y entre pas. Mesuré dans `audio/microtons.test.ts` : 69,9 ressort à 69. Le calcul
// interne d'un nœud, lui, est continu de bout en bout, de la conversion en fréquence jusqu'au
// rendu. Le microton vivait donc à l'intérieur d'un nœud et mourait au premier câble.
//
// C'EST CE QUI EMPÊCHAIT D'HÉBERGER L'HARMONIE SPECTRALE, l'intonation juste et les profils
// mélodiques : chacune de ces fonctions rend des hauteurs qui ne sont pas des demi-tons, et deux
// d'entre elles mises à la suite ne composeraient pas. Voir `COMPOSITION-ASSISTEE.md`.
//
// CE N'EST PAS UN PASSAGE AUX MIDICENTS. La convention d'OpenMusic, où le do central vaut 6000,
// supposerait de multiplier par cent toute hauteur du dépôt. Elle est inutile ici : le champ est
// déjà un nombre à virgule, et `440 × 2^((n − 69) / 12)` accepte 69,5 sans rien changer. Ce qui
// manquait n'était pas une unité, c'était un tuyau.
//
// CE N'EST PAS NON PLUS UNE NOTATION, ET LE NOM LE DIT. Une première version appelait ce flux
// « partition », ce que Fabien a relevé : le mot désignait déjà quatre ports Csound portant un
// texte au format `sco`, et deux ports homonymes de couleurs différentes se seraient côtoyés dans
// la palette. Il promettait en outre ce que l'objet ne tient pas. Rien n'est écrit ni dessiné ici :
// la notation est ce que font MusicXML, ABC et la gravure, au bord de la chaîne. Ce qui circule est
// un convoi d'événements.
//
// CE QU'IL NE LIBÈRE PAS ENCORE. La hauteur est continue et le temps aussi, mais l'objet reste une
// suite d'événements DISCRETS : une note a un début, une fin, et une hauteur fixe pendant toute sa
// durée. Ni glissando, ni trajectoire, ni portamento. Une hauteur qui bouge pendant la note
// demanderait une courbe par note, et c'est un autre chantier.
//
// POURQUOI UN ENREGISTREMENT ET NON UN SIMPLE TABLEAU. Le tempo ne se déduit pas de notes dont les
// temps sont en secondes, et il faut le connaître pour graver. Un enregistrement laisse en outre la
// place aux arbres rythmiques, qui viendront à côté des notes et non à leur place.

import type { Note } from "./note";

export interface Sequence {
  /** Les notes, hauteurs en demi-tons, fractions comprises, temps en secondes. */
  notes: Note[];
  /**
   * Le tempo, en noires par minute, quand il est connu.
   *
   * Il ne sert pas à jouer — les temps sont absolus — mais à écrire : sans lui, une gravure ne
   * sait pas si une note d'une seconde est une noire ou une blanche.
   */
  tempo?: number;
  /**
   * La durée voulue, en secondes, quand elle dépasse la fin de la dernière note.
   *
   * UNE PIÈCE NE FINIT PAS FORCÉMENT SUR UNE NOTE, et c'est ce que la séquence ne savait pas dire.
   * Un rythme qui se termine par un silence — `(4/4 (1 1 1 -1))` — a quatre temps, dont le dernier
   * muet ; sa dernière note s'arrête pourtant au troisième. Le rendu, qui calculait sa longueur sur
   * elle, produisait **1,5 seconde au lieu de 2**, mesuré sur quatre arbres. Le silence final
   * disparaissait du son sans que rien ne le signale, ce qui casse un enchaînement et une boucle.
   *
   * ABSENTE, LA DURÉE RESTE CELLE DE LA DERNIÈRE NOTE : le champ est facultatif, et tout ce qui
   * produisait des séquences avant lui continue de se comporter comme avant.
   */
  duree?: number;
  /** Un titre, quand le nœud qui l'a produite en connaît un. */
  titre?: string;
  /**
   * L'écriture mesurée de ces notes, en notation de listes, quand elle est connue.
   *
   * C'EST LE RÉGIME PULSÉ, À CÔTÉ DU LINÉAIRE ET NON À SA PLACE. Les temps restent en secondes et
   * rien de ce qui existait ne change ; l'arbre dit en plus ce qu'une suite de durées ne peut pas
   * dire, qu'un tiers de temps est un triolet et non un arrondi. Il voyageait jusqu'ici sur un port
   * de texte séparé, qu'il fallait garder en phase avec les notes à la main.
   *
   * IL NE SE POSE ET NE SE LIT QUE PAR `audio/voix.ts`, qui vérifie qu'il décrit encore ces notes.
   * Une transformation qui déplace une attaque le rend caduc, et un arbre caduc gravé tel quel
   * donne une partition fausse qui paraît juste.
   */
  arbre?: string;
  /**
   * Ce que chaque voix porte de plus que ses notes : son nom, et son écriture mesurée.
   *
   * L'APPARTENANCE EST SUR LA NOTE, CE TABLEAU NE PORTE QUE LE RESTE. Savoir quelles notes forment
   * la deuxième voix se lit dans les notes elles-mêmes ; ce qui ne peut pas s'y loger est ce qui
   * vaut pour la voix entière, un nom de portée et un arbre rythmique. Absent, la séquence est
   * d'une seule voix et `arbre` la décrit, ce qui reste le cas ordinaire.
   */
  voix?: InfoVoix[];
}

/** Ce qu'une voix porte en propre. */
export interface InfoVoix {
  /** Le numéro que les notes de cette voix portent. */
  numero: number;
  /** Le nom de la portée, quand on en connaît un. */
  nom?: string;
  /** L'écriture mesurée de cette seule voix, en notation de listes. */
  arbre?: string;
  /**
   * L'instrument de la voix, par son programme General MIDI, de 0 à 127. Un corpus d'apprentissage en a
   * besoin (`audio/apprentissage/`) ; les autres traitements l'ignorent.
   */
  programme?: number;
  /** La voix est une batterie : ses hauteurs désignent des tambours, et non des notes. */
  batterie?: boolean;
}

/**
 * Reconnaît une séquence à l'entrée d'un nœud.
 *
 * UN PORT REND `unknown`, ET IL FAUT VÉRIFIER. Les autres types se reconnaissent par leur classe,
 * `AudioBuffer` ou `File` ; un enregistrement ordinaire n'en a pas. La vérification porte donc sur
 * la forme, et elle est stricte sur ce dont la suite dépend : un tableau, et des notes dont les
 * quatre champs sont des nombres. Une note dont la hauteur serait `NaN` passerait ce contrôle et
 * casserait plus loin, d'où le refus explicite.
 */
export function estSequence(valeur: unknown): valeur is Sequence {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return false;
  const s = valeur as Sequence;
  if (!Array.isArray(s.notes)) return false;
  if (s.tempo !== undefined && !Number.isFinite(s.tempo)) return false;
  if (s.arbre !== undefined && typeof s.arbre !== "string") return false;
  return s.notes.every((n) =>
    n !== null && typeof n === "object"
    && Number.isFinite(n.note) && Number.isFinite(n.velocite)
    && Number.isFinite(n.debut) && Number.isFinite(n.fin));
}

/**
 * La durée qu'il faut pour tout entendre, silence final compris.
 *
 * C'est la fin de la dernière note, OU la durée voulue si elle va plus loin. Prendre la seule
 * dernière note perdait le silence sur lequel une pièce se termine.
 */
export function dureeSequence(s: Sequence): number {
  return Math.max(s.duree ?? 0, s.notes.reduce((m, n) => Math.max(m, n.fin), 0));
}

/**
 * Combien de notes ne tombent pas sur un demi-ton.
 *
 * Sert à le DIRE dans un message : une sortie MIDI les porte par le pitch bend depuis le 2026-12-05,
 * et elle les arrondissait auparavant.
 */
export function compterMicrotons(s: Sequence): number {
  return s.notes.filter((n) => !Number.isInteger(n.note)).length;
}
