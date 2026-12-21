// workers/composer-modele-worker.ts — Composer des pièces avec un modèle appris, hors du fil de la page.
//
// UNE TÂCHE, UNE PIÈCE, OU LA PERTE DU TEST : « Éprouver un modèle » en demande des dizaines, qui se
// répartissent sur plusieurs ouvriers ; « Composer avec un modèle » n'en demande qu'une. Le modèle n'est
// préparé qu'une fois par ouvrier.
import { executerTache, type TachesDuModele, type FruitDeTache } from "../audio/apprentissage/taches";
import { preparerModele, type ModelePret } from "../audio/apprentissage/usage";
import { servirParLot } from "./servir-par-lot";

servirParLot<TachesDuModele, ModelePret, FruitDeTache>((o) => preparerModele(o.modele), executerTache);
