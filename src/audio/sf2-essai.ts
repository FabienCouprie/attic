// audio/sf2-essai.ts — Un fichier SoundFont 2 écrit en mémoire, pour les tests.
//
// POURQUOI UN FICHIER ET NON UNE STRUCTURE. Les tests du rendu SoundFont bâtissaient une
// `StructureSF2` à la main : une zone par preset, aucune zone globale, rien de ce que l'analyseur lit
// d'un vrai fichier. Deux défauts sont passés par là. Le 2026-11-24, un kit dont la première zone ne
// sonnait pas, que seule l'application a montré ; le 2026-11-28, l'enveloppe de volume que FluidR3
// range dans la zone globale de ses instruments, et que l'analyseur jetait. Un test qui écrit le
// fichier, puis le relit par `analyserSF2`, exerce ce que l'application exerce.
//
// L'ÉCRIVAIN VIT DANS `sf2-ecriture.ts` DEPUIS LE 2026-11-29, où l'application l'emploie pour faire
// entrer ses propres sons dans un SoundFont. Ce module en garde les noms que les tests emploient :
// les tests écrivent donc leurs fichiers par le même code que l'application.

export { ecrireSF2, plage } from "./sf2-ecriture";
export type {
  EchantillonEcrit as EchantillonEssai, ZoneEcrite as ZoneEssai,
  InstrumentEcrit as InstrumentEssai, PresetEcrit as PresetEssai,
} from "./sf2-ecriture";
