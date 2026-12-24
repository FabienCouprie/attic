// audio/sf2-controleurs.ts — Ce que le volume (CC 7) et l'expression (CC 11) d'un canal retranchent à
// ses voix SoundFont, au fil du temps.
//
// ═══ DEUX MODULATEURS PAR DÉFAUT DE LA NORME, TELS QUE FLUIDSYNTH LES APPLIQUE ═══
//
// La norme SoundFont 2.01 pose sur toute note, outre la vélocité (`sf2-velocite.ts`), le volume du
// canal (section 8.4.5) et son expression (8.4.7) vers l'atténuation initiale : chacun en courbe
// concave, négative et unipolaire, pour 960 centibels. Avant le 2026-11-28, le rendu ignorait les
// deux : `analyserMidi` ne lisait des contrôleurs que la banque, et un canal écrit à CC 7 = 60 sonnait
// à plein niveau, là où FluidSynth le rend 13,0 dB plus bas.
//
// CE QUI EST REPRIS DU SOURCE DE FLUIDSYNTH, lu au commit 5500b607 du 2026-11-28 :
// - `fluid_synth.c` : `default_att_mod` (CC 7) et `default_expr_mod` (CC 11), les drapeaux et la
//   quantité de la vélocité ; la source transformée est donc la même, `attenuationDeVelocite`. Seul
//   l'octet de poids fort compte (« fluidsynth will use only CC 7 bits resolution »).
// - `fluid_chan.c`, `fluid_channel_init_ctrl` : un canal part à CC 7 = 100, soit 41,52 centibels, et
//   à CC 11 = 127, soit aucun. Un fichier qui n'écrit pas son volume sonne donc 4,15 dB sous un canal
//   ouvert à 127 : c'est la décision de Fabien du 2026-11-28, « 100, comme FluidSynth ». Une remise
//   à zéro des contrôleurs (CC 121) ramène l'expression à 127 et garde le volume.
// - `fluid_synth_cc_LOCAL` puis `fluid_synth_modulate_voices_LOCAL` : un changement agit sur les
//   notes qui sonnent. L'amplitude se recalcule au début de chaque bloc de 64 échantillons et glisse
//   linéairement jusqu'à sa cible sur le bloc (`amp_incr` de `fluid_rvoice.c`) : un fondu écrit en
//   CC 7 s'entend comme un fondu, et non comme des marches d'une note à l'autre.
// - La somme des zones, de la vélocité et des deux contrôleurs est bornée d'un seul coup, de 0 à
//   1 440 centibels : `attenuationJouee` la reçoit entière.
//
// LE VOLUME PAR DÉFAUT DÉPLACE LE BORNAGE DE LA VÉLOCITÉ. Sur un canal neuf, les 41,52 centibels du
// CC 7 s'ajoutent aux cinq presets de FluidR3 dont la somme est négative, et qui n'en jouent que
// quarante pour cent (`PART_D_ATTENUATION`, `soundfont.ts`) : « Ukulele » (−12), « Solo Vox » (−20),
// « Sweep Pad » et « Goblin » (−100, soit −40 joués) repassent au-dessus de zéro et retrouvent la courbe
// entière, −16,19 dB à la vélocité 50 ; « Hawaiian Guitar » (−214, soit −85,6) nuance sous la vélocité
// 98,5 au lieu de 77,6.
//
// UN ÉCART, ÉCRIT : les blocs sont ceux du tampon de sortie, comptés à la fréquence de travail, et non
// ceux d'un synthétiseur qui tournerait en continu.
//
// ═══ LE PANORAMIQUE (CC 10), TROISIÈME MODULATEUR PAR DÉFAUT ═══
//
// Avant le 2026-11-30, le rendu ignorait le panoramique du canal : un fichier qui place ses voix dans
// l'espace sonnait au centre. Repris du même commit 5500b607, lu le 2026-11-30 :
// - `fluid_synth.c`, `default_pan_mod` (section 8.4.6 de la norme) : CC 10, linéaire, bipolaire,
//   positif, vers le générateur 17, pour 500 dixièmes de pour cent. Il s'ajoute au panoramique de la
//   zone (`fluid_voice_gen_value` : valeur, plus modulation), et la somme est bornée à ±500 par
//   `fluid_pan`.
// - `fluid_mod.c`, `fluid_mod_transform_source_value` : la valeur se lit sur 128, `−1 + 2 × v / 128`,
//   sauf 127, qui garde `127 / 128`. CC 10 = 0 rend −500, 64 rend 0, 127 rend 496,1.
// - `fluid_chan.c` : un canal part à CC 10 = 64, le centre, et la remise à zéro (CC 121) GARDE le
//   panoramique, comme elle garde le volume.
// - Un changement agit sur les notes qui sonnent, comme le volume : les gains de gauche et de droite
//   se recalculent à chaque bloc de 64 et glissent sur lui.
//
// LE PARTAGE ENTRE LES DEUX CÔTÉS suit la table en quart de sinus de `fluid_pan.cpp` depuis le 2026-12-24,
// pour les zones comme pour les canaux : voir `partADroite`. Il était en racine, `√((1 ∓ p) / 2)`, qui garde
// la puissance de même mais laisse déborder l'autre côté : à CC 10 = 96, −6,02 dB au lieu de −8,35 dB, à
// CC 10 = 120, −12,04 dB au lieu de −20,11 dB. Le synthé soustractif, la batterie synthétisée et la FM
// partagent leurs côtés par la même courbe, par décision de Fabien du même jour.
import type { ChangementControleur } from "./midi";
import { attenuationDeVelocite } from "./sf2-velocite";

