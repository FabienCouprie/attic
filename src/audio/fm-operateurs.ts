// audio/fm-operateurs.ts — Six opérateurs, et la façon dont on les branche.
//
// CE QU'UN SYNTHÉ FM À SIX OPÉRATEURS A DE PLUS QU'UN À DEUX. Avec deux, il n'y a qu'un seul
// branchement possible : l'un module l'autre, et le timbre tient dans un rapport de fréquence
// et un indice. Avec six, c'est le BRANCHEMENT qui fait le timbre : une pile de six donne un
// spectre dense et mouvant, six porteuses côte à côte donnent une synthèse additive, et entre
// les deux se trouvent les cloches, les cuivres et les pianos électriques qui ont fait la
// réputation du procédé. Le dépôt n'avait que le cas à deux.
//
// L'ORDRE DE CALCUL EST L'ORDRE DES INDICES, ET C'EST UNE CONTRAINTE ÉCRITE. Un opérateur se
// calcule après ceux qui le modulent, sans quoi il lirait leur valeur de l'échantillon d'avant
// et le son serait retardé d'un échantillon par étage. Tous les branchements livrés ont donc
// leurs modulateurs d'indice plus grand que le modulé, ce qui permet de descendre simplement
// de six à un. Un test tient cette propriété : un branchement ajouté qui l'enfreindrait ne
// passerait pas en silence.
//
// LE NIVEAU N'A PAS LE MÊME SENS DES DEUX CÔTÉS, et la notice le dit. Pour une porteuse,
// c'est une amplitude ; pour un modulateur, c'est un indice de modulation, c'est-à-dire un
// nombre de radians ajoutés à la phase de celui qu'il module. Un même curseur ne peut pas
// faire autrement : ce qui sort d'un opérateur est un nombre, et c'est sa destination qui
// décide s'il s'entend ou s'il déforme.
//
// LE REPLIEMENT SE TRAITE COMME CELUI DE L'OSCILLATEUR ANALOGIQUE, par suréchantillonnage et
// filtre de décimation, et le filtre est LE SIEN plutôt qu'un second : la modulation de
// fréquence ne porte aucune rupture dont on pourrait replacer l'instant, seulement une bande
// qui s'élargit avec l'indice, et c'est exactement ce qu'un suréchantillonnage traite.

import { decimer, decimerEntre, longueurDecimee, noyauDecimation } from "./oscillateur-analogique";
import { frequenceDeTravail } from "./frequence-de-travail";
import { TRANCHE_DE_SYNTHESE, type SouffleDeRendu } from "./souffle-de-rendu";
import { BLOC_HAUTEUR } from "./molette";

export const OPERATEURS = 6;
/** Le facteur de suréchantillonnage du calcul. */
export const SUR_ECHANTILLONNAGE_FM = 4;
/** Les radians de phase qu'un niveau plein ajoute, quand l'opérateur module. */
export const INDICE_MAX = 8;
/** La durée de la montée, en secondes : sans elle, chaque note claque. */
export const MONTEE = 0.005;

export interface Operateur {
  /** Rapport entre la fréquence de l'opérateur et celle de la note. */
  rapport: number;
  /** Amplitude s'il s'entend, indice de modulation s'il module. De 0 à 1. */
  niveau: number;
  /** Temps de décroissance, en secondes. */
  declin: number;
}

export interface Algorithme {
  id: string;
  fr: string;
  en: string;
  /** Pour chaque opérateur, les indices de ceux qui le modulent. */
  modulateurs: number[][];
  /** Les indices des opérateurs qu'on entend. */
  porteuses: number[];
}

/**
 * Huit branchements, écrits plutôt que numérotés.
 *
 * Un numéro de branchement ne dit rien à qui ne connaît pas la machine qui l'a inventé ; une
 * forme nommée se choisit à l'oreille. Les huit couvrent la plage, de la pile unique, qui
 * donne le spectre le plus dense, aux six porteuses, qui n'est plus une modulation du tout.
 */
