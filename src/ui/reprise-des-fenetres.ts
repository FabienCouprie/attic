// ui/reprise-des-fenetres.ts — Chaque fenêtre a sa reprise, et la relance les rouvre toutes (D60-A).
//
// MESURÉ DANS L'APPLICATION LE 2026-12-14, sur la page de master 69b37de0, deux fenêtres ouvertes :
// - la seconde fermée par sa croix, son graphe sans fichier : aucune question. L'en-cours partagé le
//   portait encore, et le premier geste de l'autre fenêtre l'a écrasé ; après une relance, il n'était plus
//   dans aucune clé du stockage ;
// - deux graphes sans fichier, Attic quitté : la relance n'a rouvert qu'une fenêtre, celle qui avait
//   bougé en dernier. L'autre graphe n'était plus nulle part.
// Avec un fichier, la fermeture écrit le dernier geste : rien ne se perd, mais la relance ne rouvrait pas
// la fenêtre, et son projet restait à rouvrir à la main.
//
// CE QUE FABIEN A DÉCIDÉ LE MÊME JOUR :
// - D59-A : fermer une fenêtre quand d'autres restent pose les questions de l'ouverture d'un autre projet
//   (D56-A, D57-A), puisque rien ne rendra son graphe ensuite. Voir `ui/ouvrir-par-dessus.ts` ;
// - D60-A : une reprise par fenêtre, et la relance rouvre chaque fenêtre avec son graphe et son fichier.
//
// LA REPRISE EST LA COPIE DE LA FENÊTRE, ÉCRITE DANS `localStorage` À CÔTÉ DE CELLE DE `sessionStorage` :
// celle-ci meurt avec la fenêtre, et ne servait qu'à son rechargement. Une clé par fenêtre, nommée par
// l'identifiant qui signe son en-cours (`ui/fenetre.ts`). Elle part quand la fenêtre part seule, et reste
// quand la séance finit, voulue ou non : Attic quitté, ou arrêté d'un coup.
//
// AU LANCEMENT, la première fenêtre prend la reprise de qui a bougé en dernier, celle que l'en-cours
// partagé signe, ou la plus récente ; elle en reprend l'identifiant, et rouvre les autres par le processus
// principal (`electron/reprise-des-fenetres.cjs`). Un en-cours partagé sans signature est une semence :
// il est pris tel quel, comme avant. Sans reprise, rien ne change.
//
// SEULEMENT DANS ELECTRON. Dans un navigateur, aucune fermeture ne passe par ici et la page ne peut rouvrir
// d'onglets : une clé par onglet s'y entasserait sans jamais servir.
import type { Stockage } from "./fenetre";

export const CLE_REPRISE = "attic-reprise:";
/** La marque de relecture d'une fenêtre (D23-B), une par fenêtre depuis D63-A : voir `ui/ouverture-gardee.ts`. */
export const MARQUE_DE_FENETRE = "attic-ouverture-en-cours:";
/** Le paramètre d'adresse d'une fenêtre rouverte ; `electron/fenetres.cjs` a les mêmes. */
export const VALEUR_REPRISE = "reprise";
export const PARAMETRE_REPRISE = "reprise";

/** Un stockage qu'on peut parcourir : `localStorage` l'est. */
export type StockageParcouru = Stockage & Partial<Pick<Storage, "key" | "length">>;

export interface Reprise {
  readonly id: string;
  /** L'en-cours signé, tel que la fenêtre l'a écrit. */
  readonly encours: string;
  readonly fichier: string | null;
}

/** Vrai dans Electron, où le processus principal rouvre les fenêtres. */
export function reprisesActives(): boolean {
  const api = (globalThis as { api?: { nouvelleFenetre?: unknown } }).api;
  return typeof api?.nouvelleFenetre === "function";
}

/** Écrit la reprise de la fenêtre `id` ; LÈVE si le stockage refuse, comme `ecrireEncours`. */
export function noterLaReprise(s: Stockage | undefined, id: string, encours: string, fichier: string | null): void {
  s?.setItem(CLE_REPRISE + id, JSON.stringify({ encours, fichier }));
}

/** La fenêtre part seule : la relance ne la rouvrira pas. Sa marque de relecture part avec elle (D63-A). */
export function oublierLaReprise(s: Stockage | undefined, id: string): void {
  try { s?.removeItem(CLE_REPRISE + id); } catch { /* stockage refusé */ }
  try { s?.removeItem(MARQUE_DE_FENETRE + id); } catch { /* stockage refusé */ }
}

/** La reprise de la fenêtre `id`, ou `null` si elle manque ou ne se lit pas. */
export function lireLaReprise(s: Stockage | undefined, id: string): Reprise | null {
  try {
    const brut = s?.getItem(CLE_REPRISE + id);
    if (!brut) return null;
    const r = JSON.parse(brut) as { encours?: unknown; fichier?: unknown };
    if (typeof r.encours !== "string") return null;
    return { id, encours: r.encours, fichier: typeof r.fichier === "string" ? r.fichier : null };
  } catch { return null; }
}

/** Toutes les reprises du stockage. */
export function lesReprises(s: StockageParcouru | undefined): Reprise[] {
  const ids: string[] = [];
  try {
    for (let i = 0; s?.key && i < (s.length ?? 0); i++) {
      const cle = s.key(i);
      if (cle?.startsWith(CLE_REPRISE)) ids.push(cle.slice(CLE_REPRISE.length));
    }
  } catch { return []; }
  return ids.flatMap((id) => lireLaReprise(s, id) ?? []);
}

/** L'instant d'écriture d'un en-cours, 0 s'il n'en porte pas. */
function dateDe(encours: string): number {
  try {
    const quand = Date.parse((JSON.parse(encours) as { date?: string }).date ?? "");
    return Number.isFinite(quand) ? quand : 0;
  } catch { return 0; }
}

/**
 * Au lancement : la reprise que la première fenêtre prend, et celles qu'elle rouvre.
 *
 * `partage` est l'en-cours partagé, et `qui` la fenêtre qui l'a signé. Sans reprise, rien n'est pris ; une
 * semence (un en-cours partagé sans signature) est prise à la place de toutes, qui se rouvrent.
 */
export function choisirAuLancement(reprises: readonly Reprise[], partage: string | null, qui: string | null) {
  if (!reprises.length || (partage !== null && qui === null)) return { prise: null, autres: reprises.map((r) => r.id) };
  const prise = reprises.find((r) => r.id === qui)
    ?? [...reprises].sort((a, b) => dateDe(b.encours) - dateDe(a.encours))[0];
  return { prise, autres: reprises.filter((r) => r !== prise).map((r) => r.id) };
}

/** Rouvre les fenêtres de la séance précédente, une par reprise. */
export function rouvrirLesAutres(autres: readonly string[] | undefined): void {
  const api = (globalThis as { api?: { nouvelleFenetre?: (o: { reprise: string }) => unknown } }).api;
  if (!api?.nouvelleFenetre) return;
  for (const reprise of autres ?? []) void api.nouvelleFenetre({ reprise });
}
