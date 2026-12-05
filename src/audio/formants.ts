// audio/formants.ts — Décalage formantique en deux étapes :
// 1. Pitch shift en domaine temporel (réutilise etirerDureeVoie + reechantillonnerVoie)
// 2. Correction formantique en domaine spectral (filtre cepstral, pas de pitch shift spectral)
//
// Avantage : pas de problème de phase (le pitch shift temporel préserve la phase,
// et la correction formantique est un simple filtre spectral appliqué frame par frame).

import { fft } from "./fft";
import { creerFenetreHann, etirerDureeVoie, reechantillonnerVoie } from "./commun";

const N_FFT = 2048;
const HOP = 512;
const NB_BINS = N_FFT / 2;
const CEPSTRE_ORDRE = 30;

const FENETRE = creerFenetreHann(N_FFT);

// ─── Enveloppe spectrale par cepstre liftering ───

function enveloppeSpectrale(magnitude: Float64Array): Float64Array {
  const logMag = new Float64Array(NB_BINS);
  for (let b = 0; b < NB_BINS; b++) logMag[b] = Math.log(Math.max(magnitude[b], 1e-10));

  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  for (let b = 0; b < NB_BINS; b++) re[b] = logMag[b];
  for (let b = 1; b < NB_BINS; b++) re[N_FFT - b] = logMag[b];
  fft(re, im, false);

  for (let i = CEPSTRE_ORDRE + 1; i < N_FFT - CEPSTRE_ORDRE; i++) re[i] = 0;

  for (let i = 0; i < N_FFT; i++) im[i] = -im[i];
  fft(re, im, false);
  for (let i = 0; i < N_FFT; i++) { re[i] /= N_FFT; im[i] = -im[i] / N_FFT; }

  const enveloppe = new Float64Array(NB_BINS);
  for (let b = 0; b < NB_BINS; b++) enveloppe[b] = Math.exp(re[b]);
  return enveloppe;
}

// ─── Décalage d'une enveloppe spectrale ───

function decaleEnveloppe(env: Float64Array, ratio: number): Float64Array {
  const shifted = new Float64Array(NB_BINS);
  for (let b = 0; b < NB_BINS; b++) {
    const srcBin = b / ratio;
    const srcIdx = Math.floor(srcBin);
    const frac = srcBin - srcIdx;
    if (srcIdx + 1 < NB_BINS) {
      shifted[b] = env[srcIdx] * (1 - frac) + env[srcIdx + 1] * frac;
    } else if (srcIdx < NB_BINS) {
      shifted[b] = env[srcIdx];
    } else {
      shifted[b] = env[NB_BINS - 1];
    }
  }
  return shifted;
}

// ─── Correction formantique spectrale ───
// Applique un filtre spectral qui corrige les formants du signal pitché
// pour les ramener à la position souhaitée.
//
// Le pitch shift temporel déplace TOUS les formants avec la hauteur.
// Si on veut garder les formants originaux (pas d'effet helium) :
//   → diviser par l'enveloppe décalée (pitchRatio) et multiplier par l'originale
// Si on veut aussi décaler les formants (formantRatio) :
//   → diviser par l'enveloppe décalée (pitchRatio) et multiplier par l'enveloppe décalée (formantRatio)

/**
 * LE SIGNAL EST PROLONGÉ D'UNE TRAME DE SILENCE DE CHAQUE CÔTÉ, puis rogné. Sans cela, les premiers
 * échantillons ne sont couverts que par le bord d'une seule fenêtre, dont le poids tend vers zéro :
 * le recollement divise par ce poids, ce qui est exact pour une trame inchangée et explose dès que
 * le filtre correctif la modifie. Mesuré avant correction : une crête de 24 à l'échantillon 3, pour
 * un son qui culminait à 0,5.
 */
function correctionFormantique(
  signal: Float32Array,
  pitchRatio: number,
  formantRatio: number,
): Float32Array {
  const prolonge = new Float32Array(signal.length + 2 * N_FFT);
  prolonge.set(signal, N_FFT);
  return correctionFormantiqueBrute(prolonge, pitchRatio, formantRatio).slice(N_FFT, N_FFT + signal.length);
}

