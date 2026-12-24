// audio/synthe-soustractif.ts — Le rendu d'un fichier MIDI par le synthétiseur soustractif : deux
// oscillateurs et du bruit, un unisson étalé en largeur, un filtre en échelle et ses enveloppes, un LFO.
//
// LE PLAN DU SYNTHÉ, décidé par Fabien le 2026-12-02 en huit points (notes partagées,
// `synthe-soustractif-2026-12-02.md`), lot 1 : le nœud seul. Le rendu se fait hors ligne, note par note,
// échantillon par échantillon, à la fréquence de travail, comme celui du SoundFont.
//
// CE QUI SE CALCULE PAR BLOC DE HUIT ÉCHANTILLONS, et non à chacun : la coupure du filtre (une tangente),
// l'enveloppe de filtre, le LFO et le panoramique. Huit échantillons font 0,18 ms à 44,1 kHz ; un LFO de
// vingt hertz y est encore lisse. L'enveloppe de volume, elle, glisse en droite d'un bloc au suivant.
//
// LE VOLUME ET L'EXPRESSION DU CANAL (CC 7 et 11) suivent la loi du rendu du SoundFont, en centibels
// recalculés par blocs (`sf2-controleurs.ts`), mais relativement au canal neuf : au volume et à
// l'expression par défaut, le synthé joue à son niveau, et un changement retranche les mêmes décibels
// qu'au SoundFont. LE PANORAMIQUE (CC 10) s'ajoute à la place de chaque voix d'unisson, et la somme se
// partage entre les deux côtés par la courbe du SoundFont (`partADroite`), qui la borne de même.

import { frequenceDeNoteMidi } from "./commun";
import { RESONANCE_MAX, FiltreEchelle } from "./filtre-echelle";
import type { ChangementControleur, NoteMidi } from "./midi";
import type { DeuxVoies } from "./reverbe-de-bus";
import { CourbeControleurs, GainParBlocs, partADroite, partAGauche } from "./sf2-controleurs";
import { type Progres, SouffleDeRendu, TRANCHE_DE_SYNTHESE } from "./souffle-de-rendu";
import { type OndeLfo, type ReglagesEnveloppe, traine, valeurEnveloppe, valeurLfo } from "./synthe-enveloppes";
import { type LectureOnde, type Onde, lectureOnde, rangPour } from "./synthe-ondes";
import type { FamilleId } from "./table-onde";
import { hauteurJouee } from "./note";
import { moletteBouge, rapportA, rapportMaximal } from "./molette";

export interface ReglagesSynthe {
  onde1: Onde;
  onde2: Onde;
  /** La largeur d'impulsion du carré, de 0,05 à 0,95. */
  largeurImpulsion: number;
  famille: FamilleId;
  /** La position dans la table d'onde, de 0 à 1. */
  position: number;
  /** L'octave du second oscillateur, de −2 à 2. */
  octave2: number;
  /** Le désaccord du second oscillateur, en cents. */
  desaccord2: number;
  /** De 0 (le premier seul) à 1 (le second seul). */
  melange: number;
  /** De 0 à 1. */
  bruit: number;
  /** De 1 à 7 voix par note. */
  unisson: number;
  /** L'écart, en cents, entre la voix d'unisson la plus grave et la plus aiguë. */
  desaccordUnisson: number;
  /** De 0 à 1 : l'étalement des voix d'unisson de la gauche à la droite. */
  largeur: number;
  /** En hertz : la fréquence propre de chaque étage du filtre. */
  coupure: number;
  /** De 0 à 1 : à 1, le filtre siffle de lui-même. */
  resonance: number;
  pente: 12 | 24;
  /** De 0 à 1 : à 1, la coupure monte d'une octave par octave au-dessus du do central. */
  suivi: number;
  /** En octaves : ce que l'enveloppe de filtre ajoute à la coupure à son sommet. */
  quantite: number;
  enveloppeFiltre: ReglagesEnveloppe;
  enveloppeVolume: ReglagesEnveloppe;
  /** De 0 à 1 : la part du volume, puis de la quantité d'enveloppe, que la vélocité commande. */
  velociteVolume: number;
  velociteFiltre: number;
  lfoOnde: OndeLfo;
  /** En hertz. */
  lfoVitesse: number;
  /** En cents, de part et d'autre de la note. */
  lfoHauteur: number;
  /** En octaves, de part et d'autre de la coupure. */
  lfoCoupure: number;
  /** De 0 à 1. */
  volume: number;
}

/** Le niveau d'une voix à pleine vélocité, avant le volume : une note seule reste sous 0,5 de crête. */
const NIVEAU = 0.5;
const BLOC = 8;
/** Le pas d'or : les voix d'unisson partent de phases écartées, et le résultat ne dépend d'aucun hasard. */
const OR = 0.6180339887498949;

