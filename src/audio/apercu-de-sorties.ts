// audio/apercu-de-sorties.ts — Ce que contient chaque sortie d'un même calcul, réduit à quelques colonnes.
//
// À QUOI IL SERT. Savoir d'un coup d'œil si une sortie porte quelque chose, avant de la brancher et de
// l'écouter. Demandé par Fabien le 2026-12-21 pour le Séparateur IA ; rien ici ne connaît ce composant, et
// tout exécuteur à plusieurs sorties audio peut rendre ses aperçus de la même façon.
//
// L'ÉCHELLE EST COMMUNE À TOUTES LES SORTIES, et c'est ce qui rend l'aperçu honnête. Une forme d'onde
// ramenée à sa propre crête ferait paraître pleine une piste qui ne porte qu'un résidu à −50 dB. La
// référence est la plus forte crête du calcul, entrée comprise : l'entrée, parce qu'une séparation qui
// ne rendrait que des miettes doit rester basse ; les sorties, parce qu'une piste dépasse parfois le
// mélange, les phases ne s'y compensant plus.
//
// LA HAUTEUR EST LA RACINE CARRÉE DU NIVEAU, et non le niveau. Sur les dix-huit pixels d'une ligne de
// port, en échelle droite, une guitare à −30 dB du mélange ne prendrait qu'un demi-pixel et passerait pour
// absente. En décibels, un résidu à −50 dB remplirait encore le tiers de la ligne, et toutes les pistes se
// ressembleraient. La racine tient les deux bouts : −12 dB la moitié de la hauteur, −20 dB le tiers, −30 dB
// trois pixels, −40 dB moins de deux, −50 dB un seul, soit un trait.
import { Respiration } from "../core/respirer";

/**
 * Le nombre de colonnes, quelle que soit la durée. Une ligne de port laisse une centaine de pixels à
 * l'aperçu : davantage de colonnes se partageraient un pixel, et une attaque seule s'y éteindrait.
 */
export const COLONNES_APERCU = 120;

/**
 * La référence ne descend pas sous −60 dBFS. Sans ce plancher, une entrée muette ferait du bruit d'arrondi
 * d'un modèle, à −120 dB, une onde pleine hauteur.
 */
const REFERENCE_MINIMALE = 1e-3;

/** Ce qu'on lit d'un son : ses canaux et leur longueur. Un `AudioBuffer` en est un. */
export type SonLu = Pick<AudioBuffer, "length" | "numberOfChannels"> & { getChannelData: (canal: number) => Float32Array };

/** L'aperçu d'une sortie : sa crête, en amplitude, et la hauteur de chaque colonne entre 0 et 1. */
export type ApercuDUneSortie = { crete: number; hauteurs: Float32Array };

/** La hauteur, entre 0 et 1, d'une amplitude devant la référence du calcul. */
export const hauteurDApercu = (amplitude: number, reference: number): number => Math.sqrt(Math.min(1, amplitude / reference));

/**
 * La crête absolue de chaque colonne, tous canaux confondus. LE CANAL EST REDEMANDÉ À CHAQUE COLONNE : la
 * vue que `getChannelData` rend ne se garde pas au-delà d'un `await` sans tenir son tampon. Un son plus
 * court que le tracé répète ses échantillons au lieu de laisser des colonnes vides.
 */
async function cretesParColonne(son: SonLu, souffle: Respiration): Promise<Float32Array> {
  const cretes = new Float32Array(COLONNES_APERCU);
  const n = son.length;
  if (n === 0) return cretes;
  for (let k = 0; k < COLONNES_APERCU; k++) {
    const de = Math.floor((k * n) / COLONNES_APERCU);
    const a = Math.max(de + 1, Math.floor(((k + 1) * n) / COLONNES_APERCU));
    // LES DEUX BORNES, ET NON LA VALEUR ABSOLUE : deux fois plus vite, mesuré dans la page d'Electron.
    let haut = 0, bas = 0;
    for (let c = 0; c < son.numberOfChannels; c++) {
      const canal = son.getChannelData(c);
      for (let i = de; i < a; i++) {
        const v = canal[i];
        if (v > haut) haut = v;
        else if (v < bas) bas = v;
      }
    }
    cretes[k] = Math.max(haut, -bas);
    await souffle.tour();
  }
  return cretes;
}

const maximum = (cretes: Float32Array): number => cretes.reduce((m, v) => Math.max(m, v), 0);

/**
 * L'aperçu de chaque sortie, au rang de la sortie. UNE SORTIE `null` RESTE `null` : le calcul ne l'a pas
 * remplie, ce qui n'est pas la même nouvelle qu'une sortie muette, dont l'aperçu existe et reste plat.
 *
 * LE PARCOURS EST LONG ET CÈDE LA MAIN EN ROUTE : six pistes stéréo de dix minutes et leur entrée font
 * trois cent soixante-dix millions d'échantillons.
 */
export async function apercusDeSorties(
  entree: SonLu, sorties: readonly (SonLu | null)[], souffle = new Respiration(),
): Promise<(ApercuDUneSortie | null)[]> {
  const relevees: (Float32Array | null)[] = [];
  for (const sortie of sorties) relevees.push(sortie && await cretesParColonne(sortie, souffle));
  const reference = Math.max(REFERENCE_MINIMALE, maximum(await cretesParColonne(entree, souffle)), ...relevees.map((r) => (r ? maximum(r) : 0)));
  return relevees.map((r) => r && { crete: maximum(r), hauteurs: r.map((v) => hauteurDApercu(v, reference)) });
}
