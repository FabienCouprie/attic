// types/ponts-des-pages.ts — Ce que le processus principal envoie à ses deux pages, et ce qu'elles
// lui demandent : la fenêtre du journal et la boîte.
//
// UNE SEULE DÉCLARATION, LUE DES DEUX CÔTÉS. Le principal (`fenetre-journal.cjs`, `boite-attic.cjs`,
// `journal-plantages.cjs`) compose ces formes, leurs préchargements les laissent passer, et
// `public/journal.js` et `public/boite.js` les lisent. Entre les deux, l'IPC ne porte aucun type : un
// champ renommé d'un seul côté donnait une page vide, sans une erreur. `tsc -b` le voit maintenant.
//
// HORS DE `public/`, dont tout le contenu est copié dans l'application construite. EN `.ts` ET NON EN
// `.d.ts` : `skipLibCheck` ne relit pas les `.d.ts`, et un nom de type mal écrit y deviendrait `any`.

/** Les niveaux d'une entrée, du plus grave au plus bavard. */
export type NiveauDuJournal = "erreur" | "avertissement" | "info" | "detail";

/** Les deux thèmes de la page d'Attic. */
export type ThemeDAttic = "violet" | "black";

/** Une entrée du journal des plantages. */
export interface EntreeDuJournal {
  /** Son numéro d'arrivée, unique dans la séance. */
  n: number;
  /** L'heure, en ISO 8601. */
  t: string;
  niveau: NiveauDuJournal;
  source: string;
  /** La phrase telle qu'elle a été écrite au moment, dans la langue d'alors. */
  message: string;
  /** La clé et les valeurs qui permettent de la redire dans une autre langue. */
  cle?: string;
  valeurs?: Record<string, unknown>;
  pile?: string;
  /** Relue de la séance précédente. */
  anterieure?: boolean;
}

/** La réponse à `journal:etat`. */
export interface EtatDuJournal {
  langue: string;
  theme: ThemeDAttic;
  textes: Record<string, string>;
  niveaux: NiveauDuJournal[];
  entrees: EntreeDuJournal[];
}

/**
 * Les canaux de la page du journal, et d'elle seule. Les deux que la barre d'outils emploie, `journal:ouvrir`
 * et `journal:suivre`, sont dans `canaux-de-l-application.ts`.
 */
export interface CanauxDuJournal {
  /** `null` quand l'appel ne vient pas de la fenêtre du journal. */
  "journal:etat": () => EtatDuJournal | null;
  "journal:ouvrir-dossier": () => void;
  "journal:copier": (texte: string) => void;
  /**
   * Demande, puis efface. Rend le numéro jusqu'auquel tout est effacé ; `null` quand rien ne l'est : question
   * annulée ou déjà posée, disque qui refuse, appel venu d'ailleurs.
   */
  "journal:vider": () => number | null;
}

/** `window.journal`, posé par `preload-journal.cjs`. Les abonnements rendent de quoi s'en défaire. */
export interface PontDuJournal {
  /** `null` quand l'appel ne vient pas de la fenêtre du journal. */
  etat(): Promise<EtatDuJournal | null>;
  surEntree(rappel: (entree: EntreeDuJournal) => void): () => void;
  surTheme(rappel: (theme: ThemeDAttic) => void): () => void;
  ouvrirDossier(): Promise<void>;
  copier(texte: string): Promise<void>;
  /** Le numéro jusqu'auquel tout est effacé, ou `null` quand rien ne l'est. */
  vider(): Promise<number | null>;
}

/** La réponse à `boite:etat`. */
export interface EtatDeLaBoite {
  langue: "fr" | "en";
  theme: ThemeDAttic;
  genre: "warning" | "error";
  message: string;
  detail: string;
  boutons: string[];
  /** L'indice du bouton qui a le focus à l'ouverture. */
  defaut: number;
  /** L'indice du bouton que vaut Échap. */
  annuler: number;
}

/** Les canaux de la boîte, et d'elle seule. */
export interface CanauxDeLaBoite {
  /** `null` quand l'appel ne vient pas d'une boîte ouverte. */
  "boite:etat": () => EtatDeLaBoite | null;
  "boite:prete": (hauteur: number) => void;
  "boite:repondre": (bouton: number) => void;
}

/** `window.boite`, posé par `preload-boite.cjs`. */
export interface PontDeLaBoite {
  /** `null` quand l'appel ne vient pas d'une boîte ouverte. */
  etat(): Promise<EtatDeLaBoite | null>;
  /** La page est peinte, à cette hauteur en pixels : elle peut paraître. */
  prete(hauteur: number): Promise<void>;
  repondre(bouton: number): Promise<void>;
}
