// audio/ecrire-metadonnees.ts — L'entrée unique de l'écriture des métadonnées textuelles.
//
// Le format est reconnu et validé par le même lecteur que « Métadonnées audio » ; un fichier qu'il
// refuse est refusé de la même façon ici. Les champs reconnus dans le texte sont ensuite filtrés
// selon ce que le conteneur sait porter : un champ sans destination pour ce format laisse le fichier
// intact plutôt que de prétendre l'avoir écrit.

import { ecrireMetadonneesMp3 } from "./ecrire-metadonnees-id3";
import { ecrireMetadonneesWav } from "./ecrire-metadonnees-wav";
import { champsApplicables, lireChampsMetadonnees } from "./metadonnees-champs";
import { lireMetadonneesAudio } from "./metadonnees-fichier";

export interface ResultatEcritureMetadonnees {
  format: "WAV" | "MP3";
  octets: Uint8Array;
  /** Les clés canoniques des champs réellement écrits. */
  champs: string[];
}

async function versOctets(source: Blob | Uint8Array | ArrayBuffer): Promise<Uint8Array> {
  if (source instanceof Uint8Array) return source;
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  return new Uint8Array(await source.arrayBuffer());
}

/** Écrit les métadonnées textuelles de `texte` dans un WAV ou un MP3, audio inchangé. */
export async function ecrireMetadonneesAudio(
  source: Blob | Uint8Array | ArrayBuffer, texte: string,
): Promise<ResultatEcritureMetadonnees> {
  const octets = await versOctets(source);
  const lues = await lireMetadonneesAudio(octets);
  const champs = champsApplicables(lues.format, lireChampsMetadonnees(texte));
  if (champs.size === 0) return { format: lues.format, octets, champs: [] };
  const ecrits = lues.format === "WAV"
    ? ecrireMetadonneesWav(octets, champs)
    : ecrireMetadonneesMp3(octets, champs);
  return { format: lues.format, octets: ecrits, champs: [...champs.keys()] };
}
