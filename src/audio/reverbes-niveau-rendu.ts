// audio/reverbes-niveau-rendu.ts — Le calage en énergie et les mélanges sur `AudioBuffer`.
//
// Les fonctions pures qui décident des gains vivent dans `reverbes-niveau.ts`, accessible aux
// workers ; celles-ci ne servent qu'aux réverbérations rendues par Web Audio ou aux noyaux purs qui
// fabriquent leurs propres tampons.

import { POINTS_AUTOMATION } from "./automation";
import { energieSignal, facteurCalageEnergie, facteurEnergie, gainsMelange } from "./reverbes-niveau";

/**
 * Une copie de la réponse dont chaque canal est ramené à l'unité d'énergie.
 *
 * Le tampon reçu n'est jamais modifié : une réponse chargée d'un fichier peut encore servir ailleurs.
 */
export function copieReponseEnergie(ir: AudioBuffer): AudioBuffer {
  const out = new AudioBuffer({
    numberOfChannels: ir.numberOfChannels,
    length: ir.length,
    sampleRate: ir.sampleRate,
  });
  for (let c = 0; c < ir.numberOfChannels; c++) {
    const src = ir.getChannelData(c);
    const g = facteurEnergie(src);
    const dst = out.getChannelData(c);
    for (let i = 0; i < src.length; i++) dst[i] = src[i] * g;
  }
  return out;
}

/** Ramène en place chaque canal d'une réponse fraîchement fabriquée à l'unité d'énergie. */
export function normaliserReponseEnergie(ir: AudioBuffer): void {
  for (let c = 0; c < ir.numberOfChannels; c++) {
    const d = ir.getChannelData(c);
    const g = facteurEnergie(d);
    for (let i = 0; i < d.length; i++) d[i] *= g;
  }
}

/** Recale en place chaque canal d'un tampon mouillé sur l'énergie du canal d'entrée correspondant. */
export function calerMouilleSurEntree(entree: AudioBuffer, humide: AudioBuffer): void {
  for (let c = 0; c < humide.numberOfChannels; c++) {
    const h = humide.getChannelData(c);
    const src = entree.getChannelData(Math.min(c, entree.numberOfChannels - 1));
    const g = facteurCalageEnergie(h, h.length, energieSignal(src));
    for (let i = 0; i < h.length; i++) h[i] *= g;
  }
}

/**
 * Recale la sortie entière, sec et mouillé mêlés, sur l'énergie de l'entrée.
 *
 * Le calage du seul mouillé ne suffit pas quand le sec et le mouillé interfèrent : un son tenu dont
 * la réponse favorise une fréquence peut voir les deux s'annuler ou s'additionner. La sortie garde
 * alors l'énergie de l'entrée, quel que soit le mélange ; à 0 %, elle est déjà l'entrée et le
 * facteur vaut exactement un.
 */
export function calerSortieSurEntree(entree: AudioBuffer, sortie: AudioBuffer): void {
  for (let c = 0; c < sortie.numberOfChannels; c++) {
    const out = sortie.getChannelData(c);
    const src = entree.getChannelData(Math.min(c, entree.numberOfChannels - 1));
    const g = facteurCalageEnergie(out, out.length, energieSignal(src));
    for (let i = 0; i < out.length; i++) out[i] *= g;
  }
}

function creerSortie(entree: AudioBuffer, humide: AudioBuffer): AudioBuffer {
  return new AudioBuffer({
    numberOfChannels: humide.numberOfChannels,
    length: humide.length,
    sampleRate: entree.sampleRate,
  });
}

/**
 * Le mélange sec / mouillé d'une réverbération, en JS.
 *
 * `mix` est un pourcentage : un nombre ou une courbe, cette dernière étant rééchantillonnée comme
 * `poserParam` le faisait pour une automation (2048 points au plus, interpolés linéairement).
 */
export function melangerReverbesSecMouille(
  entree: AudioBuffer, humide: AudioBuffer, mix: number | Float32Array,
): AudioBuffer {
  const out = creerSortie(entree, humide);
  for (let c = 0; c < out.numberOfChannels; c++) {
    const dst = out.getChannelData(c);
    const dry = entree.getChannelData(Math.min(c, entree.numberOfChannels - 1));
    const wet = humide.getChannelData(c);
    if (typeof mix === "number") {
      const { sec: gSec, humide: gHumide } = gainsMelange(mix / 100);
      for (let i = 0; i < out.length; i++) {
        dst[i] = (i < dry.length ? dry[i] * gSec : 0) + wet[i] * gHumide;
      }
      continue;
    }
    if (mix.length === 0) {
      for (let i = 0; i < out.length; i++) dst[i] = i < dry.length ? dry[i] : 0;
      continue;
    }
    const points = Math.max(2, Math.min(POINTS_AUTOMATION, mix.length));
    const sec = new Float32Array(points), hum = new Float32Array(points);
    for (let p = 0; p < points; p++) {
      const k = Math.round((p * (mix.length - 1)) / (points - 1));
      const g = gainsMelange(mix[k] / 100);
      sec[p] = g.sec;
      hum[p] = g.humide;
    }
    const duree = out.length > 0 ? out.length / out.sampleRate : 1;
    for (let i = 0; i < out.length; i++) {
      const pos = Math.min(points - 1, ((i / out.sampleRate) / duree) * (points - 1));
      const p = Math.floor(pos), f = pos - p;
      const p1 = Math.min(points - 1, p + 1);
      const gSec = sec[p] + (sec[p1] - sec[p]) * f;
      const gHumide = hum[p] + (hum[p1] - hum[p]) * f;
      dst[i] = (i < dry.length ? dry[i] * gSec : 0) + wet[i] * gHumide;
    }
  }
  return out;
}

/** Le mélange de la réverbération progressive : la part de mouillé glisse de `debut` à `fin` sur `fadeSec`. */
export function melangerReverbesProgressif(
  entree: AudioBuffer, humide: AudioBuffer, debutPct: number, finPct: number, fadeSec: number,
): AudioBuffer {
  const out = creerSortie(entree, humide);
  const debut = Math.min(1, Math.max(0, debutPct / 100));
  const fin = Math.min(1, Math.max(0, finPct / 100));
  const fade = Math.max(1, Math.round(fadeSec * entree.sampleRate));
  for (let c = 0; c < out.numberOfChannels; c++) {
    const dst = out.getChannelData(c);
    const dry = entree.getChannelData(Math.min(c, entree.numberOfChannels - 1));
    const wet = humide.getChannelData(c);
    for (let i = 0; i < out.length; i++) {
      const u = Math.min(1, i / fade);
      const { sec: gSec, humide: gHumide } = gainsMelange(debut + (fin - debut) * u);
      dst[i] = (i < dry.length ? dry[i] * gSec : 0) + wet[i] * gHumide;
    }
  }
  return out;
}
