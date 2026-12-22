// ui/dossier-du-projet.ts — Le dossier d'un projet enregistré ne se recrée pas, et son absence se dit.
//
// CE QUI SE PASSAIT, MESURÉ LE 2026-12-13 sur une instance jetable. Le dossier d'un projet supprimé
// pendant la séance revenait au battement suivant de la sauvegarde automatique, avec le seul projet :
// le pont créait les dossiers manquants. Déplacé, le dossier était recréé à l'ancienne place, et la
// copie déplacée ne recevait plus rien : deux projets divergeaient, sans un mot. Et quand l'écriture
// échouait, le dossier remplacé par un fichier de même nom, le message donnait pour causes « disque
// plein, fichier verrouillé, ou dossier non autorisé » : aucune n'était la vraie.
//
// D26-A (décision de Fabien du 2026-12-13) : les écritures d'un projet à son chemin courant demandent
// au pont de ne pas recréer son dossier. Elles échouent, et le travail reste dans l'en-cours ; la
// sauvegarde automatique réessaie à chaque battement, et réécrit dès que le dossier est de retour.
//
// D27-A : après un refus, la page demande au pont ce qu'est devenu le dossier. Absent, ou devenu un
// fichier, le message le dit avec son chemin ; sinon, il garde ses trois causes, qui restent les
// bonnes pour un disque plein ou un fichier verrouillé.
//
// CE QUI N'EST PAS ICI : les écritures que le dialogue d'enregistrement fait lui-même, vers un dossier
// qu'on vient de choisir, et toutes les autres écritures du pont, qui créent leurs dossiers comme avant.

/** L'option que les écritures d'un projet passent à `ecrireFichier`. */
export const SANS_CREER_DOSSIER = { sansCreerDossier: true } as const;

/** Ce que le pont dit d'un chemin : voir `fichier:nature` dans `electron/ipc-fichiers.cjs`. */
interface PontNature { natureDuChemin?: (chemin: string) => Promise<unknown> }

/** Le dossier d'un chemin, sous Windows comme ailleurs : tout ce qui précède le dernier séparateur. */
export function dossierDe(chemin: string): string {
  const i = Math.max(chemin.lastIndexOf("/"), chemin.lastIndexOf("\\"));
  return i > 0 ? chemin.slice(0, i) : chemin;
}

/**
 * Le chemin de `nom` dans `dossier`, joint par le séparateur que ce dossier emploie.
 *
 * « \ » ÉTAIT ÉCRIT EN DUR dans le chemin proposé au dialogue d'enregistrement (revue du 2026-12-22) :
 * hors de Windows, « /home/moi/Attic\projet.json » est un nom de fichier d'un seul tenant. Un dossier
 * est de Windows s'il commence par un lecteur ou par un partage, ou s'il ne porte que des barres
 * inverses ; partout ailleurs, la barre oblique, que Windows lit aussi.
 */
export function cheminDans(dossier: string, nom: string): string {
  const windows = /^[A-Za-z]:|^\\\\/.test(dossier) || (dossier.includes("\\") && !dossier.includes("/"));
  return `${dossier.replace(/[\\/]+$/, "")}${windows ? "\\" : "/"}${nom}`;
}

/**
 * La vraie cause du refus d'écrire `chemin`, quand c'est son dossier ; `null` sinon.
 *
 * NULL QUAND ON NE SAIT PAS : sans pont qui réponde, sur un dossier qui existe bien, ou sur une
 * réponse qui n'est pas l'une des trois attendues. Le message général reste alors le bon.
 */
export async function causeDuRefus(
  api: PontNature | undefined, chemin: string, t: (cle: string) => string,
): Promise<string | null> {
  if (typeof api?.natureDuChemin !== "function") return null;
  const dossier = dossierDe(chemin);
  let nature: unknown;
  try {
    nature = await api.natureDuChemin(dossier);
  } catch {
    return null;
  }
  // PAR UNE FONCTION, et non par une chaîne : `replace` lirait un `$&` du chemin comme un motif.
  if (nature === "absent") return t("persistance.dossier.absent").replace("{dossier}", () => dossier);
  if (nature === "fichier") return t("persistance.dossier.fichier").replace("{dossier}", () => dossier);
  return null;
}

/** Les deux messages d'un refus : le général, et celui qui dit la cause du dossier. */
export interface ClesDuRefus { general: string; sansDossier: string }

/** Le message d'un refus d'écrire `chemin` : sa vraie cause quand c'est son dossier, le général sinon. */
export async function messageDuRefus(
  api: PontNature | undefined, chemin: string, cles: ClesDuRefus, t: (cle: string) => string,
): Promise<string> {
  const cause = await causeDuRefus(api, chemin, t);
  return t(cause ? cles.sansDossier : cles.general).replace("{chemin}", () => chemin).replace("{cause}", () => cause ?? "");
}
