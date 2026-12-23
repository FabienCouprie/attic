// audio/effacer-metadonnees-mp3.ts — Effacer les métadonnées d'un MP3, trames recopiées octet pour octet.
//
// CE QUI PART. En tête : toutes les étiquettes ID3v2 (un fichier peut en empiler plusieurs), puis tout
// octet qui précède la première trame. En fin : l'ID3v1 et son extension `TAG+`, les étiquettes APEv1
// et APEv2, les paroles Lyrics3 v1 et v2, une ID3v2 à pied de page (`3DI`), dans n'importe quel ordre,
// puis tout octet qui suit la dernière trame quand aucune trame ne reprend après lui. Une dernière
// trame coupée reste : c'est du son.
//
// LA TRAME XING/INFO RESTE, décision de Fabien du 2026-12-22. Elle porte le nombre de trames, qui
// donne la durée juste d'un débit variable, la table de recherche, et dans l'en-tête LAME le délai et
// le bourrage de l'encodeur, sans lesquels un décodeur rend un silence de plus en tête et en fin. Ce
// qui la rattache à un encodeur et à ses réglages est mis à zéro : la qualité, la version (« 3.100 »
// de « LAME3.100 »), la méthode, le filtre, le pic et les gains de relecture, les drapeaux, le débit,
// le mode, le gain MP3 et le préréglage. Les quatre lettres `LAME` (ou `Lavf`, `Lavc`) restent : le
// démultiplexeur MP3 de FFmpeg ne lit le délai et le bourrage que derrière elles. La somme de
// contrôle du tag est alors recalculée, CRC-16/ARC sur tout ce qui la précède dans la trame. Une trame
// Xing sans en-tête LAME perd tout ce qui suit ses champs ; une trame VBRI perd sa qualité.
//
// CE QUI N'EST PAS TOUCHÉ : les bits « copyright », « original » et « privé » de l'en-tête de chaque
// trame. Les changer modifierait les octets du son, et la somme de contrôle des trames qui en portent
// une ne serait plus juste.
//
// Références : ID3v2.4.0 et ID3v1 (id3.org) ; APEv2 (wiki.hydrogenaud.io) ; Lyrics3 v2 (id3.org) ;
// en-tête Xing et tag LAME, « Mp3 Info Tag rev 1 specifications » (gabriel.mp3-tech.org).

import type { Retrait } from "./effacer-metadonnees";
import { enteteMpeg, ErreurMetadonnees } from "./metadonnees-fichier";

const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};
const synchsafe = (o: Uint8Array, p: number): number =>
  ((o[p] & 0x7f) << 21) | ((o[p + 1] & 0x7f) << 14) | ((o[p + 2] & 0x7f) << 7) | (o[p + 3] & 0x7f);
const le32 = (o: Uint8Array, p: number): number => (o[p] | (o[p + 1] << 8) | (o[p + 2] << 16) | (o[p + 3] << 24)) >>> 0;
const be32 = (o: Uint8Array, p: number): number => ((o[p] << 24) | (o[p + 1] << 16) | (o[p + 2] << 8) | o[p + 3]) >>> 0;