function correctionFormantiqueBrute(
  signal: Float32Array,
  pitchRatio: number,
  formantRatio: number,
): Float32Array {
  const n = signal.length;
  const nframes = Math.max(1, Math.ceil((n - N_FFT) / HOP) + 1);
  const out = new Float64Array(n);
  const norm = new Float64Array(n);

  // L'enveloppe de correction = envOriginale / envPitchée
  // où envPitchée = enveloppe originale décalée par pitchRatio
  // et envOriginale est recalculée pour compenser
  // En pratique : on calcule l'enveloppe de chaque frame, puis on applique
  // le filtre correctif = envCible / envActuelle

  for (let f = 0; f < nframes; f++) {
    const start = f * HOP;
    const re = new Float64Array(N_FFT);
    const im = new Float64Array(N_FFT);

    // Fenêtre
    for (let i = 0; i < N_FFT; i++) {
      re[i] = (start + i < n ? signal[start + i] : 0) * FENETRE[i];
    }
    fft(re, im, false);

    // Magnitude
    const mag = new Float64Array(NB_BINS);
    const phase = new Float64Array(NB_BINS);
    for (let b = 0; b < NB_BINS; b++) {
      mag[b] = Math.hypot(re[b], im[b]);
      phase[b] = Math.atan2(im[b], re[b]);
    }

    // Enveloppe actuelle (formants après pitch shift)
    const envActuelle = enveloppeSpectrale(mag);

    // Enveloppe cible :
    // - Si formantRatio = 1.0 → on veut restaurer les formants originaux
    //   (qui ont été décalés par pitchRatio) → envCible = envActuelle décalée par 1/pitchRatio
    // - Si formantRatio ≠ 1.0 → on veut envActuelle décalée par formantRatio/pitchRatio
    const ratioCorrection = formantRatio / pitchRatio;
    const envCible = decaleEnveloppe(envActuelle, ratioCorrection);

    // Filtre correctif : multiplier la magnitude par envCible / envActuelle
    const filtre = new Float64Array(NB_BINS);
    for (let b = 0; b < NB_BINS; b++) {
      // Borné à +24 dB : là où l'enveloppe actuelle est presque nulle, le rapport n'a plus de sens
      // et ne ferait qu'amplifier du bruit de calcul.
      filtre[b] = Math.min(16, envCible[b] / Math.max(envActuelle[b], 1e-10));
    }

    // Appliquer le filtre (garder la phase originale)
    for (let b = 0; b < NB_BINS; b++) {
      const newMag = mag[b] * filtre[b];
      re[b] = newMag * Math.cos(phase[b]);
      im[b] = newMag * Math.sin(phase[b]);
    }

    // Symétrie hermitienne
    for (let b = 1; b < NB_BINS; b++) {
      re[N_FFT - b] = re[b];
      im[N_FFT - b] = -im[b];
    }
    im[0] = 0;
    if (N_FFT % 2 === 0) im[N_FFT / 2] = 0;

    // IFFT
    for (let i = 0; i < N_FFT; i++) im[i] = -im[i];
    fft(re, im, false);
    for (let i = 0; i < N_FFT; i++) { re[i] /= N_FFT; im[i] = -im[i] / N_FFT; }

    // Overlap-add
    for (let i = 0; i < N_FFT; i++) {
      const pos = start + i;
      if (pos < n) {
        out[pos] += re[i] * FENETRE[i];
        norm[pos] += FENETRE[i] * FENETRE[i];
      }
    }
  }

  const result = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    result[i] = norm[i] > 1e-10 ? out[i] / norm[i] : 0;
  }
  return result;
}

// ─── Fonction principale ───

export interface OptionsFormants {
  pitchSemiTons: number;
  formantRatio: number;
}

/**
 * Le décalage de formants d'UNE voie, sans `AudioBuffer`.
 *
 * Tout le calcul l'était déjà : `AudioBuffer` ne servait que de récipient, et les deux briques de
 * l'étape de transposition ont maintenant des cœurs par voie. C'est ce qui permet au traitement de
 * quitter le fil de l'interface, `AudioBuffer` n'existant pas dans un worker. Il est le coût
 * dominant du voice changer sur ses préréglages les plus employés.
 */
export function shiftFormantsVoie(x: Float32Array, o: OptionsFormants): Float32Array {
  const pitchRatio = Math.pow(2, o.pitchSemiTons / 12);
  const len = x.length;

  // Étape 1 : pitch shift en domaine temporel (préserve la phase)
  //
  // TOUTE TRANSPOSITION NON NULLE EST APPLIQUÉE, et c'est une réparation du 2026-12-05. Le seuil
  // était un rapport à moins de 1 % de un : entre −17,4 et +17,2 cents, la hauteur était laissée telle
  // quelle sans que rien le dise. Au pas d'un demi-ton il ne mordait jamais ; au centième, une
  // transposition de 0,1 demi-ton n'aurait rien fait. Le seuil des formants, lui, reste : leur réglage
  // va par pour cent, et 0,99 comme 1,01 le franchissent déjà.
  let pitchShifted = x;
  if (pitchRatio !== 1) {
    pitchShifted = reechantillonnerVoie(etirerDureeVoie(x, pitchRatio), pitchRatio, len);
  }

  // Étape 2 : correction formantique en domaine spectral
  // Si pas de pitch shift et pas de formant shift → retourner tel quel
  if (pitchRatio === 1 && Math.abs(o.formantRatio - 1) < 0.01) {
    return x;
  }

  return correctionFormantique(pitchShifted, pitchRatio, o.formantRatio);
}

export function shiftFormants(
  buffer: AudioBuffer,
  pitchSemiTons: number,
  formantRatio: number,
): AudioBuffer {
  const pitchRatio = Math.pow(2, pitchSemiTons / 12);
  if (pitchRatio === 1 && Math.abs(formantRatio - 1) < 0.01) {
    return buffer;
  }
  const resultat = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels, length: buffer.length, sampleRate: buffer.sampleRate,
  });
  const o = { pitchSemiTons, formantRatio };
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    resultat.getChannelData(ch).set(shiftFormantsVoie(buffer.getChannelData(ch), o));
  }
  return resultat;
}
