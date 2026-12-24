// audio/molette.ts — Une note dont la hauteur bouge pendant qu'elle sonne : ce que les rendus et les
// transformations font de `Note.molette`.
//
// POURQUOI CE MODULE EXISTE. Depuis le 2026-12-20, une note lue dans un fichier MIDI porte la courbe du
// pitch bend de son canal après son attaque (`midi-pitch-bend.ts`, décision de Fabien). Chaque rendu
// qui fixait la hauteur à l'attaque la fait suivre, et chaque transformation qui touche à l'écart ou
// au temps d'une note fait la même chose à sa courbe : une règle écrite une fois, ici, et non quinze.
//
// LA HAUTEUR SE RECALCULE PAR BLOCS DE 64 ÉCHANTILLONS DE SORTIE, comme FluidSynth recalcule le pas
// de lecture d'une voix à chaque tampon de `FLUID_BUFSIZE` : un changement de molette s'entend au bloc
// qui suit son instant. Le bloc est celui de `sf2-controleurs.ts`, où le volume suit la même règle.
//
// UNE NOTE SANS MOLETTE NE PASSE PAS PAR ICI : chaque rendu garde pour elle son calcul d'avant, au bit
// près, et ce module ne sert que les notes dont la courbe bouge.

import { ecartA, type ChangementEcart } from "./note";

/** Ce qu'une note porte de sa hauteur au-delà de sa touche : l'écart d'attaque et sa courbe. */
export interface PorteEcart {
  ecart?: number;
  molette?: readonly ChangementEcart[];
}

/** La longueur d'un bloc, en échantillons de sortie : celle de `BLOC` dans `sf2-controleurs.ts`. */
export const BLOC_HAUTEUR = 64;

/** Vrai quand la hauteur de la note bouge après son attaque. */
export function moletteBouge(n: PorteEcart): boolean {
  return n.molette !== undefined && n.molette.length > 0;
}

/**
 * L'écart et la molette d'une note, chaque valeur passée par `f` : une transposition au centième
 * (`e + fraction`), une réflexion (`-e`), un écart rangé dans la touche (`e - ecart`). Rien n'est posé
 * quand l'écart transformé est nul et que la note n'a pas de courbe : la note reste celle d'avant.
 */
export function ecartTransforme(n: PorteEcart, f: (ecart: number) => number): PorteEcart {
  const e = f(n.ecart ?? 0);
  return {
    ...(e ? { ecart: e } : {}),
    ...(moletteBouge(n) ? { molette: n.molette!.map((c) => ({ instant: c.instant, ecart: f(c.ecart) })) } : {}),
  };
}

/** La molette d'une note dont le temps est divisé par `facteur`, comme ses début et fin : rien sans courbe. */
export function moletteEtiree(n: PorteEcart, facteur: number): { molette?: readonly ChangementEcart[] } {
  return moletteBouge(n) ? { molette: n.molette!.map((c) => ({ instant: c.instant / facteur, ecart: c.ecart })) } : {};
}

/**
 * L'écart et la molette d'une note qui part `decalage` secondes après celle-ci et suit sa courbe : la
 * note d'un arpège tirée d'un accord. Son écart d'attaque est celui de la source à cet instant, et sa
 * courbe, ce qui en reste après lui.
 */
export function ecartDepuis(n: PorteEcart, decalage: number): PorteEcart {
  if (!moletteBouge(n) || decalage <= 0) return { ...(n.ecart ? { ecart: n.ecart } : {}), ...(moletteBouge(n) ? { molette: n.molette } : {}) };
  const e = ecartA(n, decalage);
  const reste = n.molette!.filter((c) => c.instant > decalage).map((c) => ({ instant: c.instant - decalage, ecart: c.ecart }));
  return { ...(e ? { ecart: e } : {}), ...(reste.length > 0 ? { molette: reste } : {}) };
}

/**
 * Le rapport de la fréquence d'une note à un instant compté depuis son attaque à sa fréquence d'attaque :
 * exactement un tant que l'écart n'a pas changé. Pour un rendu qui recalcule sa hauteur à son propre pas.
 */
export function rapportA(n: PorteEcart, instant: number): number {
  const e = ecartA(n, instant), e0 = n.ecart ?? 0;
  return e === e0 ? 1 : 2 ** ((e - e0) / 12);
}

/** Le plus grand rapport que la molette d'une note atteint, un au moins : ce qu'une table d'onde doit tenir sous Nyquist. */
export function rapportMaximal(n: PorteEcart): number {
  const e0 = n.ecart ?? 0;
  return (n.molette ?? []).reduce((m, c) => Math.max(m, 2 ** ((c.ecart - e0) / 12)), 1);
}

/**
 * Ce qu'un moteur de synthèse reçoit de la molette d'une note : le rapport de sa fréquence à celle de
 * l'attaque, à un instant compté depuis elle. Rien quand la molette ne bouge pas : le moteur garde alors
 * son calcul d'avant.
 */
export const glisseDe = (n: PorteEcart): { glisse?: (instant: number) => number } =>
  moletteBouge(n) ? { glisse: (instant: number) => rapportA(n, instant) } : {};

/** Un changement de désaccord, en cents au-dessus de la hauteur d'attaque, à un instant compté depuis elle. */
export interface Desaccord {
  instant: number;
  cents: number;
}

/**
 * La molette d'une note en désaccords : ce qu'un synthé de Tone.js programme sur son `detune`, que
 * le moteur audio suit à l'échantillon. Rien quand elle ne bouge pas : le synthé reste celui d'avant.
 */
