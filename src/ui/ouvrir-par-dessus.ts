// ui/ouvrir-par-dessus.ts — Ouvrir un autre projet ne perd plus le graphe à l'écran (D56-A, D57-A, D58-A).
//
// MESURÉ DANS L'APPLICATION LE 2026-12-14, sur la page de master cde57cfa, par « Importer un projet » :
// - un graphe qu'aucun fichier ne portait était remplacé sans une question, et la relance ne le rendait
//   plus : l'historique ne vit qu'en mémoire ;
// - un nœud supprimé sur un projet enregistré, puis un autre projet ouvert deux secondes après : le
//   fichier quitté ne recevait jamais ce geste, que la sauvegarde automatique n'écrit qu'au battement ;
// - Ctrl+Z après l'ouverture rendait l'ancien graphe, mais sous le fichier NOUVEAU, et le battement
//   suivant l'écrivait dedans : le projet ouvert disparaissait du disque. L'ouverture n'était pas un pas
//   de l'historique, quand vider le canevas et détacher le fichier en sont un, avec leur fichier.
//
// CE QUE FABIEN A DÉCIDÉ LE MÊME JOUR :
// - D56-A : les changements que le fichier courant n'a pas s'y écrivent avant d'ouvrir l'autre projet,
//   sans question ; si l'écriture est refusée, l'ouverture demande ;
// - D57-A : un graphe qu'aucun fichier ne porte fait demander « L'enregistrer d'abord ? », puis, sans
//   enregistrement, « Ouvrir sans l'enregistrer ? » ; un canevas vide, ou un exemple pas touché, rien ;
// - D58-A : l'ouverture est un pas de l'historique, qui porte le fichier : Ctrl+Z rend le graphe d'avant
//   avec le sien, Ctrl+Y le projet ouvert avec le sien, et chacun s'écrit dans son propre fichier.
//
// L'ÉCRITURE PASSE PAR LA SAUVEGARDE AUTOMATIQUE ELLE-MÊME, et en garde toutes les gardes : coupée, elle
// n'écrit pas ; un fichier changé ailleurs ne s'écrase pas (D20-A) ; un dossier disparu ne se recrée pas
// (D26-A) ; un exemple livré ne s'écrit pas. Un exemple livré modifié n'est porté par aucun fichier : il
// suit donc le chemin d'un graphe sans fichier.
//
// CE QUE LE DISQUE PORTAIT DE CHAQUE FICHIER QUITTÉ se garde ici (`fichiersQuittes`). Ctrl+Z qui rend un
// fichier le rend avec ce que la sauvegarde automatique en savait : sans cela, elle comparait le fichier
// rendu à l'empreinte du projet ouvert, et le disait changé ailleurs.
import { demander as demanderParLaBoite } from "./boite-attic";
import type { DecisionSauvegarde, DejaEcrit } from "./sauvegarde-auto";

/** Une question à laquelle on répond oui ou non. */
export type Demander = (message: string) => boolean | Promise<boolean>;

/** Le graphe à l'écran, tel que l'ouverture d'un autre projet le laisse. */
export interface GrapheQuitte {
  /** Le fichier qui le porte, ou rien. */
  readonly courant: string | null;
  /** Vrai si le canevas est vide : il n'y a rien à perdre. */
  vide(): boolean;
  /** Vrai tant que ce graphe est une séance qui se relit encore, et qu'elle porte ce que son fichier n'a pas. */
  seRelit?(): boolean;
  /** Vrai si ce graphe porte ce que son fichier n'a pas, ou si rien ne dit qu'un fichier le porte. */
  aPerdre(): boolean;
  /** Écrit le graphe dans son fichier, par la sauvegarde automatique, et rend ce qu'elle a décidé. */
  ecrire(): Promise<DecisionSauvegarde>;
  /** Le dialogue d'enregistrement ; vrai si un fichier porte le graphe ensuite. */
  enregistrerSous(): Promise<boolean>;
}

