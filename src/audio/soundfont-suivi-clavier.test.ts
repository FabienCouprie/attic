// audio/soundfont-suivi-clavier.test.ts — De combien une voix monte-t-elle d'une touche à la suivante ?
//
// LE DÉFAUT QUE CE FICHIER GARDE, relevé le 2026-12-22 contre FluidSynth. Le générateur 56 dit combien de cents
// séparent deux touches : cent par défaut, zéro pour une percussion qui sonne pareil partout. Il n'était pas
// lu : 74 presets de Timbres of Heaven et 20 de FluidR3 jouaient cent cents par touche malgré ce qu'ils
// écrivent, et ne sonnaient juste que sur la touche d'origine de leur échantillon.
//
// LES HAUTEURS ATTENDUES SONT CELLES DE FLUIDSYNTH 2.6.3 sur les mêmes zones, relevées le 2026-12-23. La règle :
//   hauteur = suivi / 100 × (touche − touche d'origine) + demi-tons + cents + correction de l'échantillon + molette
// Le suivi ne réduit QUE l'écart à la touche d'origine ; la locale remplace la globale, même à zéro ; au preset la
// valeur S'AJOUTE à celle de l'instrument, sans bornage, et une somme négative renverse le clavier.
//
// UN SEUL ÉCART, DIT : pour une molette d'un demi-ton, FluidSynth monte de 99 cents et Attic de 100. C'est le pas
// de sa molette et non le suivi ; ce qui se tient ici est qu'elle joue en entier quel que soit le suivi.
//
// CE QUI SE COMPARE EST LE SON : l'échantillon est une rampe, si bien que la pente du son rendu, contre celle du
// témoin, EST le rapport de hauteur.
import { describe, expect, it } from "vitest";
import { frequenceDeTravail } from "./frequence-de-travail";
import { rendreAvecSF2 } from "./midi-soundfont";
import { ecrireSF2, type ZoneEssai } from "./sf2-essai";
import { analyserSF2 } from "./soundfont";

/** Une octave au-dessous de la touche de l'échantillon, elle-même, une octave au-dessus. */
const TOUCHES = [57, 69, 81] as const;
type Cents = readonly [number, number, number];
interface Cas { nom: string; instrument: ZoneEssai[]; preset: ZoneEssai[]; correction: number; ecart: number; attendu: Cents }

const cas = (nom: string, instrument: ZoneEssai[], attendu: Cents, reste: Partial<Cas> = {}): Cas =>
  ({ nom, instrument, preset: [[]], correction: 0, ecart: 0, attendu, ...reste });

const CAS: readonly Cas[] = [
  cas("le témoin : cent cents par touche", [[]], [-1200, 0, 1200]),
  cas("cent, écrit", [[[56, 100]]], [-1200, 0, 1200]),
  cas("CINQUANTE : un demi-clavier", [[[56, 50]]], [-600, 0, 600]),
  cas("ZÉRO : la même hauteur sur toutes les touches", [[[56, 0]]], [0, 0, 0]),
  cas("DEUX CENTS : deux demi-tons par touche", [[[56, 200]]], [-2400, 0, 2400]),
  cas("NÉGATIF : le clavier renversé", [[[56, -100]]], [1200, 0, -1200]),
  cas("LA GLOBALE VAUT", [[[56, 50]], []], [-600, 0, 600]),
  cas("UN ZÉRO LOCAL REMPLACE", [[[56, 50]], [[56, 0]]], [0, 0, 0]),
  cas("la locale remplace", [[[56, 0]], [[56, 100]]], [-1200, 0, 1200]),

  cas("AU PRESET, IL S'AJOUTE : −50", [[]], [-600, 0, 600], { preset: [[[56, -50]]] }),
  cas("AU PRESET, +50", [[]], [-1800, 0, 1800], { preset: [[[56, 50]]] }),
  cas("AU PRESET, LA GLOBALE VAUT", [[]], [-600, 0, 600], { preset: [[[56, -50]], []] }),
  cas("au preset, un zéro local remplace", [[]], [-1200, 0, 1200], { preset: [[[56, -50]], [[56, 0]]] }),
  cas("L'INSTRUMENT ET LE PRESET S'ADDITIONNENT : 50 − 30", [[[56, 50]]], [-240, 0, 240], { preset: [[[56, -30]]] }),
  cas("SANS BORNAGE : 50 − 80 renverse le clavier", [[[56, 50]]], [360, 0, -360], { preset: [[[56, -80]]] }),

  cas("LE PIVOT EST LA TOUCHE D'ORIGINE (58)", [[[56, 50], [58, 60]]], [-150, 450, 1050]),
  cas("ZÉRO SOUS UNE AUTRE TOUCHE D'ORIGINE", [[[56, 0], [58, 60]]], [0, 0, 0]),
  cas("LES DEMI-TONS (51) JOUENT EN ENTIER", [[[56, 50], [51, 12]]], [600, 1200, 1800]),
  cas("LES CENTS (52) JOUENT EN ENTIER", [[[56, 50], [52, 40]]], [-560, 40, 640]),
  cas("LA CORRECTION DE L'ÉCHANTILLON JOUE EN ENTIER, à cinquante", [[[56, 50]]], [-560, 40, 640], { correction: 40 }),
  cas("LA CORRECTION DE L'ÉCHANTILLON JOUE EN ENTIER, à zéro", [[[56, 0]]], [40, 40, 40], { correction: 40 }),
  cas("LA MOLETTE JOUE EN ENTIER, à cinquante", [[[56, 50]]], [-500, 100, 700], { ecart: 1 }),
  cas("LA MOLETTE JOUE EN ENTIER, à zéro", [[[56, 0]]], [100, 100, 100], { ecart: 1 }),
];

const N = 60000, SR = frequenceDeTravail();
const RAMPE = Int16Array.from({ length: N }, (_, i) => i - N / 2);
const CORRECTIONS = [...new Set(CAS.map((c) => c.correction))];
const finir = (zones: ZoneEssai[], dernier: [number, number]): ZoneEssai[] => zones.map((z, k) => (k === zones.length - 1 ? [...z, dernier] : z));
const SF2 = analyserSF2(ecrireSF2(
  CORRECTIONS.map((correction, k) => ({ nom: `Rampe${k}`, donnees: RAMPE, taux: SR, noteOriginale: 69, correction })),
  CAS.map((c, i) => ({ nom: `I${i}`, zones: finir(c.instrument, [53, CORRECTIONS.indexOf(c.correction)]) })),
  CAS.map((c, i) => ({ nom: `P${i}`, programme: i, banque: 0, zones: finir(c.preset, [41, i]) })),
));

/** La pente de la rampe entendue, l'attaque passée : proportionnelle au pas de lecture. */
function pente(programme: number, note: number, ecart: number): number {
  const son = rendreAvecSF2(SF2, [{ note, velocite: 127, debut: 0, fin: 0.2, ecart }], 100, programme).getChannelData(0);
  return (son[4000] - son[400]) / 3600;
}

describe("le suivi du clavier d'une zone, comme FluidSynth", () => {
  const temoin = pente(0, 69, 0);
  it.each(CAS.map((c, i) => [c.nom, c, i] as const))("%s", (_nom, c, programme) => {
    const cents = TOUCHES.map((note) => 1200 * Math.log2(pente(programme, note, c.ecart) / temoin));
    cents.forEach((x, k) => expect(Math.abs(x - c.attendu[k]), `touche ${TOUCHES[k]} : ${x.toFixed(2)} cents`).toBeLessThan(0.1));
  });
});
