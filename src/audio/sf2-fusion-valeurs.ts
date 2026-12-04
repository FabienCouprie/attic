// audio/sf2-fusion-valeurs.ts — Deux valeurs de câble « SoundFont » réunies, quelle que soit leur forme.
//
// Une valeur porte des presets faits de sons d'Attic, ou un fichier `.sf2` (`soundfont-attic.ts`).
// Deux listes de presets se réunissent comme au lot 1 (`sf2-fusion-presets.ts`), sans rien écrire.
// Dès qu'un fichier entre, la fusion se fait sur les octets (`sf2-fusion-octets.ts`) : des presets
// d'Attic sont d'abord écrits par l'écrivain du chantier, puis les deux fichiers sont réunis sans
// rien réinterpréter, et la sortie porte le fichier réuni.
//
// LA RÈGLE DE DOUBLON EST LA MÊME DANS LES DEUX CAS : un rang que les deux entrées portent se garde
// d'un seul côté, selon la règle, ou fait refuser la fusion.
import { fusionnerPresetsAttic, type RegleDoublon } from "./sf2-fusion-presets";
import { fusionnerOctetsSF2 } from "./sf2-fusion-octets";
import { nomDeRang, rangsDe, type SoundFontAttic } from "./soundfont-attic";
import { ecritureDe, valeurDeFichier } from "./soundfont-attic-ecrit";

/** Un preset écarté : l'entrée d'où il venait, son rang et son nom. */
export interface RangEcarte { de: 1 | 2; banque: number; programme: number; nom: string }

export interface FusionDeValeurs {
  valeur: SoundFontAttic | null;
  ecartes: RangEcarte[];
  doublons: string[];
  /** Des points sur vingt-quatre bits ramenés à seize, faute que les deux fichiers en portent. */
  sm24Laisse: boolean;
}

/** Le nom du fichier que porte une fusion qui en contient un. */
export const NOM_DE_FUSION = "Fusion";

/** Les deux valeurs réunies selon la règle ; un fichier, dès que l'une en porte un. */
export function fusionnerValeurs(a: SoundFontAttic, b: SoundFontAttic, regle: RegleDoublon): FusionDeValeurs {
  if (!a.fichier && !b.fichier) {
    const r = fusionnerPresetsAttic(a, b, regle);
    return {
      valeur: r.valeur, doublons: r.doublons, sm24Laisse: false,
      ecartes: r.ecartes.map(({ de, preset: p }) => ({ de, banque: p.banque, programme: p.programme, nom: p.nom })),
    };
  }
  const ra = rangsDe(a), rb = rangsDe(b);
  const rangsDeB = new Set(rb.map(nomDeRang));
  const doublons = [...new Set(ra.map(nomDeRang).filter((r) => rangsDeB.has(r)))];
  if (doublons.length > 0 && regle === "refuser") return { valeur: null, ecartes: [], doublons, sm24Laisse: false };
  const enDouble = new Set(doublons), premiereGagne = regle !== "deux";
  const { octets, sm24Laisse } = fusionnerOctetsSF2(ecritureDe(a).octets, ecritureDe(b).octets, {
    nom: NOM_DE_FUSION,
    ...(premiereGagne ? { ecartesDuSecond: enDouble } : { ecartesDuPremier: enDouble }),
  });
  const perdants = premiereGagne ? rb : ra;
  return {
    valeur: valeurDeFichier(`${NOM_DE_FUSION}.sf2`, octets), doublons, sm24Laisse,
    ecartes: perdants.filter((p) => enDouble.has(nomDeRang(p))).map((p) => ({ de: premiereGagne ? 2 : 1, ...p })),
  };
}
