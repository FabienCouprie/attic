// src/workers/niveau-worker.ts — Les niveaux d'un écart, hors du fil de l'interface.
//
// Le dialogue est dans `servir-par-lot`, le calcul dans `audio/ecart-niveau.ts` : ce fichier ne fait que les joindre.
// UNE SEULE TÂCHE : les entrées et la sortie d'un nœud, mesurées ensemble.
//
// **Relevé avant, dans Electron : 750 ms de gel pour les deux mesures d'un son de 3 min 56 en stéréo.**
import { niveauDeCanaux, type CanauxAMesurer } from "../audio/ecart-niveau";
import { servirUneFois } from "./servir-par-lot";

servirUneFois<{ tampons: CanauxAMesurer[] }, number[]>((o) => o.tampons.map(niveauDeCanaux));
