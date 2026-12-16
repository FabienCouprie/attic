// audio/effets-spectral.ts — Changer la duree ou la hauteur, par vocodeur de phase.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage.

import { etirerDuree, etirerDureeVoie, reechantillonnerVoie, creerFenetreHann } from "./commun";
import { valeurA, valeurUnique } from "./courbe";
import { frequenceDeTravail } from "./frequence-de-travail";

export function changerTempo(
  buffer: AudioBuffer, vitessePct: number | Float32Array, fenetreMs?: number,
): AudioBuffer {
  // La fenêtre, en millisecondes, ramenée à la puissance de deux la plus proche par `etirerDuree` :
  // courte, les attaques restent nettes ; longue, les sons tenus restent lisses.
  const taille = fenetreMs && fenetreMs > 0 ? Math.round((fenetreMs / 1000) * buffer.sampleRate) : undefined;
  const fixe = valeurUnique(vitessePct);
  if (fixe !== null) return etirerDuree(buffer, 100 / Math.max(1, fixe), taille);
  const facteurs = new Float32Array(buffer.length);
  for (let i = 0; i < facteurs.length; i++) facteurs[i] = 100 / Math.max(1, valeurA(vitessePct, i));
  return etirerDuree(buffer, facteurs, taille);
}

/**
 * Le changement de tonalité d'UNE voie, sans `AudioBuffer`.
 *
 * Étirer puis rééchantillonner du même rapport : la durée revient à sa valeur et la hauteur a bougé.
 * Ce cœur existe pour que les composants qui en dépendent puissent quitter le fil de l'interface,
 * `AudioBuffer` n'existant pas dans un worker. Les opérations sont celles de `changerTonalite`, sans
 * changement.
 *
 * Une courbe est lue sur la source, à la position du segment qu'elle transpose : la durée reste
 * celle de l'entrée, et la hauteur suit la courbe le long du matériau.
 */
export function changerTonaliteVoie(
  x: Float32Array, demiTons: number | Float32Array, sr?: number,
): Float32Array {
  const fixe = valeurUnique(demiTons);
  if (fixe !== null) {
    const ratio = Math.pow(2, fixe / 12);
    return reechantillonnerVoie(etirerDureeVoie(x, ratio), ratio, x.length);
  }
  return transposerParSegmentsVoie(
    x, (i) => valeurA(demiTons, i), sr ?? frequenceDeTravail(),
    (segment, semi) => changerTonaliteVoie(segment, semi),
  );
}

export function changerTonalite(buffer: AudioBuffer, demiTons: number | Float32Array): AudioBuffer {
  const resultat = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length: buffer.length,
    sampleRate: buffer.sampleRate,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    resultat.getChannelData(c).set(changerTonaliteVoie(buffer.getChannelData(c), demiTons, buffer.sampleRate));
  }
  return resultat;
}

/**
 * Une transposition par segments recouverts, quand la valeur varie au fil du son.
 *
 * Chaque segment reçoit la transposition que la courbe demande à sa position source, puis les
 * segments sont recollés par fenêtre de Hann et division par l'enveloppe de recouvrement. C'est le
 * procédé du glissando, généralisé à une courbe quelconque ; une courbe constante ne passe jamais
 * par ici, chaque appelant gardant son chemin fixe.
 */
export function transposerParSegmentsVoie(
  src: Float32Array,
  demiTonsEn: (positionSource: number, t: number) => number,
  sr: number,
  transposer: (segment: Float32Array, demiTons: number) => Float32Array,
  segmentSec = 0.1,
  segmentMin = 256,
): Float32Array {
  const len = src.length;
  if (len === 0) return new Float32Array(0);
  const desired = Math.max(segmentMin, Math.round(segmentSec * sr));
  const segmentLen = len >= 2 ? Math.max(1, Math.min(desired, Math.floor(len / 2))) : len;
  const hop = Math.max(1, Math.floor(segmentLen / 2));
  const N = Math.max(2, Math.ceil((len - segmentLen) / hop) + 1);
  const out = new Float32Array(len);
  const enveloppe = new Float32Array(len);
  const fenetre = creerFenetreHann(segmentLen);
  const segment = new Float32Array(segmentLen);
  for (let i = 0; i < N; i++) {
    const startSrc = i * hop;
    const t = i / (N - 1);
    for (let j = 0; j < segmentLen; j++) {
      const idx = startSrc + j;
      segment[j] = idx >= 0 && idx < len ? src[idx] : 0;
    }
    const position = Math.min(len - 1, startSrc + Math.floor(segmentLen / 2));
    const transpose = transposer(segment, demiTonsEn(position, t));
    for (let j = 0; j < segmentLen; j++) {
      const pos = startSrc + j;
      if (pos >= len) break;
      const w = fenetre[j];
      out[pos] += transpose[j] * w;
      enveloppe[pos] += w;
    }
  }
  for (let i = 0; i < len; i++) out[i] = enveloppe[i] > 1e-6 ? out[i] / enveloppe[i] : 0;
  return out;
}