/** Le bruit blanc, tiré par un générateur à graine fixe : un même morceau rend toujours le même souffle. */
export type Hasard = () => number;

/**
 * Le rendu de toutes les notes, sauf celles du canal 10, en deux côtés de la longueur du morceau.
 *
 * IL REND LA MAIN PAR LE SOUFFLE QU'ON LUI DONNE, entre deux notes et au milieu d'une longue ; sans lui, il tient
 * le fil de la page d'un seul tenant. Le son est le même, au bit près.
 */
export async function rendreSynthe(notes: readonly NoteMidi[], controleurs: ReadonlyMap<number, ChangementControleur[]>,
  r: ReglagesSynthe, sr: number, hasard: Hasard, souffle = new SouffleDeRendu(undefined), progres?: Progres): Promise<DeuxVoies> {
  const jouees = notes.filter((n) => n.canal !== 9);
  const tenue = traine(r.enveloppeVolume);
  const longueur = Math.max(1, ...jouees.map((n) => Math.ceil((n.fin + tenue) * sr) + BLOC + 1));
  const gauche = new Float32Array(longueur);
  const droite = new Float32Array(longueur);
  const courbes = new Map<number, CourbeControleurs>();
  for (const [rang, n] of jouees.entries()) {
    let courbe = courbes.get(n.canal);
    if (!courbe) { courbe = new CourbeControleurs(controleurs.get(n.canal) ?? []); courbes.set(n.canal, courbe); }
    const { nb, rendre } = voixDeNote(n, r, sr, courbe, gauche, droite, hasard);
    await souffle.parTranches(nb, rendre, TRANCHE_DE_SYNTHESE);
    progres?.(rang + 1, jouees.length);
  }
  return { gauche, droite };
}

/**
 * Une note, ajoutée aux deux côtés à son instant : sa longueur, et de quoi la rendre par tranches qui se
 * suivent. Une tranche commence par un bloc entier ; phases, filtres et hasard passent de l'une à l'autre.
 */
