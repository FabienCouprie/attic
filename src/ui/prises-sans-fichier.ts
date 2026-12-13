// ui/prises-sans-fichier.ts — Une prise qu'aucun fichier ne garde s'offre à l'enregistrement (D49-A, D50-A).
//
// LE DÉFAUT, MESURÉ DANS L'APPLICATION LE 2026-12-13, la clé du dossier de travail retirée pendant une
// prise, et absente à l'arrêt. Une alerte disait que la prise n'avait pas pu être écrite, et conseillait
// de « refaire la prise » : une performance ne se refait pas, et son son était encore là, en mémoire,
// avec son lecteur. La clé remise, rien ne réessayait ; fermer puis relancer rendait le nœud vide, sans
// un mot, et la prise d'avant, entière sur la clé, ne lui revenait pas non plus.
//
// CE QUE FABIEN A DÉCIDÉ LE MÊME JOUR :
// - D49-A : l'arrêt demande « L'enregistrer ailleurs maintenant ? », et le chemin choisi dans le
//   dialogue d'enregistrement va au nœud, que le projet et la séance reprise écrivent comme tout autre.
// - D50-A : fermer ou recharger avec une telle prise le dit et offre de l'enregistrer d'abord ; on ne
//   part sans elle qu'en le confirmant, et l'on peut rester.
//
// LE REGISTRE TIENT LA PRISE ELLE-MÊME, son nœud et ses deux champs : c'est d'elle que le dialogue tire
// ses octets, et c'est au nœud qui la porte encore que va son chemin (`avecLeCheminDeLaPrise`). Une prise
// refaite sur le nœud, un nœud supprimé la retirent ; un nœud d'un autre niveau de méta la garde.
//
// LE DÉPART ATTEND LES ÉCRITURES EN ROUTE. Il arrête d'abord les prises en cours, et l'écriture d'un bloc
// qui suit un refus de l'écriture au fil n'est pas encore revenue quand l'arrêt rend la main : sans
// l'attendre, la prise ne serait pas encore ici, et partirait sans qu'on l'ait demandé. Pendant un
// départ, l'arrêt ne pose pas sa propre question : celle du départ la couvre.
//
// LES QUESTIONS PASSENT PAR `confirm`, et une seule fonction les pose (`parDefaut`) : c'est elle qui
// passera à `demander` de `ui/boite-attic.ts` (D41-A) quand les deux travaux se rejoindront.
import { traduire } from "../i18n";
import { enregistrerParLeDialogue, type PontBinaire } from "./enregistrer-par-le-dialogue";
import { extensionDeLaPrise, instantNeuf, nomDeLaPrise, type ChampsDeLaPrise } from "./prises";
import type { GrapheAffiche } from "./captures-en-cours";

export interface PriseSansFichier {
  /** Le nœud qui la porte. */
  readonly id: string;
  /** Le `Blob` que le nœud porte sous `champs.porte`. */
  readonly blob: Blob;
  readonly champs: ChampsDeLaPrise;
}

/** Une question à laquelle on répond oui ou non. */
export type Demander = (message: string) => boolean | Promise<boolean>;

// HORS D'UN NAVIGATEUR, OUI, comme l'ouverture d'un projet le fait déjà : rien ne la pose.
const parDefaut: Demander = (message) => (typeof confirm === "function" ? confirm(message) : true);

const registre = new Map<string, PriseSansFichier>();
const enRoute = new Set<Promise<unknown>>();
let poser: ((p: PriseSansFichier, chemin: string) => void) | null = null;
let depart = false;

/** L'atelier branche ici ce qui pose un chemin sur le nœud ; rend le débranchement. */
export function brancherLaPose(f: (p: PriseSansFichier, chemin: string) => void): () => void {
  poser = f;
  return () => { if (poser === f) poser = null; };
}

/** Les prises qu'aucun fichier ne garde, dans l'ordre où elles sont venues. */
export const prisesSansFichier = (): PriseSansFichier[] => [...registre.values()];

/** Une prise neuve sur ce nœud remplace celle que le registre tenait. */
export function oublierLaPriseSansFichier(id: string): void {
  registre.delete(id);
}

/** Les prises des nœuds partis du graphe affiché, sans changement de niveau (`abandonnerLesCapturesParties`). */
export function oublierLesPrisesParties(avant: GrapheAffiche | null, apres: GrapheAffiche): void {
  if (!avant || avant.niveau !== apres.niveau) return;
  for (const id of [...registre.keys()]) if (avant.ids.has(id) && !apres.ids.has(id)) registre.delete(id);
}

/** L'écriture d'un bloc d'une prise arrêtée : le départ l'attend avant de compter les prises. */
export function suivreLEcriture<T>(p: Promise<T>): Promise<T> {
  enRoute.add(p);
  const oter = () => { enRoute.delete(p); };
  p.then(oter, oter);
  return p;
}

/** Le dialogue d'enregistrement ; le chemin choisi va au nœud, et la prise quitte le registre. */
export async function enregistrerLaPriseSous(api: PontBinaire | undefined, p: PriseSansFichier): Promise<string | null> {
  if (!api?.sauvegarderBinaire) return null;
  const chemin = await enregistrerParLeDialogue(api, {
    defaultPath: nomDeLaPrise(p.id, instantNeuf(), p.blob.type),
    filters: [{ name: traduire("prise.filtre"), extensions: [extensionDeLaPrise(p.blob.type)] }],
  }, () => p.blob.arrayBuffer());
  if (!chemin) return null;
  if (registre.get(p.id) === p) registre.delete(p.id);
  poser?.(p, chemin);
  return chemin;
}

/** D49-A : la prise que l'arrêt n'a pas pu écrire entre au registre, et la question est posée. */
export async function direLaPriseSansFichier(
  api: PontBinaire | undefined, p: PriseSansFichier, message: string, demander: Demander = parDefaut,
): Promise<void> {
  registre.set(p.id, p);
  if (depart) return;
  if (await demander(message)) await enregistrerLaPriseSous(api, p);
}

export interface OptionsDuDepart {
  /** Arrête les prises en cours ; leur écriture d'un bloc passe par `suivreLEcriture`. */
  arreter: () => Promise<unknown>;
  /** Appelé avant la première question : la fermeture cesse de compter son délai. */
  retenir?: () => void;
  demander?: Demander;
  /** Ce que le départ accorde aux écritures en route. */
  borneMs?: number;
}

/** D50-A, avant de fermer ou de recharger : `true` pour partir, `false` pour rester. */
export async function preparerLeDepart(api: PontBinaire | undefined, o: OptionsDuDepart): Promise<boolean> {
  depart = true;
  try {
    await o.arreter();
    if (enRoute.size) await Promise.race([Promise.allSettled([...enRoute]), new Promise((r) => setTimeout(r, o.borneMs ?? 1000))]);
    const tenues = prisesSansFichier();
    if (!tenues.length) return true;
    o.retenir?.();
    const demander = o.demander ?? parDefaut;
    const n = tenues.length;
    if (await demander(n === 1 ? traduire("prise.avantDePartir") : traduire("prise.avantDePartirPlusieurs", n))) {
      for (const p of tenues) if (registre.get(p.id) === p) await enregistrerLaPriseSous(api, p);
    }
    const restent = prisesSansFichier().length;
    if (!restent) return true;
    return await demander(restent === 1 ? traduire("prise.partirSansElle") : traduire("prise.partirSansElles", restent));
  } finally {
    depart = false;
  }
}
