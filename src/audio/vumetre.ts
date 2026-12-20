// audio/vumetre.ts — Mesures de niveau audio : RMS, peak, LUFS (ITBS-R 128),
// crest factor, plage dynamique. Calculs en domaines temporel et fréquentiel
// (poids K pour LUFS).

import { creteVraieDb } from "./crete-vraie";
import { versDb } from "./decibels";
import { ponderationK } from "./sonie-bs1770";

export interface MesuresNiveau {
  rmsDb: number;        // RMS moyen en dBFS
  peakDb: number;       // crête (peak) en dBFS
  lufs: number;         // loudness intégrée en LUFS (poids K)
  lufsMax: number;      // loudness maximale momentanée (400 ms)
  lufsMin: number;      // loudness minimale momentanée
  crestFactorDb: number; // différence peak - RMS (facteur de crête)
  plageDynamiqueDb: number; // différence LRA (loudness range approximation)
  vraiPicDb: number;    // crête vraie selon BS.1770-4, suréchantillonnée 4×, en dBTP (voir `crete-vraie.ts`)
}

/**
 * La sonie intégrée, selon ITU-R BS.1770-4, et la plage selon EBU Tech 3342.
 *
 * LA PONDÉRATION K EST CELLE DE `sonie-bs1770.ts`, et non un filtre écrit ici. Jusqu'au 2026-11-30,
 * ce module portait le sien, dont l'« étage en plateau » n'avait pas la forme du plateau de la
 * norme : une bosse vers un kilohertz au lieu de quatre décibels tenus dans l'aigu. Il lisait un
 * sinus à 1 kHz 0,35 dB trop haut et un sinus à 8 kHz 4,0 dB trop bas, si bien que deux sons qui ne
 * différaient que par leur brillance s'écartaient de plusieurs unités ; sur seize rendus de
 * « Composer à la SoundHelix », il lisait jusqu'à 1,6 LU sous la mesure de la norme. Le VU-mètre, le
 * normaliseur et le recalage du niveau en dépendaient. `sonie-conformite.test.ts` tient désormais
 * les deux mesures à 0,1 LU des cas de l'EBU Tech 3341 et de la réponse des coefficients publiés.
 *
 * TROIS DÉFAUTS ONT ÉTÉ CORRIGÉS ICI AUPARAVANT, ET LE PREMIER RENDAIT LA MESURE INUTILISABLE.
 *
 *  1. ON MOYENNAIT DES DÉCIBELS. La somme se faisait sur les niveaux de bloc en LUFS, puis on
 *     divisait par leur nombre : c'est une moyenne de logarithmes, là où la norme moyenne les
 *     PUISSANCES et ne convertit qu'à la fin. Un son moitié à −27 LUFS, moitié silencieux, donnait
 *     −73 au lieu de −30 — mesuré dans l'application sur un rythme dont le niveau efficace était
 *     à −24 dBFS et qui s'annonçait à −73 LUFS. Un tel écart n'est pas une imprécision, c'est une
 *     autre grandeur.
 *  2. AUCUNE PORTE. La norme en exige deux : une absolue à −70 LUFS, qui écarte le silence, et une
 *     relative à dix unités sous le niveau non gardé, qui écarte les passages faibles. Sans elles,
 *     les blancs entre les notes tirent la mesure vers le bas, et deux morceaux de même force
 *     s'annoncent différemment selon ce qu'ils ont de silence.
 *  3. UN SEUL CANAL COMPTÉ. La boucle parcourait les canaux mais n'en retenait qu'un, si bien
 *     qu'une stéréo se lisait trois décibels trop bas — la sonie somme les puissances des canaux,
 *     et deux canaux identiques valent le double d'un seul.
 *
 * LES BLOCS SE RECOUVRENT AUX TROIS QUARTS, comme la norme le demande : sans recouvrement, une
 * note à cheval sur deux blocs est comptée deux fois à moitié et peut passer sous la porte des
 * deux côtés. Les sommes sont calculées par quarts de bloc puis additionnées quatre par quatre,
 * de sorte que le recouvrement ne coûte rien : chaque échantillon n'est lu qu'une fois.
 */