/** CRC-16/ARC (polynôme 0x8005 réfléchi, valeur initiale nulle), celle du tag LAME. */
export function crc16Lame(o: Uint8Array, debut: number, fin: number): number {
  let crc = 0;
  for (let i = debut; i < fin; i++) {
    crc ^= o[i];
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

/** La position de la première trame dont la suivante, s'il y a place pour elle, est aussi une trame. */
function premiereTrame(o: Uint8Array, debut: number, fin: number): number {
  for (let i = debut; i + 4 <= fin; i++) {
    const f = enteteMpeg(o, i);
    if (!f) continue;
    const suivant = i + f.frameLength;
    if (suivant + 4 <= fin && !enteteMpeg(o, suivant)) continue;
    return i;
  }
  return -1;
}

/** La dernière occurrence de `motif` dans `o[debut, fin)`, ou -1. */
function derniere(o: Uint8Array, motif: string, debut: number, fin: number): number {
  for (let i = fin - motif.length; i >= debut; i--) if (ascii(o, i, motif.length) === motif) return i;
  return -1;
}

/** La longueur de l'étiquette qui finit en `fin`, et son nom, ou null s'il n'y en a pas. */
function etiquetteDeFin(o: Uint8Array, debut: number, fin: number): Retrait | null {
  const n = fin - debut;
  if (n >= 128 && ascii(o, fin - 128, 3) === "TAG" && ascii(o, fin - 128, 4) !== "TAG+") return { bloc: "ID3v1", octets: 128 };
  if (n >= 227 && ascii(o, fin - 227, 4) === "TAG+") return { bloc: "TAG+", octets: 227 };
  if (n >= 32 && ascii(o, fin - 32, 8) === "APETAGEX") {
    const total = le32(o, fin - 20) + (le32(o, fin - 12) & 0x80000000 ? 32 : 0);
    if (total >= 32 && total <= n) return { bloc: le32(o, fin - 24) >= 2000 ? "APEv2" : "APEv1", octets: total };
  }
  if (n >= 15 && ascii(o, fin - 9, 9) === "LYRICS200") {
    const total = Number(ascii(o, fin - 15, 6)) + 15;
    if (Number.isInteger(total) && total <= n && ascii(o, fin - total, 11) === "LYRICSBEGIN") return { bloc: "Lyrics3v2", octets: total };
  }
  if (n >= 20 && ascii(o, fin - 9, 9) === "LYRICSEND") {
    const i = derniere(o, "LYRICSBEGIN", Math.max(debut, fin - 5120), fin);
    if (i >= 0) return { bloc: "Lyrics3", octets: fin - i };
  }
  if (n >= 20 && ascii(o, fin - 10, 3) === "3DI") {
    const total = 20 + synchsafe(o, fin - 4);
    if (total <= n && ascii(o, fin - total, 3) === "ID3") return { bloc: `ID3v2.${o[fin - total + 3]}`, octets: total };
  }
  return null;
}

function aZero(t: Uint8Array, debut: number, n: number): void {
  t.fill(0, Math.max(0, debut), Math.max(0, Math.min(t.length, debut + n)));
}

/**
 * Efface, dans la première trame `t` (déjà copiée), ce qui désigne l'encodeur et ses réglages.
 * Rend le nom de la trame d'en-tête qu'elle porte, ou null si elle n'en porte pas.
 */
function nettoyerTrameInfo(t: Uint8Array): string | null {
  const f = enteteMpeg(t, 0);
  if (!f || f.layer !== 3) return null;
  const finTrame = Math.min(t.length, f.frameLength);
  const x = 4 + (f.version === 1 ? (f.channels === 1 ? 17 : 32) : (f.channels === 1 ? 9 : 17));
  const marque = ascii(t, x, 4);
  if (marque === "Xing" || marque === "Info") {
    const drapeaux = be32(t, x + 4);
    let q = x + 8 + (drapeaux & 1 ? 4 : 0) + (drapeaux & 2 ? 4 : 0) + (drapeaux & 4 ? 100 : 0);
    if (drapeaux & 8) { aZero(t, q, 4); q += 4; }
    if (q + 36 <= finTrame && ["LAME", "Lavf", "Lavc"].includes(ascii(t, q, 4))) {
      aZero(t, q + 4, 17);  // version, méthode, filtre, pic, gains, drapeaux, débit
      aZero(t, q + 24, 4);  // mode et fréquence d'origine, gain MP3, préréglage
      aZero(t, q + 36, finTrame - q - 36);
      const crc = crc16Lame(t, 0, q + 34);
      t[q + 34] = crc >> 8;
      t[q + 35] = crc & 0xff;
      return "LAME";
    }
    aZero(t, q, finTrame - q);
    return marque;
  }
  if (ascii(t, 36, 4) === "VBRI") {
    aZero(t, 44, 2);
    return "VBRI";
  }
  return null;
}

/** Efface les métadonnées d'un MP3 et rend le fichier entier, trames de son inchangées. */
export function effacerMetadonneesMp3(octets: Uint8Array): { octets: Uint8Array; retraits: Retrait[] } {
  const retraits: Retrait[] = [];
  let debut = 0;
  while (octets.length - debut >= 10 && ascii(octets, debut, 3) === "ID3") {
    const total = 10 + synchsafe(octets, debut + 6) + (octets[debut + 5] & 0x10 ? 10 : 0);
    if (debut + total > octets.length) throw new ErreurMetadonnees("tronque", "id3");
    retraits.push({ bloc: `ID3v2.${octets[debut + 3]}`, octets: total });
    debut += total;
  }
  let fin = octets.length;
  for (let e = etiquetteDeFin(octets, debut, fin); e; e = etiquetteDeFin(octets, debut, fin)) {
    retraits.push(e);
    fin -= e.octets;
  }
  const premiere = premiereTrame(octets, debut, fin);
  if (premiere < 0) throw new ErreurMetadonnees("mp3", "trame");
  if (premiere > debut) retraits.push({ bloc: "#tete", octets: premiere - debut });
  let p = premiere;
  for (let f = enteteMpeg(octets, p); f && p + 4 <= fin; f = enteteMpeg(octets, p)) p += f.frameLength;
  let finSon = fin;
  if (p < fin && premiereTrame(octets, p, fin) < 0) {
    retraits.push({ bloc: "#fin", octets: fin - p });
    finSon = p;
  }
  const son = octets.slice(premiere, finSon);
  const avant = son.slice(0, 4096);
  const nom = nettoyerTrameInfo(son);
  if (nom) {
    let changes = 0;
    for (let i = 0; i < avant.length; i++) if (avant[i] !== son[i]) changes++;
    if (changes > 0) retraits.push({ bloc: nom, octets: changes, partiel: true });
  }
  return { octets: son, retraits };
}
