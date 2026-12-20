// ui/reprise-ratee.ts — La séance précédente n'a pas pu être reprise : son projet est protégé, et cela se dit.
//
// ═══ MESURÉ DANS ELECTRON 43 LE 2026-12-20, SUR UN PROFIL JETABLE ═══
//
// Une reprise qui levait laissait un canevas vide, et seule la console le disait. Mais la fenêtre gardait
// le fichier de la séance : un projet de huit nœuds, un nœud posé sur ce canevas vide, et 27 s plus tard
// la sauvegarde automatique avait remplacé les huit par lui. La cause mesurée, un câble sans port, ne fait
// plus lever la reprise (`ui/projet-lu.ts`) ; toute autre la ferait lever de même.
//
// LE FICHIER COURANT EST DÉTACHÉ D'ABORD, avant toute question : la sauvegarde automatique bat pendant que
// la boîte est ouverte. C'est ce que fait déjà « Ouvrir sans le graphe en cours » (D3-C), et pour la même
// raison : le projet reste sur le disque tel qu'il a été enregistré.
//
// LE GRAPHE DE LA SÉANCE S'OFFRE ENSUITE À L'ENREGISTREMENT, tel quel, par la même mise de côté. Refuser,
// ou fermer le dialogue, n'efface rien : la relance le retrouvera, tant qu'aucun geste ne l'a remplacé.
import { traduire } from "../i18n";
import { demander as demanderParLaBoite } from "./boite-attic";
import { mettreDeCoteLeGrapheEnCours, type IssueMiseDeCote } from "./sans-le-graphe";

export interface MoyensDeReprise {
  /** Le fichier que la séance portait, ou rien. */
  fichier: string | null;
  detacher?: () => void;
  demander?: (message: string) => Promise<boolean>;
  mettreDeCote?: () => Promise<IssueMiseDeCote>;
}

/** Détache le fichier, dit l'échec, et met le graphe de la séance de côté si on le demande. */
export async function direLaRepriseRatee(e: unknown, m: MoyensDeReprise): Promise<void> {
  m.detacher?.();
  const message = [
    traduire("reprise.ratee").replace("{cause}", () => e instanceof Error ? e.message : String(e)),
    m.fichier ? traduire("reprise.ratee.fichier").replace("{chemin}", () => m.fichier!) : "",
    traduire("reprise.ratee.question"),
  ].filter(Boolean).join("\n\n");
  if (!(await (m.demander ?? demanderParLaBoite)(message))) return;
  try {
    await (m.mettreDeCote ?? mettreDeCoteLeGrapheEnCours)();
  } catch (echec) {
    console.error("[attic] Le graphe de la séance n'a pas pu être mis de côté", echec);
  }
}