export const ALGORITHMES: Algorithme[] = [
  {
    id: "pile", fr: "Pile de six", en: "Stack of six",
    modulateurs: [[1], [2], [3], [4], [5], []], porteuses: [0],
  },
  {
    id: "deux-piles", fr: "Deux piles de trois", en: "Two stacks of three",
    modulateurs: [[1], [2], [], [4], [5], []], porteuses: [0, 3],
  },
  {
    id: "trois-paires", fr: "Trois paires", en: "Three pairs",
    modulateurs: [[1], [], [3], [], [5], []], porteuses: [0, 2, 4],
  },
  {
    id: "un-sur-cinq", fr: "Un modulateur, cinq porteuses", en: "One modulator, five carriers",
    modulateurs: [[5], [5], [5], [5], [5], []], porteuses: [0, 1, 2, 3, 4],
  },
  {
    id: "deux-par-porteuse", fr: "Deux modulateurs par porteuse", en: "Two modulators per carrier",
    modulateurs: [[1, 2], [], [], [4, 5], [], []], porteuses: [0, 3],
  },
  {
    id: "fourche", fr: "Fourche", en: "Fork",
    modulateurs: [[1, 3], [2], [], [4], [5], []], porteuses: [0],
  },
  {
    id: "cinq-sur-une", fr: "Cinq modulateurs sur une porteuse", en: "Five modulators on one carrier",
    modulateurs: [[1, 2, 3, 4, 5], [], [], [], [], []], porteuses: [0],
  },
  {
    id: "additif", fr: "Six porteuses", en: "Six carriers",
    modulateurs: [[], [], [], [], [], []], porteuses: [0, 1, 2, 3, 4, 5],
  },
];

export const algorithmeDe = (id: string): Algorithme =>
  ALGORITHMES.find((a) => a.id === id) ?? ALGORITHMES[0];

export interface ReglagesFm {
  frequence: number;
  duree: number;
  algorithme: string;
  operateurs: Operateur[];
  /** Part de sa propre sortie que le sixième opérateur se renvoie, de 0 à 1. */
  retroaction: number;
  /**
   * La fin d'une note jouée par un MIDI, comptée depuis son début, et la descente qui la suit, en secondes
   * pour 60 dB : voir `fm-midi.ts`. Absente, rien ne descend, et c'est le son d'une note seule, que des
   * graphes enregistrés tiennent au bit près.
   */
  relache?: { debut: number; duree: number };
  /**
   * Le rapport de la fréquence à celle de l'attaque, à un instant compté depuis elle en secondes : la
   * molette d'une note MIDI (`molette.ts`), lue tous les `BLOC_HAUTEUR` échantillons du calcul. Absent,
   * la fréquence reste celle de l'attaque, et le son, celui d'avant au bit près.
   */
  glisse?: (instant: number) => number;
}

/** Le logarithme de mille : une exponentielle de constante τ perd 60 dB en τ fois lui. */
const LN_MILLE = Math.log(1000);

/**
 * L'enveloppe d'un opérateur : une montée courte, puis une décroissance exponentielle.
 *
 * La montée n'est pas un ornement. Sans elle, l'amplitude saute de zéro à sa valeur en un
 * échantillon, ce qui est une rupture franche, donc un spectre qui ne s'arrête pas à
 * Nyquist : le claquement s'entendrait sur chaque note, et le suréchantillonnage n'y pourrait
 * rien, la rupture étant dans le signal avant lui.
 */
export const enveloppe = (t: number, declin: number): number => monteeA(t) * Math.exp(-t / Math.max(DECLIN_MIN, declin));

/** La montée seule, commune aux six opérateurs. */
const monteeA = (t: number): number => 1 - Math.exp(-t / MONTEE);
/**
 * L'instant où la montée vaut un, et non presque un : à quarante constantes de temps, ce qui lui manque,
 * 4e-18, est sous la moitié du dernier bit d'un flottant double. La calculer plus loin ne change rien.
 */
