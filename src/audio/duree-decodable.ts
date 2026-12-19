// audio/duree-decodable.ts — Dire, avant de décoder, qu'un fichier est trop long pour l'être.
//
// POURQUOI. `decodeAudioData` refuse tout son de plus de 2²⁸ échantillons par canal, et ne dit pas
// pourquoi : « Unable to decode audio data », en anglais, le même message que pour un fichier abîmé.
// Un enregistrement de concert de deux heures ne s'ouvrait donc pas, et rien ne disait que sa seule
// faute était sa longueur. On lit la durée dans l'en-tête et l'on refuse avant, en le disant.
//
// LA BORNE EST MESURÉE, le 2026-12-13 dans Electron 43, par un nœud « Entrée audio » sur des WAV
// 16 bits : en stéréo à 44,1 kHz, 6 085 s se décodent (268 348 500 échantillons) et 6 090 s échouent
// (268 569 000) ; un MONO de deux heures échoue aussi, et un 8 canaux de 30 min à 48 kHz, qui pèse
// pourtant 2,76 Go une fois décodé, passe. La borne porte donc sur la longueur, jamais sur le nombre
// de canaux ni sur les octets : 1 h 41 à 44,1 kHz, 1 h 33 à 48 kHz, 46 min à 96 kHz.
//
// LA LONGUEUR COMPTÉE EST CELLE DU SON DÉCODÉ, à la fréquence du contexte qui décode : un fichier
// rééchantillonné vers le haut s'allonge d'autant. L'appelant donne donc cette fréquence.
//
// L'AIFF GARDE LA MÊME BORNE, bien qu'Attic le lise lui-même depuis le 2026-12-19 (`aiff.ts`) : au
// même son, en WAV ou en AIFF, la même réponse.
//
// SEULS LES FORMATS DONT L'EN-TÊTE DONNE LA LONGUEUR sont lus : le WAV (et le RF64, fait pour les
// fichiers de plus de 4 Gio), l'AIFF et le FLAC. Un MP3, un Ogg ou un MP4 ne la portent pas de façon
// sûre ; ils passent, et leur refus éventuel reçoit le message général de `echecs-lisibles.ts`. Un
// en-tête illisible passe de même : mieux vaut laisser le décodeur trancher que refuser à tort.

import { langueCourante, traduire } from "../i18n";

/** Le plus long son que `decodeAudioData` accepte, en échantillons par canal. Mesuré, voir plus haut. */
export const ECHANTILLONS_DECODABLES = 2 ** 28;

/** Ce que l'en-tête dit de la longueur : des échantillons par canal, à la fréquence du fichier. */
export interface LongueurDeLEnTete {
  echantillons: number;
  frequence: number;
}

const texte = (o: Uint8Array, a: number, n: number): string => String.fromCharCode(...o.subarray(a, a + n));

/** Les codes de format d'un WAV dont un bloc d'échantillons a une taille fixe : PCM, flottant, extensible. */
const WAV_A_BLOCS_FIXES = new Set([1, 3, 0xfffe]);

function wav(o: Uint8Array, v: DataView, rf64: boolean): LongueurDeLEnTete | null {
  let frequence = 0, bloc = 0, debut = -1, taille = 0, taille64 = -1;
  for (let p = 12; p + 8 <= o.length; ) {
    const id = texte(o, p, 4), n = v.getUint32(p + 4, true);
    if (id === "fmt " && p + 24 <= o.length) {
      if (!WAV_A_BLOCS_FIXES.has(v.getUint16(p + 8, true))) return null;
      frequence = v.getUint32(p + 12, true);
      bloc = v.getUint16(p + 20, true);
    } else if (id === "ds64" && p + 24 <= o.length) {
      taille64 = v.getUint32(p + 16, true) + v.getUint32(p + 20, true) * 2 ** 32;
    } else if (id === "data") {
      debut = p + 8;
      taille = rf64 && n === 0xffffffff && taille64 >= 0 ? taille64 : n;
      if (frequence) break;
    }
    p += 8 + n + (n % 2);
  }
  if (!frequence || !bloc || debut < 0) return null;
  // UN EN-TÊTE PEUT ANNONCER PLUS QU'IL N'Y A : un enregistreur coupé laisse sa taille d'avance, ou
  // 0xFFFFFFFF. Le décodeur ne lit que ce qui est là ; on compte donc de même.
  return { echantillons: Math.floor(Math.min(taille, o.length - debut) / bloc), frequence };
}

/** Le flottant étendu de 80 bits de l'AIFF, grand-boutiste. */
function etendu80(o: Uint8Array, p: number): number {
  const exposant = ((o[p] & 0x7f) << 8) | o[p + 1];
  let mantisse = 0;
  for (let i = 0; i < 8; i++) mantisse = mantisse * 256 + o[p + 2 + i];
  return mantisse * Math.pow(2, exposant - 16383 - 63);
}

