// plugins/soundtouch.ts — Nœuds de time-stretch / pitch-shift via SoundTouchJS.
// SoundTouchJS : LGPL-2.1 — ajouté dans THIRD_PARTY.md.
//
// Fournit une alternative de haute qualité aux nœuds natifs de changement de
// tempo et de tonalité, en utilisant l'algorithme SoundTouch (phase vocoder
// avancé).

import { fiche } from "./fiche";
import type { FicheAudio } from "../audio/types-domaine";
import { traduire } from "../i18n";
import { avecDoc } from "./notices";
import { entreeAudio, sansEntree } from "./lire-entree";
import { ecrireDemiTons } from "./ecrire-demi-tons";
import { SoundTouch, SimpleFilter, WebAudioBufferSource } from "soundtouchjs";
import { bornesModulation, reglageModule } from "./effets-aides";
import { valeurA, valeurUnique } from "../audio/courbe";
import { creerFenetreHann } from "../audio/commun";

interface SoundTouchParams {
  tempo?: number | Float32Array;
  pitch?: number | Float32Array;
  pitchSemitones?: number | Float32Array;
  rate?: number | Float32Array;
}

type SoundTouchFixes = {
  tempo?: number;
  pitch?: number;
  pitchSemitones?: number;
  rate?: number;
};

function plage(valeur: number | Float32Array): [number, number] {
  if (typeof valeur === "number") return [valeur, valeur];
  let bas = Infinity, haut = -Infinity;
  for (const v of valeur) { if (v < bas) bas = v; if (v > haut) haut = v; }
  return [bas, haut];
}

// Exportée pour le nœud « Tonalité progressive », qui en a besoin palier par
// palier. Gardée ici plutôt que déplacée dans audio/ : la fonction est le
// pont vers SoundTouchJS, et les trois nœuds de ce fichier en sont les
// premiers usagers.
/**
 * AU-DELÀ DE DEUX CANAUX, LE SON PASSE PAR PAIRES, et c'est une réparation.
 *
 * SoundTouchJS est stéréo de bout en bout : sa source ne lit que les canaux 0 et 1, et son
 * extracteur rend des trames entrelacées à deux voies. L'ancien code allouait pourtant un tampon
 * du nombre de canaux reçu et n'en remplissait que deux : un 5.1 ressortait avec QUATRE CANAUX
 * MUETS, et rien ne le disait — le tampon avait le bon nombre de canaux, donc la suite de la
 * chaîne ne pouvait pas s'en apercevoir.
 *
 * Les paires sont traitées séparément, ce qui a un coût mesuré : les décisions de recouvrement de
 * l'algorithme dépendent du contenu, donc deux paires ne tombent pas sur le même découpage et un
 * décalage relatif apparaît. Il est BORNÉ par la fenêtre de recherche et il NE DÉRIVE PAS : même
 * écart à une seconde et à sept. Une référence commune au canal gauche a été essayée pour l'éviter,
 * sans effet : la corrélation lit les deux canaux de la paire.
 *
 * Un canal seul en fin de liste se double lui-même, et c'est son canal gauche qui ressort.
 */
export function appliquerSoundTouch(buffer: AudioBuffer, params: SoundTouchParams): AudioBuffer {
  const unique = (v: number | Float32Array | undefined) =>
    v === undefined ? undefined : valeurUnique(v);
  const tempo = unique(params.tempo), pitch = unique(params.pitch);
  const semi = unique(params.pitchSemitones), rate = unique(params.rate);
  if (tempo !== null && pitch !== null && semi !== null && rate !== null) {
    const fixes: SoundTouchFixes = {};
    if (tempo !== undefined) fixes.tempo = tempo;
    if (pitch !== undefined) fixes.pitch = pitch;
    if (semi !== undefined) fixes.pitchSemitones = semi;
    if (rate !== undefined) fixes.rate = rate;
    return appliquerSoundTouchFixe(buffer, fixes);
  }
  return appliquerSoundTouchCourbe(buffer, params);
}

