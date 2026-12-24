// ui/historique.ts — Instantanés de l'historique d'annulation (Ctrl+Z).
//
// POURQUOI PAS JSON
//
// L'historique copiait le graphe par JSON.parse(JSON.stringify(…)). C'est une copie
// profonde commode, mais JSON ne sait pas écrire un File, un Blob ni un AudioBuffer :
// il les réduit à `{}`. Un « Entrée audio » rétabli par Ctrl+Z revenait donc sans son
// fichier — nom affiché, lecteur présent, mais plus rien à décoder au lancement.
// Tant que Ctrl+Z ne rattrapait qu'une suppression de nœud, la perte passait
// inaperçue ; dès qu'il rattrape un canevas entier vidé, elle vide aussi les médias.
//
// Ici, les objets simples et les tableaux sont copiés en profondeur — l'instantané ne
// doit pas bouger quand l'état courant change —, les fonctions sont retirées comme le
// faisait JSON — undo rattache les gestionnaires —, et tout le reste est gardé tel
// quel, par référence : un File ou un AudioBuffer ne sont jamais modifiés en place,
// et c'est justement eux qu'il faut retrouver.

import { descendants, estSubstitution, type AreteG, type MetaComposant } from "../core";
import { CHAMPS_DE_SAISIE } from "../core/saisies";
import type { NiveauDeMeta } from "./niveaux-de-meta";

export interface ContexteHistorique<N, E> {
  /** Chemin de navigation dans les méta-composants. */
  pile: NiveauDeMeta[];
  /** Graphe racine mis de côté pendant qu'on est dans un méta-composant, sinon null. */
  racine: { nodes: N[]; edges: E[] } | null;
  /** Fichier de workflow ouvert, sinon null. */
  cheminFichier: string | null;
}

/** Ce qu'un instantané retient en plus du graphe, sans changer ni la navigation ni le fichier. */
export interface SuiteDeLInstantane {
  /**
   * Le niveau de méta-composant dont ce graphe vient : la pile de navigation, vide dans l'atelier.
   *
   * ═══ SANS LUI, CTRL+Z POSAIT LE GRAPHE D'UN NIVEAU À LA PLACE D'UN AUTRE (revue du 2026-12-24) ═══
   *
   * Un seul canevas montre l'atelier et l'intérieur de chaque outil, et l'historique n'a qu'une suite pour
   * tous. Un instantané qui ne dit pas d'où il vient passait pour celui du niveau affiché : poser un nœud,
   * ouvrir un outil, Ctrl+Z, et l'atelier s'écrivait dans l'outil au battement suivant. Ctrl+Z va donc
   * d'abord au niveau de l'entrée, puis la pose : voir `rejoindre` dans `hooks/useHistorique.ts`.
   */
  niveau?: readonly NiveauDeMeta[];
  /** Les outils que l'action retire du catalogue : Ctrl+Z, qui rend leurs nœuds, les y remet. */
  metas?: readonly MetaComposant[];
}

export interface EntreeHistorique<N = unknown, E = unknown> extends SuiteDeLInstantane {
  nodes: N[];
  edges: E[];
  /** Présent quand l'action a aussi changé la navigation ou le fichier : vider le canevas. */
  contexte?: ContexteHistorique<N, E>;
}

