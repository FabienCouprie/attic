// ui/fenetre.ts — Ce qui appartient à UNE fenêtre : son graphe en cours et son fichier courant.
//
// ═══ LA SECONDE FENÊTRE HÉRITAIT DU DOCUMENT DE LA PREMIÈRE ═══
//
// Mesuré le 2026-10-29 sur le build, deux fenêtres ouvertes : la seconde s'ouvrait sur le graphe de
// la première ET sur son fichier, parce que toutes deux lisaient au montage les deux mêmes clés de
// `localStorage`. Les deux sauvegardes automatiques réécrivaient alors le même fichier à tour de
// rôle (la première à 6 s, la seconde à 20 s, la première à 66 s), et à la fermeture le graphe de
// la seconde n'était plus nulle part.
//
// ═══ LA RÈGLE, DÉCIDÉE PAR FABIEN ═══
//
// Une fenêtre ouverte par « Nouvelle fenêtre » naît sur un canevas vide, sans fichier courant, en
// développement comme sur le build. Le processus principal la marque par son adresse
// (`?fenetre=nouvelle`, voir `electron/fenetres.cjs`) ; elle seule le sait.
//
// ═══ L'EN-COURS PARTAGÉ EST SIGNÉ, ET LA FENÊTRE GARDE SA COPIE ═══
//
// L'en-cours de `localStorage` sert à la reprise au prochain lancement : il garde le graphe de qui a
// bougé en dernier, avec son fichier écrit DANS LE MÊME GESTE — séparés, la reprise rattachait le
// graphe d'une fenêtre au fichier de l'autre, et la sauvegarde automatique l'y aurait écrit. Il
// porte désormais l'identifiant de la fenêtre qui l'a écrit.
//
// RECHARGER UNE FENÊTRE LA RENDAIT AU DERNIER EN-COURS ÉCRIT PAR N'IMPORTE QUELLE FENÊTRE. Elle garde
// donc sa copie dans `sessionStorage`, qui lui est propre et survit à son rechargement : c'est la
// durée de vie d'un document ouvert. Rechargée, elle reprend sa copie QUAND L'EN-COURS PARTAGÉ EST
// SIGNÉ D'UNE AUTRE. Un en-cours sans signature est une semence — un spec qui pose un graphe puis
// recharge, une version antérieure — et il est repris tel quel, comme avant.

// UNE PRISE ÉCRITE AU FIL EST NOTÉE jusqu'à ce que l'en-cours de sa fenêtre porte son chemin : chaque
// écriture d'en-cours efface donc les notes qu'il rend inutiles. Voir `ui/prises-notees.ts`.
//
// ET CHAQUE FENÊTRE A SA REPRISE, que la relance rouvre (D60-A) : voir `ui/reprise-des-fenetres.ts`.
import { oublierLesPrisesConnues } from "./prises-notees";
import {
  choisirAuLancement, lesReprises, lireLaReprise, noterLaReprise, oublierLaReprise, PARAMETRE_REPRISE, reprisesActives, VALEUR_REPRISE,
  type StockageParcouru,
} from "./reprise-des-fenetres";

/** Le paramètre d'adresse posé par le processus principal ; `electron/fenetres.cjs` a le même. */
export const PARAMETRE_FENETRE = "fenetre";
export const VALEUR_NOUVELLE = "nouvelle";

export const CLE_ENCOURS = "attic-encours";
export const CLE_FICHIER = "attic-current-file-path";
/** L'identifiant de la fenêtre, gardé d'un rechargement à l'autre ; sa présence dit qu'on recharge. */
const CLE_ID = "attic-fenetre-id";

export type Stockage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface Demarrage {
  /** D'où vient ce que la fenêtre reprend. */
  origine: "lancement" | "nouvelle" | "rechargement" | "reprise";
  encours: string | null;
  fichier: string | null;
  /** L'identifiant de cette fenêtre, qui signe l'en-cours partagé. */
  id: string;
  /** Au lancement, les fenêtres de la séance précédente que celle-ci rouvre (D60-A). */
  autres?: readonly string[];
}