/** Le volume (CC 7) d'un canal qui n'en a pas reçu : `fluid_channel_init_ctrl`. */
export const VOLUME_PAR_DEFAUT = 100;
/** L'expression (CC 11) d'un canal qui n'en a pas reçu. */
export const EXPRESSION_PAR_DEFAUT = 127;
/** La longueur d'un bloc, `FLUID_BUFSIZE` : l'amplitude s'y recalcule, puis glisse jusqu'au suivant. */
export const BLOC = 64;

const VOLUME = 7, PANORAMIQUE = 10, EXPRESSION = 11, REMISE_A_ZERO = 121;

/** Les centibels que le volume et l'expression d'un canal retranchent à ses voix. */
export function attenuationDesControleurs(volume: number, expression: number): number {
  return attenuationDeVelocite(volume) + attenuationDeVelocite(expression);
}

/** Les dixièmes de pour cent que le panoramique d'un canal ajoute à celui de ses zones : −500 à 496,1. */
export function modulationDePanoramique(valeur: number): number {
  const v = valeur / 128;
  return 500 * (v === 127 / 128 ? v : -1 + 2 * v);
}

/**
 * Le quart de sinus de `fluid_pan.cpp`, au rang de la place plus 500. TENU EN TABLE POUR SON COÛT : le synthé
 * soustractif lit deux parts par voix d'unisson tous les huit échantillons, et le sinus recalculé à chaque
 * lecture allongeait de 22 % le rendu d'une nappe à sept voix.
 */
const QUART_DE_SINUS = new Float64Array(1001);
for (let i = 0; i < QUART_DE_SINUS.length; i++) QUART_DE_SINUS[i] = Math.sin((i * Math.PI) / 2 / 1001);

/**
 * La part d'une voix qui sort à droite, `fluid_pan` : `place` est la somme de la zone et du canal, en
 * dixièmes de pour cent. FluidSynth lit une table de 1002 sinus au rang de la somme TRONQUÉE vers zéro ; le
 * centre y vaut donc 0,70655, soit −3,017 dB, un cheveu sous la racine d'un demi. Relevé sur FluidSynth
 * 2.6.3 : 538 parts, zones et CC 10, retrouvées à 3·10⁻⁸ près.
 */
export function partADroite(place: number): number {
  if (place <= -500) return 0;
  if (place >= 500) return 1;
  return QUART_DE_SINUS[Math.trunc(place) + 500];
}

/** La part qui sort à gauche : la même courbe, lue à la place opposée. */
export const partAGauche = (place: number): number => partADroite(-place);

/** Une grandeur qui tient par paliers : la valeur du dernier changement à un instant, ou l'initiale. */
export class Paliers {
  readonly instants: number[] = [];
  readonly valeurs: number[] = [];
  private readonly initiale: number;
  constructor(initiale: number) {
    this.initiale = initiale;
  }

