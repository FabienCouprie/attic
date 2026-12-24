// src/workers/suppression-clics-worker.ts — La suppression de clics d'une voie, hors du fil de l'interface.
//
// Le dialogue est dans `servir-par-canal`, le calcul dans `audio/suppression-clics.ts` : ce fichier
// ne fait que les joindre. Le calcul par l'erreur de prédiction et l'interpolation autorégressive
// coûte bien plus que l'ancien seuil sur la dérivée, d'où ce worker.
import { supprimerClicsVoie } from "../audio/suppression-clics";
import { servirParCanal } from "./servir-par-canal";

servirParCanal<Record<string, number | Float32Array>, Float32Array>(
  (x, o) => supprimerClicsVoie(x, { seuil: o.seuil, fenetreMs: Number(o.fenetre), sr: Number(o.sr) }).signal,
);
