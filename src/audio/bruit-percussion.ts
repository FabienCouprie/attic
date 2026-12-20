// audio/bruit-percussion.ts — Le bruit de la caisse claire et du clap, refait de sa graine à chaque rendu.
//
// POURQUOI NE PAS LAISSER FAIRE `NoiseSynth` DE TONE. Tone fabrique son bruit blanc et son bruit brun
// une seule fois par page, par `Math.random`, puis les garde (`_noiseCache`, 14.9.17). Semer
// `Math.random` avant chaque frappe, ce que faisait ce rendu, n'agissait donc en entier que sur la
// première : ensuite la graine ne choisissait plus que le point de lecture, dans le bruit du premier
// demandeur de la page. Mesuré le 2026-12-20 sur « Boîte à groove », graine 1 : `0.183233415` dans une
// page neuve, `0.185255732` au rendu suivant, et quatre autres valeurs selon ce que la page avait joué.
//
// LA RECETTE EST CELLE DE TONE, ET LE SON EST CELUI DE SON PREMIER RENDU, au bit près : mêmes tirages
// dans le même ordre, même filtre du bruit brun, même décalage de départ, joués par ses briques
// publiques. C'est ce qui laisse les bases d'empreintes où elles sont (décision G1-A de Fabien).
//
// RIEN N'EST GARDÉ D'UN RENDU À L'AUTRE, et c'est voulu : refaire cinq secondes de bruit coûte une
// quinzaine de millisecondes, quand un état de page coûte la promesse de la graine.

import { creerAleatoire } from "../core/hasard";
import { secondesDeclenchement } from "./percussions-placement";

/** Les deux bruits que les voix de percussion demandent. */
export type TypeDeBruit = "white" | "brown";

/** Le tampon de bruit de Tone : cinq secondes à 44 100 Hz, quelle que soit la fréquence du rendu. */
const LONGUEUR_DU_BRUIT = 44100 * 5;
const CANAUX_DU_BRUIT = 2;

/**
 * Mélange une graine et le nom d'un échantillon en une graine propre à cet échantillon.
 *
 * CHAQUE VOIX A SA SUITE. Semer une seule fois pour toute la batterie ferait dépendre la caisse claire
 * de l'ordre des voix et de ce que chacune tire : ajouter un clap changerait son bruit.
 */
export function graineDEchantillon(graine: number, cle: string): number {
  let h = graine >>> 0;
  for (let i = 0; i < cle.length; i++) h = (Math.imul(h ^ cle.charCodeAt(i), 0x01000193) >>> 0);
  return h >>> 0;
}

/** Les deux canaux de bruit, tirés l'un après l'autre de `tirer`, comme `Noise.js` de Tone les remplit. */
export function canauxDeBruit(type: TypeDeBruit, tirer: () => number): Float32Array<ArrayBuffer>[] {
  return Array.from({ length: CANAUX_DU_BRUIT }, () => {
    const canal = new Float32Array(LONGUEUR_DU_BRUIT);
    if (type === "white") {
      for (let i = 0; i < canal.length; i++) canal[i] = tirer() * 2 - 1;
      return canal;
    }
    // LE FILTRE RELIT CE QUE LE TAMPON A GARDÉ, donc la valeur ramenée à trente-deux bits : la garder en
    // double précision rendrait un autre bruit brun que celui de Tone.
    let dernier = 0;
    for (let i = 0; i < canal.length; i++) {
      canal[i] = (dernier + 0.02 * (tirer() * 2 - 1)) / 1.02;
      dernier = canal[i];
      canal[i] *= 3.5;
    }
    return canal;
  });
}

/** Les briques de Tone que cette voix emploie, reçues de l'appelant, qui les a chargées. */
type BriquesDeTone = Pick<typeof import("tone"), "AmplitudeEnvelope" | "ToneAudioBuffer" | "ToneBufferSource">;

export interface FrappeDeBruit {
  type: TypeDeBruit;
  /** Une enveloppe sans tenue : la source s'arrête au bout de la décroissance, comme dans `NoiseSynth`. */
  enveloppe: { attack: number; decay: number; sustain: 0; release: number };
  /** La durée du déclenchement, en notation de Tone. */
  duree: string;
  /** La graine de CET échantillon : voir `graineDEchantillon`. */
  graine: number;
}

/**
 * Pose une frappe de bruit à l'instant zéro, à pleine vélocité. À appeler dans le rappel de `Offline`,
 * où `NoiseSynth` se construisait.
 */
export function poserFrappeDeBruit(tone: BriquesDeTone, frappe: FrappeDeBruit): void {
  const { type, enveloppe, duree, graine } = frappe;
  const tirer = creerAleatoire(graine);
  const tampon = new tone.ToneAudioBuffer().fromArray(canauxDeBruit(type, tirer));
  const volume = new tone.AmplitudeEnvelope(enveloppe).toDestination();
  const source = new tone.ToneBufferSource({ url: tampon, loop: true, fadeIn: 0, fadeOut: 0 }).connect(volume);
  volume.triggerAttack(0, 1);
  // LE DÉCALAGE SE TIRE APRÈS LE BRUIT, de la même suite : c'est l'ordre de Tone dans une page neuve.
  source.start(0, tirer() * (tampon.duration - 0.001));
  source.stop(enveloppe.attack + enveloppe.decay);
  volume.triggerRelease(secondesDeclenchement(duree));
}
