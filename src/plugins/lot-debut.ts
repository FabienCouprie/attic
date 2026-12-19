// plugins/lot-debut.ts — Ce que répond un début de boucle collection avant de lire quoi que ce soit.
//
// LES QUATRE DÉBUTS ONT LES MÊMES QUESTIONS : un lot tourne-t-il, est-ce moi qui le mène, y a-t-il un
// fichier pour cette passe. Seule la lecture du fichier change d'un type à l'autre.

import { langueCourante } from "../i18n";
import { lotCourant, type FichierDuLot } from "./lotGlobal";

const en = () => langueCourante() === "en";

/** La réponse d'un début qui n'a rien à lire. */
export interface RefusDeDebut { valeurs: [null]; message: string; erreur?: true }

export type PasseDuDebut =
  | { fichier: FichierDuLot; rang: string; refus?: undefined }
  | { refus: RefusDeDebut };

/** Le fichier de la passe en cours pour ce début, ou ce qu'il répond à la place. `vide` dit qu'un dossier n'a rien pour lui. */
export function passeDuDebut(noeudId: string, vide: string): PasseDuDebut {
  const lot = lotCourant();
  const taire = (message: string): PasseDuDebut => ({ refus: { valeurs: [null], message } });
  if (!lot) {
    return taire(en() ? "Batch starts with the graph: press Run." : "Le lot démarre avec le graphe : lancez l'exécution.");
  }
  // UN SEUL DÉBUT MÈNE LE LOT, le premier du graphe. Le second recevait le fichier du premier, qu'il
  // soit ou non de son dossier et de son type, et seule la console le disait.
  if (lot.debutId !== noeudId) {
    return { refus: { valeurs: [null], erreur: true, message: en()
      ? "Another collection loop start leads this batch: a graph leads only one."
      : "Un autre début de boucle collection mène ce lot : un graphe n'en mène qu'un." } };
  }
  if (lot.fichiers.length === 0) return taire(vide);
  const fichier = lot.fichiers[lot.index];
  if (!fichier) return taire(en() ? "Pass out of range." : "Passe hors du lot.");
  return { fichier, rang: `${lot.index + 1}/${lot.fichiers.length}` };
}
