// audio/sf2-boucle.ts — La boucle qu'une voix SoundFont joue, quand celle du fichier est fausse.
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
// 5. une boucle de moins de deux points ne boucle pas.
// L'échange que FluidSynth refait après le bornage ne peut plus servir : après les trois premiers temps,
// le début ne dépasse plus la fin, et le bornage garde cet ordre.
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

import type { EchantillonSF2 } from "./soundfont";

/** La boucle que la voix joue, en points depuis le début de son échantillon : de `debut` à `fin` exclue. */
export interface BoucleJouee {
  debut: number;
  fin: number;
}

/** `FLUID_MIN_LOOP_SIZE` de `fluid_rvoice.h` : en deçà, la voix joue jusqu'à la fin, sans boucler. */
const LONGUEUR_MINIMALE = 2;

/**
 * La boucle que FluidSynth jouerait pour cet échantillon, ou rien s'il ne boucle pas.
 *
 * `points` est la taille, en points, du tableau où l'échantillon se lit : le `smpl` de son fichier.
 */
export function boucleJouee(
  ech: Pick<EchantillonSF2, "debut" | "fin" | "debutBoucle" | "finBoucle">, points: number,
): BoucleJouee | null {
  const { debut, fin } = ech;
  // Sans signe, comme FluidSynth les lit : un début écrit négatif est un très grand nombre.
  let a = ech.debutBoucle >>> 0, b = ech.finBoucle >>> 0;
  if (a > b) [a, b] = [b, a];
  if (a < debut || a > points) a = debut;
  if (b < debut || b > points) b = fin;
  a = Math.min(fin, Math.max(debut, a));
  b = Math.min(fin, Math.max(debut, b));
  return b - a >= LONGUEUR_MINIMALE ? { debut: a - debut, fin: b - debut } : null;
}