const OFFSET = -0.691;
const PORTE_ABSOLUE = -70;
const PORTE_RELATIVE = -10;
const PORTE_RELATIVE_PLAGE = -20;

interface SonieMesuree {
  integree: number;
  momentaneeMax: number;
  momentaneeMin: number;
  plage: number;
}

/** Le niveau d'un bloc, à partir de la somme pondérée des puissances de ses canaux. */
const niveauBloc = (puissance: number): number =>
  (puissance > 1e-15 ? OFFSET + 10 * Math.log10(puissance) : -Infinity);

/** La moyenne des puissances des blocs retenus, en niveau. */
function niveauMoyen(puissances: readonly number[]): number {
  if (puissances.length === 0) return -Infinity;
  return niveauBloc(puissances.reduce((s, p) => s + p, 0) / puissances.length);
}

/**
 * Les puissances pondérées par bloc, pour une durée de bloc et un pas donnés.
 *
 * `quarts` porte la somme des carrés de chaque quart de bloc, tous canaux confondus : un bloc en
 * additionne quatre, et le pas d'un quart donne le recouvrement de trois quarts.
 */
function puissancesParBloc(quarts: readonly number[], echantillonsParQuart: number, quartsParBloc: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + quartsParBloc <= quarts.length; i++) {
    let somme = 0;
    for (let j = 0; j < quartsParBloc; j++) somme += quarts[i + j];
    out.push(somme / (echantillonsParQuart * quartsParBloc));
  }
  return out;
}

/** Le centile demandé d'une liste déjà triée. */
function centile(triee: readonly number[], part: number): number {
  if (triee.length === 0) return 0;
  const rang = Math.min(triee.length - 1, Math.max(0, Math.round(part * (triee.length - 1))));
  return triee[rang];
}