export interface SourcesDemarrage {
  /** `location.search` */
  recherche: string;
  /** Le type de la navigation qui a chargé la page : « reload » pour un rechargement. */
  navigation: string | undefined;
  partage: StockageParcouru | undefined;
  propre: Stockage | undefined;
  nouvelId?: () => string;
}

function lire(s: Stockage | undefined, cle: string): string | null {
  try { return s?.getItem(cle) ?? null; } catch { return null; }
}

/** La fenêtre qui a signé un en-cours, ou `null` s'il n'est pas signé. */
function signature(encours: string | null): string | null {
  if (!encours) return null;
  try { return (JSON.parse(encours) as { fenetre?: unknown }).fenetre as string ?? null; } catch { return null; }
}

/**
 * Un identifiant que deux fenêtres ne tirent pas ensemble : une fenêtre, une question, une copie.
 *
 * PAR `crypto.getRandomValues`, ET NON `Math.random` : ce hasard ne touche à aucun rendu, et
 * `core/hasard-couverture.test.ts` tient l'inventaire de ceux qui y touchent. `getRandomValues`
 * existe aussi hors d'un contexte sécurisé, à la différence de `randomUUID`.
 */
export function identifiantAuHasard(): string {
  const v = crypto.getRandomValues(new Uint32Array(2));
  return `${Date.now().toString(36)}-${v[0].toString(36)}${v[1].toString(36)}`;
}

const idAuHasard = identifiantAuHasard;

/**
 * UN FICHIER SANS SON GRAPHE NE SE REPREND PAS : la fenêtre s'ouvrirait sur un canevas vide rattaché à ce projet, et la
 * sauvegarde automatique l'écrirait dedans. Le fichier se note au rendu qui suit une ouverture, et le graphe une seconde et
 * demie plus tard : une page tombée entre les deux laissait l'un sans l'autre (seconde revue du 2026-12-24).
 */
const avecSonGraphe = (d: Demarrage): Demarrage => (d.encours === null && d.fichier !== null ? { ...d, fichier: null } : d);

/**
 * Ce que la fenêtre reprend en s'ouvrant.
 *
 * LE RECHARGEMENT SE RECONNAÎT À DEUX SIGNES, et il faut les deux : le type de navigation dit qu'on
 * recharge, l'identifiant dans `sessionStorage` dit que c'est bien cette fenêtre qui avait été
 * ouverte. Un onglet ouvert par `window.open` en mode web reçoit une copie du `sessionStorage` de son
 * ouvreur, identifiant compris : seule la navigation le distingue d'un rechargement, et il reçoit
 * alors un identifiant neuf.
 */
export function lireDemarrage(s: SourcesDemarrage): Demarrage {
  const idGarde = lire(s.propre, CLE_ID);
  if (s.navigation === "reload" && idGarde) {
    const { encours, fichier } = relectureAuRechargement(s.partage, s.propre, idGarde);
    return avecSonGraphe({ origine: "rechargement", encours, fichier, id: idGarde });
  }
  const id = (s.nouvelId ?? idAuHasard)();
  const params = new URLSearchParams(s.recherche);
  const sorte = params.get(PARAMETRE_FENETRE);
  const d = avecSonGraphe(sorte === VALEUR_NOUVELLE ? { origine: "nouvelle", encours: null, fichier: null, id }
    : sorte === VALEUR_REPRISE ? rouverte(s.partage, params.get(PARAMETRE_REPRISE), id)
    : auLancement(s.partage, id));
  // LA COPIE DE LA FENÊTRE PART DE CE QU'ELLE REPREND, et ce qu'une copie héritée aurait apporté est
  // effacé.
  try {
    // L'IDENTIFIANT EST CELUI QUE LA FENÊTRE REPREND : une reprise garde le sien (D60-A).
    s.propre?.setItem(CLE_ID, d.id);
    ecrireDans(s.propre, d.encours, d.fichier);
  } catch { /* stockage refusé : la fenêtre marche, sans rechargement fidèle */ }
  return d;
}

