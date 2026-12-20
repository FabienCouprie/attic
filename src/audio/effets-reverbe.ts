// audio/effets-reverbe.ts — Reverberation, fondu, flanger, chorus.
//
// Une part de ce qui tenait dans un seul fichier, decoupee selon ses dependances. Aucune ligne
// de calcul n'a ete retouchee au passage.

import { poserParam } from "./automation";
import { traiterParPaires } from "./multicanal";
import { calerMouilleSurEntree, calerSortieSurEntree, melangerReverbesSecMouille, normaliserReponseEnergie } from "./reverbes-niveau-rendu";
import { relierEnArbre } from "./somme-en-arbre";

/**
 * Les nombres de canaux qu'un convolueur accepte pour sa réponse impulsionnelle.
 *
 * MESURÉ, ET NON LU DANS LA SPÉCIFICATION. Le 2026-10-22, un à huit canaux donnés à la
 * réverbération : un, deux et quatre passent et ressortent tous leurs canaux remplis ; trois, cinq,
 * six et huit jettent « the convolution buffer must consist of 1, 2 or 4 channels ». C'est l'erreur
 * brute du moteur audio, en anglais, là où le composant voisin « Convolution de deux sons » refuse
 * la même limite dans les mots du dépôt. Et six est la disposition 5.1, que le reste du dépôt
 * porte : l'impulsion était fabriquée avec le nombre de canaux de l'entrée, donc un 5.1 ne
 * pouvait pas traverser.
 */
export const CANAUX_CONVOLUEUR = [1, 2, 4];

/** Le plus long temps de réverbération que la réverbération accepte, en secondes. */
export const TEMPS_REVERB_MAX = 10;

/**
 * La réverbération d'un son à n'importe quel nombre de canaux.
 *
 * Un, deux et quatre canaux passent par le même calcul, et les autres sont traités PAR PAIRES, comme
 * les trois nœuds SoundTouch le font depuis le 2026-10-21 et pour la même raison — une bibliothèque
 * qui ne sait pas compter au-delà de deux voies ne doit pas pour autant faire tomber un 5.1.
 *
 * « DECAY » N'EST PAS UN TEMPS, et sa documentation l'a dit jusqu'au 2026-11-30 (« Temps de déclin »,
 * en secondes). C'est l'exposant de l'enveloppe (1 − t/D)^decay, sur la durée D que fixe la taille :
 * plus il est grand, plus la queue tombe tôt. En décibels, cette chute part lentement et plonge à la
 * fin de D, si bien qu'elle n'a pas un temps de réverbération mais plusieurs : à taille 30 et decay
 * 2, la décroissance initiale (EDT) vaut 4,45 s, le T30 2,53 s, et la queue passe sous −60 dB dès
 * 1,87 s (mesuré sur la fiche le 2026-11-30). Le temps de réverbération nul garde cette forme de
 * chute ; seul le niveau du mouillé a été harmonisé depuis, avec les autres réverbérations.
 *
 * LE TEMPS DE RÉVERBÉRATION, au-dessus de zéro, est celui de la norme ISO 3382-1 : la réponse
 * décroît en exponentielle et perd 60 dB en ce temps, où elle s'arrête. L'EDT, le T20 et le T30 y
 * valent tous ce nombre, et c'est ce que `reverbe-temps.test.ts` mesure sur la sortie rendue. La
 * taille et le decay n'y servent plus.
 */
export async function appliquerReverberation(
  entree: AudioBuffer,
  taille: number,
  decay: number,
  mix: number | Float32Array,
  hasard: () => number = Math.random,
  tempsReverb = 0,
): Promise<AudioBuffer> {
  if (!CANAUX_CONVOLUEUR.includes(entree.numberOfChannels)) {
    return traiterParPaires(entree, (p) => appliquerReverberation(p, taille, decay, mix, hasard, tempsReverb));
  }
  const exponentielle = tempsReverb > 0;
  const dureeImpulsion = exponentielle
    ? Math.min(TEMPS_REVERB_MAX, tempsReverb)
    : 0.2 + (Math.max(0, Math.min(100, taille)) / 100) * 6;
  const facteurDecay = Math.max(0.5, Math.min(8, decay));
  const coda = dureeImpulsion + 1;
  const duree = entree.duration + coda;
  const offline = new OfflineAudioContext(
    entree.numberOfChannels,
    Math.ceil(duree * entree.sampleRate),
    entree.sampleRate
  );

  const impulsion = offline.createBuffer(
    entree.numberOfChannels,
    Math.ceil(dureeImpulsion * entree.sampleRate),
    entree.sampleRate
  );
  for (let c = 0; c < impulsion.numberOfChannels; c++) {
    const donnees = impulsion.getChannelData(c);
    for (let i = 0; i < donnees.length; i++) {
      const t = i / donnees.length;
      // 10^(−3t) EN AMPLITUDE, soit 10^(−6t) en énergie : −60 dB au bout de la réponse, qui dure
      // le temps de réverbération. L'autre branche est l'expression d'origine, inchangée.
      donnees[i] = exponentielle
        ? (hasard() * 2 - 1) * Math.pow(10, -3 * t)
        : (hasard() * 2 - 1) * Math.pow(1 - t, facteurDecay);
    }
  }

  // La réponse est ramenée à l'unité d'énergie, et le convolueur ne la renormalise pas lui-même :
  // sa règle dépend de la longueur de la réponse, d'où dix décibels d'écart entre deux réverbérations
  // pourtant comparables. Voir `audio/reverbes-niveau.ts`.
  normaliserReponseEnergie(impulsion);

  const source = offline.createBufferSource();
  source.buffer = entree;

  const convolueur = offline.createConvolver();
  // `normalize` AVANT `buffer` : le nœud applique sa normalisation à l'affectation du tampon.
  convolueur.normalize = false;
  convolueur.buffer = impulsion;

  // Le mouillé seul est rendu, puis calibré sur l'énergie de l'entrée et mélangé en JS : c'est ce
  // calage par son qui assure qu'une même entrée ressort au même niveau d'une réverbération à l'autre.
  source.connect(convolueur);
  convolueur.connect(offline.destination);
  source.start(0);
  const humide = await offline.startRendering();
  calerMouilleSurEntree(entree, humide);
  const sortie = melangerReverbesSecMouille(entree, humide, mix);
  calerSortieSurEntree(entree, sortie);
  return sortie;
}



