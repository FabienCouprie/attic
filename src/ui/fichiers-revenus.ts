// ui/fichiers-revenus.ts — Un fichier introuvable à l'ouverture est relu avant la passe, dès que son chemin le rend (D52-A).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-14 DANS ELECTRON ═══
//
// Un projet posé sur une clé USB, relancé clé débranchée : la séance revenait, et le rapport disait le son
// de son entrée audio introuvable. La clé rebranchée, l'exécution disait encore « Fichier introuvable :
// Q:\projet\son.wav. Replacez-le à ce chemin puis rouvrez le projet », alors que le fichier y était : un
// nœud du canevas ne relisait son fichier qu'à l'ouverture. Et rouvrir le projet, comme le message le
// conseillait, remplaçait le graphe repris par le fichier resté sur la clé (voir D53-A,
// `hooks/useImportProjet.ts`).
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-14 (D52-A) ═══
//
// Le fichier est relu à l'exécution suivante dès que son chemin existe de nouveau, et les messages disent
// « replacez-le à ce chemin puis relancez ». Les outils le faisaient déjà pour leurs sous-nœuds (R4,
// `ui/outils-relus.ts`) ; ce module le fait pour les nœuds du canevas, au même moment : avant chaque
// passe, par la question `avantLaPasse` du moteur (`hooks/useExecutionGraphe.ts`). Ce qui est relu passe
// par `rechargerFichiersPersistes`, comme à l'ouverture, et se pose sur les nœuds vivants AVANT que la
// passe prenne l'instantané du graphe : sur la référence que le moteur lit, et par `setNodes`.
//
// SAUF CE QUE LE SECOURS A SAUTÉ (D23-B, `ui/ouverture-gardee.ts`). Une séance qui a tué la page deux fois
// de suite en relisant ses fichiers se rouvre sans eux ; les relire à la première passe la referait
// tomber. Ces chemins-là attendent la prochaine ouverture, comme le rapport du secours le dit.
import { GENRES_A_FICHIER } from "../core/saisies";
import { cheminDuFichier } from "./fichiers-relus";
import { rechargerFichiersPersistes, type NoeudAtelier } from "./rechargerFichiers";

/** Les chemins que le secours a laissés sans les lire : aucune passe ne les relit. */
const sautes = new Set<string>();

/** Les chemins que le nœud nomme sans tenir leur fichier. */
function cheminsSansFichier(n: NoeudAtelier): string[] {
  const data = n?.data;
  if (!data?.ficheId) return [];
  const chemins: string[] = [];
  for (const { genre, fichier } of GENRES_A_FICHIER) {
    const chemin = cheminDuFichier(data, genre);
    if (chemin && !(data[fichier] instanceof Blob)) chemins.push(chemin);
  }
  return chemins;
}

/** Retient les chemins que la séance rouverte en secours n'a pas lus : aucune passe ne les relira. */
export function noterLesSautes(noeuds: readonly NoeudAtelier[]): void {
  for (const n of noeuds) for (const c of cheminsSansFichier(n)) sautes.add(c);
}

/** Pour les cas : oublie les chemins sautés. */
export function oublierLesSautes(): void {
  sautes.clear();
}

/** Les champs du nœud relu qui diffèrent de ceux d'avant, s'il y a reçu un fichier ; `null` sinon. */
function champsRecus(avant: NoeudAtelier, apres: NoeudAtelier): Record<string, unknown> | null {
  if (apres === avant) return null;
  const recus: Record<string, unknown> = {};
  for (const k of Object.keys(apres.data)) if (apres.data[k] !== avant.data?.[k]) recus[k] = apres.data[k];
  return Object.values(recus).some((v) => v instanceof Blob) ? recus : null;
}

/**
 * Relit les fichiers que les nœuds nomment sans les tenir, sauf ceux que le secours a sautés, et pose ce
 * que le disque rend : sur `ref.current`, que la passe lit aussitôt, puis par `setNodes`. Rend le nombre
 * de nœuds qui ont reçu un fichier. Un chemin toujours absent ne rend rien, et le nœud dira son fichier
 * manquant.
 */
export async function poserLesFichiersRevenus(
  ref: { current: NoeudAtelier[] },
  setNodes: (f: (nds: NoeudAtelier[]) => NoeudAtelier[]) => void,
): Promise<number> {
  const avant = ref.current;
  const aRelire = (c: string) => !sautes.has(c);
  if (!avant.some((n) => cheminsSansFichier(n).some(aRelire))) return 0;
  const apres = await rechargerFichiersPersistes(avant, { seulement: aRelire });
  const recus = new Map<string, Record<string, unknown>>();
  apres.forEach((n, i) => {
    const champs = champsRecus(avant[i], n);
    if (champs) recus.set(n.id, champs);
  });
  if (recus.size === 0) return 0;
  const poser = (nds: NoeudAtelier[]) => nds.map((n) => {
    const champs = recus.get(n.id);
    return champs ? { ...n, data: { ...n.data, ...champs } } : n;
  });
  ref.current = poser(ref.current);
  setNodes(poser);
  return recus.size;
}