/** D60-A : une fenêtre que la relance rouvre reprend la sienne, sous son identifiant ; sans elle, naît vide. */
function rouverte(partage: Stockage | undefined, voulue: string | null, id: string): Demarrage {
  const r = voulue ? lireLaReprise(partage, voulue) : null;
  return r ? { origine: "reprise", encours: r.encours, fichier: r.fichier, id: r.id }
    : { origine: "nouvelle", encours: null, fichier: null, id };
}

/**
 * Au lancement, la reprise de qui a bougé en dernier, sous son identifiant, et les autres fenêtres se
 * rouvrent (D60-A). Sans reprise, ou devant une semence, l'en-cours partagé, comme avant.
 */
function auLancement(partage: StockageParcouru | undefined, id: string): Demarrage {
  const encours = lire(partage, CLE_ENCOURS);
  const { prise, autres } = choisirAuLancement(lesReprises(partage), encours, signature(encours));
  if (prise) return { origine: "lancement", encours: prise.encours, fichier: prise.fichier, id: prise.id, autres };
  const fichier = lire(partage, CLE_FICHIER);
  // ELLE PREND SA REPRISE TOUT DE SUITE : sans un geste, elle n'en écrirait aucune, et la relance la
  // perdrait dès qu'une autre fenêtre aurait bougé après elle.
  if (encours !== null && reprisesActives()) {
    try { noterLaReprise(partage, id, signer(JSON.parse(encours) as object, id), fichier); } catch { /* reprise perdue */ }
  }
  return { origine: "lancement", encours, fichier, id, autres };
}

/** Ce qu'un rechargement de la fenêtre `id` relit, et le stockage d'où il le relit. */
export interface Relecture { encours: string | null; fichier: string | null; depuis: "partage" | "propre" }

/**
 * Ce que relit un rechargement : l'en-cours partagé s'il est signé de cette fenêtre ou s'il n'est pas
 * signé, sinon la copie de la fenêtre. `ui/sans-le-graphe.ts` met de côté exactement cela.
 */
export function relectureAuRechargement(partage: Stockage | undefined, propre: Stockage | undefined, id: string): Relecture {
  const enPartage = lire(partage, CLE_ENCOURS);
  const qui = signature(enPartage);
  if (enPartage !== null && (qui === null || qui === id)) {
    return { encours: enPartage, fichier: lire(partage, CLE_FICHIER), depuis: "partage" };
  }
  return { encours: lire(propre, CLE_ENCOURS), fichier: lire(propre, CLE_FICHIER), depuis: "propre" };
}

/** Efface l'en-cours et le fichier d'un stockage ; lève si le stockage refuse. */
export function effacerEncoursDe(s: Stockage | undefined): void {
  s?.removeItem(CLE_ENCOURS);
  s?.removeItem(CLE_FICHIER);
}

/**
 * La fenêtre part seule, d'autres restant ouvertes : sa reprise part (D60-A), et L'EN-COURS PARTAGÉ AUSSI
 * QUAND ELLE LE SIGNE (D64-A, décision de Fabien du 2026-12-14). MESURÉ AVANT dans Electron : les fenêtres
 * restées neuves et jamais touchées, donc sans reprise, la relance prenait cet en-cours tel quel. Un graphe
 * fermé « sans l'enregistrer » revenait sans un mot ; une fenêtre partie avec son fichier rouvrait son
 * projet. Le lancement ne peut pas l'écarter lui-même : une version d'avant D60-A le laisse signé, sans
 * reprise, et il est à reprendre. Un en-cours signé d'une autre fenêtre, ou sans signature, reste.
 */
export function partirSeule(partage: Stockage | undefined, id: string): void {
  oublierLaReprise(partage, id);
  if (signature(lire(partage, CLE_ENCOURS)) !== id) return;
  try { effacerEncoursDe(partage); } catch { /* stockage refusé : la relance le rendrait */ }
}