export function appliquerFondu(buffer: AudioBuffer, type: string, dureeSec: number): AudioBuffer {
  const dureeEch = Math.max(1, Math.min(buffer.length, Math.round(dureeSec * buffer.sampleRate)));
  const resultat = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length: buffer.length,
    sampleRate: buffer.sampleRate,
  });

  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = resultat.getChannelData(c);
    dst.set(src);

    if (type === "Fermeture") {
      const debut = buffer.length - dureeEch;
      for (let i = 0; i < dureeEch; i++) {
        const t = i / Math.max(1, dureeEch - 1);
        const gain = 0.5 * (1 + Math.cos(Math.PI * t));
        dst[debut + i] *= gain;
      }
    } else {
      for (let i = 0; i < dureeEch; i++) {
        const t = i / Math.max(1, dureeEch - 1);
        const gain = 0.5 * (1 - Math.cos(Math.PI * t));
        dst[i] *= gain;
      }
    }
  }

  return resultat;
}

// Amplificateur : gain fixe en dB appliqué uniformément. Les valeurs qui
// dépassent ±1 seront écrêtées à la lecture/export (comme un ampli qui sature).


export async function appliquerFlanger(
  entree: AudioBuffer,
  vitesse: number,
  profondeur: number | Float32Array,
  mixPct: number | Float32Array
): Promise<AudioBuffer> {
  // Le mélange accepte une courbe ; `poserParam` pose un nombre comme avant, au bit près.
  const versGain = (x: number) => Math.max(0, Math.min(1, x / 100));
  const coda = 0.1;
  const duree = entree.duration + coda;
  const ctx = new OfflineAudioContext(entree.numberOfChannels, Math.ceil(duree * entree.sampleRate), entree.sampleRate);
  const source = ctx.createBufferSource();
  source.buffer = entree;
  const sec = ctx.createGain();
  poserParam(sec.gain, mixPct, duree, (x) => 1 - versGain(x));
  const humide = ctx.createGain();
  poserParam(humide.gain, mixPct, duree, versGain);
  const delai = ctx.createDelay(0.02);
  delai.delayTime.setValueAtTime(0.002, 0);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = vitesse;
  const lfoGain = ctx.createGain();
  // La profondeur accepte une courbe : c'est un `AudioParam`, et `poserParam` pose un nombre comme
  // avant, au bit près. Le plancher évite un gain nul, que le balayage ne distinguerait pas d'un
  // effet débranché.
  poserParam(lfoGain.gain, profondeur, duree, (x) => Math.max(0.0001, x / 1000));
  lfo.connect(lfoGain);
  lfoGain.connect(delai.delayTime);
  source.connect(sec);
  sec.connect(ctx.destination);
  source.connect(delai);
  delai.connect(humide);
  humide.connect(ctx.destination);
  source.start();
  lfo.start();
  return ctx.startRendering();
}



export async function appliquerChorus(
  entree: AudioBuffer,
  vitesse: number,
  profondeur: number | Float32Array,
  mixPct: number | Float32Array,
): Promise<AudioBuffer> {
  // Le mélange accepte une courbe ; `poserParam` pose un nombre comme avant, au bit près.
  const versGain = (x: number) => Math.max(0, Math.min(1, x / 100));
  const sr = entree.sampleRate;
  const nCh = Math.min(entree.numberOfChannels, 2);
  const duree = entree.duration + 0.2;
  const ctx = new OfflineAudioContext(nCh, Math.ceil(duree * sr), sr);
  const source = ctx.createBufferSource();
  source.buffer = entree;

  const secGain = ctx.createGain();
  poserParam(secGain.gain, mixPct, duree, (x) => 1 - versGain(x));
  source.connect(secGain);
  // LE SEC ET LES VOIX REJOIGNENT LA DESTINATION EN ARBRE, et non un à un : voir `somme-en-arbre.ts`.
  const voix: AudioNode[] = [secGain];

  const baseDelay = 0.025;

  for (let ch = 0; ch < nCh; ch++) {
    const delai = ctx.createDelay(0.05);
    delai.delayTime.value = baseDelay + ch * 0.004;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = vitesse * (1 + ch * 0.15);
    const lfoGain = ctx.createGain();
    // La profondeur accepte une courbe : un `AudioParam` par voie, la même courbe sur les deux.
    poserParam(lfoGain.gain, profondeur, duree, (x) => x / 1000);
    lfo.connect(lfoGain);
    lfoGain.connect(delai.delayTime);
    const wetGain = ctx.createGain();
    poserParam(wetGain.gain, mixPct, duree, (x) => versGain(x) * 0.4);
    source.connect(delai);
    delai.connect(wetGain);
    voix.push(wetGain);
    lfo.start();
  }
  relierEnArbre(ctx, voix, ctx.destination);

  source.start();
  return ctx.startRendering();
}



