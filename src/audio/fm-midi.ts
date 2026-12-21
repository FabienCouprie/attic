// audio/fm-midi.ts — Un fichier MIDI joué par les six opérateurs, note par note, hors ligne.
//
// LE PLAN, décidé par Fabien le 2026-12-03 en sept points (notes partagées,
// `fm-six-operateurs-midi-2026-12-03.md`). Chaque note est l'onde de `fm-operateurs.ts`, rendue seule puis
// posée à son instant. Leur nombre n'est pas borné : une même hauteur rejouée avant la fin de la précédente
// fait une seconde voix.
//
// LA FIN D'UNE NOTE (décision 1). Chaque opérateur garde son déclin, et la fin de la note y ajoute une
// descente commune, de 60 dB en « Relâchement ». Les modulateurs descendant avec les porteuses, le timbre
// continue de s'assombrir comme pendant la note. Une note se rend jusqu'à sa fin et son relâchement, ou
// jusqu'à ce que ses porteuses soient à −60 dB, si elles s'éteignent avant.
//
// LA VÉLOCITÉ (décision 2) commande le niveau de la note et l'indice de ses modulateurs, chacun dans la
// part que lui donne sa sensibilité, par la loi du synthé soustractif : un facteur 1 − s + s × v / 127. Le
// niveau s'applique à la sortie et non aux porteuses : sous « Six porteuses », le sixième opérateur porte
// la rétroaction, et baisser son niveau changerait son timbre.
//
// LE NIVEAU D'UNE NOTE (décision 3, revue après mesure le même jour) : chaque note est ramenée à 0,5 de
// crête par sa propre crête, comme une voix du synthé soustractif, puis la vélocité vers le volume, les
// contrôleurs et le volume s'appliquent. La vélocité vers l'indice change donc le timbre, et non la crête.
// LA LOI D'ABORD DÉCIDÉE, 0,5 DIVISÉ PAR LA MOYENNE DES NIVEAUX DES PORTEUSES, NE TENAIT PAS : cette moyenne
// borne la crête avant décimation (0,98 fois au plus sur 72 cas relevés), mais le filtre de décimation la
// porte jusqu'à 1,38 fois sur un spectre dense, « Fourche » à niveaux pleins, et sa norme permet 1,85.
//
// LES CONTRÔLEURS (décision 4) suivent la loi du synthé soustractif et du rendu du SoundFont
// (`sf2-controleurs.ts`) : le volume et l'expression en centibels relativement au canal neuf, recalculés
// par blocs de 64 ; le panoramique par la loi en racine, recalculé par blocs de huit. Au centre, chaque
// côté reçoit donc la note à −3 dB, comme une voix sans unisson du synthé soustractif.
//
// LE CANAL 10 (décision 6) n'est pas joué : ses notes sont des touches de batterie, et non des hauteurs.

import { frequenceDeNoteMidi } from "./commun";
import { algorithmeDe, synthetiserFmAsync, type Operateur } from "./fm-operateurs";
import type { ChangementControleur, NoteMidi } from "./midi";
import { hauteurJouee } from "./note";
import { moletteBouge, rapportA } from "./molette";
import type { DeuxVoies } from "./reverbe-de-bus";
import { CourbeControleurs, GainParBlocs } from "./sf2-controleurs";
import { type Progres, SouffleDeRendu, TRANCHE_DE_SYNTHESE } from "./souffle-de-rendu";

/** Le logarithme de mille : une exponentielle de constante τ perd 60 dB en τ fois lui. */
const LN_MILLE = Math.log(1000);
/** La crête d'une note pleine avant le volume : celle d'une voix du synthé soustractif. */
export const NIVEAU_NOTE = 0.5;
/** Sous cette crête, une note n'est pas relevée : c'est le seuil de la normalisation du son sans MIDI. */
const SEUIL_DE_CRETE = 0.001;
/** Le panoramique se recalcule par blocs de huit échantillons, comme au synthé soustractif. */
const BLOC = 8;
/** Le canal de la batterie General MIDI, compté depuis zéro. */
export const CANAL_BATTERIE = 9;

export interface ReglagesFmMidi {
  algorithme: string;
  operateurs: Operateur[];
  /** Part de sa propre sortie que le sixième opérateur se renvoie, de 0 à 1. */
  retroaction: number;
  /** En secondes : la descente de 60 dB qui suit la fin de chaque note. */
  relachement: number;
  /** De 0 à 1 : la part du niveau de la note que la vélocité commande. */
  velociteVolume: number;
  /** De 0 à 1 : la part de l'indice des modulateurs que la vélocité commande. */
  velociteIndice: number;
  /** De 0 à 1. */
  volume: number;
}

/** Le facteur qu'une sensibilité donne à une vélocité : 1 à la vélocité 127, 1 − s à la vélocité 0. */
export function facteurDeVelocite(sensibilite: number, velocite: number): number {
  const s = Math.min(1, Math.max(0, sensibilite));
  return 1 - s + s * Math.min(1, Math.max(0, velocite / 127));
}

