// audio/reverbe-de-bus.ts — La salle d'un rendu MIDI : l'envoi de chaque canal, une réverbe commune,
// et son retour ajouté au mélange.
//
// CE QUI EST DÉCIDÉ, par Fabien le 2026-12-03, quatre décisions prises une à une :
// - le volume et la réverbe de chaque piste passent par des contrôleurs, le CC 7 et le CC 91, et une
//   réverbe commune les reçoit dans le rendu (décision 1) ;
// - la salle se règle sur le nœud qui rend le son, et non dans le fichier : le fichier porte les
//   envois, l'instrument la salle, comme le partage du General MIDI (décision 2) ;
// - le nœud porte aussi une « Réverbe », l'envoi de départ de chaque canal, qu'un CC 91 du fichier
//   remplace à son instant (décision 4).
//
// RIEN NE CHANGE TANT QUE RIEN N'EST ENVOYÉ. Seul le CC 91 ouvre la salle : le générateur
// `reverbEffectsSend` des zones d'un SoundFont n'est pas lu, et un canal à zéro n'envoie rien. Sans
// envoi, `retourner` rend le mélange lui-même, au bit près. Aucun des huit MIDI du dépôt n'écrit de
// CC 91, et le code n'en écrit nulle part (relevé du 2026-12-03).
//
// LA REMISE À ZÉRO (CC 121) GARDE L'ENVOI. La pratique recommandée de la MMA pour « Reset All
// Controllers » (RP-015) laisse les profondeurs d'effet, CC 91 à 95, comme elle laisse le volume et le
// panoramique ; `sf2-controleurs.ts` garde ces deux-là de même.
//
// LA LOI DE L'ENVOI est linéaire en amplitude : un CC 91 à v envoie v / 127 du son, et la « Réverbe »
// du nœud, de 0 à 100 %, sa part. Un changement glisse sur un bloc de 64 échantillons, comme le volume
// (`BLOC`), au lieu de sauter d'un échantillon à l'autre.
//
// CE QUI ENTRE DANS LA SALLE est la moyenne des deux voies de chaque canal, placées par leur
// panoramique : la salle est mono à l'entrée, stéréo à la sortie, et une voix placée à gauche y entre
// à son niveau.
//
// LA SALLE est la réverbération à réseau de retards du catalogue (`traiterFdn`, `fdn.ts`), choisie
// pour trois raisons : elle est en code pur, et tourne donc dans un rendu sans contexte audio ; elle
// n'a aucun hasard, et un même graphe rend toujours le même son ; et elle décroît plus vite dans
// l'aigu que dans le grave, comme une salle. Ses deux réglages :
// - « Taille de la salle », de 0 à 100 % : les retards du réseau, 23 à 79 ms à 50 %, ceux du nœud
//   « Réverbération à réseau (FDN) », multipliés par deux à 100 % et divisés par deux à 0 ;
// - « Durée de la réverbe » : le temps de réverbération du grave ; l'aigu en prend 0,35 fois, le
//   rapport des défauts du même nœud (0,7 s pour 2 s).
//
// L'ÉTALONNAGE. Le retour est calibré sur l'énergie de la réponse impulsionnelle de la salle,
// moyenne des deux voies : un son stationnaire envoyé à 100 % en ressort avec la même énergie par
// voie qu'à l'entrée, quelles que soient la taille et la durée. Une voix au centre, envoyée à 100 %,
// a donc une réverbe aussi forte que son son sec ; changer de salle ne change pas son niveau. Ce
// calage est porté par `traiterFdn` depuis l'harmonisation des réverbérations.
// `reverbe-de-bus.test.ts` le mesure.
//
// QUI LA REND. Le point d'écoute MIDI, par `rendreMidiDepuisBytes` (lot 1) ; le synthé soustractif, la
// batterie synthétisée et « FM à six opérateurs », par `avecLaSalle` (lot 2), chacun sous ses trois
// réglages. `salle-des-synthes.test.ts` tient ces trois-là.
//
// ELLE REND LA MAIN PENDANT LE RENDU DE CES TROIS-LÀ, par le souffle de leur rendu : chaque canal rejoué coûte
// autant que le son sec, et huit canaux doublaient le gel de la page (mesuré le 2026-12-20).
import type { ChangementControleur, NoteMidi } from "./midi";
import { BLOC, Paliers } from "./sf2-controleurs";
import { traiterFdn, type DemandeFdn } from "./fdn";
import { type Progres, SouffleDeRendu, type RenduCoopératif } from "./souffle-de-rendu";

/** Le contrôleur de l'envoi de réverbe : « Effects 1 Depth » du General MIDI. */
export const REVERBE = 91;

