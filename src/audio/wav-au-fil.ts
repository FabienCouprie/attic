// audio/wav-au-fil.ts — Un WAV écrit morceau par morceau, sans jamais tenir le fichier entier.
//
// POURQUOI CE MODULE. `bufferVersWavBlob` prépare le fichier entier dans un seul tableau, ce qui
// convient à un son qu'on tient déjà en mémoire. Rassembler les trente fichiers d'un dossier en un
// seul ne le permet pas : relevé le 2026-12-12 sur 30 morceaux de trois minutes en stéréo, tenir le
// résultat puis l'écrire d'un bloc montait à 6 Gio dans la page, et un tableau ne dépasse pas
// 2 145 179 216 octets dans Electron 43, soit 2 h 15 de stéréo 24 bits à 44,1 kHz. Ici, chaque
// morceau est converti en octets et ajouté au bout du fichier, puis lâché : le même relevé tombe à
// 529 Mio dans la page, quel que soit le nombre de morceaux.
//
// LE MODULE EST PUR : il ne touche pas au disque. Il rend des OPÉRATIONS (créer, ajouter au bout,
// réécrire à une position), que l'appelant exécute par le pont, et qu'un test rejoue dans un tableau.
//
// L'EN-TÊTE EST RÉÉCRIT APRÈS CHAQUE MORCEAU, et c'est ce qui rend le fichier lisible à tout moment :
// un lot arrêté en route, ou dont une écriture échoue, laisse un WAV valide qui contient tout ce qui
// a été joint jusque-là. Il n'y a donc pas de « fin de lot » à attendre pour fermer le fichier.
//
// LE RACCORD SE FAIT PAR RÉÉCRITURE. Avec un chevauchement, la fin du morceau précédent est déjà dans
// le fichier quand le suivant arrive : le module en garde les échantillons en mémoire (quelques
// secondes), mêle les deux par des rampes linéaires complémentaires, et réécrit cette zone à sa place
// avant d'ajouter le reste. Les rampes sont celles de `fusionnerPistes`.
//
// SANS CHEVAUCHEMENT, LES OCTETS SONT CEUX D'UN SEUL BLOC : le quantificateur est créé une fois pour
// tout le fichier, à la même graine que `bufferVersWavBlob`, et il voit les échantillons dans le même
// ordre. Le test le vérifie à l'octet près.

import { creerQuantificateur } from "./dither";
import type { ProfondeurExport } from "./io";

/** Ce que le fichier sera : fixé par le premier morceau, et les suivants y sont amenés. */
export interface FormatAuFil {
  canaux: number;
  frequence: number;
  bits: ProfondeurExport;
  /** Le masque des haut-parleurs, écrit au-delà de deux canaux ; zéro dit « aucun standard ». */
  masque?: number;
}

/** Une écriture à faire, dans l'ordre rendu. `creer` remplace le fichier s'il existe. */
export type OperationAuFil =
  | { genre: "creer"; octets: Uint8Array }
  | { genre: "ajouter"; octets: Uint8Array }
  | { genre: "reecrire"; position: number; octets: Uint8Array };

/**
 * La plus grande taille d'un fichier RIFF : son champ de taille tient sur 32 bits. Au-delà, il
 * faudrait le RF64, que le projet lit mais n'écrit pas : à 24 bits stéréo et 44,1 kHz, 4 h 30.
 */
export const OCTETS_MAX_WAV = 0xffffffff;

/** Le nombre de trames converties d'un coup : 6 Mo en stéréo 24 bits, sous toute borne de tableau. */
const TRANCHE = 1 << 20;

/** La taille de l'en-tête que `enteteWav` écrit pour ce format. */
export function tailleEntete(f: FormatAuFil): number {
  const etendu = f.canaux > 2;
  const flottant = f.bits === 32;
  const tailleFmt = etendu ? 40 : flottant ? 18 : 16;
  return 12 + 8 + tailleFmt + (flottant ? 12 : 0) + 8;
}

