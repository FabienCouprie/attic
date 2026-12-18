### Fixed

- **LA PCA NEURONALE COMPTE UN TRAVAIL, ET NON PLUS UN TEMPS, ET SA GRAINE TIENT (N12-A).** Son mode
  automatique coupait l'entraînement sur l'horloge, comme les continuations spectrales jusqu'au
  2026-10-27 : le premier passage de nuit (run 49365826186, 2026-12-14) rendait deux sons à la
  graine 4242, « arrêté par budget temps ». Sur ce poste au repos, dans une même page, sur l'entrée
  du banc, les 3 s laissaient une époque au premier appel et trois aux suivants (perte 1,0087 puis
  0,9061).
  - `coutParEpoque` compte les multiplications-additions des couches denses, et `TRAVAIL_AUTO`
    est calibré sur les trois époques que l'horloge laissait à chaud. Trois appels rendent
    désormais la même perte, 0,9061, le premier compris ; le son du premier appel change donc.
  - `pca-epoques.test.ts` (5 cas) est vu rouge sur un travail mal calibré (5 époques au lieu de 3).
  - Un budget positif, donné à la main, coupe toujours sur l'horloge, et les docs de « Époques »,
    « Graine » et « Budget » le disent.
  - N8-A, qui aurait borné par le temps tout réglage `budget: true`, n'est pas codé : il aurait
    cassé la graine des continuations spectrales.