function appliquerSoundTouchFixe(buffer: AudioBuffer, params: SoundTouchFixes): AudioBuffer {
  const canaux = buffer.numberOfChannels;
  if (canaux <= 2) return passeStereo(buffer, params);

  const sr = buffer.sampleRate;
  const paires: AudioBuffer[] = [];
  for (let c = 0; c < canaux; c += 2) {
    const d = Math.min(c + 1, canaux - 1);
    const p = new AudioBuffer({ numberOfChannels: 2, length: buffer.length, sampleRate: sr });
    p.copyToChannel(buffer.getChannelData(c), 0);
    p.copyToChannel(buffer.getChannelData(d), 1);
    paires.push(passeStereo(p, params));
  }

  // LA LONGUEUR COMMUNE EST LA PLUS COURTE : les paires rendent la même longueur dans les cas
  // mesurés, mais rien ne le garantit, et un canal plus long que les autres les désaligne tous.
  const longueur = Math.min(...paires.map((p) => p.length));
  const sortie = new AudioBuffer({ numberOfChannels: canaux, length: longueur, sampleRate: sr });
  for (let c = 0; c < canaux; c++) {
    const source = paires[c >> 1].getChannelData(c % 2);
    sortie.copyToChannel(source.slice(0, longueur), c);
  }
  return sortie;
}

function appliquerSoundTouchCourbe(buffer: AudioBuffer, params: SoundTouchParams): AudioBuffer {
  const canaux = buffer.numberOfChannels;
  if (canaux <= 2) return passeStereoCourbe(buffer, params);
  const sr = buffer.sampleRate;
  const paires: AudioBuffer[] = [];
  for (let c = 0; c < canaux; c += 2) {
    const d = Math.min(c + 1, canaux - 1);
    const p = new AudioBuffer({ numberOfChannels: 2, length: buffer.length, sampleRate: sr });
    p.copyToChannel(buffer.getChannelData(c), 0);
    p.copyToChannel(buffer.getChannelData(d), 1);
    paires.push(passeStereoCourbe(p, params));
  }
  const longueur = Math.min(...paires.map((p) => p.length));
  const sortie = new AudioBuffer({ numberOfChannels: canaux, length: longueur, sampleRate: sr });
  for (let c = 0; c < canaux; c++) {
    sortie.copyToChannel(paires[c >> 1].getChannelData(c % 2).slice(0, longueur), c);
  }
  return sortie;
}

function passeStereo(buffer: AudioBuffer, params: SoundTouchFixes): AudioBuffer {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const factor = params.tempo ?? params.rate ?? 1.0;
  const targetFrames = Math.ceil(buffer.length / factor);
  // Padding de zéros pour permettre à l'algorithme de flusher la queue complète
  // (utile surtout quand on ralentit / abaisse le tempo).
  const padFrames = Math.max(4096, Math.min(buffer.length, sr * 2));
  const paddedLen = buffer.length + padFrames;
  const padded = new AudioBuffer({ numberOfChannels: channels, length: paddedLen, sampleRate: sr });
  for (let ch = 0; ch < channels; ch++) {
    padded.copyToChannel(buffer.getChannelData(ch), ch);
  }

  const source = new WebAudioBufferSource(padded);
  const soundTouch = new SoundTouch();
  if (params.tempo != null) soundTouch.tempo = params.tempo;
  if (params.pitch != null) soundTouch.pitch = params.pitch;
  if (params.pitchSemitones != null) soundTouch.pitchSemitones = params.pitchSemitones;
  if (params.rate != null) soundTouch.rate = params.rate;

  const filter = new SimpleFilter(source, soundTouch);
  const samples = new Float32Array(4096 * 2);
  const blocks: Float32Array[] = [];
  let totalFrames = 0;

  while (true) {
    const frames = filter.extract(samples, 4096);
    if (frames === 0) break;
    blocks.push(samples.slice(0, frames * 2));
    totalFrames += frames;
  }

  // UN SON TROP COURT NE REND AUCUNE TRAME, et il faut le DIRE. L'extracteur travaille par blocs de
  // 4 096 trames et n'en rend aucune tant qu'il n'en a pas assez : mesuré, rien ne sort en dessous
  // de 8 192 échantillons d'entrée, quel que soit le tempo — 7 168 ne rend rien, 8 192 rend tout.
  // Le tampon de sortie était alors construit avec une longueur nulle, et c'est le constructeur qui
  // levait, en anglais et sans rapport : « Invalid length: 0 is less than or equal to minimum bound ».
  // Quatre composants faisaient remonter cette phrase à l'usager.
  const finalLen = Math.min(totalFrames, targetFrames);
  if (finalLen <= 0) {
    throw new Error(
      `Le son est trop court pour cette transformation : ${buffer.length} échantillons reçus, `
      + `et l'algorithme n'en rend aucun en dessous de 8192, soit 0,17 seconde à 48 kHz.`);
  }
  const out = new AudioBuffer({ numberOfChannels: channels, length: finalLen, sampleRate: sr });
  const left = new Float32Array(finalLen);
  const right = new Float32Array(finalLen);
  let offset = 0;
  for (const block of blocks) {
    const frames = block.length / 2;
    const remaining = finalLen - offset;
    if (remaining <= 0) break;
    const copyFrames = Math.min(frames, remaining);
    for (let i = 0; i < copyFrames; i++) {
      left[offset + i] = block[i * 2];
      right[offset + i] = block[i * 2 + 1];
    }
    offset += copyFrames;
  }
  out.copyToChannel(left, 0);
  if (channels > 1) {
    out.copyToChannel(right, 1);
  }
  return out;
}

