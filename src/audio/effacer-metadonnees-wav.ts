// audio/effacer-metadonnees-wav.ts — Effacer les métadonnées d'un WAV, son recopié octet pour octet.
//
// UNE LISTE DE CE QUI RESTE, ET NON DE CE QUI PART. Un WAV peut porter n'importe quel bloc : ceux des
// normes (`LIST/INFO`, `bext`, `iXML`, `axml`, `cart`, `_PMX`…), ceux d'un logiciel (`CDif` des sons
// de Windows, les blocs de Pro Tools ou de Soundminer), et ceux qu'aucun lecteur ne connaît. Une
// liste de blocs à retirer en laisserait passer un à chaque logiciel nouveau ; celle-ci ne garde que
// ce que le son exige : `fmt `, `data`, `fact` (obligatoire hors PCM) et `ds64` (la taille d'un RF64).
// Les repères et les boucles (`cue `, `smpl`, `inst`, `acid`, `plst`) s'y ajoutent sur demande, sans
// le code du fabricant ni les données propres au fabricant que `smpl` peut porter.
//
// LES BLOCS GARDÉS LE SONT TELS QUELS, champ de taille compris : le `data` d'un RF64 garde sa taille
// 0xFFFFFFFF, que le `ds64` remplace. Un seul exemplaire de chaque est gardé, le premier, celui que
// lit un décodeur. Le seul champ réécrit est la taille du conteneur : celle du RIFF, ou celle que
// porte le `ds64` d'un RF64.
//
// LES OCTETS QUI N'APPARTIENNENT À AUCUN BLOC PARTENT AUSSI : une ID3v1 collée après la fin du RIFF,
// des restes après le dernier bloc. Un identifiant de bloc illisible (hors de l'ASCII imprimable) ou un
// bloc qui déborde du fichier marque cette fin, sauf pour `data` : des données coupées avant leur
// taille déclarée (un enregistrement interrompu) sont gardées telles qu'elles sont, et leur bloc
// prend la taille de ce qui existe.

import type { Retrait } from "./effacer-metadonnees";
import { ErreurMetadonnees } from "./metadonnees-fichier";

const ascii = (o: Uint8Array, p: number, n: number): string => {
  let s = "";
  for (let i = p; i < p + n && i < o.length; i++) s += String.fromCharCode(o[i]);
  return s;
};
const vueDe = (o: Uint8Array) => new DataView(o.buffer, o.byteOffset, o.byteLength);
const imprimable = (id: string) => id.length === 4 && [...id].every((c) => c >= " " && c <= "~");

const NECESSAIRES = new Set(["fmt ", "data", "fact", "ds64"]);
const REPERES = new Set(["cue ", "smpl", "inst", "acid", "plst"]);

interface BlocGarde {
  id: string;
  donnees: Uint8Array;
  /** Le champ de taille à écrire : celui du fichier, sauf quand le contenu a changé de longueur. */
  taille: number;
}

/** Le nom montré d'un bloc retiré : `LIST/INFO` pour une liste, l'identifiant sans ses espaces sinon. */
function nomDuBloc(id: string, o: Uint8Array, debut: number, taille: number): string {
  if (id === "LIST" && taille >= 4 && imprimable(ascii(o, debut, 4))) return `LIST/${ascii(o, debut, 4).trimEnd()}`;
  return id.trimEnd();
}

/**
 * Un `smpl` sans ce qui désigne l'appareil : le fabricant et le produit mis à zéro, et les données
 * propres au fabricant, qui suivent les boucles, ôtées. La note racine, l'accord fin, le format et le
 * décalage SMPTE et les boucles restent. Rend aussi le nombre d'octets changés ou ôtés.
 */
function nettoyerSmpl(d: Uint8Array): { donnees: Uint8Array; changes: number } {
  if (d.length < 36) return { donnees: d, changes: 0 };
  const boucles = vueDe(d).getUint32(28, true);
  const utile = Math.min(d.length, 36 + boucles * 24);
  const out = d.slice(0, utile);
  let changes = d.length - utile;
  for (const p of [0, 1, 2, 3, 4, 5, 6, 7, 32, 33, 34, 35]) {
    if (out[p] !== 0) changes++;
    out[p] = 0;
  }
  return { donnees: out, changes };
}