/**
 * Un étirement par segments recouverts, quand le facteur varie au fil du son.
 *
 * La courbe se lit sur la source : la durée de sortie est l'intégrale du facteur sur la source, et
 * chaque segment part à la position que cette intégrale lui donne. Le segment lui-même est étiré
 * par l'outil de l'appelant, à son facteur local ; le recouvrement en fenêtre de Hann recolle les
 * tronçons par division de l'enveloppe.
 */
export function etirerParSegmentsVoie(
  src: Float32Array,
  facteurs: Float32Array,
  sr: number,
  etirerSegment: (segment: Float32Array, facteur: number) => Float32Array,
  segmentSec = 0.2,
  segmentMin = 256,
): Float32Array {
  const len = src.length;
  if (len === 0) return new Float32Array(0);
  const facteurEn = (i: number) => facteurs[Math.min(facteurs.length - 1, Math.max(0, i))] ?? 1;
  let total = 0;
  for (let i = 0; i < len; i++) total += facteurEn(i);
  const outLen = Math.max(1, Math.round(total));
  const desired = Math.max(segmentMin, Math.round(segmentSec * sr));
  const segmentLen = len >= 2 ? Math.max(1, Math.min(desired, Math.floor(len / 2))) : len;
  const hop = Math.max(1, Math.floor(segmentLen / 2));
  const N = Math.max(2, Math.ceil((len - segmentLen) / hop) + 1);
  const out = new Float64Array(outLen);
  const enveloppe = new Float64Array(outLen);
  const segment = new Float32Array(segmentLen);
  let posDstFlottant = 0;
  for (let i = 0; i < N; i++) {
    const startSrc = i * hop;
    for (let j = 0; j < segmentLen; j++) {
      const idx = startSrc + j;
      segment[j] = idx >= 0 && idx < len ? src[idx] : 0;
    }
    const centre = Math.min(len - 1, startSrc + Math.floor(segmentLen / 2));
    const etire = etirerSegment(segment, Math.max(0.01, facteurEn(centre)));
    const fenetre = creerFenetreHann(etire.length);
    // Les indices d'un tableau typé sont des entiers : un décalage flottant y écrivait sur une
    // propriété sans effet, et seuls les segments tombant sur un entier laissaient du son.
    const base = Math.round(posDstFlottant);
    for (let j = 0; j < etire.length; j++) {
      const pos = base + j;
      if (pos >= outLen) break;
      const w = fenetre[j];
      out[pos] += etire[j] * w;
      enveloppe[pos] += w;
    }
    for (let p = startSrc; p < startSrc + hop; p++) posDstFlottant += facteurEn(p);
  }
  const resultat = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) resultat[i] = enveloppe[i] > 1e-6 ? out[i] / enveloppe[i] : 0;
  return resultat;
}

// Glissando de tonalité : la hauteur évolue continuellement entre deux valeurs
// en demi-tons, tout en conservant la durée totale.
// L'algorithme découpe le signal en segments courts, applique un pitch-shift
// statique par segment (interpolation linéaire en demi-tons), puis recolle les
// segments par overlap-add avec fenêtre de Hann et normalisation d'enveloppe.
// Si les deux hauteurs sont identiques, on retombe sur un pitch-shift statique.
/** Ce qu'un glissando demande, une fois sorti de l'`AudioBuffer` qui le portait. */
export interface OptionsGlissando {
  debut: number | Float32Array;
  fin: number | Float32Array;
  /** La fréquence d'échantillonnage : un tableau de nombres ne la porte pas. */
  sr: number;
  segmentSec?: number;
}

/**
 * Le glissando de tonalité d'UNE voie, sans `AudioBuffer`.
 *
 * CE CŒUR EXISTE POUR QUE LE COMPOSANT PUISSE QUITTER LE FIL DE L'INTERFACE. `AudioBuffer` n'y
 * servait que de récipient — des canaux, une longueur, une fréquence d'échantillonnage — et c'est
 * lui seul qui retenait le calcul dans le fil. **Mesuré sur trois secondes de son : 615
 * millisecondes, et pas un seul message pendant ce temps**, donc un gel total, le plus long de tous
 * les effets relevés.
 *
 * LES OPÉRATIONS SONT CELLES D'AVANT, SANS CHANGEMENT : découpage en segments, transposition
 * statique de chacun, recollement par fenêtre de Hann et division par l'enveloppe de recouvrement.
 */