/** Le temps de réverbération de l'aigu, rapporté à celui du grave. */
export const RAPPORT_AIGU = 0.35;

/** Les retards du réseau à une taille de 50 %, en millisecondes : ceux du nœud FDN. */
const RETARD_COURT = 23, RETARD_LONG = 79;

/** Le nombre de lignes du réseau, le défaut du nœud FDN. */
const LIGNES = 8;

export interface Salle {
  /** L'envoi de départ de chaque canal, de 0 à 100 % : la « Réverbe » du nœud. */
  reverbe: number;
  /** De 0 à 100 % ; 50 donne les retards du nœud FDN. */
  taille: number;
  /** Le temps de réverbération du grave, en secondes, de 0,1 à 10. */
  duree: number;
}

/** Le rendu d'un synthé : ses deux voies. */
export interface DeuxVoies {
  gauche: Float32Array;
  droite: Float32Array;
}

/** Les défauts des trois réglages : aucun envoi, la taille du nœud FDN, deux secondes. */
export const SALLE_PAR_DEFAUT: Salle = { reverbe: 0, taille: 50, duree: 2 };

const borner = (x: number, bas: number, haut: number) => Math.min(haut, Math.max(bas, Number.isFinite(x) ? x : bas));

/** Les options du réseau pour une salle : ses retards, ses deux temps, le retour seul. */
export function optionsDeLaSalle(salle: Salle, sampleRate: number): DemandeFdn["options"] {
  const facteur = 2 ** ((borner(salle.taille, 0, 100) - 50) / 50);
  const duree = borner(salle.duree, 0.1, 10);
  return {
    sampleRate, lignes: LIGNES,
    retardMin: RETARD_COURT * facteur, retardMax: RETARD_LONG * facteur,
    rt60Bas: duree, rt60Haut: duree * RAPPORT_AIGU,
    // Le défaut du réseau, écrit ici parce que l'ouvrier qui le calcule le demande.
    freqRef: 8000,
    largeur: 1, melange: 1,
  };
}

/** L'étalonnage est désormais porté par le réseau lui-même (`audio/fdn.ts`, `reverbes-niveau.ts`). */

/** L'envoi d'un canal au fil du temps, de 0 à 1 : la « Réverbe » du nœud, puis ses CC 91. */
export class EnvoiDeCanal {
  private readonly paliers: Paliers;
  /** Vrai quand le canal n'envoie rien, à aucun instant. */
  readonly muet: boolean;

  /** Les changements doivent être rangés dans l'ordre du temps, comme `analyserMidi` les rend. */
  constructor(depart: number, changements: readonly ChangementControleur[] = []) {
    this.paliers = new Paliers(depart);
    for (const c of changements) {
      if (c.controleur !== REVERBE) continue;
      this.paliers.instants.push(c.instant);
      this.paliers.valeurs.push(c.valeur / 127);
    }
    // UN CC 91 À L'INSTANT ZÉRO REMPLACE LE DÉPART avant qu'il ait servi.
    const departServi = this.paliers.instants.length === 0 || this.paliers.instants[0] > 0;
    this.muet = (depart === 0 || !departServi) && this.paliers.valeurs.every((v) => v === 0);
  }

  /** L'envoi à un instant, en secondes. */
  a(instant: number): number {
    return this.paliers.a(instant);
  }
}

/**
 * La réverbe commune d'un rendu : chaque canal y ajoute sa part, puis `retourner` passe la somme par
 * la salle et ajoute le retour au mélange.
 */
export class BusDeReverbe {
  private readonly envois = new Map<number, EnvoiDeCanal>();
  private bus = new Float32Array(0);
  /** Le dernier échantillon écrit, plus un : la salle ne traite pas les zéros de réserve. */
  private fin = 0;

  private readonly salle: Salle;
  private readonly sampleRate: number;
  private readonly controleurs: ReadonlyMap<number, readonly ChangementControleur[]>;

  constructor(salle: Salle, sampleRate: number, controleurs: ReadonlyMap<number, readonly ChangementControleur[]> = new Map()) {
    this.salle = salle;
    this.sampleRate = sampleRate;
    this.controleurs = controleurs;
  }

  /** L'envoi d'un canal, de 0 à 15. */
  envoiDe(canal: number): EnvoiDeCanal {
    let envoi = this.envois.get(canal);
    if (!envoi) {
      envoi = new EnvoiDeCanal(borner(this.salle.reverbe, 0, 100) / 100, this.controleurs.get(canal) ?? []);
      this.envois.set(canal, envoi);
    }
    return envoi;
  }

