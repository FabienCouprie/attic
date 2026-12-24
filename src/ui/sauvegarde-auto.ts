// ui/sauvegarde-auto.ts — Quand la sauvegarde automatique doit écrire, et quand non.
//
// Une sauvegarde toutes les 30 s existait déjà quand un fichier de projet est ouvert,
// mais elle ne se déclenchait quasiment jamais pendant qu'on travaille : son minuteur
// était monté par un effet dépendant de la fonction de sauvegarde, dont l'identité change
// à chaque rendu. Chaque modification du graphe relançait donc le compte à zéro. Mesuré
// dans l'application : dix changements de paramètre espacés de dix secondes, cent une
// secondes de travail, aucune écriture — alors qu'au repos, elle écrivait bien au bout
// de trente secondes. Autrement dit, elle sauvegardait quand on ne faisait rien.
//
// Le minuteur est désormais monté une fois par fichier, et cette fonction décide, à
// chaque battement, s'il y a lieu d'écrire.

export const PERIODE_SAUVEGARDE_MS = 30_000;

/** Clé de préférence : la bascule de la barre d'outils, groupe Fichier. */
export const CLE_PREFERENCE = "attic-sauvegarde-auto";

/** Activée par défaut : c'est le comportement historique, et le plus sûr. */
export function lirePreference(stockage?: Pick<Storage, "getItem">): boolean {
  try {
    const s = stockage ?? (typeof localStorage !== "undefined" ? localStorage : undefined);
    return s?.getItem(CLE_PREFERENCE) !== "0";
  } catch {
    return true;
  }
}

export type DecisionSauvegarde =
  /** L'utilisateur a coupé la sauvegarde automatique. */
  | "desactivee"
  /** Aucun fichier de projet : l'en-cours ne va nulle part, on ne sauvegarde rien. */
  | "sans-fichier"
  /** Pas d'écriture directe possible (mode web) : écrire ouvrirait un téléchargement. */
  | "sans-ecriture-directe"
  /** Rien n'a changé depuis la dernière écriture : ne pas toucher au fichier. */
  | "inchange"
  /**
   * Le fichier ouvert est un exemple livré avec l'application : il ne s'écrase pas, décidé par
   * Fabien le 2026-12-01. ELLE S'EN ABSTIENT SANS RIEN DIRE : c'est elle qui réécrivait les exemples,
   * trente secondes après qu'on y avait touché, et le message de l'exemple est celui de
   * « Sauvegarder l'en-cours », qui ouvre « Enregistrer sous ». L'édition reste libre, et
   * l'en-cours garde le travail. Voir `electron/exemples-proteges.cjs`.
   */
  | "exemple-livre"
  | "a-ecrire"
  /**
   * L'écriture a été tentée et REFUSÉE — disque plein, fichier verrouillé, dossier hors des
   * racines du pont. Le contenu n'est pas tenu pour écrit, si bien que le battement suivant
   * réessaie. Relevé le 2026-10-27 : le refus était ignoré, le contenu marqué comme écrit, et la
   * sauvegarde automatique ne réessayait jamais.
   */
  | "echec"
  /**
   * Le fichier a changé hors de cette fenêtre depuis qu'elle l'a lu ou écrit : une autre fenêtre ou
   * un autre programme l'a écrit. Rien ne s'écrit, pour ne pas effacer ce changement, et l'avis
   * demande quoi faire (D20-A). Décidée par `hooks/usePersistance.ts`, qui seul relit le disque.
   */
  | "change-ailleurs"
  /**
   * La fenêtre a quitté ce fichier pendant qu'on attendait le disque, ou un projet est en train de le
   * remplacer à l'écran : rien ne se note du graphe d'avant sur celui d'après. Voir `ui/fichier-tenu.ts`.
   */
  | "fichier-quitte";

export function decisionSauvegardeAuto(etat: {
  /** La bascule de la barre d'outils. Absente : active, comme avant qu'elle existe. */
  active?: boolean;
  cheminFichier?: string | null;
  ecritureDirecte: boolean;
  /** Ce qu'on écrirait. Avec `rendu`, c'est le projet SANS ce que l'affichage pose : voir `contenuEtRendu`. */
  json: string;
  /** Ce que le fichier courant porte déjà : écrit en dernier, ou ouvert. */
  dernierJson?: string | null;
  /** Ce que l'affichage pose à l'instant, et ce que le fichier en porte. Absents : cela ne se compare pas. */
  rendu?: string;
  dernierRendu?: string;
  /** Le fichier est un exemple livré, d'après le pont. Absent : il n'en est pas un. */
  exempleLivre?: boolean;
}): DecisionSauvegarde {
  // Coupée, elle l'est pour de bon : ni au battement, ni à la fermeture. « Désactiver la
  // sauvegarde automatique » ne peut pas vouloir dire « sauf une fois de temps en temps ».
  if (etat.active === false) return "desactivee";
  if (!etat.cheminFichier) return "sans-fichier";
  // Sans `ecrireFichier`, sauvegarder passerait par un dialogue ou un téléchargement :
  // une sauvegarde automatique doit rester invisible, ou ne pas avoir lieu.
  if (!etat.ecritureDirecte) return "sans-ecriture-directe";
  if (etat.dernierJson === undefined || etat.dernierJson === null || etat.json !== etat.dernierJson) return saufUnExemple(etat);
  // LE PROJET N'A PAS BOUGÉ, RESTE CE QUE L'AFFICHAGE POSE : la vue, et la taille des nœuds. Une vue
  // déplacée ou une note agrandie s'écrivent, comme avant. Mais pour un fichier qu'on vient d'ouvrir,
  // rien de cela n'est connu : la vue se pose après le graphe, un fichier qui n'en porte pas est
  // cadré, et chaque nœud reçoit la taille que son rendu mesure. Inconnu, cela ne fait rien écrire.
  if (etat.rendu === undefined || etat.dernierRendu === undefined) return "inchange";
  return etat.rendu === etat.dernierRendu ? "inchange" : saufUnExemple(etat);
}

