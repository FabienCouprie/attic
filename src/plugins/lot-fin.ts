// plugins/lot-fin.ts — Ce que toutes les fins de boucle collection se demandent avant d'écrire.
//
// UNE PASSE PEUT REVENIR (revue du 2026-12-24). Une remise à zéro la coupe, et le pilote rejoue son fichier :
// une fin est donc appelée deux fois pour le même rang, et son premier appel peut écrire encore, l'arrêt d'une
// passe n'attendant pas ses nœuds (`core/annulation.ts`). Trois règles, ici, pour que le fichier n'y perde rien :
// un appel attend l'écriture que le précédent a laissée (`apresLEcriture`), une fin reconnaît ce qu'elle a
// écrit elle-même à ce rang (`auteurDuChemin`), et le journal garde une ligne par rang.

import { ErreurAnnulation } from "../core/annulation";
import { langueCourante } from "../i18n";
import { boucleInacheveePour } from "./boucleSequencesGlobal";
import { dossierDe, memeDossier } from "./corpus-dossier";
import type { FichierDuLot, LotCourant } from "./lotGlobal";

const en = () => langueCourante() === "en";

/**
 * Le message d'une fin qui attend, ou null quand elle peut écrire.
 *
 * UNE BOUCLE PAR VOIX, PAR CRÉNEAU OU PAR CERCLE ENTRE LE DÉBUT ET LA FIN DU LOT rejoue le graphe pour
 * chaque morceau, et la fin du lot avec lui. Ce qu'elle reçoit avant la dernière de ces passes n'est
 * qu'un morceau du résultat : voir `boucleInacheveePour`.
 */
export function attenteDeLaFin(noeudId: string, rang: string): string | null {
  const b = boucleInacheveePour(noeudId);
  return b && `${rang}\n${en() ? "waiting for the inner loop" : "attend la boucle intérieure"} · ${b.index + 1}/${b.morceaux.length}`;
}

/** Vrai quand le dossier de sortie est celui d'où vient ce fichier ; une pièce fabriquée n'en a pas. */
export const estLeDossierDEntree = (dossier: string, fichier: FichierDuLot): boolean =>
  fichier.chemin !== "" && memeDossier(dossier, dossierDe(fichier.chemin));

/** Ce que chaque fin a en cours, par l'état qu'elle garde dans le lot : il meurt avec lui. */
const enCours = new WeakMap<object, Promise<unknown>>();

/**
 * Fait ce travail quand le précédent de la même fin est fini, réussi ou non.
 *
 * UNE PASSE COUPÉE LAISSE SON ÉCRITURE ALLER AU BOUT. Sur un disque lent, la passe rejouée la rattrapait : la
 * plus ancienne des deux, finie la dernière, aurait laissé dans le fichier le réglage d'avant, et deux ajouts
 * au même fichier unique se seraient croisés. L'attente se fait dans l'exécuteur, donc « Arrêter » la quitte,
 * et une passe coupée pendant qu'elle attend n'écrit rien : la suivante a mieux à écrire.
 */
export function apresLEcriture<R>(etat: object, signal: AbortSignal | undefined, travail: () => Promise<R>): Promise<R> {
  const suite = (enCours.get(etat) ?? Promise.resolve()).then(() => {
    if (signal?.aborted) throw new ErreurAnnulation();
    return travail();
  });
  enCours.set(etat, suite.catch(() => {}));
  return suite;
}

/** De qui est ce chemin dans ce lot : de personne, de cette fin à ce rang, ou d'un autre. */
export function auteurDuChemin(lot: LotCourant, chemin: string, noeudId: string): "personne" | "elle" | "autre" {
  const e = lot.nomsEcrits.get(chemin.toLowerCase());
  if (!e) return "personne";
  return e.noeudId === noeudId && e.index === lot.index ? "elle" : "autre";
}