  /** Vrai quand ce canal envoie quelque chose à un instant au moins. */
  envoie(canal: number): boolean {
    return !this.envoiDe(canal).muet;
  }

  /** Vrai quand l'un de ces canaux envoie : sans cela, le rendu garde son chemin d'avant. */
  ouvert(canaux: Iterable<number>): boolean {
    for (const c of canaux) if (this.envoie(c)) return true;
    return false;
  }

  /**
   * Ajoute la part d'un son stéréo d'un canal, qui commence à l'échantillon `debut` du rendu : la
   * moyenne de ses deux voies, fois l'envoi du canal, qui glisse d'un bloc au suivant.
   */
  ajouter(canal: number, gauche: Float32Array, droite: Float32Array, debut = 0): void {
    const envoi = this.envoiDe(canal);
    if (envoi.muet) return;
    const n = Math.min(gauche.length, droite.length);
    this.reserver(debut + n);
    const sr = this.sampleRate;
    for (let b = 0; b < n; b += BLOC) {
      const e0 = envoi.a((debut + b) / sr);
      const e1 = envoi.a((debut + b + BLOC) / sr);
      if (e0 === 0 && e1 === 0) continue;
      const finBloc = Math.min(b + BLOC, n);
      const pente = (e1 - e0) / BLOC;
      for (let i = b; i < finBloc; i++) {
        this.bus[debut + i] += (e0 + pente * (i - b)) * 0.5 * (gauche[i] + droite[i]);
      }
      // SEULS LES BLOCS ENVOYÉS COMPTENT : un canal dont l'envoi reste nul n'allonge pas le rendu.
      this.fin = Math.max(this.fin, debut + finBloc);
    }
  }

  /**
   * Le mélange et le retour de la salle, allongé de sa queue ; le mélange lui-même si rien n'est entré.
   *
   * LE RÉSEAU SE CALCULE HORS DU FIL quand `cooperatif` en donne le moyen : il tenait la page 1,0 s pour
   * une pièce de 2 min 17 et 1,9 s pour 3 min 56 (mesuré dans Electron le 2026-12-20).
   */
  async retourner(melange: AudioBuffer, cooperatif?: RenduCoopératif, souffle = new SouffleDeRendu(cooperatif)): Promise<AudioBuffer> {
    const retour = cooperatif?.reseau && this.fin > 0
      ? await cooperatif.reseau(this.bus.subarray(0, this.fin), optionsDeLaSalle(this.salle, this.sampleRate))
      : this.retour();
    if (!retour) return melange;
    const { gauche, droite } = retour;
    let cible = melange;
    if (gauche.length > melange.length) {
      cible = new AudioBuffer({ numberOfChannels: melange.numberOfChannels, length: gauche.length, sampleRate: melange.sampleRate });
      for (let c = 0; c < melange.numberOfChannels; c++) cible.copyToChannel(melange.getChannelData(c), c, 0);
    }
    const voies = [gauche, droite];
    for (let c = 0; c < cible.numberOfChannels; c++) {
      const dst = cible.getChannelData(c);
      const src = voies[Math.min(c, 1)];
      await souffle.parTranches(src.length, (de, a) => { for (let i = de; i < a; i++) dst[i] += src[i]; });
    }
    return cible;
  }

  /** La même part, d'un canal qui commence avec le morceau, en rendant la main : des tranches de blocs entiers. */
  async ajouterEnTranches(canal: number, { gauche, droite }: DeuxVoies, souffle: SouffleDeRendu): Promise<void> {
    if (!this.envoie(canal)) return;
    const longueur = Math.min(gauche.length, droite.length);
    // LA PLACE EST PRISE D'UN COUP : chaque tranche aurait sinon allongé le bus, et l'aurait recopié.
    this.reserver(longueur);
    await souffle.parTranches(longueur, (de, a) => this.ajouter(canal, gauche.subarray(de, a), droite.subarray(de, a), de));
  }

  /**
   * Le même retour, ajouté à deux voies d'un synthé ; ces voies elles-mêmes si rien n'est entré.
   *
   * LE RÉSEAU SE CALCULE HORS DU FIL quand le souffle en donne le moyen, comme pour `retourner` : il tenait la
   * page 1,3 à 1,5 s pour les quatre synthés, salle ouverte, sur des pièces de 3 min 30 à 4 min (mesuré dans
   * Electron le 2026-12-20).
   */
  async retournerDans(rendu: DeuxVoies, souffle = new SouffleDeRendu(undefined)): Promise<DeuxVoies> {
    const reseau = souffle.reseau;
    const retour = reseau && this.fin > 0
      ? await reseau(this.bus.subarray(0, this.fin), optionsDeLaSalle(this.salle, this.sampleRate))
      : this.retour();
    if (!retour) return rendu;
    const longueur = Math.max(rendu.gauche.length, retour.gauche.length);
    const voies = [rendu.gauche, rendu.droite].map((v) => {
      if (v.length >= longueur) return v;
      const neuve = new Float32Array(longueur);
      neuve.set(v);
      return neuve;
    });
    for (const [c, src] of [retour.gauche, retour.droite].entries()) {
      const dst = voies[c];
      await souffle.parTranches(src.length, (de, a) => { for (let i = de; i < a; i++) dst[i] += src[i]; });
    }
    return { gauche: voies[0], droite: voies[1] };
  }