function ecrireDans(s: Stockage | undefined, encours: string | null, fichier: string | null): void {
  if (!s) return;
  if (encours === null) s.removeItem(CLE_ENCOURS); else s.setItem(CLE_ENCOURS, encours);
  if (fichier) s.setItem(CLE_FICHIER, fichier); else s.removeItem(CLE_FICHIER);
}

function navigationCourante(): string | undefined {
  try {
    return (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
  } catch { return undefined; }
}

export function stockage(nom: "localStorage" | "sessionStorage"): Stockage | undefined {
  try { return globalThis[nom]; } catch { return undefined; }
}

let memo: Demarrage | null = null;

/** Ce que CETTE fenêtre reprend, lu une fois par chargement de page. */
export function demarrage(): Demarrage {
  if (!memo) {
    memo = lireDemarrage({
      recherche: typeof location !== "undefined" ? location.search : "",
      navigation: navigationCourante(),
      partage: stockage("localStorage"),
      propre: stockage("sessionStorage"),
    });
  }
  return memo;
}

/** Ce qu'il faut pour écrire un en-cours ; les défauts sont ceux de la page. */
export interface Destinations {
  partage?: Stockage; propre?: Stockage; id?: string;
  /** Écrire aussi la reprise de la fenêtre (D60-A) ; par défaut, dans Electron seulement. */
  reprise?: boolean;
}

const signer = (encours: object, id: string) => JSON.stringify({ ...encours, fenetre: id });

/**
 * Écrit l'en-cours de la fenêtre, signé : sa copie, et l'en-cours partagé avec SON fichier.
 *
 * LÈVE si le stockage refuse, comme `localStorage.setItem` : l'appelant décide de ce qu'un quota
 * dépassé veut dire.
 */
export function ecrireEncours(encours: object, fichier: string | null, d: Destinations = {}): void {
  const id = d.id ?? demarrage().id;
  const texte = signer(encours, id);
  ecrireDans(d.propre ?? stockage("sessionStorage"), texte, fichier);
  if (d.reprise ?? reprisesActives()) noterLaReprise(d.partage ?? stockage("localStorage"), id, texte, fichier);
  ecrireDans(d.partage ?? stockage("localStorage"), texte, fichier);
  oublierLesPrisesConnues(encours, id, d.partage ?? stockage("localStorage"));
}

/**
 * Écrit les seules copies de la fenêtre, la sienne et sa reprise : l'en-cours partagé est laissé à une
 * autre. LA REPRISE EN EST (D60-A) : la fenêtre qui n'a pas bougé en dernier se rouvre aussi, avec son
 * dernier geste.
 */
export function ecrireEncoursPropre(encours: object, fichier: string | null, d: Destinations = {}): void {
  const id = d.id ?? demarrage().id;
  const texte = signer(encours, id);
  ecrireDans(d.propre ?? stockage("sessionStorage"), texte, fichier);
  if (d.reprise ?? reprisesActives()) noterLaReprise(d.partage ?? stockage("localStorage"), id, texte, fichier);
  oublierLesPrisesConnues(encours, id, d.partage ?? stockage("localStorage"));
}

/** Le fichier courant a changé : la copie de la fenêtre le retient pour son rechargement. */
export function noterFichierPropre(fichier: string | null, propre = stockage("sessionStorage")): void {
  try {
    if (fichier) propre?.setItem(CLE_FICHIER, fichier); else propre?.removeItem(CLE_FICHIER);
  } catch { /* stockage refusé */ }
}

/** Ouvre une fenêtre neuve : par le processus principal, ou un onglet marqué en mode web. */
export function ouvrirNouvelleFenetre(): void {
  const api = window.api;
  if (api?.nouvelleFenetre) { void api.nouvelleFenetre(); return; }
  const url = new URL(location.href);
  url.searchParams.set(PARAMETRE_FENETRE, VALEUR_NOUVELLE);
  window.open(url.href, "_blank", "width=1400,height=900");
}
