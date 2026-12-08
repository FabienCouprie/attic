// plugins/fusion-dossier-soundfont-lecture.ts — Les fichiers .sf2 d'un dossier et de ses sous-dossiers, lus pour une fusion.
//
// CE QUE LA LECTURE TRANCHE, décisions de Fabien du 2026-12-08 :
//  · UN FICHIER ILLISIBLE est écarté et nommé, et la fusion continue avec les autres. Il l'est s'il ne
//    se lit pas du disque, si la fusion ne sait pas lire ses tables (`rangsDuFichier`), ou si le
//    lecteur de rendu ne sait pas l'analyser (`analyserSF2`) : un fichier que le rendu refuse ferait
//    refuser la relecture du résultat entier, au lieu de lui seul.
//  · UN FICHIER IDENTIQUE OCTET POUR OCTET à un fichier déjà lu n'entre qu'une fois. Le dossier de
//    validation en porte cinq paires, le même `.sf2` rangé dans deux sous-dossiers : les réunir deux
//    fois doublerait leurs échantillons, et déplacerait la copie vers une autre banque pour rien.
//
// L'ORDRE EST CELUI DES CHEMINS RELATIFS, trié ici et en français, quel que soit celui que rend le pont :
// c'est lui qui décide quel fichier tient un rang le premier, et deux machines doivent en décider de
// même (la raison est celle de `corpus-dossier.ts`).

import { langueCourante } from "../i18n";
import { Respiration } from "../core/respirer";
import { analyserSF2 } from "../audio/soundfont";
import { rangsDuFichier } from "../audio/sf2-fusion-octets";
import type { PresetLu } from "../audio/sf2-fusion-dossier";
import { octetsLus } from "./partition-source";

const en = () => langueCourante() === "en";

/** Ce que le nœud demande au pont de l'application de bureau. */
export interface PontDuDossier {
  lireDossier: (chemin: string, options: { extensions: string[]; recursif: boolean }) => Promise<Array<{ nom: string; chemin: string; relatif?: string }> | null>;
  lireBinaire: (chemin: string) => Promise<unknown>;
  ecrireFichier: (chemin: string, donnees: unknown) => Promise<unknown>;
}

/** Un fichier gardé pour la fusion : son chemin sous le dossier, ses octets et ses presets. */
export interface FichierRetenu { relatif: string; octets: ArrayBuffer; presets: PresetLu[] }

/** Un fichier du dossier, dans l'ordre des chemins : gardé, identique à un autre, ou illisible. */
export type FichierLu =
  | { relatif: string; retenu: FichierRetenu }
  | { relatif: string; identiqueA: string }
  | { relatif: string; illisible: string };

/** Deux fichiers de mêmes octets. */
function memesOctets(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** Ce qu'un fichier lu du disque devient : gardé, ou illisible avec sa raison. */
function examiner(relatif: string, reponse: unknown): FichierLu {
  const d = octetsLus(reponse);
  if (!d) return { relatif, illisible: en() ? "cannot be read" : "ne se lit pas" };
  const octets = d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) as ArrayBuffer;
  try {
    const presets = rangsDuFichier(octets);
    analyserSF2(octets);
    return { relatif, retenu: { relatif, octets, presets } };
  } catch (e) {
    return { relatif, illisible: (e as Error).message };
  }
}

/**
 * Les fichiers `.sf2` du dossier et de ses sous-dossiers, lus dans l'ordre de leurs chemins, en
 * rendant la main entre deux fichiers ; `null` si le dossier ne se lit pas.
 */
export async function lireDossierSF2(api: PontDuDossier, dossier: string, progres?: (texte: string) => void): Promise<FichierLu[] | null> {
  const liste = await api.lireDossier(dossier, { extensions: [".sf2"], recursif: true });
  if (!Array.isArray(liste)) return null;
  const fichiers = liste
    .map((f) => ({ relatif: f.relatif ?? f.nom, chemin: f.chemin }))
    .sort((a, b) => a.relatif.localeCompare(b.relatif, "fr"));
  const lus: FichierLu[] = [];
  const souffle = new Respiration();
  for (const [k, f] of fichiers.entries()) {
    progres?.(`${k + 1}/${fichiers.length} · ${f.relatif}`);
    const lu = examiner(f.relatif, await api.lireBinaire(f.chemin));
    const deja = "retenu" in lu
      ? lus.find((l): l is Extract<FichierLu, { retenu: FichierRetenu }> => "retenu" in l && memesOctets(l.retenu.octets, lu.retenu.octets))
      : undefined;
    lus.push(deja ? { relatif: f.relatif, identiqueA: deja.relatif } : lu);
    await souffle.tour();
  }
  return lus;
}
