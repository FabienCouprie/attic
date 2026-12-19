// audio/aiff.ts — Lire un AIFF, que le navigateur refuse.
//
// POURQUOI. Attic annonçait l'AIFF à quatre endroits, l'« Entrée audio », les fichiers lâchés sur le
// canevas, le début de collection et la lecture de la fréquence, et ne savait l'ouvrir nulle part :
// `decodeAudioData` ne connaît pas ce format. MESURÉ le 2026-12-19 dans Electron 43.9.2, sur un même
// son de 4 410 échantillons : le WAV se décode, l'AIFF en 16 et en 24 bits et l'AIFF-C en `NONE`,
// `sowt` et `fl32` sont refusés, « Unable to decode audio data ». Décidé par Fabien ce jour-là : les
// lire vraiment.
//
// CE QU'EST CE FORMAT. Des blocs comme un WAV, mais grand-boutistes. `COMM` dit les canaux, le nombre
// d'échantillons, leur taille en bits et la fréquence ; `SSND` porte le son, derrière huit octets dont
// les quatre premiers sont un décalage. Un AIFF-C ajoute à `COMM` quatre lettres, sa compression :
// `NONE` et `twos` sont l'AIFF ordinaire, `sowt` le même en petit-boutiste (ce que macOS écrit),
// `in24` et `in32` des entiers, et `fl32` et `fl64` des flottants. Les compressions véritables
// (`ima4`, `MAC3`, `ulaw`…) ne se lisent pas, et le message les nomme.
//
// L'ÉCHELLE EST CELLE QUE LE NAVIGATEUR DONNE AU WAV : l'entier divisé par sa pleine échelle
// négative, 32 768 en 16 bits. Le même son en WAV et en AIFF donne donc le même tampon, échantillon
// pour échantillon, et un test le tient.
//
// LA FRÉQUENCE VIENT DE L'APPELANT, qui l'a déjà lue par `frequenceDuFichier` : le flottant de 80 bits
// n'est pas relu ici une troisième fois.

import { Respiration } from "../core/respirer";
import { traduire } from "../i18n";

const texte = (o: Uint8Array, a: number, n: number): string => String.fromCharCode(...o.subarray(a, a + n));

/** Ces octets sont-ils un AIFF ou un AIFF-C ? Seul l'en-tête compte, jamais le nom du fichier. */
export function estAiff(octets: ArrayBuffer): boolean {
  if (octets.byteLength < 12) return false;
  const o = new Uint8Array(octets, 0, 12), forme = texte(o, 8, 4);
  return texte(o, 0, 4) === "FORM" && (forme === "AIFF" || forme === "AIFC");
}

/** Comment lire un échantillon : sa place en octets, et sa valeur entre -1 et 1. */
interface Codage {
  octets: number;
  lire: (v: DataView, p: number) => number;
}

/** Un entier signé de un à quatre octets, ramené à sa pleine échelle. `pb` : petit-boutiste. */
function entier(octets: number, pb: boolean): Codage {
  if (octets === 1) return { octets, lire: (v, p) => v.getInt8(p) / 128 };
  if (octets === 2) return { octets, lire: (v, p) => v.getInt16(p, pb) / 32768 };
  if (octets === 4) return { octets, lire: (v, p) => v.getInt32(p, pb) / 2147483648 };
  // Trois octets : les deux de poids fort portent le signe, le troisième complète.
  return pb
    ? { octets, lire: (v, p) => (v.getInt16(p + 1, true) * 256 + v.getUint8(p)) / 8388608 }
    : { octets, lire: (v, p) => (v.getInt16(p, false) * 256 + v.getUint8(p + 2)) / 8388608 };
}

const FLOTTANT_32: Codage = { octets: 4, lire: (v, p) => v.getFloat32(p, false) };
const FLOTTANT_64: Codage = { octets: 8, lire: (v, p) => v.getFloat64(p, false) };