/** Le temps qu'il faut aux porteuses qui s'entendent pour perdre 60 dB : au-delà, la note ne s'entend plus. */
export function vieDesPorteuses(algorithme: string, operateurs: readonly Operateur[]): number {
  let vie = 0;
  for (const c of algorithmeDe(algorithme).porteuses) {
    const op = operateurs[c];
    if (op && op.niveau > 0) vie = Math.max(vie, Math.max(1e-3, op.declin) * LN_MILLE);
  }
  return vie;
}

/** Les notes jouées : toutes, sauf celles du canal 10. */
export const notesJouees = (notes: readonly NoteMidi[]): NoteMidi[] => notes.filter((n) => n.canal !== CANAL_BATTERIE);

/**
 * Le rendu de toutes les notes, sauf celles du canal 10, en deux côtés de la longueur du morceau.
 *
 * IL REND LA MAIN PAR LE SOUFFLE QU'ON LUI DONNE, entre deux notes et au milieu d'une longue ; sans lui, il tient
 * le fil de la page d'un seul tenant, deux minutes pour un morceau de 711 notes longues (mesuré dans Electron
 * le 2026-12-20). Le son est le même, au bit près.
 */
export async function rendreFmMidi(notes: readonly NoteMidi[], controleurs: ReadonlyMap<number, ChangementControleur[]>,
  r: ReglagesFmMidi, sr: number, souffle = new SouffleDeRendu(undefined), progres?: Progres): Promise<DeuxVoies> {
  const jouees = notesJouees(notes);
  const vie = vieDesPorteuses(r.algorithme, r.operateurs);
  const duree = (n: NoteMidi) => Math.min(Math.max(0, n.fin - n.debut) + Math.max(0, r.relachement), vie);
  // UNE RÉDUCTION ET NON `Math.max(...)` : une partition de cent mille notes passerait la pile des arguments.
  const longueur = jouees.reduce((m, n) => Math.max(m, Math.max(0, Math.floor(n.debut * sr)) + Math.ceil(duree(n) * sr) + 1), 1);
  const gauche = new Float32Array(longueur);
  const droite = new Float32Array(longueur);
  const courbes = new Map<number, CourbeControleurs>();
  for (const [rang, n] of jouees.entries()) {
    let courbe = courbes.get(n.canal);
    if (!courbe) { courbe = new CourbeControleurs(controleurs.get(n.canal) ?? []); courbes.set(n.canal, courbe); }
    await rendreNote(n, duree(n), r, sr, courbe, gauche, droite, souffle);
    progres?.(rang + 1, jouees.length);
  }
  return { gauche, droite };
}

/** Une note, ajoutée aux deux côtés à son instant. */
async function rendreNote(n: NoteMidi, duree: number, r: ReglagesFmMidi, sr: number,
  courbe: CourbeControleurs, gauche: Float32Array, droite: Float32Array, souffle: SouffleDeRendu): Promise<void> {
  const debutEch = Math.max(0, Math.floor(n.debut * sr));
  if (duree <= 0 || debutEch >= gauche.length) return;
  const algo = algorithmeDe(r.algorithme);
  const indice = facteurDeVelocite(r.velociteIndice, n.velocite);
  const operateurs = r.operateurs.map((op, o) => (algo.porteuses.includes(o) ? op : { ...op, niveau: op.niveau * indice }));
  const onde = await synthetiserFmAsync({
    frequence: frequenceDeNoteMidi(hauteurJouee(n)), duree, algorithme: r.algorithme, operateurs, retroaction: r.retroaction,
    relache: { debut: Math.max(0, n.fin - n.debut), duree: Math.max(0, r.relachement) },
    // La molette suit la note : voir `molette.ts`.
    ...(moletteBouge(n) ? { glisse: (t: number) => rapportA(n, t) } : {}),
  }, sr, souffle);
  let crete = 0;
  for (let i = 0; i < onde.length; i++) { const a = Math.abs(onde[i]); if (a > crete) crete = a; }
  const gainNote = crete > SEUIL_DE_CRETE ? NIVEAU_NOTE / crete : NIVEAU_NOTE;
  const echelle = gainNote * facteurDeVelocite(r.velociteVolume, n.velocite) * r.volume;
  const gainControleurs = new GainParBlocs((t) => 10 ** (-(courbe.attenuationA(t) - courbe.initiale) / 200), debutEch, sr, n.debut);
  const nb = Math.min(onde.length, gauche.length - debutEch);
  await souffle.parTranches(nb, (de, a) => {
    let gg = 0, gd = 0;
    for (let i = de; i < a; i++) {
      // LA PLACE DE LA NOTE : le panoramique du canal, borné, partagé en racine entre les deux côtés. Une
      // tranche commence toujours par un bloc entier, et le recalcule donc à son premier échantillon.
      if (i % BLOC === 0) {
        const p = Math.max(-500, Math.min(500, courbe.panoramiqueA(n.debut + i / sr))) / 500;
        gg = Math.sqrt((1 - p) / 2);
        gd = Math.sqrt((1 + p) / 2);
      }
      const x = onde[i] * echelle * gainControleurs.suivant();
      gauche[debutEch + i] += x * gg;
      droite[debutEch + i] += x * gd;
    }
  }, TRANCHE_DE_SYNTHESE);
}
