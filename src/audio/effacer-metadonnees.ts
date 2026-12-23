// audio/effacer-metadonnees.ts — L'entrée unique de l'effacement des métadonnées d'un WAV ou d'un MP3.
//
// LE FORMAT EST RECONNU PAR LE LECTEUR DE « MÉTADONNÉES AUDIO », et un fichier qu'il refuse est
// refusé ici de la même façon, par une `ErreurMetadonnees` dont le code nomme la cause : un FLAC, un
// OGG ou un AIFF n'est jamais rendu tel quel comme s'il avait été nettoyé.
//
// CE QUI EST GARDÉ ET CE QUI PART a été tranché par Fabien le 2026-12-22 :
// - un WAV ne garde que `fmt `, `data`, `fact` et `ds64` ; les repères et les boucles (`cue `,
//   `smpl`, `inst`, `acid`, `plst`) partent aussi, sauf si `garderReperes` est vrai ;
// - un MP3 perd toutes ses étiquettes, en tête comme en fin, et garde sa trame Xing/Info, dont
//   l'en-tête LAME ne conserve que ce que le décodeur emploie pour rendre le même son : le nombre de
//   trames, la table de recherche, le délai et le bourrage de l'encodeur.
// Les octets du son ne changent jamais : le bloc `data` d'un WAV et les trames d'un MP3 sont
// recopiés tels quels, et les tests le tiennent octet pour octet.

import { effacerMetadonneesMp3 } from "./effacer-metadonnees-mp3";
import { effacerMetadonneesWav } from "./effacer-metadonnees-wav";
import { lireMetadonneesAudio } from "./metadonnees-fichier";

/** Ce que l'effacement a ôté d'un fichier. */
export interface Retrait {
  /**
   * Le nom du bloc ou de l'étiquette, tel que le format l'écrit : `LIST/INFO`, `bext`, `ID3v2.4`,
   * `APEv2`, `LAME`… `#tete` et `#fin` désignent des octets qui n'appartiennent à aucun bloc.
   */
  bloc: string;
  /** Les octets retirés du fichier ; pour un bloc gardé (`partiel`), ceux qui y ont changé. */
  octets: number;
  /** Le bloc reste dans le fichier, seuls certains de ses champs ont été effacés. */
  partiel?: boolean;
}

export interface OptionsEffacement {
  /** Garder les repères et les boucles d'un WAV : `cue `, `smpl`, `inst`, `acid`, `plst`. */
  garderReperes?: boolean;
}

export interface ResultatEffacement {
  format: "WAV" | "MP3";
  octets: Uint8Array;
  retraits: Retrait[];
}

async function versOctets(source: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (source instanceof Uint8Array) return source;
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  return new Uint8Array(await source.arrayBuffer());
}

/** Efface les métadonnées d'un WAV ou d'un MP3 et rend le fichier entier, son inchangé. */
export async function effacerMetadonneesAudio(
  source: Blob | Uint8Array | ArrayBuffer, options: OptionsEffacement = {},
): Promise<ResultatEffacement> {
  const octets = await versOctets(source);
  const { format } = await lireMetadonneesAudio(octets);
  const r = format === "WAV"
    ? effacerMetadonneesWav(octets, options.garderReperes === true)
    : effacerMetadonneesMp3(octets);
  return { format, octets: r.octets, retraits: r.retraits };
}
