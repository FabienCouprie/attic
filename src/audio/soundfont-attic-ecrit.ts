// audio/soundfont-attic-ecrit.ts — Les presets d'un câble « SoundFont », écrits en fichier et relus.
//
// LA STRUCTURE QU'UN RENDU JOUE EST CELLE DU FICHIER ÉCRIT, relu par `analyserSF2`, et non une
// structure bâtie à côté : ce qu'on entend dans l'application est ce que contient le fichier qu'un
// export poserait sur le disque.
//
// ELLE EST GARDÉE PAR VALEUR, dans une table faible : le moteur rend la même valeur de câble tant que
// rien ne change en amont, et l'écrire à chaque rendu coûterait l'écriture entière. Sorti de
// `soundfont-attic.ts`, qui ne doit importer que des types (voir son en-tête).
import { ecrirePresetsAttic, type ReleveEcriture } from "./sf2-presets";
import { analyserSF2, type StructureSF2 } from "./soundfont";
import type { SoundFontAttic } from "./soundfont-attic";

/** Le nom que porte la banque écrite, `INAM` de sa liste `INFO`. */
export const NOM_SOUNDFONT_ATTIC = "Sons d'Attic";

export interface SoundFontEcrit { structure: StructureSF2; octets: ArrayBuffer; releve: ReleveEcriture }

const ecrits = new WeakMap<SoundFontAttic, SoundFontEcrit>();

/** Le fichier de ces presets, écrit une fois par valeur, sa structure relue et ce que l'écriture a fait. */
export function ecritureDe(sf: SoundFontAttic): SoundFontEcrit {
  const deja = ecrits.get(sf);
  if (deja) return deja;
  const { octets, releve } = ecrirePresetsAttic(sf.presets, NOM_SOUNDFONT_ATTIC);
  const ecrit = { structure: analyserSF2(octets), octets, releve };
  ecrits.set(sf, ecrit);
  return ecrit;
}

/** La structure que le rendu SoundFont joue, relue du fichier écrit. */
export const structureDe = (sf: SoundFontAttic): StructureSF2 => ecritureDe(sf).structure;
