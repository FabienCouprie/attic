// audio/sf2-boucle.ts — Où une voix SoundFont lit son échantillon : ses bornes, et la boucle où elle tourne.
//
// ═══ UNE BOUCLE ÉCRITE HORS DE SON ÉCHANTILLON SE CORRIGE À LA RÈGLE DE FLUIDSYNTH 2.6.3 ═══
//
// Relevé le 2026-12-08 sur `DX_Sound/DX7/Synthesizers/FM SWEEP.sf2` : son échantillon porte un début de
// boucle écrit 4 294 875 409, soit 2³² − 91 887, avant son début. Le lecteur jouait alors la boucle
// écrite dès que son début précédait sa fin, et ne corrigeait rien : depuis ce fichier, il ne bouclait
// pas ; depuis une fusion, où le décalage modulo 2³² ramène ce début 91 887 points avant l'échantillon,
// il bouclait sur des lectures hors de lui. FluidSynth, lui, corrige (« Some invalid sample loops were
// sanitized »).
//
// LA RÈGLE, lue dans le source de FluidSynth 2.6.3, en deux temps : `fluid_sample_sanitize_loop`
// (`src/sfloader/fluid_sfont.c`) au chargement, puis `fluid_rvoice_check_sample_sanity`
// (`src/rvoice/fluid_rvoice.c`) au départ de la voix. En points du fichier, entiers sans signe de
// 32 bits, `debut` et `fin` étant les bornes de l'échantillon et `points` la taille de `smpl` :
// 1. un début de boucle après sa fin, les deux s'échangent ;
// 2. un début avant l'échantillon ou au-delà de `smpl` devient le début de l'échantillon ;
// 3. une fin avant l'échantillon ou au-delà de `smpl` devient sa fin ;
// 4. les deux sont ramenés dans l'échantillon ;
// 5. un début qui dépasse alors la fin s'échange encore avec elle : seul un déplacement peut l'y porter ;
// 6. une boucle de moins de deux points ne boucle pas.
//
// ═══ LA ZONE DÉPLACE LES BORNES ENTRE LE TROISIÈME TEMPS ET LE QUATRIÈME ═══
//
// Une zone d'instrument déplace la boucle de son échantillon par les générateurs 2 et 3, en points, et 45 et
// 50, par pas de 32 768 ; ses bornes à lui, par 0 et 4 pour le début, 1 et 12 pour la fin. Aucun n'était lu
// jusqu'au 2026-12-24 : 48 presets de Timbres of Heaven et un de FluidR3 tournaient sur la boucle du fichier et
// non sur la leur. Mesuré sur FluidSynth 2.6.3 par une rampe, dont la valeur d'un point dit la position :
// · une boucle fausse dans le fichier se corrige AVANT d'être déplacée, et se borne APRÈS : une fin écrite
//   vingt points après l'échantillon et reculée de cinq cents tombe quatre cent quatre-vingts points avant ;
// · la boucle se borne à l'échantillon ÉCRIT, et non à ses bornes déplacées : elle tourne hors d'elles ;
// · les bornes déplacées s'y ramènent aussi, et s'échangent si le début dépasse la fin ; égales, la voix se
//   tait, boucle ou non ; une voix qui part à la fin de sa boucle, ou après, repart du début de la boucle ;
// · AU PRESET, les huit sont ignorés : `analyserSF2` ne les y lit pas.
// `soundfont-bornes.test.ts` tient ces cas sur le son rendu.
//
// MESURÉE, et non seulement lue : des copies de FM SWEEP dont seule la boucle change, chacune rendue
// par FluidSynth contre la copie qui porte la boucle prédite, une note tenue quatre secondes : identiques
// à l'octet dans tous les cas, et `sf2-boucle.test.ts` les tient tous.
//
// CE QUE LA RÈGLE NE FAIT PAS, ET C'EST DÉCIDÉ : rendre pareilles les deux lectures de FM SWEEP. Depuis
// son fichier, la boucle devient ses seize derniers points ; depuis une fusion, elle part du début de
// l'échantillon. FluidSynth rend les deux à l'identique jusqu'à 2,0 s, la fin de l'échantillon, puis
// s'en écarte de 0,353 de crête. Fabien a retenu la règle telle quelle le 2026-12-08.
//
// LES VALEURS DE `shdr` RESTENT CELLES DU FICHIER dans `EchantillonSF2` : la correction se fait à la
// lecture de la voix, et ce qui réécrit un fichier, l'export comme la fusion, le réécrit tel qu'il est.

import { borne, deZone, type Champs } from "./sf2-generateurs";
import type { EchantillonSF2 } from "./soundfont";

/** De combien de points une zone déplace les bornes de son échantillon et celles de sa boucle. */
export interface DeplacementDesBornes { debut: number; fin: number; debutBoucle: number; finBoucle: number }

