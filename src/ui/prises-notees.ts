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
// - la séance reprise efface celles qu'elle ne rend à aucun nœud ; au lancement, toutes celles-là,
//   car aucune fenêtre ne survit à l'application ;
// - une prise abandonnée, ou que le disque a refusée en cours de route, efface la sienne. Son
//   fichier reste sur le disque, comme toute prise remplacée.
//
// UNE NOTE RENDUE À SON NŒUD NE S'EFFACE PAS À LA REPRISE, décision D34-A de Fabien du 2026-12-13 :
// elle attend que l'en-cours la porte. Elle s'effaçait dès sa lecture, et MESURÉ dans l'application
// le même jour, une seconde mort avant l'écriture de l'en-cours perdait la prise : le dialogue de la
// reprise laissé ouvert 21 s puis Attic tué, ou Attic tué 1,2 s après l'avoir fermé, la séance
// suivante rendait le nœud sans sa prise, et ne disait rien. LA FENÊTRE QUI L'A REPRISE LA SIGNE
// AUSSI (`reprisePar`) : elle tire au lancement un identifiant neuf, et ni son en-cours ni la séance
// qui la suivrait ne reconnaîtraient sinon une note signée de la fenêtre morte. Tant que l'en-cours
// sur le disque est encore celui de la fenêtre morte, c'est sa signature qui retrouve la note.
//
// LE GRAPHE MIS DE CÔTÉ APRÈS UNE CHUTE PORTE SES PRISES, décision D40-A de Fabien du 2026-12-13 :
// « Ouvrir sans le graphe en cours » arrête les prises, puis pose chacune sur son nœud dans le
// fichier, par la règle de la reprise (`porterLesPrises`). MESURÉ avant, le même jour : le fichier
// portait la prise d'avant, et la nouvelle restait sous `prises/`, rattachée à rien.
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
  /** La fenêtre de la séance qui l'a rendue à son nœud, et dont l'en-cours doit la porter (D34-A). */
  reprisePar?: string;
}

/** La note est à cette fenêtre : elle l'a écrite, ou l'a rendue à son nœud. */
const deLaFenetre = (n: PriseNotee, fenetre: string | null) =>
  fenetre !== null && (n.fenetre === fenetre || n.reprisePar === fenetre);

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
  const reste = notes.filter((n) => !(deLaFenetre(n, fenetre)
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
 *
 * UNE NOTE RENDUE RESTE, signée de `fenetre`, la fenêtre qui reprend (D34-A) : voir l'en-tête. Celles
 * qui ne rendent rien s'effacent, comme avant, SAUF CELLES DES FENÊTRES QUE CE LANCEMENT ROUVRE
 * (`epargner`, D60-A) : chacune reprendra les siennes.
 */
export function reprendreLesPrises<N extends { id: string; data: Record<string, unknown> }>(
  noeuds: readonly N[], signature: string | null, lancement: boolean, fenetre: string, s = local(),
  epargner: readonly string[] = [],
): { noeuds: N[]; reprises: PriseReprise[] } {
  const notes = prisesNotees(s);
  if (!notes.length) return { noeuds: [...noeuds], reprises: [] };
  const { noeuds: rendus, rendues } = poserLesNotes(noeuds, notes.filter((n) => deLaFenetre(n, signature)));
  const reprises = [...rendues].map((n) => ({ id: n.id, porte: n.porte, chemin: n.chemin, coupee: !n.complete }));
  const gardees = notes.flatMap((n) => {
    if (rendues.has(n)) return [{ ...n, reprisePar: fenetre }];
    return (lancement && !epargner.includes(n.fenetre)) || deLaFenetre(n, signature) ? [] : [n];
  });
  ecrire(gardees, s);
  return { noeuds: rendus, reprises };
}

type NoeudPorteur = { id: string; data: Record<string, unknown> };

/** Chaque nœud qui garde le chemin d'avant d'une de ces notes reçoit le chemin de sa prise. */
function poserLesNotes<N extends NoeudPorteur>(noeuds: readonly N[], lues: readonly PriseNotee[]) {
  const rendues = new Set<PriseNotee>();
  const poses = noeuds.map((x) => {
    const note = lues.find((n) => n.id === x.id && ((x.data?.[n.cle] as string | undefined) ?? null) === n.avant);
    if (!note) return x;
    rendues.add(note);
    return { ...x, data: { ...x.data, [note.cle]: note.chemin } };
  });
  return { noeuds: poses, rendues };
}

/**
 * Le graphe que « Ouvrir sans le graphe en cours » met de côté porte les prises de sa fenêtre, celles
 * qu'elle écrivait et celles qu'elle a reprises, par la règle de la reprise (D40-A) : voir
 * `ui/sans-le-graphe.ts`. Rend les chemins portés, dont les notes s'effaceront (`oublierLaPrise`)
 * une fois le fichier écrit, et pas avant.
 */
export function porterLesPrises<N extends NoeudPorteur>(
  noeuds: readonly N[], fenetre: string, s = local(),
): { noeuds: N[]; chemins: string[] } {
  const lues = prisesNotees(s).filter((n) => deLaFenetre(n, fenetre));
  if (!lues.length) return { noeuds: [...noeuds], chemins: [] };
  const { noeuds: portes, rendues } = poserLesNotes(noeuds, lues);
  return { noeuds: portes, chemins: [...rendues].map((n) => n.chemin) };
}