/**
 * Ce que la sauvegarde automatique rend quand le fichier porte le graphe ensuite : écrit (« a-ecrire »
 * est la décision qu'elle vient d'exécuter), ou rien à écrire.
 */
const PORTE: ReadonlySet<DecisionSauvegarde> = new Set<DecisionSauvegarde>(["a-ecrire", "inchange"]);

/** Les trois questions, par leur clé de traduction : l'écriture refusée, puis les deux d'un graphe sans fichier. */
export interface Questions { readonly perdrait: string; readonly sansFichier: string; readonly sansLui: string; readonly seRelit: string }

/** Celles de l'ouverture d'un autre projet (D56-A, D57-A). */
export const POUR_OUVRIR: Questions = {
  perdrait: "persistance.ouvrirPerdrait", sansFichier: "persistance.ouvrirSansFichier", sansLui: "persistance.ouvrirSansLui",
  seRelit: "persistance.ouvrirSeanceEnRoute",
};

/**
 * Celles d'une fenêtre qu'on ferme quand d'autres restent (D59-A) : la même règle, puisque rien ne rendra
 * son graphe ensuite. Voir `ui/reprise-des-fenetres.ts`.
 */
export const POUR_FERMER: Questions = {
  perdrait: "persistance.fermerPerdrait", sansFichier: "persistance.fermerSansFichier", sansLui: "persistance.fermerSansLui",
  seRelit: "persistance.fermerSeanceEnRoute",
};

/** Vrai si le graphe à l'écran peut partir ; faux, on y renonce et rien ne change. */
export async function laisserLeGraphe(
  g: GrapheQuitte, t: (cle: string) => string, demander: Demander = demanderParLaBoite, q: Questions = POUR_OUVRIR,
): Promise<boolean> {
  // UNE SÉANCE QUI SE RELIT N'EST PAS ENCORE À L'ÉCRAN, et ne peut pas s'enregistrer : on demande, si elle porte ce que son
  // fichier n'a pas (seconde revue du 2026-12-24). Arrivée pendant la question, elle se quitte comme un autre graphe.
  if (g.seRelit?.() && !(await demander(t(q.seRelit)))) return false;
  if (g.vide() || !g.aPerdre()) return true;
  if (g.courant) {
    const decision = await g.ecrire();
    if (PORTE.has(decision)) return true;
    if (decision !== "exemple-livre") return await demander(t(q.perdrait).replace("{chemin}", g.courant));
  }
  if (await demander(t(q.sansFichier)) && await g.enregistrerSous()) return true;
  return await demander(t(q.sansLui));
}

/** Ce que la sauvegarde automatique sait d'un fichier : l'empreinte du disque, et ce qu'il porte. */
export interface EtatDuFichier {
  readonly empreinte: string | null;
  readonly deja: DejaEcrit | null;
}

/**
 * Les fichiers que cette fenêtre a quittés par une ouverture ou par Ctrl+Z, et ce qu'elle en savait.
 *
 * UNE ENTRÉE SE CONSOMME quand on revient au fichier, et s'oublie quand on le rouvre : un état gardé plus
 * longtemps serait plus vieux que ce que les battements ont écrit depuis, et ferait dire au fichier qu'il
 * a changé ailleurs. Un fichier inconnu ici garde ce que la sauvegarde automatique en sait déjà : c'est
 * le cas d'un canevas vidé ou d'un fichier détaché, puis rendu par Ctrl+Z.
 */
export function fichiersQuittes() {
  const etats = new Map<string, EtatDuFichier>();
  return {
    retenir(chemin: string | null, etat: EtatDuFichier): void { if (chemin) etats.set(chemin, etat); },
    rendre(chemin: string | null): EtatDuFichier | undefined {
      if (!chemin) return undefined;
      const etat = etats.get(chemin);
      etats.delete(chemin);
      return etat;
    },
    oublier(chemin: string | null | undefined): void { if (chemin) etats.delete(chemin); },
  };
}