  /** Ce que la salle rend du bus, étalonnée par le réseau ; rien quand aucun canal n'y est entré. */
  private retour(): { gauche: Float32Array; droite: Float32Array } | null {
    if (this.fin === 0) return null;
    const o = optionsDeLaSalle(this.salle, this.sampleRate);
    return traiterFdn(this.bus.subarray(0, this.fin), o);
  }

  /** Allonge le bus pour qu'il tienne `longueur` échantillons, par moitiés pour ne pas recopier à chaque canal. */
  private reserver(longueur: number): void {
    if (longueur <= this.bus.length) return;
    const neuf = new Float32Array(Math.max(longueur, Math.ceil(this.bus.length * 1.5)));
    neuf.set(this.bus);
    this.bus = neuf;
  }
}

/**
 * La salle d'un synthé qui rend un MIDI : chaque canal qui envoie entre dans le bus, puis le retour
 * s'ajoute aux deux voies du rendu, allongées de sa queue. Sans envoi, le rendu lui-même, au bit près.
 *
 * LE SON SEC NE CHANGE PAS : la salle ne fait qu'ajouter son retour. Un rendu d'un seul canal entre
 * dans le bus tel qu'il est. Un rendu de plusieurs canaux est rendu de nouveau par `rendreCanal`, canal
 * par canal et pour le bus seul, et seuls les canaux qui envoient le sont. Le bruit d'un synthé y est
 * donc tiré de nouveau : le retour en porte un autre tirage que le son sec, au même niveau.
 */
export async function avecLaSalle(rendu: DeuxVoies, canaux: Iterable<number>, salle: Salle, sampleRate: number,
  controleurs: ReadonlyMap<number, readonly ChangementControleur[]>, rendreCanal: (canal: number) => Promise<DeuxVoies>,
  souffle = new SouffleDeRendu(undefined)): Promise<DeuxVoies> {
  const bus = new BusDeReverbe(salle, sampleRate, controleurs);
  const distincts = [...new Set(canaux)].sort((a, b) => a - b);
  if (!bus.ouvert(distincts)) return rendu;
  if (distincts.length === 1) await bus.ajouterEnTranches(distincts[0], rendu, souffle);
  else {
    for (const c of distincts) {
      if (!bus.envoie(c)) continue;
      await bus.ajouterEnTranches(c, await rendreCanal(c), souffle);
    }
  }
  return bus.retournerDans(rendu, souffle);
}

/**
 * Un synthé et sa salle, d'une seule horloge et d'un seul avancement : `rendre` joue toutes les notes, puis,
 * quand plusieurs canaux jouent, chacun de ceux que la salle reçoit. L'AVANCEMENT COMPTE CES NOTES REJOUÉES dès le
 * départ : le nœud dirait sinon 100 % pendant la moitié du calcul, ou repartirait de zéro à chaque canal.
 */
export async function rendreAvecLaSalle(notes: readonly NoteMidi[], salle: Salle, sampleRate: number,
  controleurs: ReadonlyMap<number, readonly ChangementControleur[]>,
  rendre: (notes: readonly NoteMidi[], progres: Progres) => Promise<DeuxVoies>,
  souffle = new SouffleDeRendu(undefined), progres?: Progres): Promise<DeuxVoies> {
  const bus = new BusDeReverbe(salle, sampleRate, controleurs);
  const canaux = notes.map((n) => n.canal);
  const rejouees = new Set(canaux).size > 1 ? canaux.filter((c) => bus.envoie(c)).length : 0;
  const total = notes.length + rejouees;
  let avant = 0;
  const jouer = async (celles: readonly NoteMidi[]) => {
    const rendu = await rendre(celles, (faites) => progres?.(avant + faites, total));
    avant += celles.length;
    return rendu;
  };
  return avecLaSalle(await jouer(notes), canaux, salle, sampleRate, controleurs, (canal) => jouer(notes.filter((n) => n.canal === canal)), souffle);
}