export function glissandoTonaliteVoie(x: Float32Array, o: OptionsGlissando): Float32Array {
  const debutFixe = valeurUnique(o.debut);
  const finFixe = valeurUnique(o.fin);
  if (debutFixe !== null && finFixe !== null) {
    if (Math.abs(finFixe - debutFixe) < 1e-6) return changerTonaliteVoie(x, debutFixe);
    const len = x.length;
    const segmentLen = Math.max(4096, Math.round((o.segmentSec ?? 0.2) * o.sr));
    if (len <= segmentLen) return glissandoCourtVoie(x, debutFixe, finFixe);

    const N = Math.max(2, Math.min(50, Math.round(len / (segmentLen / 2)) + 1));
    const overlap = Math.floor((len - segmentLen) / (N - 1));
    const outputLen = (N - 1) * overlap + segmentLen;

    const out = new Float32Array(outputLen);
    const enveloppe = new Float32Array(outputLen);
    const fenetre = creerFenetreHann(segmentLen);
    const segment = new Float32Array(segmentLen);

    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const semi = debutFixe + (finFixe - debutFixe) * t;
      const startSrc = i * overlap;
      for (let j = 0; j < segmentLen; j++) {
        const idx = startSrc + j;
        segment[j] = idx >= 0 && idx < len ? x[idx] : 0;
      }
      const transpose = changerTonaliteVoie(segment, semi);
      const startDst = i * overlap;
      for (let j = 0; j < segmentLen; j++) {
        const pos = startDst + j;
        if (pos >= outputLen) break;
        const w = fenetre[j];
        out[pos] += transpose[j] * w;
        enveloppe[pos] += w;
      }
    }

    for (let i = 0; i < outputLen; i++) out[i] = enveloppe[i] > 1e-6 ? out[i] / enveloppe[i] : 0;
    // Rallonger à la durée originale si le recouvrement a raccourci légèrement.
    return outputLen === len ? out : out.subarray(0, len);
  }
  const segmentSec = o.segmentSec ?? 0.2;
  return transposerParSegmentsVoie(
    x,
    (position, t) => {
      const debut = valeurA(o.debut, position);
      const fin = valeurA(o.fin, position);
      return debut + (fin - debut) * t;
    },
    o.sr,
    (segment, semi) => changerTonaliteVoie(segment, semi),
    segmentSec,
    4096,
  );
}

export function glissandoTonalite(
  buffer: AudioBuffer, debutDemiTons: number | Float32Array, finDemiTons: number | Float32Array,
  segmentSec = 0.2,
): AudioBuffer {
  const sr = buffer.sampleRate;
  const resultat = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels, length: buffer.length, sampleRate: sr,
  });
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const voie = glissandoTonaliteVoie(buffer.getChannelData(c), { debut: debutDemiTons, fin: finDemiTons, sr, segmentSec });
    resultat.getChannelData(c).set(voie.subarray(0, buffer.length));
  }
  return resultat;
}

// Fallback pour les sons plus courts qu'une fenêtre : lecture temporelle variable
// normalisée sur la durée originale. La trajectoire de pitch est exacte en forme,
// la hauteur moyenne est ramenée autour de l'original pour conserver la durée.
function glissandoCourtVoie(src: Float32Array, debutDemiTons: number, finDemiTons: number): Float32Array {
  const len = src.length;
  const dst = new Float32Array(len);

  const a = debutDemiTons;
  const b = finDemiTons - debutDemiTons;
  const A = Math.pow(2, a / 12);
  const k = (b * Math.LN2) / 12;
  const R1 = (A * (Math.exp(k) - 1)) / k;
  const invR1 = 1 / R1;

  for (let i = 0; i < len; i++) {
    const t = i / len;
    const R = (A * (Math.exp(k * t) - 1)) / k;
    const pos = len * R * invR1;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const p0 = idx - 1 >= 0 ? src[idx - 1] : 0;
    const p1 = idx < src.length ? src[idx] : 0;
    const p2 = idx + 1 < src.length ? src[idx + 1] : 0;
    const p3 = idx + 2 < src.length ? src[idx + 2] : 0;
    const t2 = frac * frac;
    const t3 = t2 * frac;
    dst[i] =
      p1
      + 0.5 * (p2 - p0) * frac
      + (p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3) * t2
      + (-0.5 * p0 + 1.5 * p1 - 1.5 * p2 + 0.5 * p3) * t3;
  }

  return dst;
}