/** Le codage d'une compression d'AIFF-C et d'une taille en bits, ou null si Attic ne le lit pas. */
function codageDe(compression: string, bits: number): Codage | null {
  if (compression === "fl32" || compression === "FL32") return FLOTTANT_32;
  if (compression === "fl64" || compression === "FL64") return FLOTTANT_64;
  if (compression === "in24") return entier(3, false);
  if (compression === "in32") return entier(4, false);
  // Les deux mêmes à l'envers, octets et lettres : ce que libsndfile écrit en petit-boutiste.
  if (compression === "42n1") return entier(3, true);
  if (compression === "23ni") return entier(4, true);
  // Un échantillon de 12 ou de 20 bits occupe deux ou trois octets pleins, calé à gauche.
  const place = Math.ceil(bits / 8);
  if (place < 1 || place > 4) return null;
  if (compression === "NONE" || compression === "twos") return entier(place, false);
  if (compression === "sowt") return entier(place, true);
  return null;
}

/** Ce que les blocs d'un AIFF disent de son contenu. */
interface Blocs {
  canaux: number;
  echantillons: number;
  bits: number;
  compression: string;
  /** Le premier octet du son, et le nombre d'octets de son vraiment présents. */
  debut: number;
  taille: number;
}

function lireBlocs(octets: ArrayBuffer): Blocs | null {
  const o = new Uint8Array(octets), v = new DataView(octets);
  const aifc = texte(o, 8, 4) === "AIFC";
  let comm: Omit<Blocs, "debut" | "taille"> | null = null;
  let debut = -1, taille = 0;
  for (let p = 12; p + 8 <= o.length; ) {
    const id = texte(o, p, 4), n = v.getUint32(p + 4, false), d = p + 8;
    if (id === "COMM" && d + (aifc ? 22 : 18) <= o.length) {
      comm = {
        canaux: v.getUint16(d, false),
        echantillons: v.getUint32(d + 2, false),
        bits: v.getUint16(d + 6, false),
        compression: aifc ? texte(o, d + 18, 4) : "NONE",
      };
    } else if (id === "SSND" && d + 8 <= o.length) {
      debut = d + 8 + v.getUint32(d, false);
      // UN EN-TÊTE PEUT ANNONCER PLUS QU'IL N'Y A, un enregistrement coupé laissant sa taille
      // d'avance : on ne lit que ce qui est là, comme pour un WAV.
      taille = Math.min(d + n, o.length) - debut;
    }
    p = d + n + (n % 2);
  }
  return comm && debut >= 0 && taille > 0 ? { ...comm, debut, taille } : null;
}

/** Échantillons écrits entre deux occasions de rendre la main à l'interface. */
const PAS = 1 << 16;

/**
 * Le tampon d'un AIFF, à la fréquence donnée, celle de son en-tête.
 *
 * PAR TRANCHES, en rendant la main : le décodeur du navigateur travaille hors du fil de l'interface,
 * celui-ci non, et une heure de stéréo le tiendrait plusieurs secondes d'affilée.
 */
export async function decoderAiff(octets: ArrayBuffer, frequence: number | null): Promise<AudioBuffer> {
  const b = lireBlocs(octets);
  if (!b || b.canaux < 1 || !frequence) throw new Error(traduire("erreur.aiff.illisible"));
  const codage = codageDe(b.compression, b.bits);
  if (!codage) throw new Error(traduire("erreur.aiff.codage_var_0", b.compression === "NONE" ? `${b.bits} bits` : b.compression.trim()));
  const trame = codage.octets * b.canaux;
  const longueur = Math.min(b.echantillons, Math.floor(b.taille / trame));
  if (longueur < 1) throw new Error(traduire("erreur.aiff.illisible"));
  const tampon = new AudioBuffer({ numberOfChannels: b.canaux, length: longueur, sampleRate: frequence });
  const voies = Array.from({ length: b.canaux }, (_, c) => tampon.getChannelData(c));
  const v = new DataView(octets, b.debut);
  const souffle = new Respiration();
  for (let i = 0; i < longueur; i += PAS) {
    const fin = Math.min(longueur, i + PAS);
    for (let c = 0; c < b.canaux; c++) {
      const voie = voies[c];
      for (let j = i, p = i * trame + c * codage.octets; j < fin; j++, p += trame) voie[j] = codage.lire(v, p);
    }
    await souffle.tour();
  }
  return tampon;
}
