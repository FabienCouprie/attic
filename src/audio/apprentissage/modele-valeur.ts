// audio/apprentissage/modele-valeur.ts — La valeur qui passe sur un câble « Modèle MIDI », et rien d'autre.
//
// UN MODÈLE EST À BLANC OU APPRIS, et c'est la même valeur. À blanc, il n'est qu'une forme et une graine :
// il ne sait rien, et n'a pas encore de mots, puisque les mots viennent du corpus. Appris, il porte ses
// poids, ses signes, et de quoi se présenter : ce qu'il a lu, ses courbes, ce que ses mots veulent dire.
//
// UN MODÈLE REÇU NE SE MODIFIE JAMAIS. « Apprentissage » travaille sur une copie : le modèle à blanc reste
// à blanc, et un modèle appris dont on repart reste ce qu'il était.
//
// AUCUN IMPORT, et c'est voulu : `types-domaine.ts` nomme cette valeur, et le garde de la frontière du
// moteur suit ses imports de proche en proche. Les modules qui calculent prennent leurs types ici.

export type Langue = "fr" | "en";

/** La forme d'un modèle : sa largeur, ses couches, ses têtes, et combien de signes il voit à la fois. */
export interface FormeModele {
  largeur: number;
  couches: number;
  tetes: number;
  contexte: number;
  /** Un transformeur probabiliste : il rend le jeu de chaque note par deux lois normales. Voir `jeu.ts`. */
  jeu?: true;
  /** Un transformeur variationnel : une idée de tant de nombres est tirée avant la première note. Voir `idee.ts`. */
  idee?: number;
}
export type TailleModele = "petite" | "moyenne" | "grande";

export interface Vocabulaire {
  /** Les signes, dans l'ordre de leurs numéros. */
  signes: string[];
  /** Les étiquettes de la fiche, dans l'ordre où elles s'écrivent. */
  cles: string[];
  /** Les nuances ne sont pas des signes : la force de chaque note est rendue par une loi normale. */
  jeu?: true;
}

/** Un juge d'étiquette libre : voir `juge.ts`. */
export interface Juge {
  cle: string;
  valeurs: string[];
  /** De quoi ramener chaque trait à la même échelle, puis un poids par trait et par valeur. */
  moyennes: number[];
  ecarts: number[];
  poids: number[][];
  /** La part des pièces de validation qu'il reconnaît ; `null` sans validation à lui montrer. */
  justesse: number | null;
}

/** Ce que chaque mot dit, et avec quelle sûreté : voir `lexique.ts`. */
export interface SensDUnMot { cle: string; valeur: string; surete: number }
export type Lexique = Record<string, SensDUnMot[]>;

export interface PointDeCourbe {
  pas: number;
  /** Les passes faites, avec leur fraction. */
  passe: number;
  secondes: number;
  apprentissage: number;
  validation: number;
  /** À combien près le jeu se prévoit à la validation : la force sur 127, le retard en pas de grille. */
  jeu?: { force: number; retard: number };
  /** Ce que l'idée d'une pièce de validation en dit, en bits. */
  idee?: number;
}

/** Pourquoi un apprentissage s'est arrêté : les passes faites, la validation qui remonte, ou la personne. */
export type Fin = "passes" | "remonte" | "arret";

/** Ce que l'optimiseur garde d'un pas à l'autre. */
export interface ReprisePoids { pas: number; m: Float32Array; v: Float32Array }

/** Tout ce qu'il faut pour reprendre, et le meilleur modèle trouvé jusque-là. */
export interface EtatDApprentissage {
  pas: number;
  secondes: number;
  courbe: PointDeCourbe[];
  meilleur: { pas: number; validation: number; poids: Float32Array } | null;
}
export interface Capture extends EtatDApprentissage { derniers: Float32Array; reprise: ReprisePoids }

/** Ce qu'un modèle a lu, et comment. */
export interface CarteDuModele {
  /** Le nom du corpus, et ce qu'on y a lu. */
  corpus: string;
  pieces: number;
  validation: number;
  /** L'empreinte de chaque pièce apprise ou surveillée : une pièce du test ne doit pas y être. */
  empreintes: string[];
  /** L'empreinte du corpus, de la forme et du modèle de départ : elle dit si une reprise a un sens. */
  identite: string;
  passes: number;
  secondes: number;
  fin: Fin;
  /** Le modèle dont celui-ci est parti, ou vide s'il part d'un modèle à blanc. */
  depart: string;
  carteGraphique: string;
  /** De combien varient la force et le retard des notes surveillées, pour un transformeur probabiliste. */
  variation?: { force: number; retard: number };
}

export interface ModeleAppris {
  vocabulaire: Vocabulaire;
  poids: Float32Array;
  /** Combien de signes il a appris à voir à la fois : au-delà, ses places n'ont jamais servi. */
  vus: number;
  langue: Langue;
  lexique: Lexique;
  juges: Juge[];
  courbe: PointDeCourbe[];
  meilleur: { pas: number; validation: number };
  carte: CarteDuModele;
}

export interface ModeleMidi {
  /** Vide pour un modèle à blanc. */
  nom: string;
  taille: TailleModele;
  forme: FormeModele;
  graine: number;
  appris: ModeleAppris | null;
}

/** Un modèle dont on sait qu'il a appris. */
export type ModeleQuiSait = ModeleMidi & { appris: ModeleAppris };

export function estModeleMidi(v: unknown): v is ModeleMidi {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const m = v as ModeleMidi;
  if (typeof m.nom !== "string" || !m.forme || !Number.isInteger(m.forme.largeur) || !Number.isInteger(m.forme.contexte)) return false;
  return m.appris === null || (!!m.appris && m.appris.poids instanceof Float32Array && Array.isArray(m.appris.vocabulaire?.signes));
}

export const saitQuelqueChose = (m: ModeleMidi): m is ModeleQuiSait => m.appris !== null;
