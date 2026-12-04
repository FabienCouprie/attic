// audio/sf2-fusion-presets.ts — Deux câbles « SoundFont » réunis en un, un doublon tranché par règle.
//
// LA DEMANDE DE FABIEN, 2026-12-04 : « 2 soundfont en entrée, une seule en sortie combinant les
// deux ». Ce module réunit deux listes de presets faits de sons d'Attic ; la fusion de fichiers
// `.sf2`, qui se fait sur les octets, vient au lot 2.
//
// UN DOUBLON EST UN PRESET QUE LES DEUX ENTRÉES PORTENT À LA MÊME BANQUE ET AU MÊME PROGRAMME, et la
// règle est un réglage du nœud (décision 2 du même jour) : l'entrée 1 l'emporte, l'entrée 2
// l'emporte, ou la fusion est refusée. Le preset écarté est rendu, pour que le message le nomme. La
// renumérotation a été écartée : elle changerait sans le dire le preset qu'un fichier MIDI désigne.
//
// L'ORDRE EST GARDÉ : les presets de l'entrée 1, puis ceux de l'entrée 2, chacun à sa place.
import type { PresetAttic } from "./sf2-presets";
import { nomDeRang, type SoundFontAttic } from "./soundfont-attic";

/** Ce qui l'emporte quand les deux entrées portent la même banque et le même programme. */
export type RegleDoublon = "un" | "deux" | "refuser";

/** Un preset écarté par la règle, et l'entrée d'où il venait. */
export interface PresetEcarte { de: 1 | 2; preset: PresetAttic }

export interface FusionDePresets {
  /** Les presets réunis, ou `null` quand la règle refuse un doublon. */
  valeur: SoundFontAttic | null;
  ecartes: PresetEcarte[];
  /** Les rangs que les deux entrées portent, écrits `banque.programme`. */
  doublons: string[];
}

/** Les presets des deux entrées, réunis selon la règle. */
export function fusionnerPresetsAttic(a: SoundFontAttic, b: SoundFontAttic, regle: RegleDoublon): FusionDePresets {
  const rangsDeB = new Set(b.presets.map(nomDeRang));
  const doublons = [...new Set(a.presets.map(nomDeRang).filter((r) => rangsDeB.has(r)))];
  if (doublons.length > 0 && regle === "refuser") return { valeur: null, ecartes: [], doublons };
  const enDouble = new Set(doublons);
  const premiereGagne = regle !== "deux";
  const presets: PresetAttic[] = [], ecartes: PresetEcarte[] = [];
  for (const p of a.presets) {
    if (enDouble.has(nomDeRang(p)) && !premiereGagne) ecartes.push({ de: 1, preset: p });
    else presets.push(p);
  }
  for (const p of b.presets) {
    if (enDouble.has(nomDeRang(p)) && premiereGagne) ecartes.push({ de: 2, preset: p });
    else presets.push(p);
  }
  return { valeur: { presets }, ecartes, doublons };
}