/**
 * L'en-tête d'un WAV de `trames` trames, sans autre bloc que le format et les données.
 *
 * LA DISPOSITION EST CELLE DE `bufferVersWavBlob` sans métadonnées : format simple jusqu'à deux
 * canaux, format étendu et masque au-delà, balise 3 et bloc `fact` en virgule flottante. Les données
 * sont le dernier bloc : un nombre impair d'octets n'y appelle pas d'octet de bourrage, puisque rien
 * ne les suit.
 */
export function enteteWav(f: FormatAuFil, trames: number): Uint8Array {
  const etendu = f.canaux > 2;
  const flottant = f.bits === 32;
  const octetsParEchantillon = f.bits / 8;
  const blocAlign = f.canaux * octetsParEchantillon;
  const tailleFmt = etendu ? 40 : flottant ? 18 : 16;
  const taille = tailleEntete(f);
  const donnees = trames * blocAlign;
  const octets = new Uint8Array(taille);
  const vue = new DataView(octets.buffer);
  const chaine = (o: number, s: string) => { for (let i = 0; i < s.length; i++) vue.setUint8(o + i, s.charCodeAt(i)); };

  chaine(0, "RIFF");
  vue.setUint32(4, taille - 8 + donnees, true);
  chaine(8, "WAVE");
  let tete = 12;
  chaine(tete, "fmt ");
  vue.setUint32(tete + 4, tailleFmt, true);
  vue.setUint16(tete + 8, etendu ? 0xfffe : flottant ? 3 : 1, true);
  vue.setUint16(tete + 10, f.canaux, true);
  vue.setUint32(tete + 12, f.frequence, true);
  vue.setUint32(tete + 16, f.frequence * blocAlign, true);
  vue.setUint16(tete + 20, blocAlign, true);
  vue.setUint16(tete + 22, f.bits, true);
  if (etendu) {
    vue.setUint16(tete + 24, 22, true);
    vue.setUint16(tete + 26, f.bits, true);
    vue.setUint32(tete + 28, (f.masque ?? 0) >>> 0, true);
    const guid = [flottant ? 3 : 1, 0, 0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71];
    guid.forEach((o, i) => vue.setUint8(tete + 32 + i, o));
  } else if (flottant) {
    vue.setUint16(tete + 24, 0, true);
  }
  tete += 8 + tailleFmt;
  if (flottant) {
    chaine(tete, "fact");
    vue.setUint32(tete + 4, 4, true);
    vue.setUint32(tete + 8, trames, true);
    tete += 12;
  }
  chaine(tete, "data");
  vue.setUint32(tete + 4, donnees, true);
  return octets;
}

/** Un fichier en cours de rassemblement. */
export interface CompilationWav {
  readonly format: FormatAuFil;
  /** Les trames déjà dans le fichier. */
  readonly trames: number;
  /**
   * Les écritures qui ajoutent ce morceau, ou un refus quand le fichier dépasserait la taille d'un
   * WAV. `voies` porte un tableau par canal du format, tous de même longueur ; `chevauchement` est en
   * trames, ramené à ce que les deux côtés ont.
   */
  joindre(voies: readonly Float32Array[], chevauchement: number): OperationAuFil[] | { refus: "taille" };
}

/**
 * Commence un fichier. Rien n'est écrit avant le premier morceau.
 *
 * `tranche` et `plafond` ne servent qu'aux tests : une tranche de quelques trames fait passer la
 * découpe sur un son court, et un plafond bas fait atteindre le refus sans quatre gigaoctets.
 */