  /** Le dernier changement à l'instant ou avant lui, ou −1 : une recherche par dichotomie. */
  private rang(instant: number): number {
    let bas = 0, haut = this.instants.length - 1, trouve = -1;
    while (bas <= haut) {
      const milieu = (bas + haut) >> 1;
      if (this.instants[milieu] <= instant) { trouve = milieu; bas = milieu + 1; } else haut = milieu - 1;
    }
    return trouve;
  }

  a(instant: number): number {
    const k = this.rang(instant);
    return k < 0 ? this.initiale : this.valeurs[k];
  }

  constanteEntre(debut: number, fin: number): boolean {
    const k = this.rang(debut);
    return k + 1 >= this.instants.length || this.instants[k + 1] > fin;
  }
}

/** Ce que les contrôleurs d'un canal retranchent à chaque instant, et où ils le placent. */
export class CourbeControleurs {
  /** Ce qu'ils retranchent avant tout changement : 41,52 centibels. */
  readonly initiale = attenuationDesControleurs(VOLUME_PAR_DEFAUT, EXPRESSION_PAR_DEFAUT);
  private readonly attenuation = new Paliers(this.initiale);
  /** Un canal neuf est au centre, CC 10 = 64 ; la remise à zéro n'y touche pas. */
  private readonly panoramique = new Paliers(0);

  /** Les changements doivent être rangés dans l'ordre du temps, comme `analyserMidi` les rend. */
  constructor(changements: readonly ChangementControleur[] = []) {
    let volume = VOLUME_PAR_DEFAUT, expression = EXPRESSION_PAR_DEFAUT;
    for (const c of changements) {
      if (c.controleur === PANORAMIQUE) {
        this.panoramique.instants.push(c.instant);
        this.panoramique.valeurs.push(modulationDePanoramique(c.valeur));
        continue;
      }
      if (c.controleur === VOLUME) volume = c.valeur;
      else if (c.controleur === EXPRESSION) expression = c.valeur;
      else if (c.controleur === REMISE_A_ZERO) expression = EXPRESSION_PAR_DEFAUT;
      else continue;
      this.attenuation.instants.push(c.instant);
      this.attenuation.valeurs.push(attenuationDesControleurs(volume, expression));
    }
  }

  /** Les centibels retranchés à un instant, en secondes. */
  attenuationA(instant: number): number {
    return this.attenuation.a(instant);
  }

  /** Vrai quand rien ne change après `debut` et jusqu'à `fin` : une voix y garde alors un gain fixe. */
  constanteEntre(debut: number, fin: number): boolean {
    return this.attenuation.constanteEntre(debut, fin);
  }

  /** Les dixièmes de pour cent que le panoramique du canal ajoute à un instant, en secondes. */
  panoramiqueA(instant: number): number {
    return this.panoramique.a(instant);
  }

  /** Vrai quand le panoramique ne change pas après `debut` et jusqu'à `fin`. */
  panoramiqueConstantEntre(debut: number, fin: number): boolean {
    return this.panoramique.constanteEntre(debut, fin);
  }
}

/**
 * Le gain d'une voix, échantillon après échantillon : recalculé au premier échantillon de chaque bloc
 * de 64 du tampon de sortie, puis glissé linéairement jusqu'à lui sur le bloc, comme FluidSynth.
 */
export class GainParBlocs {
  private readonly gainA: (instant: number) => number;
  private readonly sr: number;
  private courant: number;
  private pas = 0;
  private position: number;

  /**
   * `instantInitial` est celui de la note, et non celui de son premier échantillon : un changement écrit
   * au tick de la note s'applique dès son attaque, l'échantillon arrondi vers le bas le précédant.
   */
  constructor(gainA: (instant: number) => number, debutEch: number, sr: number, instantInitial: number) {
    this.gainA = gainA;
    this.sr = sr;
    this.position = debutEch;
    this.courant = gainA(instantInitial);
  }

  suivant(): number {
    if (this.position % BLOC === 0) this.pas = (this.gainA(this.position / this.sr) - this.courant) / BLOC;
    const g = this.courant;
    this.courant += this.pas;
    this.position++;
    return g;
  }
}
