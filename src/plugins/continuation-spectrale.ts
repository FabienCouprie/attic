// plugins/continuation-spectrale.ts — Deux nœuds de prolongation d'une piste
// par prédiction autoregressive sur son spectrogramme (famille Test zone).
import { fiche, lecteurDe, reglagePartage, type ContexteQuiDeclare } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { appliquerContinuationSpectrale, type ContinuationSpectraleResultat } from "../audio/continuation-spectrale";
import { TAILLES_FENETRE, choixFenetre } from "../audio/fenetres-analyse";

/** La taille de transformée, et ce qui la borne là où elle l'est. */
const fft = (tailles: readonly number[], borne = { fr: "", en: "" }) => reglagePartage({
  nom: "FFT", nomEn: "FFT", type: "choix",
  ...choixFenetre(tailles),
  defaut: "2048", defautEn: "2048",
  doc: `Taille de la fenêtre FFT. Détermine la résolution fréquentielle et le nombre de bins.${borne.fr}`,
  docEn: `FFT window size. Determines frequency resolution and number of bins.${borne.en}`,
});

/**
 * LA TAILLE DE L'AR S'ARRÊTE À 4096, ET C'EST SA SEULE DIFFÉRENCE DE RÉGLAGES. Le modèle autorégressif
 * apprend une matrice pleine, de Historique × bins vers bins, qui pèse au carré du nombre de bins :
 * à 8192 points et 32 trames, 4097 × 4097 × 32 poids font 2,1 Go avant les deux moments d'Adam. Le
 * LSTM passe par ses unités cachées et n'a pas ce carré.
 */
const FFT_AR = fft([256, 512, 1024, 2048, 4096], {
  fr: " Elle s'arrête à 4096 : le modèle apprend une matrice pleine de Historique × bins vers bins, et à 8192 points sur 32 trames ses seuls poids pèseraient 2,1 Go.",
  en: " It stops at 4096: the model learns a full matrix from History × bins to bins, and at 8192 points over 32 frames its weights alone would weigh 2.1 GB.",
});

const PARAMETRES_COMMUNS = [
  reglagePartage({
    nom: "Durée générée", nomEn: "Generated duration", type: "curseur",
    plage: [1, 60], pas: 1, defaut: 5, unite: "s",
    doc: "Durée de la prolongation à générer, en secondes.",
    docEn: "Duration of the continuation to generate, in seconds.",
  }),
  fft(TAILLES_FENETRE),
  reglagePartage({
    nom: "Hop", nomEn: "Hop", type: "nombre", plage: [10, 100], pas: 1, defaut: 25, unite: "%",
    doc: "Saut entre deux fenêtres consécutives, en pourcentage de la taille FFT. 25 % = 75 % de recouvrement.",
    docEn: "Hop size between consecutive windows, as a percentage of FFT size. 25% = 75% overlap.",
  }),
  reglagePartage({
    nom: "Historique", nomEn: "History", type: "nombre", plage: [1, 32], pas: 1, defaut: 4, unite: "frames",
    doc: "Nombre de frames passées utilisées pour prédire la frame suivante. Plus c'est grand, plus le contexte est long (mais plus lourd à entraîner).",
    docEn: "Number of past frames used to predict the next frame. Larger = more context (but heavier to train).",
  }),
  reglagePartage({
    nom: "Époques", nomEn: "Epochs", type: "nombre", plage: [1, 1000], pas: 1, defaut: 100, unite: "",
    doc: "Nombre maximal d'époques d'entraînement. Avec « Budget » à 0, le nombre d'époques est borné d'après la taille du calcul ; avec un budget positif, l'entraînement s'arrête quand ce temps est écoulé.",
    docEn: "Maximum number of training epochs. With « Budget » at 0, the number of epochs is bounded by the size of the computation; with a positive budget, training stops once that time has elapsed.",
  }),
  reglagePartage({
    nom: "Apprentissage", nomEn: "Learning rate", type: "nombre", plage: [0.0001, 0.01], pas: 0.0001, defaut: 0.001, unite: "",
    doc: "Taux d'apprentissage de l'optimiseur Adam.",
    docEn: "Adam optimizer learning rate.",
  }),
  reglagePartage({
    nom: "Graine", graine: true, nomEn: "Seed", type: "nombre", plage: [0, 999999], pas: 1, defaut: 1, unite: "",
    doc: "Graine pour l'initialisation des poids. Même piste, mêmes réglages et même graine rendent le même résultat avec « Budget » à 0. Avec un budget positif qui arrête l'entraînement, le point d'arrêt dépend de la machine et deux passes diffèrent ; le message le dit alors.",
    docEn: "Seed for weight initialization. Same track, same settings and same seed give the same result with « Budget » at 0. With a positive budget that stops training, the stopping point depends on the machine and two passes differ; the message says so when that happens.",
  }),
  reglagePartage({
    nom: "Budget", nomEn: "Budget", type: "nombre", plage: [0, 300000], pas: 1000, defaut: 0, unite: "ms",
    budget: true,
    doc: "Budget temps d'entraînement en millisecondes. 0 = automatique : le nombre d'époques est borné d'après la taille du calcul, et le résultat est reproductible. Un budget positif qui interrompt l'entraînement rend le résultat non reproductible, le point d'arrêt dépendant de la machine ; voir « Graine ».",
    docEn: "Training time budget in milliseconds. 0 = automatic: the number of epochs is bounded by the size of the computation, and the result is reproducible. A positive budget that interrupts training makes the result non reproducible, the stopping point depending on the machine; see « Seed ».",
  }),
];