/** Ne lit du tampon que ses canaux : un ouvrier, qui n'a pas d'`AudioBuffer`, la mesure sur des canaux reçus. */
export function sonieIntegree(buffer: Pick<AudioBuffer, "getChannelData">, sr: number, nch: number, length: number): SonieMesuree {
  const echantillonsParQuart = Math.max(1, Math.floor(0.1 * sr));
  const nbQuarts = Math.floor(length / echantillonsParQuart);
  if (nbQuarts < 4) return { integree: -Infinity, momentaneeMax: -Infinity, momentaneeMin: -Infinity, plage: 0 };

  // La somme des carrés de chaque quart de bloc, TOUS CANAUX ADDITIONNÉS — la sonie somme les
  // puissances des canaux, elle ne les moyenne pas.
  const quarts = new Float64Array(nbQuarts);
  for (let c = 0; c < nch; c++) {
    const filtre = ponderationK(buffer.getChannelData(c), sr);
    // Les canaux arrière d'une diffusion multicanale pèsent 1,41 dans la norme ; jusqu'à deux
    // canaux, tous pèsent un, ce qui couvre tout ce qu'Attic produit.
    const poids = 1;
    for (let q = 0; q < nbQuarts; q++) {
      let somme = 0;
      const debut = q * echantillonsParQuart;
      for (let i = 0; i < echantillonsParQuart; i++) somme += filtre[debut + i] * filtre[debut + i];
      quarts[q] += somme * poids;
    }
  }
  const parQuart = [...quarts];

  // Blocs momentanés : 400 ms, pas de 100 ms.
  const puissances = puissancesParBloc(parQuart, echantillonsParQuart, 4);
  const niveaux = puissances.map(niveauBloc);

  // Première porte : le silence absolu ne compte pas.
  const gardes1 = puissances.filter((_, i) => niveaux[i] > PORTE_ABSOLUE);
  if (gardes1.length === 0) {
    return { integree: -Infinity, momentaneeMax: Math.max(...niveaux), momentaneeMin: Math.min(...niveaux), plage: 0 };
  }
  // Seconde porte : dix unités sous le niveau de ce qui reste.
  const seuilRelatif = niveauMoyen(gardes1) + PORTE_RELATIVE;
  const gardes2 = puissances.filter((_, i) => niveaux[i] > PORTE_ABSOLUE && niveaux[i] > seuilRelatif);
  const integree = niveauMoyen(gardes2.length > 0 ? gardes2 : gardes1);

  // La plage, selon EBU Tech 3342 : blocs de trois secondes, porte relative à vingt unités, puis
  // l'écart entre le dixième et le quatre-vingt-quinzième centile. C'est ce qui remplace l'ancien
  // « maximum moins minimum », lequel annonçait cent décibels dès qu'un blanc traînait.
  const puissancesCourtTerme = puissancesParBloc(parQuart, echantillonsParQuart, 30);
  const niveauxCourtTerme = puissancesCourtTerme.map(niveauBloc);
  const courtGardes = puissancesCourtTerme.filter((_, i) => niveauxCourtTerme[i] > PORTE_ABSOLUE);
  let plage = 0;
  if (courtGardes.length > 0) {
    const seuil = niveauMoyen(courtGardes) + PORTE_RELATIVE_PLAGE;
    const retenus = niveauxCourtTerme
      .filter((n) => n > PORTE_ABSOLUE && n > seuil)
      .sort((a, b) => a - b);
    if (retenus.length > 0) plage = centile(retenus, 0.95) - centile(retenus, 0.10);
  }

  const niveauxGardes = niveaux.filter((n) => n > PORTE_ABSOLUE);
  return {
    integree,
    momentaneeMax: Math.max(...niveaux),
    // Le minimum est pris parmi les blocs qui portent du son : le silence n'est pas un niveau bas,
    // c'est l'absence de niveau, et le confondre avec un niveau bas est ce qui donnait cent
    // décibels de plage sur un son parfaitement ordinaire.
    momentaneeMin: niveauxGardes.length > 0 ? Math.min(...niveauxGardes) : -Infinity,
    plage,
  };
}

export function mesurerNiveau(buffer: AudioBuffer): MesuresNiveau {
  const sr = buffer.sampleRate;
  const nch = buffer.numberOfChannels;
  const length = buffer.length;

  // Mix to mono for RMS/peak, but compute LUFS with channel weights
  let sumSq = 0;
  let peak = 0;
  const mono = new Float32Array(length);
  for (let c = 0; c < nch; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      mono[i] += d[i] / nch;
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      sumSq += d[i] * d[i];
    }
  }
  const rms = Math.sqrt(sumSq / (length * nch));
  const rmsDb = rms > 1e-9 ? versDb(rms) : -120;
  const peakDb = peak > 1e-9 ? versDb(peak) : -120;
  const crestFactorDb = peakDb - rmsDb;

  const mesure = sonieIntegree(buffer, sr, nch, length);

  // LA CRÊTE VRAIE INTERPOLAIT EN LIGNE DROITE JUSQU'AU 2026-10-28, et une droite entre deux
  // échantillons ne dépasse jamais le plus grand des deux : la valeur annoncée en dBTP était la crête
  // des échantillons, 3 dB sous la vraie pour un sinus à fs/4 déphasé de 45°. `crete-vraie.ts` dit
  // la méthode de la norme, et le Normaliseur, qui en tire son plafond, la reçoit par ici.
  const vraiPicDb = creteVraieDb(buffer);

  return {
    rmsDb,
    peakDb,
    lufs: Math.max(-120, mesure.integree),
    lufsMax: Math.max(-120, mesure.momentaneeMax),
    lufsMin: Math.max(-120, mesure.momentaneeMin),
    crestFactorDb,
    plageDynamiqueDb: Math.max(0, mesure.plage),
    vraiPicDb,
  };
}
