// plugins/lot-fin.ts — Ce que toutes les fins de boucle collection se demandent avant d'écrire.

import { langueCourante } from "../i18n";
import { boucleInacheveePour } from "./boucleSequencesGlobal";
import { dossierDe, memeDossier } from "./corpus-dossier";
import type { FichierDuLot } from "./lotGlobal";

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
