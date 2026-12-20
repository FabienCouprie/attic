// audio/midigenai/morceau.ts — Ce qu'on sait du morceau reçu avant de le confier aux modules de l'auteur.
//
// ═══ MESURÉ LE 2026-12-20, SUR DES FICHIERS FABRIQUÉS ═══
//
// `midi.mjs` pose une grille de temps du début à la fin du morceau, en virgule flottante de 32 bits. Un seul
// octet abîmé suffit à la rendre immense : une mesure en « 4/1048576 », une division nulle, ou une note à
// 2^27 tics. La page se remplissait alors jusqu'à « Invalid array length », ou ne rendait plus la main.
//
// LE COMPTE DES TEMPS SE FAIT DONC AVANT LA GRILLE. `audio/lire-midi.ts` refuse d'abord les octets qui ne se
// lisent pas ; le lecteur de l'auteur, plus strict, refuse ensuite ce qu'il ne comprend pas, en anglais. Les
// deux refus deviennent une `MidiIllisible`, que `audio/echecs-lisibles.ts` dit en clair.
//
// UN MIDI COMPTÉ EN IMAGES SMPTE SE REFUSE ICI : l'auteur prendrait ses images pour des tics par noire.
import { RefusDeTour } from "../boucle-midi-assemblage";
import { MidiIllisible, parseMidi } from "../lire-midi";
import { noteCount, parseMidi as lireCommeLAuteur, scoreEnd, type Partition } from "./midi.mjs";
import { barEdges, type Midigen } from "./tasks.mjs";

/** Au-delà, le fichier est abîmé : à 120 à la noire, deux cent mille temps font vingt-sept heures. */
export const TEMPS_MAX = 200_000;

/** Les notes et les mesures du morceau reçu, comptées comme l'auteur les compte. */
export interface MorceauRecu { notes: number; mesures: number }

/** Le nombre de temps de la grille que `downbeats` poserait, au plus petit pas que ses mesures demandent. */
function tempsDeLaGrille(p: Partition): number {
  const pas = Math.min(1, ...p.timeSignatures.map((s) => 4 / s.denominator));
  return scoreEnd(p) / p.tpq / pas;
}

/** Une mesure qui ne dure pas un tic, « 0/4 » comprise : les modules de l'auteur diviseraient par zéro. */
const mesureVide = (p: Partition): boolean => p.timeSignatures.some((s) => (4 * s.numerator * p.tpq) / s.denominator < 1);

/**
 * Lit le morceau reçu ; lève `MidiIllisible` s'il ne se lit pas, ou si sa longueur est impossible, et
 * `RefusDeTour` s'il compte son temps en images SMPTE.
 */
export function examinerMidi(octets: Uint8Array): MorceauRecu {
  if (parseMidi(octets).header.framesPerSecond) throw new RefusDeTour("smpte", 0);
  let partition: Partition;
  try {
    partition = lireCommeLAuteur(octets);
  } catch (e) {
    throw new MidiIllisible(e instanceof Error ? e.message : String(e));
  }
  if (mesureVide(partition)) throw new MidiIllisible("Bad MIDI file. One of its bars is empty.");
  const temps = tempsDeLaGrille(partition);
  if (!(temps <= TEMPS_MAX)) throw new MidiIllisible(`Bad MIDI file. Its grid would hold ${temps} beats.`);
  return { notes: noteCount(partition), mesures: barEdges(partition).length - 1 };
}

/**
 * Les mesures d'un passage que le modèle ne connaît pas, « 10/8 ».
 *
 * SON TOKENISEUR LES SAUTE, sans le dire, et garde la mesure d'avant, 4/4 au départ : les barres du modèle ne
 * tombent plus sur celles du morceau. Vu le 2026-12-20 sur les trente mesures d'Attic : quatorze lui manquent,
 * dont tous les seizièmes. LE 8/8 PASSE, parce qu'il dure autant qu'un 4/4.
 */
export function mesuresInconnues(mg: Midigen, p: Pick<Partition, "timeSignatures">): string[] {
  const noms = new Set(p.timeSignatures.filter((s) => s.numerator !== s.denominator).map((s) => `${s.numerator}/${s.denominator}`));
  return [...noms].filter((nom) => !mg.tokenizer.vocab.has(`TimeSig_${nom}`));
}
