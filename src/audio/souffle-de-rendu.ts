// audio/souffle-de-rendu.ts — Rendre la main pendant un long rendu MIDI, et s'arrêter quand on le demande.
//
// ═══ LE GEL, MESURÉ DANS ELECTRON LE 2026-12-20 ═══
//
// « Le Lecteur MIDI fige l'application au run », Fabien. Le rendu d'un fichier tenait le fil de la page d'un
// seul tenant : 1,3 s pour un MIDI de 167 notes, 60,7 s pour un de 5 531. Pas une image, « Arrêter » hors
// d'atteinte, aucun avancement. `rendreAvecSF2Async` savait rendre la main et ne servait que deux composants.
//
// UNE SEULE HORLOGE POUR TOUT LE RENDU, voix, mélange et normalisation : celle des seules voix laissait le
// mélange de chaque canal, dix millions d'échantillons sur un morceau de quatre minutes, d'un seul tenant.
//
// LE SON N'EN SAIT RIEN : les mêmes opérations, dans le même ordre, coupées entre deux échantillons.

import type { DemandeFdn } from "./fdn";

/** Ce qu'il faut pour rendre la main pendant un long rendu. */
export interface RenduCoopératif {
  /** Appelé avant et après chaque pause : lève si la passe est annulée. */
  verifier?: () => void;
  /** Rend la main au navigateur ; `setTimeout(0)` en pratique. */
  respirer: () => Promise<void>;
  /** Avancement, pour le statut du nœud : en notes rendues, ou en voix pour un appel seul. */
  progres?: (faites: number, total: number) => void;
  /** Au-delà de ce délai sans rendre la main, on respire. */
  delaiMs?: number;
  /**
   * Le réseau de retards d'une salle, `traiterFdn`, calculé hors du fil de la page. Chaque échantillon y
   * dépend du précédent, et sa boucle ne se coupe pas sans la récrire ; ouvrir un ouvrier est l'affaire
   * des composants, non celle de ce dossier. Sans elle, le réseau se calcule sur le fil, d'un seul tenant.
   */
  reseau?: (son: Float32Array, options: DemandeFdn["options"]) => Promise<{ gauche: Float32Array; droite: Float32Array }>;
}

/**
 * Les mêmes options pour une part du rendu, l'avancement compté dans ce que le rendu entier doit faire :
 * une moitié qui compterait pour elle-même ferait repartir le pourcentage du nœud à zéro.
 */
export function enPart(cooperatif: RenduCoopératif, avant: number, part: number, total: number): RenduCoopératif {
  const progres = cooperatif.progres;
  if (!progres) return cooperatif;
  return { ...cooperatif, progres: (faites, sur) => progres(avant + Math.round((part * faites) / Math.max(1, sur)), total) };
}

/** Les échantillons qu'un traitement court parcourt entre deux regards sur l'horloge : de un à quatre millièmes de seconde. */
const TRANCHE = 65536;
/**
 * La même durée pour une synthèse, dont un échantillon coûte dix fois celui d'un mélange. Un multiple de 64,
 * pour que les blocs où se recalculent enveloppes, filtres et contrôleurs ne soient jamais coupés.
 */
export const TRANCHE_DE_SYNTHESE = 8192;

/** L'avancement d'un rendu, en notes. */
export type Progres = NonNullable<RenduCoopératif["progres"]>;

/** L'horloge d'un rendu. Sans options, elle ne presse jamais : le rendu va d'un seul tenant, comme avant. */
export class SouffleDeRendu {
  private readonly options: RenduCoopératif | undefined;
  private readonly delai: number;
  private dernier = Date.now();

  constructor(options: RenduCoopératif | undefined) {
    this.options = options;
    this.delai = options?.delaiMs ?? 40;
  }

  /** Le réseau d'une salle calculé hors du fil, quand les options en donnent un : voir `RenduCoopératif.reseau`. */
  get reseau(): RenduCoopératif["reseau"] {
    return this.options?.reseau;
  }

  /** Le délai est passé : il est temps de rendre la main. */
  presse(): boolean {
    return this.options !== undefined && Date.now() - this.dernier >= this.delai;
  }

  /** Rend la main, et lève si la passe a été arrêtée avant ou pendant la pause. */
  async ceder(): Promise<void> {
    this.options?.verifier?.();
    await this.options?.respirer();
    this.options?.verifier?.();
    this.dernier = Date.now();
  }

  /**
   * Mène un traitement de 0 à `longueur` par tranches, en cédant quand le délai est passé. Sans options, il
   * n'y a pas de tranches : un essai qui compare les deux a donc une référence qui ne les connaît pas.
   */
  async parTranches(longueur: number, traiter: (de: number, a: number) => void, tranche = TRANCHE): Promise<void> {
    const pas = this.options ? tranche : Math.max(1, longueur);
    for (let de = 0; de < longueur; de += pas) {
      traiter(de, Math.min(longueur, de + pas));
      if (this.presse()) await this.ceder();
    }
  }
}