const estSimple = (v: object): boolean => {
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/** Copie profonde des objets simples et tableaux ; fonctions retirées ; le reste par référence. */
export function copierPourHistorique<T>(valeur: T, vus = new WeakMap<object, unknown>()): T {
  if (valeur === null || typeof valeur !== "object") return valeur;
  const objet = valeur as unknown as object;
  if (vus.has(objet)) return vus.get(objet) as T;
  if (Array.isArray(objet)) {
    const copie: unknown[] = [];
    vus.set(objet, copie);
    for (const element of objet) copie.push(typeof element === "function" ? undefined : copierPourHistorique(element, vus));
    return copie as unknown as T;
  }
  if (!estSimple(objet)) return valeur;
  const copie: Record<string, unknown> = {};
  vus.set(objet, copie);
  for (const [cle, v] of Object.entries(objet)) {
    if (typeof v === "function") continue;
    copie[cle] = copierPourHistorique(v, vus);
  }
  return copie as unknown as T;
}

export function instantane<N, E>(
  nodes: N[], edges: E[], contexte?: ContexteHistorique<N, E>, suite: SuiteDeLInstantane = {},
): EntreeHistorique<N, E> {
  return {
    nodes: copierPourHistorique(nodes),
    edges: copierPourHistorique(edges),
    ...copierPourHistorique(suite),
    ...(contexte ? { contexte: copierPourHistorique(contexte) } : {}),
  };
}

/** Empile en gardant au plus `max` entrées, les plus anciennes sortant d'abord. */
export function empiler<N, E>(pile: EntreeHistorique<N, E>[], entree: EntreeHistorique<N, E>, max: number): void {
  pile.push(entree);
  while (pile.length > max) pile.shift();
}

// ═══ CTRL+Y : LA SECONDE PILE ═══
//
// Demandé par Fabien le 2026-11-10, au point A6 de la revue d'architecture du 2026-10-31 : seul
// Ctrl+Z existait. Annuler pose l'instantané d'avant ; rétablir pose celui que l'annulation a
// remplacé, et c'est donc l'annulation qui le photographie, au moment où elle le quitte.
//
// UNE ACTION NEUVE EFFACE CE QUI SE RÉTABLISSAIT. Annuler deux pas puis agir ouvre une autre suite :
// rétablir l'ancienne écraserait ce qu'on vient de faire.
//
// LE CONTEXTE SUIT L'ENTRÉE. Une entrée qui porte la navigation et le fichier, celles du vidage du
// canevas et du fichier détaché, demande que l'état qu'elle remplace soit photographié avec les
// siens : sans eux, rétablir un vidage rendrait le canevas vide en gardant le fichier ouvert.
//
// CE QUE CES PILES NE VOIENT PAS, comme Ctrl+Z avant elles : un geste qui ne prend pas d'instantané,
// un réglage changé, un fichier chargé, un nœud déplacé. Il n'efface pas ce qui se rétablissait, et
// Ctrl+Y le recouvre, comme Ctrl+Z recouvre déjà ce qui a suivi l'instantané qu'il pose.

/** Ce que Ctrl+Z et Ctrl+Y se partagent : l'une se vide dans l'autre. */
export interface PilesHistorique<N = unknown, E = unknown> {
  annulation: EntreeHistorique<N, E>[];
  retablissement: EntreeHistorique<N, E>[];
}

export const pilesVides = <N = unknown, E = unknown>(): PilesHistorique<N, E> => ({ annulation: [], retablissement: [] });

/** L'instantané de l'état à l'écran, avec sa navigation et son fichier si `avecContexte`. */
export type EtatCourant<N, E> = (avecContexte: boolean) => EntreeHistorique<N, E>;

/** Une action annulable : son instantané s'empile, et ce qui avait été annulé ne se rétablit plus. */
export function noterAction<N, E>(piles: PilesHistorique<N, E>, entree: EntreeHistorique<N, E>, max: number): void {
  empiler(piles.annulation, entree, max);
  piles.retablissement.length = 0;
}

/**
 * D'une pile à l'autre : l'entrée à poser, l'état courant passant sur l'autre pile.
 *
 * SANS PLAFOND, ET RIEN NE DÉBORDE : une entrée ne passe sur l'autre pile qu'en échange de celle
 * qu'elle quitte, et une action neuve vide la seconde. La somme des deux reste donc sous le plafond
 * que `noterAction` tient sur la première.
 */
function basculer<N, E>(
  depuis: EntreeHistorique<N, E>[], vers: EntreeHistorique<N, E>[], courant: EtatCourant<N, E>,
): EntreeHistorique<N, E> | undefined {
  const entree = depuis.pop();
  if (!entree) return undefined;
  vers.push(courant(!!entree.contexte));
  return entree;
}

/** Ctrl+Z : l'entrée à poser, ou rien. L'état courant devient ce que Ctrl+Y rendra. */
export function annuler<N, E>(piles: PilesHistorique<N, E>, courant: EtatCourant<N, E>) {
  return basculer(piles.annulation, piles.retablissement, courant);
}

/** Ctrl+Y : l'entrée à poser, ou rien. L'état courant redevient ce que Ctrl+Z rendra. */
export function retablir<N, E>(piles: PilesHistorique<N, E>, courant: EtatCourant<N, E>) {
  return basculer(piles.retablissement, piles.annulation, courant);
}

// ═══ CE QUE POSER UNE ENTRÉE CHANGE AU CALCUL ═══
//
// DEMANDÉ PAR FABIEN LE 2026-12-12 : « corrige controle Z pendant un run ». Ctrl+Z et Ctrl+Y
// déclaraient le graphe entier abandonné (D2, décidé en P6). La passe en cours allait donc jusqu'au
// bout, processus compris, puis tout ce qu'elle disait était écarté, en silence, et le cache était
// vidé en entier. Annuler la pose d'un nœud qu'aucune passe n'exécutait perdait ainsi un run de
// plusieurs minutes, et le suivant refaisait tout. Fabien a choisi que Ctrl+Z vaille le geste qu'il
// défait : il ne remet à zéro que ce qu'il change, et ne coupe la passe que si elle exécute l'un de
// ces nœuds (`touche`, dans `ui/moteur/moteur.ts`).
//
// CE QUI CHANGE LE CALCUL D'UN NŒUD : être là ou non, ses saisies, et ses câbles d'entrée. Les saisies
// sont celles de la table de `core/saisies.ts`, toutes. Un nom ou une couleur rendus coupent donc une
// passe pour rien, mais une liste des saisies sans effet sur le calcul se tiendrait à la main, et son
// premier oubli servirait un résultat périmé. La place d'un nœud, sa bulle et ses ports montrés n'y
// entrent pas : ce sont des champs de structure. Les arêtes de substitution d'une bulle fermée non
// plus, que la passe écarte aussi (`core/preparation-passe.ts`).
//
// L'AVAL SE LIT DANS LES DEUX GRAPHES. Un câble que l'entrée retire ne relie plus son aval d'avant,
// dont le résultat dépendait pourtant du nœud changé.
//
// LA SOURCE D'UN CÂBLE CHANGÉ N'EST PAS TOUCHÉE. Ce qu'elle rend ne dépend de son aval que si elle a
// demandé si une sortie est branchée, et sa clé de cache le retient alors (`core/cache-execution.ts`) :
// la toucher couperait, pour un câble posé après elle, le nœud lent qui l'alimente.

/** Deux valeurs d'une saisie égales : objets simples et tableaux champ à champ, le reste par identité. */
function memeSaisie(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (!(Array.isArray(a) && Array.isArray(b)) && !(estSimple(a) && estSimple(b))) return false;
  const [ca, cb] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const cles = Object.keys(ca);
  return cles.length === Object.keys(cb).length
    && cles.every((k) => Object.prototype.hasOwnProperty.call(cb, k) && memeSaisie(ca[k], cb[k]));
}

type NoeudPose = { id: string; data?: Record<string, unknown> };
type GraphePose = { nodes: readonly NoeudPose[]; edges: readonly AreteG[] };

/**
 * Les nœuds dont poser `apres` à la place de `avant` change le calcul, avec leur aval dans les deux.
 *
 * Un nœud apparu ou disparu, un nœud dont une saisie diffère, la cible d'un câble réel posé ou retiré.
 */
export function ceQueChangeLaPose(avant: GraphePose, apres: GraphePose): Set<string> {
  const changes = new Set<string>();
  const donneesAvant = new Map(avant.nodes.map((n) => [n.id, n.data ?? {}]));
  for (const n of apres.nodes) {
    const ancien = donneesAvant.get(n.id);
    if (!ancien || [...CHAMPS_DE_SAISIE].some((c) => !memeSaisie(ancien[c], n.data?.[c]))) changes.add(n.id);
  }
  const restent = new Set(apres.nodes.map((n) => n.id));
  for (const n of avant.nodes) if (!restent.has(n.id)) changes.add(n.id);

  const reelles = (g: GraphePose) => g.edges.filter((a) => !estSubstitution(a));
  const cle = (a: AreteG) => JSON.stringify([a.source, a.sourceHandle ?? null, a.target, a.targetHandle ?? null]);
  const [ra, rb] = [reelles(avant), reelles(apres)];
  const [ka, kb] = [new Set(ra.map(cle)), new Set(rb.map(cle))];
  for (const a of ra) if (!kb.has(cle(a))) changes.add(a.target);
  for (const a of rb) if (!ka.has(cle(a))) changes.add(a.target);

  const touches = new Set(changes);
  for (const id of changes) for (const aretes of [ra, rb]) for (const d of descendants(id, aretes)) touches.add(d);
  return touches;
}
