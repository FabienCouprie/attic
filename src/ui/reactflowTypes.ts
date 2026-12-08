// ui/reactflowTypes.ts — Définitions stables de nodeTypes/edgeTypes pour React Flow.
// Extrait de App.tsx pour éviter la recréation de l'objet à chaque hot-reload,
// qui déclenche l'avertissement React Flow #002.
//
// CHAQUE TYPE EST DONNÉ DERRIÈRE SA FRONTIÈRE D'ERREUR (`ui/FrontiereLocale.tsx`). Un nœud dont le
// rendu lève garde sa place sur le canevas et y dit son erreur ; un câble dont le dessin lève devient
// un trait droit. Sans elles, l'un ou l'autre remplaçait l'application entière.
// `ui/frontieres-posees.test.ts` refuse qu'un type entre dans ces tables sans la sienne.
import { createElement } from "react";
import { AtelierNode } from "./AtelierNode";
import { AreteDeRepli, AretePersonnalisee } from "./AretePersonnalisee";
import { garder } from "./FrontiereLocale";

export const nodeTypes = {
  // Les données du nœud valent une nouvelle chance : un réglage changé, et le rendu est retenté.
  atelier: garder(AtelierNode, { lieu: "frontiere.noeud", forme: "noeud", reprise: (p) => p.data }),
};
export const edgeTypes = {
  // Un trait n'a pas de bouton : sélectionner le câble tombé, ou le désélectionner, lui fait retenter
  // son dessin. Ses coordonnées ne valent pas une nouvelle chance, sinon un nœud qu'on déplace ferait
  // retomber le câble à chaque image.
  "arete-personnalisee": garder(AretePersonnalisee, {
    lieu: "frontiere.arete", forme: "vue", reprise: (p) => p.selected, repli: (p) => createElement(AreteDeRepli, p),
  }),
};