export function creerCompilationWav(
  format: FormatAuFil, o: { graine?: number; tranche?: number; plafond?: number } = {},
): CompilationWav {
  const plafond = o.plafond ?? OCTETS_MAX_WAV;
  const flottant = format.bits === 32;
  const octetsParEchantillon = format.bits / 8;
  const blocAlign = format.canaux * octetsParEchantillon;
  const debutDonnees = tailleEntete(format);
  const tranche = Math.max(1, o.tranche ?? TRANCHE);
  // UN SEUL QUANTIFICATEUR POUR TOUT LE FICHIER : son bruit a une mémoire, et le recréer à chaque
  // morceau rejouerait la même suite de dither au début de chacun.
  const quantifier = flottant ? null : creerQuantificateur(format.bits as 16 | 24, { graine: o.graine });
  // En virgule flottante on ne borne pas : c'est le seul intérêt du format, comme à l'écriture d'un bloc.
  const borne = flottant ? Infinity : 1.0;
  let trames = 0;
  let cree = false;
  // La fin de ce qui est déjà écrit, en flottants, pour un raccord avec le morceau suivant.
  let queue: Float32Array[] = Array.from({ length: format.canaux }, () => new Float32Array(0));

  const encoder = (voies: readonly Float32Array[], de: number, a: number): Uint8Array => {
    const octets = new Uint8Array((a - de) * blocAlign);
    const vue = new DataView(octets.buffer);
    let offset = 0;
    for (let i = de; i < a; i++) {
      for (let c = 0; c < format.canaux; c++) {
        const brut = voies[c][i];
        const e = Math.max(-borne, Math.min(borne, Number.isFinite(brut) ? brut : 0));
        if (flottant) {
          vue.setFloat32(offset, e, true);
        } else if (format.bits === 24) {
          const v = quantifier!(e) & 0xffffff;
          vue.setUint8(offset, v & 0xff);
          vue.setUint8(offset + 1, (v >> 8) & 0xff);
          vue.setUint8(offset + 2, (v >> 16) & 0xff);
        } else {
          vue.setInt16(offset, quantifier!(e), true);
        }
        offset += octetsParEchantillon;
      }
    }
    return octets;
  };

  return {
    format,
    get trames() { return trames; },
    joindre(voies, chevauchement) {
      if (voies.length !== format.canaux) {
        throw new Error(`${voies.length} voies pour un fichier à ${format.canaux} canaux`);
      }
      const n = voies[0]?.length ?? 0;
      if (n === 0) return [];
      const q = queue[0].length;
      const ov = Math.max(0, Math.min(Math.round(chevauchement), q, n));
      const total = trames + n - ov;
      if (debutDonnees + total * blocAlign > plafond) return { refus: "taille" };

      const ops: OperationAuFil[] = [];
      if (!cree) ops.push({ genre: "creer", octets: enteteWav(format, 0) });
      cree = true;

      // LE RACCORD : la fin déjà écrite descend de 1 à 0 pendant que le début du morceau monte de 0 à 1.
      const meles = queue.map((fin, c) => {
        const m = new Float32Array(ov);
        for (let i = 0; i < ov; i++) {
          const t = i / ov;
          m[i] = fin[q - ov + i] * (1 - t) + voies[c][i] * t;
        }
        return m;
      });
      if (ov > 0) {
        ops.push({ genre: "reecrire", position: debutDonnees + (trames - ov) * blocAlign, octets: encoder(meles, 0, ov) });
      }
      for (let de = ov; de < n; de += tranche) {
        ops.push({ genre: "ajouter", octets: encoder(voies, de, Math.min(n, de + tranche)) });
      }

      // LA NOUVELLE FIN, prise sur ce que le fichier contient maintenant : l'ancienne fin avant le
      // raccord, le raccord, puis le morceau. Elle ne garde que ce qu'un prochain raccord peut lire.
      const garder = Math.min(Math.max(0, Math.round(chevauchement)), q + n - ov);
      queue = queue.map((fin, c) => {
        const nouvelle = new Float32Array(garder);
        let k = garder;
        const reste = voies[c].subarray(ov, n);
        const deMorceau = Math.min(k, reste.length);
        nouvelle.set(reste.subarray(reste.length - deMorceau), k - deMorceau);
        k -= deMorceau;
        const deRaccord = Math.min(k, ov);
        nouvelle.set(meles[c].subarray(ov - deRaccord), k - deRaccord);
        k -= deRaccord;
        if (k > 0) nouvelle.set(fin.subarray(q - ov - k, q - ov), 0);
        return nouvelle;
      });

      trames = total;
      ops.push({ genre: "reecrire", position: 0, octets: enteteWav(format, trames) });
      return ops;
    },
  };
}