export const desaccordsDe = (n: PorteEcart): { desaccords?: Desaccord[] } =>
  moletteBouge(n) ? { desaccords: n.molette!.map((c) => ({ instant: c.instant, cents: 100 * (c.ecart - (n.ecart ?? 0)) })) } : {};

/** Le rapport de chaque bloc de `BLOC_HAUTEUR` échantillons d'un rendu de `longueur`, lu au début du bloc. */
export function rapportsDesBlocs(glisse: (instant: number) => number, longueur: number, sr: number): Float64Array {
  const r = new Float64Array(Math.max(1, Math.ceil(longueur / BLOC_HAUTEUR)));
  for (let b = 0; b < r.length; b++) r[b] = glisse((b * BLOC_HAUTEUR) / sr);
  return r;
}

/** Le plus petit rapport des blocs, un au plus : ce qu'une ligne à retard doit pouvoir tenir. */
export const rapportLePlusBas = (rapports: Float64Array): number => rapports.reduce((m, x) => Math.min(m, x), 1);

/** Le plus petit, un au plus : un échantillon lu sans boucle dure au plus sa longueur divisée par lui. */
export function rapportMinimal(n: PorteEcart): number {
  const e0 = n.ecart ?? 0;
  return (n.molette ?? []).reduce((m, c) => Math.min(m, 2 ** ((c.ecart - e0) / 12)), 1);
}

/**
 * Le rapport de la fréquence jouée à celle de l'attaque, échantillon après échantillon : recalculé au
 * premier échantillon de chaque bloc de `BLOC_HAUTEUR` du tampon de sortie, puis tenu sur le bloc.
 *
 * `debutEch` est le premier échantillon de la note dans ce tampon, et `debut` son instant en
 * secondes : le bloc entamé par l'attaque garde l'écart d'attaque, et le rapport y vaut exactement un.
 *
 * `modulation`, quand la voix en a une, donne le rapport de plus que ses LFO et son enveloppe ajoutent au bloc
 * qui commence à un échantillon compté depuis l'attaque (`sf2-hauteur.ts`) : les cents s'additionnent, donc les
 * rapports se multiplient.
 */
export class RapportParBlocs {
  private readonly n: PorteEcart;
  private readonly sr: number;
  private readonly debut: number;
  private readonly modulation: ((i: number) => number) | null;
  readonly debutEch: number;
  private position: number;
  private courant = 1;

  constructor(n: PorteEcart, sr: number, debutEch: number, debut: number, modulation: ((i: number) => number) | null = null) {
    this.n = n;
    this.sr = sr;
    this.debut = debut;
    this.debutEch = debutEch;
    this.modulation = modulation;
    this.position = debutEch;
  }

  /** Le rapport du bloc qui commence à `position`, un échantillon du tampon de sortie. */
  rapportDuBloc(position: number): number {
    const molette = rapportA(this.n, position <= this.debutEch ? 0 : Math.max(0, position / this.sr - this.debut));
    return this.modulation ? molette * this.modulation(Math.max(0, position - this.debutEch)) : molette;
  }

  suivant(): number {
    if (this.position === this.debutEch || this.position % BLOC_HAUTEUR === 0) this.courant = this.rapportDuBloc(this.position);
    this.position++;
    return this.courant;
  }
}

/**
 * Le temps de phase d'une note, en échantillons, pour chacun de ses `longueur` premiers échantillons :
 * la somme des rapports de `RapportParBlocs` qui le précèdent. Un oscillateur de fréquence fixe qui
 * calculait `sin(2π f i / sr)` calcule `sin(2π f t[i] / sr)` : sa phase avance au rapport du bloc.
 * Sans molette, `t[i]` vaudrait exactement `i`.
 */
export function tempsDePhase(n: PorteEcart, sr: number, longueur: number, debutEch = 0, debut = debutEch / sr): Float64Array {
  const r = new RapportParBlocs(n, sr, debutEch, debut);
  const t = new Float64Array(Math.max(0, longueur));
  let somme = 0;
  for (let i = 0; i < t.length; i++) {
    t[i] = somme;
    somme += r.suivant();
  }
  return t;
}

/**
 * Le nombre d'échantillons de sortie qu'il faut pour parcourir `longueurSource` échantillons d'une
 * source lue au pas `ratio` multiplié par le rapport `r` de la voix, borné à `maximum` : la fin d'un
 * échantillon sans boucle quand la hauteur bouge. Un rapport d'un partout donne `ceil(longueurSource / ratio)`.
 * `r` n'est pas consommé : le rendu le lit ensuite depuis son premier échantillon.
 */
export function echantillonsPourParcourir(r: RapportParBlocs, ratio: number, longueurSource: number, maximum: number): number {
  const debutEch = r.debutEch;
  let position = 0, j = 0;
  while (j < maximum) {
    // Le bloc courant : jusqu'au prochain multiple de BLOC_HAUTEUR du tampon de sortie.
    const absolu = debutEch + j;
    const finBloc = Math.min(maximum, (Math.floor(absolu / BLOC_HAUTEUR) + 1) * BLOC_HAUTEUR - debutEch);
    const pas = ratio * r.rapportDuBloc(absolu);
    const restant = Math.ceil((longueurSource - position) / pas);
    if (j + restant <= finBloc) return j + restant;
    position += pas * (finBloc - j);
    j = finBloc;
  }
  return maximum;
}