function voixDeNote(n: NoteMidi, r: ReglagesSynthe, sr: number, courbe: CourbeControleurs,
  gauche: Float32Array, droite: Float32Array, hasard: Hasard): { nb: number; rendre: (de: number, jusque: number) => void } {
  const debutEch = Math.max(0, Math.floor(n.debut * sr));
  const duree = Math.max(0, n.fin - n.debut);
  const nb = Math.min(gauche.length - debutEch, Math.ceil((duree + traine(r.enveloppeVolume)) * sr) + 1);
  if (nb <= 0) return { nb: 0, rendre: () => {} };
  // La hauteur jouée, écart du pitch bend compris ; le suivi de clavier du filtre reste sur la touche.
  const f0 = frequenceDeNoteMidi(hauteurJouee(n));
  const U = Math.min(7, Math.max(1, Math.round(r.unisson)));
  const ratio2 = 2 ** r.octave2 * 2 ** (r.desaccord2 / 1200);
  // LA TABLE SE CHOISIT POUR LA HAUTEUR LA PLUS HAUTE DE LA NOTE : la voix d'unisson la plus aiguë,
  // au sommet du vibrato et de la molette. Rien de ce qui est lu ne passe donc Nyquist.
  const montee = 2 ** (((U > 1 ? r.desaccordUnisson / 2 : 0) + r.lfoHauteur) / 1200) * rapportMaximal(n);
  const glisse = moletteBouge(n);
  const m = Math.min(1, Math.max(0, r.melange));
  const lecture1: LectureOnde | null = m < 1 ? lectureOnde(r.onde1, rangPour(f0 * montee, sr), r.largeurImpulsion, r.famille, r.position) : null;
  const lecture2: LectureOnde | null = m > 0 ? lectureOnde(r.onde2, rangPour(f0 * ratio2 * montee, sr), r.largeurImpulsion, r.famille, r.position) : null;

  const pas1 = new Float64Array(U), pas2 = new Float64Array(U), ph1 = new Float64Array(U), ph2 = new Float64Array(U);
  const places = new Float64Array(U);
  for (let u = 0; u < U; u++) {
    const t = U === 1 ? 0.5 : u / (U - 1);
    const cents = U === 1 ? 0 : (t - 0.5) * r.desaccordUnisson;
    pas1[u] = (f0 * 2 ** (cents / 1200)) / sr;
    pas2[u] = pas1[u] * ratio2;
    ph1[u] = U === 1 ? 0 : (u * OR) % 1;
    ph2[u] = (ph1[u] + 0.25) % 1;
    places[u] = U === 1 ? 0 : (2 * t - 1) * Math.min(1, Math.max(0, r.largeur));
  }
  const stereo = U > 1 && r.largeur > 0;
  const filtreG = new FiltreEchelle();
  const filtreD = stereo ? new FiltreEchelle() : null;
  const normeUnisson = 1 / Math.sqrt(U);
  const v = Math.min(1, Math.max(0, n.velocite / 127));
  const gainVelocite = 1 - r.velociteVolume + r.velociteVolume * v;
  const velociteFiltre = 1 - r.velociteFiltre + r.velociteFiltre * v;
  const k = Math.min(1, Math.max(0, r.resonance)) * RESONANCE_MAX;
  const avecLfo = r.lfoHauteur > 0 || r.lfoCoupure > 0;
  const gainControleurs = new GainParBlocs((t) => 10 ** (-(courbe.attenuationA(t) - courbe.initiale) / 200), debutEch, sr, n.debut);
  const echelle = NIVEAU * r.volume * gainVelocite;
  const gg = new Float64Array(U), gd = new Float64Array(U);

  const rendreBloc = (b: number) => {
    const t = b / sr, absolu = n.debut + t;
    const lfo = avecLfo ? valeurLfo(r.lfoOnde, r.lfoVitesse, absolu) : 0;
    // LA MOLETTE S'AJOUTE AU VIBRATO, au même bloc : voir `molette.ts`. Sans elle, le produit par un est exact.
    const vibrato = (r.lfoHauteur > 0 ? 2 ** ((r.lfoHauteur * lfo) / 1200) : 1) * (glisse ? rapportA(n, t) : 1);
    const enveloppeF = valeurEnveloppe(r.enveloppeFiltre, t, duree);
    const fc = r.coupure * 2 ** ((r.suivi * (n.note - 60)) / 12 + r.quantite * enveloppeF * velociteFiltre + r.lfoCoupure * lfo);
    filtreG.regler(fc, k, sr);
    filtreD?.regler(fc, k, sr);
    const a0 = valeurEnveloppe(r.enveloppeVolume, t, duree);
    const fin = Math.min(nb, b + BLOC);
    const pasA = (valeurEnveloppe(r.enveloppeVolume, fin / sr, duree) - a0) / (fin - b);
    // LA PLACE DE CHAQUE VOIX : son étalement, plus le panoramique du canal, bornés ensemble.
    const panCanal = courbe.panoramiqueA(absolu);
    for (let u = 0; u < U; u++) {
      const place = places[u] * 500 + panCanal;
      gg[u] = partAGauche(place);
      gd[u] = partADroite(place);
    }
    let a = a0;
    for (let i = b; i < fin; i++) {
      let g = 0, d = 0;
      for (let u = 0; u < U; u++) {
        let o = 0;
        if (lecture1) { o += (1 - m) * lecture1.lire(ph1[u]); ph1[u] += pas1[u] * vibrato; if (ph1[u] >= 1) ph1[u] -= 1; }
        if (lecture2) { o += m * lecture2.lire(ph2[u]); ph2[u] += pas2[u] * vibrato; if (ph2[u] >= 1) ph2[u] -= 1; }
        if (stereo) { g += o * gg[u]; d += o * gd[u]; } else g += o;
      }
      // LE FILTRE REÇOIT LE MÊME NIVEAU dans les deux chemins : la somme des voix ramenée par la racine
      // de leur nombre, et, en stéréo, chaque côté relevé des 3 dB que le partage retranche au centre.
      const gain = echelle * a * gainControleurs.suivant();
      if (filtreD) {
        const bruitCote = r.bruit > 0 ? r.bruit * (2 * hasard() - 1) * Math.SQRT1_2 : 0;
        const yg = filtreG.traiter((g * normeUnisson + bruitCote) * Math.SQRT2);
        const sg = r.pente === 12 ? filtreG.sortie12 : yg;
        const yd = filtreD.traiter((d * normeUnisson + bruitCote) * Math.SQRT2);
        const sd = r.pente === 12 ? filtreD.sortie12 : yd;
        gauche[debutEch + i] += sg * gain * Math.SQRT1_2;
        droite[debutEch + i] += sd * gain * Math.SQRT1_2;
      } else {
        const souffle = r.bruit > 0 ? r.bruit * (2 * hasard() - 1) : 0;
        const yg = filtreG.traiter(g * normeUnisson + souffle);
        const sg = r.pente === 12 ? filtreG.sortie12 : yg;
        gauche[debutEch + i] += sg * gain * gg[0];
        droite[debutEch + i] += sg * gain * gd[0];
      }
      a += pasA;
    }
  };
  return { nb, rendre: (de, jusque) => { for (let b = de; b < jusque; b += BLOC) rendreBloc(b); } };
}
