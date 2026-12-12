// src/workers/inference-onnx-worker.ts — Les inférences onnxruntime-web, hors du fil de l'interface.
//
// Le dialogue est dans `servir-par-demande`, le calcul dans `audio/inference-onnx.ts` : ce fichier
// ne fait que les joindre. « Débruitage IA » et le séparateur MDX-Net passent par ici.
import { traiterDemandeOnnx, type DemandeOnnx, type ResultatOnnx } from "../audio/inference-onnx";
import { servirParDemande } from "./servir-par-demande";
import { quandLaCarteLache } from "../audio/carte-onnx";

servirParDemande<DemandeOnnx, ResultatOnnx>(traiterDemandeOnnx);

// La carte qui lâche se dit à la page, hors de toute demande : c'est elle qui quitte ce worker (D16-C).
quandLaCarteLache((raison) => self.postMessage({ type: "carte-perdue", raison }));