const MONTEE_FAITE = 40 * MONTEE;
/** Le déclin le plus court, en secondes : il divise. */
const DECLIN_MIN = 1e-3;
/** La coupure du filtre qui redescend à la cadence de sortie, en hertz. */
const COUPURE_FM = 20000;

/**
 * L'onde des six opérateurs, calculée à la cadence demandée.
 *
 * Les porteuses sont MOYENNÉES et non sommées : six porteuses en phase atteindraient six fois
 * la crête d'une seule, et la normalisation qui suit l'aurait ramenée au même niveau en
 * écrasant tout le reste.
 */
export function ondeFm(r: ReglagesFm, echantillonnage: number): Float32Array {
  const onde = new OndeFm(r, echantillonnage);
  const sortie = new Float32Array(onde.total);
  onde.avancer(sortie, 0, onde.total);
  return sortie;
}

/**
 * La même onde, calculée par morceaux qui se suivent : elle retient ses phases d'un morceau à l'autre, et
 * l'onde coupée est celle d'un seul tenant, au bit près. C'est ce qui laisse un long rendu rendre la main.
 *
 * TOUT CE QUI NE CHANGE PAS D'UN ÉCHANTILLON À L'AUTRE EST LU UNE FOIS, à la construction : les réglages des
 * opérateurs, qui module qui, qui s'entend. Relues à chaque échantillon, elles prenaient un quart du temps
 * (mesuré le 2026-12-20, 55 ms par seconde de note au lieu de 71). LES OPÉRATIONS ET LEUR ORDRE SONT CEUX
 * D'AVANT : les empreintes de `plugins/fm-operateurs.test.ts` les tiennent.
 */
export class OndeFm {
  /** Les échantillons de la note entière. */
  readonly total: number;
  private readonly echantillonnage: number;
  private readonly phases = new Float64Array(OPERATEURS);
  private readonly valeurs = new Float64Array(OPERATEURS);
  private readonly pas = new Float64Array(OPERATEURS);
  private readonly niveaux = new Float64Array(OPERATEURS);
  private readonly declins = new Float64Array(OPERATEURS);
  /** Ce qui sort est une amplitude si l'opérateur s'entend, un nombre de radians s'il module. */
  private readonly echelles = new Float64Array(OPERATEURS);
  /** Les modulateurs de l'opérateur `o` : de `bornes[o]` à `bornes[o + 1]` dans `modulateurs`. */
  private readonly bornes = new Int32Array(OPERATEURS + 1);
  private readonly modulateurs: Int32Array;
  private readonly porteuses: Int32Array;
  private readonly retour: number;
  private readonly debutRelache: number;
  private readonly dureeRelache: number;
  private readonly glisse?: (instant: number) => number;
  /** Les pas joués : ceux de l'attaque multipliés par la molette, ou `pas` lui-même quand elle ne joue pas. */
  private readonly pasJoues: Float64Array;
  private precedent = 0;

  constructor(r: ReglagesFm, echantillonnage: number) {
    const algo = algorithmeDe(r.algorithme);
    this.echantillonnage = echantillonnage;
    this.total = Math.max(1, Math.floor(echantillonnage * r.duree));
    for (let o = 0; o < OPERATEURS; o++) {
      const op = r.operateurs[o] ?? { rapport: 1, niveau: 0, declin: 1 };
      this.pas[o] = (r.frequence * op.rapport) / echantillonnage;
      this.niveaux[o] = Math.max(0, op.niveau);
      this.declins[o] = Math.max(DECLIN_MIN, op.declin);
      this.echelles[o] = algo.porteuses.includes(o) ? 1 : INDICE_MAX;
      this.bornes[o + 1] = this.bornes[o] + algo.modulateurs[o].length;
    }
    this.modulateurs = Int32Array.from(algo.modulateurs.flat());
    this.porteuses = Int32Array.from(algo.porteuses);
    this.retour = Math.max(0, Math.min(1, r.retroaction)) * INDICE_MAX;
    this.debutRelache = r.relache ? r.relache.debut : Infinity;
    this.dureeRelache = r.relache ? r.relache.duree : 0;
    this.glisse = r.glisse;
    this.pasJoues = r.glisse ? Float64Array.from(this.pas) : this.pas;
  }

