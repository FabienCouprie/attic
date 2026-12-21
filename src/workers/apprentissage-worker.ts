// workers/apprentissage-worker.ts — L'apprentissage d'un modèle MIDI, hors du fil de la page.
//
// POURQUOI SON PROPRE DIALOGUE, et non celui de `servir-par-lot.ts`. Un apprentissage dure des minutes, dit
// ce qu'il voit en chemin, et surtout S'ARRÊTE SANS ÊTRE TUÉ : à « Arrêter », la page lui demande de finir
// son pas et de rendre ce qu'il a, pour que la suite reprenne là. Les autres ouvriers se terminent d'un coup.
//
// LA CARTE GRAPHIQUE SE PREND ICI : WebGPU existe dans un ouvrier, et l'interface garde la sienne.
import { CarteAbsente, MoteurCarte } from "../audio/apprentissage/moteur-carte";
import { ApprentissageDiverge, type PointDeCourbe } from "../audio/apprentissage/boucle";
import {
  entrainer, EntrainementRefuse, type DemandeDEntrainement, type Etape, type ResultatDEntrainement,
} from "../audio/apprentissage/entrainement";
import type { ApprentissageEnCours } from "../audio/apprentissage/modele";

/** Ce que la page envoie. */
export type DemandeALOuvrier = { type: "apprendre"; demande: DemandeDEntrainement } | { type: "arreter" };

/**
 * Ce que l'ouvrier dit de lui-même, en route puis à la fin.
 *
 * TOUT CE QUI EST EN ROUTE EST DE TYPE `progress` : la garde des ouvriers (`plugins/garde-worker.ts`) tient
 * tout autre message pour la réponse attendue, et ne dirait plus rien d'un ouvrier mort ensuite.
 */
export type ReponseDeLOuvrier =
  | { type: "progress"; quoi: "etape"; etape: Etape }
  | { type: "progress"; quoi: "point"; point: PointDeCourbe; courbe: readonly PointDeCourbe[]; meilleur: number; total: number; restantes: number }
  | { type: "progress"; quoi: "sauvegarde"; enCours: ApprentissageEnCours }
  | { type: "done"; resultat: ResultatDEntrainement }
  | { type: "error"; msg: string; raison?: "carte" | "diverge" | EntrainementRefuse["raison"] };

let arrete = false;
const dire = (r: ReponseDeLOuvrier) => self.postMessage(r);

const raisonDe = (e: unknown) =>
  e instanceof CarteAbsente ? "carte" : e instanceof ApprentissageDiverge ? "diverge" : e instanceof EntrainementRefuse ? e.raison : undefined;

self.onmessage = async (e: MessageEvent<DemandeALOuvrier>) => {
  if (e.data.type === "arreter") { arrete = true; return; }
  try {
    const resultat = await entrainer(e.data.demande, (o) => MoteurCarte.creer(o), {
      etape: (etape) => dire({ type: "progress", quoi: "etape", etape }),
      point: (point, etat) => dire({ type: "progress", quoi: "point", point, ...etat }),
      sauvegarde: (enCours) => dire({ type: "progress", quoi: "sauvegarde", enCours }),
      arret: () => arrete,
    });
    dire({ type: "done", resultat });
  } catch (err) {
    dire({ type: "error", msg: String((err as Error)?.message ?? err), raison: raisonDe(err) });
  }
};