function aiff(o: Uint8Array, v: DataView): LongueurDeLEnTete | null {
  for (let p = 12; p + 8 <= o.length; ) {
    const id = texte(o, p, 4), n = v.getUint32(p + 4, false);
    if (id === "COMM" && p + 26 <= o.length) {
      return { echantillons: v.getUint32(p + 10, false), frequence: Math.round(etendu80(o, p + 16)) };
    }
    p += 8 + n + (n % 2);
  }
  return null;
}

function flac(o: Uint8Array): LongueurDeLEnTete | null {
  // Le premier bloc de métadonnées est toujours STREAMINFO : la fréquence sur 20 bits, puis les
  // canaux, la résolution, et le nombre total d'échantillons sur 36 bits, zéro s'il est inconnu.
  const d = 8;
  if (o.length < d + 18 || (o[4] & 0x7f) !== 0) return null;
  const frequence = (o[d + 10] << 12) | (o[d + 11] << 4) | (o[d + 12] >> 4);
  const bas = ((o[d + 14] << 24) | (o[d + 15] << 16) | (o[d + 16] << 8) | o[d + 17]) >>> 0;
  const echantillons = (o[d + 13] & 0x0f) * 2 ** 32 + bas;
  return echantillons > 0 ? { echantillons, frequence } : null;
}

/** La longueur que l'en-tête annonce, ou null quand le format ne la porte pas ou qu'on ne sait pas la lire. */
export function longueurDeLEnTete(octets: ArrayBuffer): LongueurDeLEnTete | null {
  const o = new Uint8Array(octets);
  if (o.length < 12) return null;
  const v = new DataView(octets);
  const tete = texte(o, 0, 4), forme = texte(o, 8, 4);
  let l: LongueurDeLEnTete | null = null;
  if ((tete === "RIFF" || tete === "RF64") && forme === "WAVE") l = wav(o, v, tete === "RF64");
  else if (tete === "FORM" && (forme === "AIFF" || forme === "AIFC")) l = aiff(o, v);
  else if (tete === "fLaC") l = flac(o);
  return l && l.frequence > 0 && Number.isFinite(l.echantillons) ? l : null;
}

// ═══ LES MOTS ═══

/** Un nombre à une décimale au plus, avec la virgule en français. */
function decimal(x: number): string {
  const s = String(Math.round(x * 10) / 10);
  return langueCourante() === "fr" ? s.replace(".", ",") : s;
}

/** Une fréquence en kHz : « 44,1 », « 48 ». */
export const kHz = (frequence: number): string => decimal(frequence / 1000);

/**
 * Une durée à la minute : « 1 h 41 min », « 46 min ».
 *
 * LA BORNE S'ARRONDIT VERS LE BAS ET LE FICHIER VERS LE HAUT : un fichier qui la dépasse de quelques
 * secondes ne doit pas s'afficher égal à elle. Sous la minute, des secondes à une décimale.
 */
export function dureeLisible(secondes: number, arrondi: "bas" | "haut"): string {
  if (secondes < 60) return `${decimal(secondes)} s`;
  const minutes = arrondi === "bas" ? Math.floor(secondes / 60) : Math.ceil(secondes / 60);
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

/** La plus longue durée décodable à cette fréquence, arrondie vers le bas. */
export const dureeDecodable = (frequence: number): string => dureeLisible(ECHANTILLONS_DECODABLES / frequence, "bas");

// ═══ LA GARDE ═══

/**
 * Le refus d'un fichier trop long pour être décodé, dans la langue de l'interface, ou null.
 *
 * `frequenceDuDecodeur` est celle du contexte qui décodera : c'est elle qui fixe la longueur du son
 * rendu, et donc ce que le décodeur compte.
 */
export function refusDeLongueur(octets: ArrayBuffer, frequenceDuDecodeur: number): string | null {
  const l = longueurDeLEnTete(octets);
  if (!l) return null;
  const rendus = Math.ceil((l.echantillons * frequenceDuDecodeur) / l.frequence);
  if (rendus <= ECHANTILLONS_DECODABLES) return null;
  return traduire("erreur.decodage.trop_long_var_0_var_1_var_2",
    dureeLisible(l.echantillons / l.frequence, "haut"), dureeDecodable(frequenceDuDecodeur), kHz(frequenceDuDecodeur));
}

/** Lève le refus d'un fichier trop long, avant que `decodeAudioData` ne le refuse sans le dire. */
export function verifierLongueurDecodable(octets: ArrayBuffer, frequenceDuDecodeur: number): void {
  const refus = refusDeLongueur(octets, frequenceDuDecodeur);
  if (refus) throw new Error(refus);
}