  /** Écrit les échantillons de `de` à `a`, qui suivent ceux de l'appel précédent. */
  avancer(sortie: Float32Array, de: number, a: number): void {
    const { echantillonnage, phases, valeurs, pas, niveaux, declins, echelles, bornes, modulateurs, porteuses, retour, debutRelache, dureeRelache, glisse, pasJoues } = this;
    const combien = porteuses.length;
    let precedent = this.precedent;
    for (let i = de; i < a; i++) {
      const t = i / echantillonnage;
      if (glisse && i % BLOC_HAUTEUR === 0) {
        const rapport = glisse(t);
        for (let o = 0; o < OPERATEURS; o++) pasJoues[o] = pas[o] * rapport;
      }
      // LA DESCENTE DE LA FIN D'UNE NOTE, commune aux six. Elle vaut exactement un tant qu'elle n'a pas
      // commencé, et un produit par un est exact : le son d'une note seule ne change pas d'un bit.
      const descente = t > debutRelache
        ? (dureeRelache > 0 ? Math.exp(((debutRelache - t) * LN_MILLE) / dureeRelache) : 0)
        : 1;
      const montee = t < MONTEE_FAITE ? monteeA(t) : 1;
      // DE SIX À UN : un opérateur se calcule après ceux qui le modulent, et tous les
      // branchements livrés ont leurs modulateurs d'indice plus grand.
      for (let o = OPERATEURS - 1; o >= 0; o--) {
        let phase = 2 * Math.PI * phases[o];
        const fin = bornes[o + 1];
        for (let k = bornes[o]; k < fin; k++) phase += valeurs[modulateurs[k]];
        if (o === OPERATEURS - 1) phase += retour * precedent;
        const valeur = Math.sin(phase) * (niveaux[o] * (montee * Math.exp(-t / declins[o])) * descente);
        valeurs[o] = valeur * echelles[o];
        if (o === OPERATEURS - 1) precedent = valeur;
        let suivante = phases[o] + pasJoues[o];
        if (suivante >= 1) suivante -= Math.floor(suivante);
        phases[o] = suivante;
      }
      let somme = 0;
      for (let k = 0; k < combien; k++) somme += valeurs[porteuses[k]];
      sortie[i] = somme / combien;
    }
    this.precedent = precedent;
  }
}

/** L'onde calculée haut, redescendue à la cadence de sortie. */
export function synthetiserFm(r: ReglagesFm, echantillonnageSortie = frequenceDeTravail(),
  facteur = SUR_ECHANTILLONNAGE_FM): Float32Array {
  const haut = ondeFm(r, echantillonnageSortie * facteur);
  if (facteur === 1) return haut;
  return decimer(haut, facteur, noyauDecimation(facteur, COUPURE_FM, echantillonnageSortie));
}

/** La même note, en rendant la main quand le souffle le demande : une note de dix secondes en prend plus d'une. */
export async function synthetiserFmAsync(r: ReglagesFm, echantillonnageSortie: number, souffle: SouffleDeRendu): Promise<Float32Array> {
  const facteur = SUR_ECHANTILLONNAGE_FM;
  const onde = new OndeFm(r, echantillonnageSortie * facteur);
  const haut = new Float32Array(onde.total);
  await souffle.parTranches(onde.total, (de, a) => onde.avancer(haut, de, a), TRANCHE_DE_SYNTHESE);
  const noyau = noyauDecimation(facteur, COUPURE_FM, echantillonnageSortie);
  const sortie = new Float32Array(longueurDecimee(haut.length, facteur));
  await souffle.parTranches(sortie.length, (de, a) => decimerEntre(haut, facteur, noyau, sortie, de, a), TRANCHE_DE_SYNTHESE);
  return sortie;
}