function assembler(tete: "RIFF" | "RF64", blocs: readonly BlocGarde[]): Uint8Array {
  let total = 12;
  for (const b of blocs) total += 8 + b.donnees.length + (b.donnees.length % 2);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) out[i] = tete.charCodeAt(i);
  v.setUint32(4, tete === "RF64" ? 0xffffffff : total - 8, true);
  for (let i = 0; i < 4; i++) out[8 + i] = "WAVE".charCodeAt(i);
  let p = 12;
  for (const b of blocs) {
    for (let i = 0; i < 4; i++) out[p + i] = b.id.charCodeAt(i);
    v.setUint32(p + 4, b.taille, true);
    out.set(b.donnees, p + 8);
    // La taille du RF64 entier vit dans les huit premiers octets du `ds64`.
    if (b.id === "ds64" && b.donnees.length >= 8) {
      v.setUint32(p + 8, (total - 8) % 2 ** 32, true);
      v.setUint32(p + 12, Math.floor((total - 8) / 2 ** 32), true);
    }
    p += 8 + b.donnees.length + (b.donnees.length % 2);
  }
  return out;
}

/** Efface les métadonnées d'un WAV ou d'un RF64 et rend le fichier entier, son inchangé. */
export function effacerMetadonneesWav(
  octets: Uint8Array, garderReperes: boolean,
): { octets: Uint8Array; retraits: Retrait[] } {
  const tete = ascii(octets, 0, 4);
  if ((tete !== "RIFF" && tete !== "RF64") || ascii(octets, 8, 4) !== "WAVE") throw new ErreurMetadonnees("wav", "entete");
  const v = vueDe(octets);
  const gardes: BlocGarde[] = [];
  const retraits: Retrait[] = [];
  const vus = new Set<string>();
  let tailleData64: number | null = null;
  let p = 12;
  while (p + 8 <= octets.length) {
    const id = ascii(octets, p, 4);
    if (!imprimable(id)) break;
    const champ = v.getUint32(p + 4, true);
    const taille = id === "data" && champ === 0xffffffff && tailleData64 !== null ? tailleData64 : champ;
    const debut = p + 8;
    const voulu = NECESSAIRES.has(id) || (garderReperes && REPERES.has(id));
    const garde = voulu && !vus.has(id);
    if (debut + taille > octets.length) {
      if (garde && id === "data") {
        gardes.push({ id, donnees: octets.subarray(debut), taille: octets.length - debut });
        vus.add(id);
        p = octets.length;
      } else if (garde) {
        throw new ErreurMetadonnees("tronque", id);
      }
      break;
    }
    const donnees = octets.subarray(debut, debut + taille);
    if (id === "ds64" && taille >= 16) tailleData64 = v.getUint32(debut + 8, true) + v.getUint32(debut + 12, true) * 2 ** 32;
    if (garde && id === "smpl") {
      const n = nettoyerSmpl(donnees);
      gardes.push({ id, donnees: n.donnees, taille: n.donnees.length });
      if (n.changes > 0) retraits.push({ bloc: "smpl", octets: n.changes, partiel: true });
    } else if (garde) {
      gardes.push({ id, donnees, taille: champ });
    }
    if (garde) vus.add(id);
    const fin = Math.min(octets.length, debut + taille + (taille % 2));
    if (!garde) retraits.push({ bloc: nomDuBloc(id, octets, debut, taille), octets: fin - p });
    p = fin;
  }
  if (p < octets.length) retraits.push({ bloc: "#fin", octets: octets.length - p });
  if (!vus.has("fmt ")) throw new ErreurMetadonnees("wav", "fmt");
  if (!vus.has("data")) throw new ErreurMetadonnees("wav", "data");
  return { octets: assembler(tete, gardes), retraits };
}