/**
 * Ce qu'on écrirait, sauf sur un exemple livré, qui ne s'écrase pas, quoi qu'on y ait touché.
 *
 * LES DEUX GARDES SE COMPLÈTENT. « Inchangé » épargne un projet que personne n'a touché, exemple ou
 * non ; celui-ci épargne un exemple qu'on a modifié, que la sauvegarde automatique aurait écrit.
 */
function saufUnExemple(etat: { exempleLivre?: boolean }): DecisionSauvegarde {
  return etat.exempleLivre ? "exemple-livre" : "a-ecrire";
}

/**
 * Un projet à écrire, coupé en deux : ce qu'il contient, et ce que l'affichage y pose de lui-même.
 *
 * CE QUE L'AFFICHAGE POSE : la vue du canevas, et la largeur et la hauteur de chaque nœud de la
 * racine. `AtelierNode.tsx` recopie sur un nœud la taille que son rendu mesure, au montage puis à
 * chaque changement de son contenu ; mesuré dans l'application le 2026-12-06, un nœud ouvert sans
 * taille recevait 316 × 101 moins de 200 ms après l'ouverture, sans que personne y touche.
 *
 * LES DEUX SE COMPARENT À PART depuis ce jour. La sauvegarde automatique comparait le texte entier à
 * ce qu'elle avait écrit en dernier, et l'import ne lui disait rien de ce qu'il ouvrait : trente
 * secondes après l'ouverture, ou à la fermeture, elle réécrivait le fichier sans que personne y ait
 * touché. L'ouverture note désormais le contenu du projet ; ce que l'affichage pose reste inconnu
 * jusqu'au premier battement, qui le retient sans écrire.
 */
export function contenuEtRendu(json: string): { contenu: string; rendu: string } {
  const projet = JSON.parse(json) as Record<string, unknown>;
  const noeuds = Array.isArray(projet.nodes) ? projet.nodes as Record<string, unknown>[] : [];
  const tailles = noeuds.map((n) => {
    const taille = [n.id, n.width ?? null, n.height ?? null];
    delete n.width;
    delete n.height;
    return taille;
  });
  const rendu = JSON.stringify({ vue: projet.viewport ?? null, tailles });
  delete projet.viewport;
  return { contenu: JSON.stringify(projet), rendu };
}

/** Ce que le fichier courant porte déjà. Sans `rendu` : ouvert, et ce que l'affichage pose pas encore relevé. */
export interface DejaEcrit { contenu: string; rendu?: string }

/**
 * L'en-cours à écrire, marqué `fichierAJour` quand son fichier porte déjà ce qu'il contient.
 *
 * LA SÉANCE REPRISE AU LANCEMENT SUIVANT EN A BESOIN. L'en-cours revient avec son fichier, et la
 * sauvegarde automatique ne savait rien de ce que ce fichier portait : elle l'écrivait au premier
 * battement. Mesuré dans l'application le 2026-12-06, une fois l'ouverture corrigée : un projet de
 * format 99, ouvert puis refermé sans y toucher, revenait au format 1 trente secondes après le
 * lancement suivant, sans le champ que cette version ne lit pas.
 *
 * LA MARQUE VOYAGE DANS L'EN-COURS, et non à côté : elle parle de ce graphe-là, et deux fenêtres
 * écrivent chacune le leur. Un en-cours qui porte du travail pas encore écrit ne la reçoit pas, et
 * le premier battement l'écrit comme avant ; un en-cours d'une version antérieure non plus.
 */
export function enCoursMarque<T extends object>(encours: T, contenu: string, fichier: string | null, deja: DejaEcrit | null): T {
  return fichier && deja && contenu === deja.contenu ? { ...encours, fichierAJour: true } : encours;
}

/** Un en-cours relu dit-il que son fichier porte déjà ce qu'il contient ? Voir `enCoursMarque`. */
export const fichierDejaAJour = (encours: unknown): boolean =>
  typeof encours === "object" && encours !== null && (encours as { fichierAJour?: unknown }).fichierAJour === true;
