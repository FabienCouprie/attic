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
// CC 7 s'ajoutent aux cinq presets de FluidR3 dont la somme est négative : « Ukulele » (−12) et « Solo
// Vox » (−20) repassent au-dessus de zéro et retrouvent la courbe entière, −16,19 dB à la vélocité 50 ;
// « Sweep Pad » et « Goblin » (−100) nuancent sous la vélocité 90,7 au lieu de 71,4 ; « Hawaiian
// Guitar » (−214) sous 47,1 au lieu de 37,1.
//
// UN ÉCART, ÉCRIT : les blocs sont ceux du tampon de sortie, comptés à la fréquence de travail, et non
// ceux d'un synthétiseur qui tournerait en continu.
import type { ChangementControleur } from "./midi";
import { attenuationDeVelocite } from "./sf2-velocite";

/** Le volume (CC 7) d'un canal qui n'en a pas reçu : `fluid_channel_init_ctrl`. */
export const VOLUME_PAR_DEFAUT = 100;
/** L'expression (CC 11) d'un canal qui n'en a pas reçu. */
export const EXPRESSION_PAR_DEFAUT = 127;
/** La longueur d'un bloc, `FLUID_BUFSIZE` : l'amplitude s'y recalcule, puis glisse jusqu'au suivant. */
export const BLOC = 64;

const VOLUME = 7, EXPRESSION = 11, REMISE_A_ZERO = 121;

/** Les centibels que le volume et l'expression d'un canal retranchent à ses voix. */
export function attenuationDesControleurs(volume: number, expression: number): number {
  return attenuationDeVelocite(volume) + attenuationDeVelocite(expression);
}

/** Ce que les contrôleurs d'un canal retranchent à chaque instant : une valeur qui tient par paliers. */
export class CourbeControleurs {
  /** Ce qu'ils retranchent avant tout changement : 41,52 centibels. */
  readonly initiale = attenuationDesControleurs(VOLUME_PAR_DEFAUT, EXPRESSION_PAR_DEFAUT);
  private readonly instants: number[] = [];
  private readonly valeurs: number[] = [];

  /** Les changements doivent être rangés dans l'ordre du temps, comme `analyserMidi` les rend. */
  constructor(changements: readonly ChangementControleur[] = []) {
    let volume = VOLUME_PAR_DEFAUT, expression = EXPRESSION_PAR_DEFAUT;
    for (const c of changements) {
      if (c.controleur === VOLUME) volume = c.valeur;
      else if (c.controleur === EXPRESSION) expression = c.valeur;
      else if (c.controleur === REMISE_A_ZERO) expression = EXPRESSION_PAR_DEFAUT;
      else continue;
      this.instants.push(c.instant);
      this.valeurs.push(attenuationDesControleurs(volume, expression));
    }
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

  /** Les centibels retranchés à un instant, en secondes. */
  attenuationA(instant: number): number {
    const k = this.rang(instant);
    return k < 0 ? this.initiale : this.valeurs[k];
  }

  /** Vrai quand rien ne change après `debut` et jusqu'à `fin` : une voix y garde alors un gain fixe. */
  constanteEntre(debut: number, fin: number): boolean {
    const k = this.rang(debut);
    return k + 1 >= this.instants.length || this.instants[k + 1] > fin;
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