function passeStereoCourbe(buffer: AudioBuffer, params: SoundTouchParams): AudioBuffer {
  const sr = buffer.sampleRate;
  const channels = buffer.numberOfChannels;
  const len = buffer.length;
  const facteurs = new Float32Array(len);
  const sourceTemps = params.tempo ?? params.rate;
  if (sourceTemps === undefined) facteurs.fill(1);
  else for (let i = 0; i < len; i++) facteurs[i] = 1 / Math.max(1e-6, valeurA(sourceTemps, i));
  let total = 0;
  for (const f of facteurs) total += f;
  const outLen = Math.max(1, Math.round(total));
  const minimum = 8192;
  const desired = Math.max(minimum, Math.round(0.25 * sr));
  let segmentLen = Math.min(desired, len);
  if (segmentLen >= minimum && segmentLen === len && len > minimum) {
    segmentLen = Math.max(minimum, Math.floor(len * 0.75));
  }
  const hop = Math.max(1, Math.floor(segmentLen / 2));
  const N = segmentLen >= len ? 1 : Math.max(2, Math.ceil((len - segmentLen) / hop) + 1);
  const sommes = Array.from({ length: channels }, () => new Float64Array(outLen));
  const enveloppe = new Float64Array(outLen);
  let posSrcPrecedent = 0;
  let posDstFlottant = 0;
  for (let i = 0; i < N; i++) {
    // Le dernier segment se cale sur la fin du son pour être entier : collé après le pas régulier,
    // il dépassait la source et SoundTouch rendait alors un silence à l'intérieur du segment.
    const startSrc = i === N - 1 ? Math.max(0, len - segmentLen) : i * hop;
    for (let p = posSrcPrecedent; p < startSrc; p++) {
      posDstFlottant += facteurs[Math.min(len - 1, Math.max(0, p))] ?? 1;
    }
    posSrcPrecedent = startSrc;
    const segment = new AudioBuffer({ numberOfChannels: channels, length: segmentLen, sampleRate: sr });
    if (startSrc < len) {
      const fin = Math.min(len, startSrc + segmentLen);
      for (let ch = 0; ch < channels; ch++) {
        segment.getChannelData(ch).set(buffer.getChannelData(ch).subarray(startSrc, fin), 0);
      }
    }
    const centre = Math.min(len - 1, startSrc + Math.floor(segmentLen / 2));
    const local: SoundTouchFixes = {};
    if (params.tempo !== undefined) local.tempo = Math.max(1e-6, valeurA(params.tempo, centre));
    if (params.pitch !== undefined) local.pitch = Math.max(1e-6, valeurA(params.pitch, centre));
    if (params.pitchSemitones !== undefined) local.pitchSemitones = valeurA(params.pitchSemitones, centre);
    if (params.rate !== undefined) local.rate = Math.max(1e-6, valeurA(params.rate, centre));
    const etire = passeStereo(segment, local);
    const fenetre = creerFenetreHann(etire.length);
    // LES POSITIONS SONT DES ENTIERS DE TABLEAU : accumuler un flottant puis indexer `dst[pos]`
    // écrivait sur une propriété hors indices, silencieusement perdue, dès le deuxième segment.
    const base = Math.round(posDstFlottant);
    for (let ch = 0; ch < channels; ch++) {
      const src = etire.getChannelData(ch);
      const dst = sommes[ch];
      for (let j = 0; j < etire.length; j++) {
        const pos = base + j;
        if (pos >= outLen) break;
        const w = fenetre[j];
        dst[pos] += src[j] * w;
        if (ch === 0) enveloppe[pos] += w;
      }
    }
  }
  const out = new AudioBuffer({ numberOfChannels: channels, length: outLen, sampleRate: sr });
  for (let ch = 0; ch < channels; ch++) {
    const dst = new Float32Array(outLen);
    const src = sommes[ch];
    for (let i = 0; i < outLen; i++) dst[i] = enveloppe[i] > 1e-6 ? src[i] / enveloppe[i] : 0;
    out.copyToChannel(dst, ch);
  }
  return out;
}

