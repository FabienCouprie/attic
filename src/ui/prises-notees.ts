// ui/prises-notees.ts — Les prises en train de s'écrire, notées là où une mort ne les efface pas.
//
// UNE PRISE S'ÉCRIT AU FIL DEPUIS LE 2026-12-13 (décision D21-C de Fabien) : chaque seconde rejoint
// son fichier sous `prises/` pendant qu'on enregistre (`ui/prise-au-fil.ts`). Mais le nœud ne reçoit
// le chemin qu'à l'arrêt, et une mort de la page ou de l'application arrive avant lui : le fichier
// serait sur le disque sans que rien ne le rattache au nœud. MESURÉ dans l'application le même jour,
// avant ce module : la page tuée, la fenêtre fermée ou l'application quittée pendant une prise, il ne
// restait pas un octet. La prise est donc notée dans `localStorage` dès que son premier morceau est
// écrit : le nœud, la fenêtre, le chemin, et le chemin que le nœud portait avant elle. La séance
// reprise la rend à son nœud (`reprendreLesPrises`).
//
// CE MODULE N'IMPORTE RIEN : `ui/fenetre.ts`, qui écrit l'en-cours, l'appelle, et `fenetre.ts` est
// lu par presque toute l'interface.
//
// QUAND UNE NOTE S'EFFACE :
// - l'en-cours écrit avec le chemin de la prise sur son nœud efface sa note : il la porte désormais
//   (`oublierLesPrisesConnues`, appelé par `ui/fenetre.ts`) ;
// - la séance reprise efface celles qu'elle a lues ; au lancement, toutes, car aucune fenêtre ne
//   survit à l'application ;
// - une prise abandonnée, ou que le disque a refusée en cours de route, efface la sienne. Son
//   fichier reste sur le disque, comme toute prise remplacée.
//
// UNE NOTE COMPLÈTE est celle d'une prise arrêtée et entièrement écrite. La fermeture arrête la prise
// puis écrit l'en-cours aussitôt, sans attendre que React ait posé le chemin sur le nœud : la note
// complète le rend à la reprise, et la reprise n'en dit rien.

const CLE = "attic-prises-en-cours";

export interface PriseNotee {
  /** Le nœud qui enregistre. */
  id: string;
  /** La fenêtre qui enregistre : l'identifiant qui signe son en-cours (`ui/fenetre.ts`). */
  fenetre: string;
  /** Le champ du nœud qui porte la prise, et celui qui garde son chemin. */
  porte: string;
  cle: string;
  chemin: string;
  /** Le chemin que le nœud gardait quand la prise a commencé ; `null` s'il n'en gardait aucun. */
  avant: string | null;
  /** La prise est arrêtée, et tout entière écrite. */
  complete?: boolean;
}

type Stockage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function local(): Stockage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

const estUneNote = (n: unknown): n is PriseNotee => {
  const p = n as PriseNotee;
  return !!p && typeof p.id === "string" && typeof p.fenetre === "string" && typeof p.chemin === "string"
    && typeof p.cle === "string" && typeof p.porte === "string";
};

/** Les prises notées ; une note illisible n'en est pas une. */
export function prisesNotees(s = local()): PriseNotee[] {
  try {
    const v: unknown = JSON.parse(s?.getItem(CLE) ?? "[]");
    return Array.isArray(v) ? v.filter(estUneNote) : [];
  } catch { return []; }
}

function ecrire(notes: PriseNotee[], s: Stockage | undefined): void {
  try {
    if (notes.length) s?.setItem(CLE, JSON.stringify(notes)); else s?.removeItem(CLE);
  } catch { /* stockage refusé : la prise reste écrite, seule sa reprise après une mort est perdue */ }
}

/** Note une prise ; celle d'avant du même nœud, dans la même fenêtre, est remplacée. */
export function noterLaPrise(p: PriseNotee, s = local()): void {
  ecrire([...prisesNotees(s).filter((n) => !(n.fenetre === p.fenetre && n.id === p.id)), p], s);
}

/** La prise de ce chemin est arrêtée et tout entière écrite. */
export function priseComplete(chemin: string, s = local()): void {
  ecrire(prisesNotees(s).map((n) => (n.chemin === chemin ? { ...n, complete: true } : n)), s);
}

export function oublierLaPrise(chemin: string, s = local()): void {
  const notes = prisesNotees(s);
  if (notes.some((n) => n.chemin === chemin)) ecrire(notes.filter((n) => n.chemin !== chemin), s);
}

type NoeudNote = { id?: unknown; data?: Record<string, unknown> };

/** L'en-cours de `fenetre` vient d'être écrit : une prise dont il porte le chemin n'a plus de note. */
export function oublierLesPrisesConnues(encours: { nodes?: unknown }, fenetre: string, s = local()): void {
  const notes = prisesNotees(s);
  if (!notes.length) return;
  const noeuds = (Array.isArray(encours.nodes) ? encours.nodes : []) as NoeudNote[];
  const reste = notes.filter((n) => !(n.fenetre === fenetre
    && noeuds.some((x) => x?.id === n.id && x.data?.[n.cle] === n.chemin)));
  if (reste.length !== notes.length) ecrire(reste, s);
}

/** Une prise rendue à son nœud par la séance reprise ; `coupee` si elle n'avait pas été arrêtée. */
export interface PriseReprise { id: string; porte: string; chemin: string; coupee: boolean }

/**
 * Les nœuds de la séance reprise, chacun recevant le chemin de la prise que sa fenêtre écrivait.
 *
 * SEULES LES PRISES DE LA FENÊTRE QUI A SIGNÉ L'EN-COURS se reprennent : celles d'une autre fenêtre
 * appartiennent à un graphe qui n'est pas celui-ci. ET SEULEMENT SUR UN NŒUD QUI GARDE LE CHEMIN
 * D'AVANT LA PRISE : un nœud qui en garde un autre a reçu une prise depuis, et la note est périmée.
 * Les chemins vont sur `data` ; `ui/rechargerFichiers.ts` relit ensuite chaque prise du disque.
 */
export function reprendreLesPrises<N extends { id: string; data: Record<string, unknown> }>(
  noeuds: readonly N[], signature: string | null, lancement: boolean, s = local(),
): { noeuds: N[]; reprises: PriseReprise[] } {
  const notes = prisesNotees(s);
  if (!notes.length) return { noeuds: [...noeuds], reprises: [] };
  const lues = notes.filter((n) => n.fenetre === signature);
  const reprises: PriseReprise[] = [];
  const rendus = noeuds.map((x) => {
    const note = lues.find((n) => n.id === x.id && ((x.data?.[n.cle] as string | undefined) ?? null) === n.avant);
    if (!note) return x;
    reprises.push({ id: x.id, porte: note.porte, chemin: note.chemin, coupee: !note.complete });
    return { ...x, data: { ...x.data, [note.cle]: note.chemin } };
  });
  ecrire(lancement ? [] : notes.filter((n) => n.fenetre !== signature), s);
  return { noeuds: rendus, reprises };
}