const PARAMETRES_LSTM = [
  reglagePartage({
    nom: "Unités cachées", nomEn: "Hidden units", type: "nombre", plage: [16, 512], pas: 16, defaut: 128, unite: "",
    doc: "Nombre d'unités cachées de la couche LSTM. Plus c'est grand, plus le modèle peut mémoriser de contexte (mais plus lent).",
    docEn: "Number of hidden units in the LSTM layer. Larger = more context memory (but slower).",
  }),
];

type NomCommun = (typeof PARAMETRES_COMMUNS)[number]["nom"];
type NomLstm = (typeof PARAMETRES_LSTM)[number]["nom"];

/**
 * Le rendu commun aux deux modes.
 *
 * CHAQUE MODE EXIGE DE SA FICHE CE QU'IL LIT. « Unités cachées » n'est lu qu'en LSTM, et la fiche AR
 * ne le déclare pas : le compilateur le demande à la seule fiche LSTM.
 */
function executerContinuation<N extends string, M extends "ar" | "lstm">(
  mode: M, ctx: ContexteQuiDeclare<N, M extends "lstm" ? NomCommun | NomLstm : NomCommun>,
) {
  const lu = lecteurDe<NomCommun | NomLstm>(ctx);
  const audio = entreeAudio(ctx, 0);
  if (sansEntree(audio)) return audio;
  const fftSize = parseInt(lu.paramTexte("FFT", "2048"), 10);
  const hopPercent = lu.paramNombre("Hop", 25);
  const dureeGenereS = lu.paramNombre("Durée générée", 5);
  const history = lu.paramNombre("Historique", 4);
  const epochs = lu.paramNombre("Époques", 100);
  const learningRate = lu.paramNombre("Apprentissage", 0.001);
  const seed = lu.paramNombre("Graine", 1);
  const budget = lu.paramNombre("Budget", 0);

  return appliquerContinuationSpectrale(audio, {
    mode,
    fftSize,
    hopPercent,
    dureeGenereS,
    history,
    hiddenUnits: mode === "lstm" ? lu.paramNombre("Unités cachées", 128) : 0,
    epochs,
    learningRate,
    seed,
    budgetMs: budget,
    onProgress: ctx.onProgress,
    signal: ctx.signal,
  }).then((result: ContinuationSpectraleResultat) => {
    const dureeTexte = result.dureeGenereeS.toFixed(2);
    const key = mode === "ar" ? "msg.continuation_ar_terminee_var_0_epochs_var_1_s" : "msg.continuation_lstm_terminee_var_0_epochs_var_1_s";
    // LE MESSAGE DIT CE QUI A ÉTÉ FAIT, ET NON CE QUI A ÉTÉ DEMANDÉ. Il affichait le réglage
    // « Époques », si bien qu'un entraînement coupé par le budget au bout de quelques époques
    // s'annonçait « 100 époques » ; et il jetait l'avertissement de divergence que le module
    // composait. La documentation de « Graine » promettait pourtant que le message dirait l'arrêt
    // sur budget. Relevé le 2026-10-27.
    const faites = [...new Set(result.epochsFaites)].join(", ");
    let message = traduire(key, `${faites}/${result.epochs}`, dureeTexte);
    if (result.arreteParBudget) message += traduire("msg.continuation.arret_budget");
    if (result.canauxDiverges.length > 0) {
      message += traduire("msg.continuation.divergence", result.canauxDiverges.map((c) => c + 1).join(", "));
    }
    return { valeurs: [result.audio], message };
  });
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "continuation-spectrale-ar",
    nom: "Continuation AR",
    nomEn: "AR Continuation",
    univers: "Autres",
    famille: "Test zone",
    resume: "Prolonge une piste en prédissant chaque frame spectrale à partir des frames précédentes par un modèle autoregressif linéaire.",
    resumeEn: "Extends a track by predicting each spectral frame from previous frames using a linear autoregressive model.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: PARAMETRES_COMMUNS.map((p) => (p.nom === "FFT" ? FFT_AR : p)),
    async executer(ctx) {
      return executerContinuation("ar", ctx);
    },
  }),
  fiche({
    id: "continuation-spectrale-lstm", nomDicte: "continuation du spectre", nomDicteEn: "spectrum continuation",
    nom: "Continuation LSTM",
    nomEn: "LSTM Continuation",
    univers: "Autres",
    famille: "Test zone",
    resume: "Prolonge une piste par un petit réseau récurrent (LSTM) entraîné à la volée sur les frames de son spectrogramme.",
    resumeEn: "Extends a track by a small recurrent network (LSTM) trained on the fly on its spectrogram frames.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [...PARAMETRES_COMMUNS, ...PARAMETRES_LSTM],
    async executer(ctx) {
      return executerContinuation("lstm", ctx);
    },
  }),
] as FicheAudio[]).map(avecDoc);