/** Les mêmes, tels que le fichier les écrit : chacun en points, et en pas de 32 768. */
export interface BornesEcrites extends DeplacementDesBornes {
  pasDebut: number; pasFin: number; pasDebutBoucle: number; pasFinBoucle: number;
}
export const BORNES: Champs<BornesEcrites> = {
  0: "debut", 1: "fin", 2: "debutBoucle", 3: "finBoucle",
  4: "pasDebut", 12: "pasFin", 45: "pasDebutBoucle", 50: "pasFinBoucle",
};
const PAS = 32768;
const AUCUNE_ECRITE: Readonly<BornesEcrites> = {
  debut: 0, fin: 0, debutBoucle: 0, finBoucle: 0, pasDebut: 0, pasFin: 0, pasDebutBoucle: 0, pasFinBoucle: 0,
};
const AUCUN_DEPLACEMENT: Readonly<DeplacementDesBornes> = { debut: 0, fin: 0, debutBoucle: 0, finBoucle: 0 };

/** Le déplacement d'une zone : chacun des huit générateurs est le sien, sinon celui de la zone globale. */
export function bornesDeZone(globales: Partial<BornesEcrites>, locales: Partial<BornesEcrites>): DeplacementDesBornes {
  const b = deZone(globales, locales, AUCUNE_ECRITE);
  return {
    debut: b.debut + PAS * b.pasDebut, fin: b.fin + PAS * b.pasFin,
    debutBoucle: b.debutBoucle + PAS * b.pasDebutBoucle, finBoucle: b.finBoucle + PAS * b.pasFinBoucle,
  };
}

/** La boucle que la voix joue, en points depuis le début de son échantillon : de `debut` à `fin` exclue. */
export interface BoucleJouee {
  debut: number;
  fin: number;
}

/** `FLUID_MIN_LOOP_SIZE` de `fluid_rvoice.h` : en deçà, la voix joue jusqu'à la fin, sans boucler. */
const LONGUEUR_MINIMALE = 2;

/**
 * La boucle que FluidSynth jouerait pour cet échantillon, déplacée par sa zone, ou rien s'il ne boucle pas.
 *
 * `points` est la taille, en points, du tableau où l'échantillon se lit : le `smpl` de son fichier.
 */
export function boucleJouee(
  ech: Pick<EchantillonSF2, "debut" | "fin" | "debutBoucle" | "finBoucle">, points: number,
  bornes: Readonly<DeplacementDesBornes> = AUCUN_DEPLACEMENT,
): BoucleJouee | null {
  const { debut, fin } = ech;
  // Sans signe, comme FluidSynth les lit : un début écrit négatif est un très grand nombre.
  let a = ech.debutBoucle >>> 0, b = ech.finBoucle >>> 0;
  if (a > b) [a, b] = [b, a];
  if (a < debut || a > points) a = debut;
  if (b < debut || b > points) b = fin;
  a = borne(a + bornes.debutBoucle, debut, fin);
  b = borne(b + bornes.finBoucle, debut, fin);
  if (a > b) [a, b] = [b, a];
  return b - a >= LONGUEUR_MINIMALE ? { debut: a - debut, fin: b - debut } : null;
}

/** Ce qu'une voix lit : les points `debut` à `fin` exclue de son tableau, et, depuis `debut`, son départ et sa boucle. */
export interface LectureJouee {
  debut: number;
  fin: number;
  depart: number;
  boucle: BoucleJouee | null;
}

/**
 * Où la voix lit son échantillon, ou rien si elle n'y trouve pas deux points à lire.
 *
 * SANS BOUCLE, la voix ne lit que ses bornes déplacées. EN BOUCLE, elle garde l'échantillon entier, où sa
 * boucle peut tourner hors d'elles ; seul son départ se déplace.
 */
export function lectureJouee(
  ech: Pick<EchantillonSF2, "debut" | "fin" | "debutBoucle" | "finBoucle">, points: number, enBoucle: boolean,
  bornes: Readonly<DeplacementDesBornes> = AUCUN_DEPLACEMENT,
): LectureJouee | null {
  let a = borne(ech.debut + bornes.debut, ech.debut, ech.fin), b = borne(ech.fin + bornes.fin, ech.debut, ech.fin);
  if (a > b) [a, b] = [b, a];
  if (a === b) return null;
  const boucle = enBoucle ? boucleJouee(ech, points, bornes) : null;
  if (!boucle) return b - a < 2 ? null : { debut: a, fin: b, depart: 0, boucle };
  const depart = a - ech.debut;
  return { debut: ech.debut, fin: ech.fin, depart: depart < boucle.fin ? depart : boucle.debut, boucle };
}
