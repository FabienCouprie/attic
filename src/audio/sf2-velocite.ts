// audio/sf2-velocite.ts — Ce que la vélocité d'une note retranche à une voix SoundFont.
//
// ═══ LE MODULATEUR PAR DÉFAUT « VÉLOCITÉ VERS L'ATTÉNUATION », TEL QUE FLUIDSYNTH LE CALCULE ═══
//
// La norme SoundFont 2.01 (section 8.4.1) pose sur toute note un modulateur par défaut : la vélocité,
// en courbe concave, négative et unipolaire, vers l'atténuation initiale (générateur 48), pour une
// quantité de 960 centibels. Avant le 2026-11-28, le rendu multipliait l'amplitude par `vélocité / 127`,
// une pente linéaire : −5,95 dB à la vélocité 64, là où FluidSynth rend −11,90 dB.
//
// LA COURBE est celle du source de FluidSynth, lu au commit 5500b607 du 2026-11-28, et non celle du
// texte de la norme, que FluidSynth tient pour fautif (« the equations are implemented according to
// the pictures on SF2.01 page 73 ») :
// - `src/gentables/fluid_concave.cpp` : concave[i] = −(400 / 960) · log10((127 − i) / 127), avec
//   concave[0] = 0 et concave[127] = 1 ;
// - `src/synth/fluid_mod.c`, `fluid_mod_transform_source_value` : sur une plage de 128, la source
//   négative lit concave[127 − v], plafonnée à 127/128 ; `fluid_mod_get_value` la multiplie par 960.
// Soit 400 · log10(127 / v) centibels : 0 à 127, 41,52 à 100, 119,05 à 64, 161,93 à 50, une amplitude
// en (v / 127)². Le double, en décibels, de la pente linéaire d'avant.
//
// LA VÉLOCITÉ S'AJOUTE AVANT LE BORNAGE. FluidSynth ajoute les générateurs du preset à ceux de
// l'instrument (`fluid_voice_gen_incr`), puis le modulateur, et borne la somme de 0 à 1440 centibels
// (`fluid_voice_update_param`, GEN_ATTENUATION). Dans FluidR3, 42 couples de zones ont une somme
// négative, tous dans cinq presets : « Hawaiian Guitar » (8/26, −214 cB, dont 85,6 se jouent) n'y
// nuance plus rien au-dessus de la vélocité 77. Borner d'abord leur rendrait la courbe pleine.
//
// LA VÉLOCITÉ COMPTE EN ENTIER, quand les zones ne comptent que pour quarante pour cent de ce qu'elles
// écrivent : la part est appliquée avant d'arriver ici (`PART_D_ATTENUATION`, `soundfont.ts`).
//
// DEUX ÉCARTS À FLUIDSYNTH, écrits. Il lit sa table de centibels en amplitude à l'entier tronqué
// (`fluid_cb2amp`) : il rend jusqu'à 0,1 dB plus fort que la courbe continue suivie ici. Et sa
// vélocité est entière ; une vélocité fractionnaire suit ici la même formule, sans arrondi.

/** Quantité du modulateur : `FLUID_PEAK_ATTENUATION` de `fluid_conv_tables.h`. */
const QUANTITE = 960;
/** Plafond de la source transformée, 127/128 : la vélocité 0 retranche 952,5 centibels. */
const PLAFOND = QUANTITE * 127 / 128;

/** Les centibels que la vélocité ajoute à l'atténuation de la voix : 400 · log10(127 / v). */
export function attenuationDeVelocite(velocite: number): number {
  if (velocite >= 127) return 0;
  if (velocite <= 0) return PLAFOND;
  return Math.min(PLAFOND, 400 * Math.log10(127 / velocite));
}

/**
 * L'atténuation que joue une voix, en centibels : celle que jouent ses zones, instrument et preset
 * additionnés sans bornage (`attenuationDesZones`), plus la vélocité, la somme bornée ensuite de 0 à
 * 1440 comme FluidSynth le fait.
 */
export function attenuationJouee(sommeDesZones: number, velocite: number): number {
  return Math.max(0, Math.min(1440, sommeDesZones + attenuationDeVelocite(velocite)));
}
