// plugins/phase-vocoder.ts — Nœuds de time-stretch / pitch-shift via phase vocoder.
// time-stretch : MIT — ajouté dans THIRD_PARTY.md.
//
// Fournit une alternative fréquentielle de haute qualité aux algorithmes
// temporels (WSOLA) et aux nœuds natifs de changement de tempo / tonalité.

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { ecrireDemiTons } from "./ecrire-demi-tons";
import { vocoder, pitchShift } from "time-stretch";
import { bornesModulation, reglageModule } from "./effets-aides";
import { valeurA, valeurUnique } from "../audio/courbe";
import { etirerParSegmentsVoie, transposerParSegmentsVoie } from "../audio/effets-spectral";
import { float32Depuis } from "../audio/boucle-de-tableau";

function plage(valeur: number | Float32Array): [number, number] {
  if (typeof valeur === "number") return [valeur, valeur];
  let bas = Infinity, haut = -Infinity;
  for (const v of valeur) { if (v < bas) bas = v; if (v > haut) haut = v; }
  return [bas, haut];
}

/** Une trame qui tient dans le résultat attendu d'un segment, sans jamais dépasser celle par défaut. */
function tramePour(longueurAttendue: number): number {
  const p = 2 ** Math.floor(Math.log2(Math.max(128, Math.floor(longueurAttendue))));
  return Math.max(128, Math.min(2048, p));
}

function appliquerVocoder(buffer: AudioBuffer, facteur: number | Float32Array): AudioBuffer {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const fixe = valeurUnique(facteur);
  if (fixe !== null) {
    const outLen = Math.ceil(buffer.length * fixe);
    const out = new AudioBuffer({ numberOfChannels: channels, length: outLen, sampleRate: sr });
    for (let ch = 0; ch < channels; ch++) {
      const raw = buffer.getChannelData(ch);
      const src = new Float32Array(raw.buffer as ArrayBuffer, raw.byteOffset, raw.length);
      const res = vocoder(src, { factor: fixe, transients: true });
      out.copyToChannel(new Float32Array(res.subarray(0, outLen)), ch);
    }
    return out;
  }
  const voies: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) {
    const raw = buffer.getChannelData(ch);
    const src = new Float32Array(raw.buffer as ArrayBuffer, raw.byteOffset, raw.length);
    voies.push(etirerParSegmentsVoie(
      src, facteur as Float32Array, sr,
      (segment, f) => vocoder(segment, {
        factor: f, transients: true, frameSize: tramePour(segment.length * f),
      }),
    ));
  }
  const out = new AudioBuffer({ numberOfChannels: channels, length: voies[0].length, sampleRate: sr });
  for (let ch = 0; ch < channels; ch++) out.copyToChannel(new Float32Array(voies[ch]), ch);
  return out;
}

