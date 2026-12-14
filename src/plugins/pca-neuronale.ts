// plugins/pca-neuronale.ts — Nœud PCA neuronale (Autres → Test zone).
import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { appliquerPcaNeuronale } from "../audio/pca-neuronale";
import { TAILLES_FENETRE, choixFenetre } from "../audio/fenetres-analyse";

export const fiches: FicheAudio[] = ([
  fiche({
    id: "pca-neuronale",
    nom: "PCA neuronale",
    nomEn: "Neural PCA",
    univers: "Autres",
    famille: "Test zone",
    resume: "Entraîne un autoencodeur non linéaire sur le spectrogramme d'une piste pour en filtrer la texture et la resynthétiser.",
    resumeEn: "Trains a non-linear autoencoder on a track's spectrogram to filter its texture and resynthesize it.",
    entrees: [{ nom: "Audio", type: "audio" }],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      {
        nom: "FFT", nomEn: "FFT", type: "choix",
        ...choixFenetre(TAILLES_FENETRE),
        defaut: "2048", defautEn: "2048",
        doc: "Taille de la fenêtre FFT (puissance de 2). Détermine le nombre de bins fréquentiels.",
        docEn: "FFT window size (power of 2). Determines the number of frequency bins.",
      },
      {
        nom: "Hop", nomEn: "Hop", type: "nombre", plage: [10, 100], pas: 1, defaut: 25, unite: "%",
        doc: "Saut entre deux fenêtres consécutives, en pourcentage de la taille FFT. 25 % = 75 % de recouvrement.",
        docEn: "Hop size between consecutive windows, as a percentage of FFT size. 25% = 75% overlap.",
      },
      {
        nom: "Axes", nomEn: "Axes", type: "nombre", plage: [1, 1024], pas: 1, defaut: 64, unite: "",
        doc: "Nombre d'axes de l'espace latent (goulot de l'autoencodeur).",
        docEn: "Number of axes in the latent space (autoencoder bottleneck).",
      },
      {
        nom: "Couches", nomEn: "Layers", type: "nombre", plage: [1, 6], pas: 1, defaut: 2, unite: "",
        doc: "Nombre de couches cachées entre l'entrée et l'espace latent. Les tailles sont déduites par interpolation géométrique.",
        docEn: "Number of hidden layers between input and latent space. Sizes are derived by geometric interpolation.",
      },
      {
        nom: "Activation", nomEn: "Activation", type: "choix",
        options: ["ReLU", "Tanh"],
        optionsEn: ["ReLU", "Tanh"],
        optionIds: ["relu", "tanh"],
        defaut: "ReLU", defautEn: "ReLU",
        doc: "Fonction d'activation des couches cachées.",
        docEn: "Hidden layer activation function.",
      },
      {
        nom: "Époques", nomEn: "Epochs", type: "nombre", plage: [1, 1000], pas: 1, defaut: 100, unite: "",
        doc: "Nombre maximal d'époques d'entraînement. Avec « Budget » à 0, le nombre d'époques est borné d'après la taille du calcul ; avec un budget positif, l'entraînement s'arrête quand ce temps est écoulé.",
        docEn: "Maximum number of training epochs. With « Budget » at 0, the number of epochs is bounded by the size of the computation; with a positive budget, training stops once that time has elapsed.",
      },
      {
        nom: "Apprentissage", nomEn: "Learning rate", type: "nombre", plage: [0.0001, 0.01], pas: 0.0001, defaut: 0.001, unite: "",
        doc: "Taux d'apprentissage de l'optimiseur Adam.",
        docEn: "Adam optimizer learning rate.",
      },
      {
        nom: "Graine", graine: true, nomEn: "Seed", type: "nombre", plage: [0, 999999], pas: 1, defaut: 1, unite: "",
        doc: "Graine pour l'initialisation des poids et le mêlage des trames. Même piste, mêmes réglages et même graine rendent le même résultat avec « Budget » à 0. Avec un budget positif qui arrête l'entraînement, le point d'arrêt dépend de la machine et deux passes diffèrent ; le message le dit alors.",
        docEn: "Seed for weight initialization and frame shuffling. Same track, same settings and same seed give the same result with « Budget » at 0. With a positive budget that stops training, the stopping point depends on the machine and two passes differ; the message says so when that happens.",
      },
      {
        nom: "Budget", nomEn: "Budget", type: "nombre", plage: [0, 300000], pas: 1000, defaut: 0, unite: "ms",
        budget: true,
        doc: "Budget temps d'entraînement en millisecondes. 0 = automatique : le nombre d'époques est borné d'après la taille du calcul, et le résultat est reproductible. Un budget positif qui interrompt l'entraînement rend le résultat non reproductible, le point d'arrêt dépendant de la machine ; voir « Graine ».",
        docEn: "Training time budget in milliseconds. 0 = automatic: the number of epochs is bounded by the size of the computation, and the result is reproducible. A positive budget that interrupts training makes the result non reproducible, the stopping point depending on the machine; see « Seed ».",
      },
    ],
    async executer(ctx) {
      const audio = entreeAudio(ctx, 0);
      if (sansEntree(audio)) return audio;
      const fftSize = parseInt(ctx.paramTexte("FFT", "2048"), 10);
      const hopPercent = ctx.paramNombre("Hop", 25);
      const latentDim = ctx.paramNombre("Axes", 64);
      const hiddenLayers = ctx.paramNombre("Couches", 2);
      const activation = ctx.paramTexte("Activation", "relu") as "relu" | "tanh";
      const epochs = ctx.paramNombre("Époques", 100);
      const learningRate = ctx.paramNombre("Apprentissage", 0.001);
      const seed = ctx.paramNombre("Graine", 1);
      const budget = ctx.paramNombre("Budget", 0);

      const { audio: out, message } = await appliquerPcaNeuronale(audio, {
        fftSize,
        hopPercent,
        latentDim,
        hiddenLayers,
        activation,
        epochs,
        learningRate,
        seed,
        budgetMs: budget,
        onProgress: ctx.onProgress,
        signal: ctx.signal,
      });
      return { valeurs: [out], message };
    },
  }),
] as FicheAudio[]).map(avecDoc);
