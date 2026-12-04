// audio/soundfont-attic.ts — Ce que porte un câble « SoundFont » : des presets faits de sons d'Attic.
//
// LA VALEUR EST LA DESCRIPTION DES PRESETS, ET NON LE FICHIER ÉCRIT. Chaque preset garde la banque
// du sampler qui le fait (`PresetAttic` de `sf2-presets.ts`), c'est-à-dire des zones et leurs
// tampons. Trois raisons à cela.
//
//  1. L'EMPREINTE DU CACHE. `empreinteValeur` (`core/graphe.ts`) parcourt un objet simple clé par clé,
//     et le domaine empreinte un `AudioBuffer` par ses trois dimensions. Une description se laisse
//     donc empreindre comme une banque. Une `StructureSF2` posée sur le câble porterait un
//     `Int16Array`, que l'empreinte parcourrait point par point.
//  2. LE CHAÎNAGE. Un nœud qui reçoit des presets en amont y ajoute le sien et rend la liste : il n'a
//     rien à relire d'un fichier.
//  3. UN SEUL ÉCRIVAIN. La structure qu'un rendu joue et le fichier qu'un export pose sur le disque
//     sortent tous deux de `ecritureDe` (`soundfont-attic-ecrit.ts`) : on entend dans l'application
//     ce que contient le fichier.
//
// CE MODULE N'IMPORTE QUE DES TYPES, parce que `types-domaine.ts` le nomme dans l'union des valeurs,
// et que tout le moteur importe ce dernier : un import de l'analyseur, ici, ferait atteindre React
// au moteur par la traduction (`docs/frontiere-moteur.test.ts`). L'écriture vit à côté.
import type { Banque } from "./clavier-banque";
import type { PresetAttic } from "./sf2-presets";

/**
 * Un fichier `.sf2` posé sur le câble TEL QU'IL EST, octets compris (lot 2 de la fusion de
 * SoundFont, 2026-12-04). Ses rangs et son poids sont dits à côté : l'empreinte du cache ne lit pas
 * un `ArrayBuffer`, et c'est par eux que deux fichiers se distinguent ; un amont qui rejoue entraîne
 * de toute façon son aval.
 */
export interface FichierSoundFont {
  nom: string;
  octets: ArrayBuffer;
  taille: number;
  rangs: readonly { banque: number; programme: number; nom: string }[];
}

/**
 * Ce que porte un câble « SoundFont » : des presets faits de sons d'Attic, dans l'ordre où la chaîne
 * les a ajoutés, OU un fichier. Une valeur qui porte un fichier n'a pas de presets à côté : ceux
 * qu'une fusion y a joints sont déjà écrits dedans.
 */
export interface SoundFontAttic {
  presets: readonly PresetAttic[];
  fichier?: FichierSoundFont;
}

const estBanque = (v: unknown): v is Banque => !!v && typeof v === "object" && Array.isArray((v as Banque).zones);

/** Une valeur de câble « SoundFont » se reconnaît à sa forme : des presets, chacun sa banque, et un fichier s'il y en a un. */
export function estSoundFontAttic(v: unknown): v is SoundFontAttic {
  if (!v || typeof v !== "object" || !Array.isArray((v as SoundFontAttic).presets)) return false;
  const f = (v as SoundFontAttic).fichier;
  if (f !== undefined && !(f && f.octets instanceof ArrayBuffer && Array.isArray(f.rangs))) return false;
  return (v as SoundFontAttic).presets.every((p) => !!p && typeof p.banque === "number" && typeof p.programme === "number" && estBanque(p.source));
}

/** Les rangs que porte une valeur : ceux de son fichier, ou ceux de ses presets. */
export const rangsDe = (sf: SoundFontAttic): readonly { banque: number; programme: number; nom: string }[] =>
  sf.fichier ? sf.fichier.rangs : sf.presets.map((p) => ({ banque: p.banque, programme: p.programme, nom: p.nom }));

/** Une valeur qui ne porte rien : ni preset, ni fichier. */
export const estVide = (sf: SoundFontAttic) => !sf.fichier && sf.presets.length === 0;

/** Un preset écrit `banque.programme`, comme le sélecteur d'instrument l'affiche. */
export const nomDeRang = (p: { banque: number; programme: number }) => `${p.banque}.${p.programme}`;