function appliquerPitchShift(buffer: AudioBuffer, semitones: number | Float32Array): AudioBuffer {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const out = new AudioBuffer({ numberOfChannels: channels, length: buffer.length, sampleRate: sr });
  const fixe = valeurUnique(semitones);
  for (let ch = 0; ch < channels; ch++) {
    const raw = buffer.getChannelData(ch);
    const src = new Float32Array(raw.buffer as ArrayBuffer, raw.byteOffset, raw.length);
    if (fixe !== null) {
      const res = pitchShift(src, { semitones: fixe });
      out.copyToChannel(new Float32Array(res.subarray(0, buffer.length)), ch);
    } else {
      const res = transposerParSegmentsVoie(
        src, (i) => valeurA(semitones, i), sr,
        (segment, semi) => pitchShift(segment, {
          semitones: semi, frameSize: tramePour(segment.length * Math.pow(2, semi / 12)),
        }),
      );
      out.copyToChannel(new Float32Array(res), ch);
    }
  }
  return out;
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "phase-vocoder-tempo", nomDicte: "tempo par la phase", nomDicteEn: "phase voice coder tempo", nom: "Phase Vocoder Tempo", nomEn: "Phase Vocoder Tempo",
    univers: "Traitement", famille: "Effets",
    resume: "Change le tempo par phase vocoder (fréquentiel), avec détection de transitoires.",
    resumeEn: "Changes tempo via phase vocoder (frequency-domain), with transient detection.",
    entrees: [
      { nom: "Audio", type: "audio", requis: true },
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Tempo" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Tempo", nomEn: "Tempo", plage: [0.25, 4], pas: 0.01, defaut: 1, unite: "x",
        doc: "Facteur de tempo. 1 = original, 2 = 2x plus vite, 0.5 = 2x plus lent. Une courbe branchée sur l'entrée Modulation fait varier le tempo au fil du son ; la courbe suit la source et la durée de sortie en découle. La course entre le zéro et le un se parcourt en multipliant : entre 0,5 et 2, le milieu vaut 1.",
        docEn: "Tempo factor. 1 = original, 2 = 2x faster, 0.5 = 2x slower. A curve connected to the Modulation input varies the tempo along the sound; the curve follows the source and the output duration follows from it. The travel between zero and one is multiplicative: between 0.5 and 2, the middle is 1." },
      ...bornesModulation({ parametre: "Tempo", parametreEn: "Tempo", bornes: [0.25, 4], defauts: [0.5, 2], pas: 0.01, unite: "x" }),
    ],
    async executer(ctx) {
      const buffer = entreeAudio(ctx, 0);
      if (sansEntree(buffer)) return buffer;
      const tempo = reglageModule(ctx, buffer.length, 1, {
        reglage: "Tempo", defaut: 1, rendu: "pourCent", bornes: [0.25, 4],
        echelle: "logarithmique",
      });
      if (typeof tempo === "number" && tempo <= 0) {
        return { valeurs: [null], erreur: true, message: traduire("msg.le_tempo_doit_tre_positif") };
      }
      const factor = typeof tempo === "number"
        ? 1 / tempo
        : float32Depuis(tempo, (v) => 1 / Math.max(1e-6, v));
      const out = appliquerVocoder(buffer, factor);
      if (typeof tempo === "number") {
        return { valeurs: [out], message: traduire("msg.tempo_x_var_0_var_1_s", tempo.toFixed(2), out.duration.toFixed(1)) };
      }
      const [bas, haut] = plage(tempo);
      return {
        valeurs: [out],
        message: traduire("msg.tempo_x_course", bas.toFixed(2), haut.toFixed(2), out.duration.toFixed(1)),
      };
    },
  }),
  fiche({
    id: "phase-vocoder-tonalite", nomDicte: "tonalité par la phase", nomDicteEn: "phase voice coder pitch", nom: "Phase Vocoder Tonalité", nomEn: "Phase Vocoder Pitch",
    univers: "Traitement", famille: "Effets",
    resume: "Transpose la hauteur par phase vocoder (fréquentiel), sans modifier la durée.",
    resumeEn: "Transposes pitch via phase vocoder (frequency-domain), without changing duration.",
    entrees: [
      { nom: "Audio", type: "audio", requis: true },
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Tonalité" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Tonalité", nomEn: "Pitch", plage: [-12, 12], pas: 0.01, defaut: 0, unite: "st",
        doc: "Transposition en demi-tons. 0 = original, +12 = une octave plus haut, -12 = une octave plus bas. Une courbe branchée sur l'entrée Modulation fait varier la transposition au fil du son ; la courbe suit la source et la durée ne change pas.",
        docEn: "Pitch shift in semitones. 0 = original, +12 = one octave up, -12 = one octave down. A curve connected to the Modulation input varies the transposition along the sound; the curve follows the source and the duration does not change." },
      ...bornesModulation({ parametre: "Tonalité", parametreEn: "Pitch", bornes: [-12, 12], defauts: [-12, 12], pas: 0.01, unite: "st" }),
    ],
    async executer(ctx) {
      const buffer = entreeAudio(ctx, 0);
      if (sansEntree(buffer)) return buffer;
      const semi = reglageModule(ctx, buffer.length, 1, {
        reglage: "Tonalité", defaut: 0, rendu: "pourCent", bornes: [-12, 12],
      });
      const out = appliquerPitchShift(buffer, semi);
      if (typeof semi === "number") {
        const signe = semi >= 0 ? "+" : "";
        return { valeurs: [out], message: traduire("msg.tonalit_var_0_var_1_st_var_2_s", signe, ecrireDemiTons(semi), out.duration.toFixed(1)) };
      }
      const [bas, haut] = plage(semi);
      const signe = (v: number) => (v >= 0 ? "+" : "") + ecrireDemiTons(v);
      return {
        valeurs: [out],
        message: traduire("msg.tonalit_course", signe(bas), signe(haut), out.duration.toFixed(1)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