export const fiches: FicheAudio[] = ([
  fiche({
    id: "soundtouch-tempo", nomDicte: "changer le tempo", nomDicteEn: "sound touch tempo", nom: "SoundTouch Tempo", nomEn: "SoundTouch Tempo",
    univers: "Traitement", famille: "Effets",
    resume: "Change le tempo en préservant la hauteur (time-stretch de qualité).",
    resumeEn: "Changes tempo while preserving pitch (quality time-stretch).",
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
      const out = appliquerSoundTouch(buffer, { tempo });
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
    id: "soundtouch-tonalite", nomDicte: "changer la tonalité", nomDicteEn: "sound touch pitch", nom: "SoundTouch Tonalité", nomEn: "SoundTouch Pitch",
    univers: "Traitement", famille: "Effets",
    resume: "Change la hauteur en préservant la durée (pitch-shift de qualité).",
    resumeEn: "Changes pitch while preserving duration (quality pitch-shift).",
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
      const out = appliquerSoundTouch(buffer, { pitchSemitones: semi });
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
  fiche({
    id: "soundtouch-rate", nomDicte: "changer la vitesse", nomDicteEn: "sound touch rate", nom: "SoundTouch Vitesse", nomEn: "SoundTouch Rate",
    univers: "Traitement", famille: "Effets",
    resume: "Change la vitesse de lecture (tempo + hauteur), comme un lecteur.",
    resumeEn: "Changes playback rate (tempo + pitch together), like a tape player.",
    entrees: [
      { nom: "Audio", type: "audio", requis: true },
      { nom: "Modulation", nomEn: "Modulation", type: "courbe", requis: false, module: "Vitesse" },
    ],
    sorties: [{ nom: "Audio", type: "audio" }],
    parametres: [
      { nom: "Vitesse", nomEn: "Rate", plage: [0.25, 4], pas: 0.01, defaut: 1, unite: "x",
        doc: "Facteur de vitesse global. 1 = original, 2 = 2x plus vite et plus aigu, 0.5 = 2x plus lent et plus grave. Une courbe branchée sur l'entrée Modulation fait varier la vitesse au fil du son ; la courbe suit la source et la durée de sortie en découle. La course entre le zéro et le un se parcourt en multipliant : entre 0,5 et 2, le milieu vaut 1.",
        docEn: "Overall playback rate. 1 = original, 2 = 2x faster and higher, 0.5 = 2x slower and lower. A curve connected to the Modulation input varies the rate along the sound; the curve follows the source and the output duration follows from it. The travel between zero and one is multiplicative: between 0.5 and 2, the middle is 1." },
      ...bornesModulation({ parametre: "Vitesse", parametreEn: "Rate", bornes: [0.25, 4], defauts: [0.5, 2], pas: 0.01, unite: "x" }),
    ],
    async executer(ctx) {
      const buffer = entreeAudio(ctx, 0);
      if (sansEntree(buffer)) return buffer;
      const rate = reglageModule(ctx, buffer.length, 1, {
        reglage: "Vitesse", defaut: 1, rendu: "pourCent", bornes: [0.25, 4],
        echelle: "logarithmique",
      });
      if (typeof rate === "number" && rate <= 0) {
        return { valeurs: [null], erreur: true, message: traduire("msg.la_vitesse_doit_tre_positive") };
      }
      const out = appliquerSoundTouch(buffer, { rate });
      if (typeof rate === "number") {
        return { valeurs: [out], message: traduire("msg.vitesse_x_var_0_var_1_s", rate.toFixed(2), out.duration.toFixed(1)) };
      }
      const [bas, haut] = plage(rate);
      return {
        valeurs: [out],
        message: traduire("msg.vitesse_x_course", bas.toFixed(2), haut.toFixed(2), out.duration.toFixed(1)),
      };
    },
  }),
] as FicheAudio[]).map(avecDoc);
