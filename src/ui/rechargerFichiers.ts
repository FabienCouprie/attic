// ui/rechargerFichiers.ts — Relit du disque les fichiers qu'un graphe rouvert nomme par leur chemin.
// Utilisé à l'import JSON, au restore de l'en-cours localStorage, et au collage d'une coupe venue
// d'une autre fenêtre.
//
// ELLE REND LES NŒUDS RECHARGÉS, ET N'ÉCRIT RIEN DANS CEUX QU'ON LUI PASSE. Point A6 de la revue
// d'architecture du 2026-10-31 : elle posait le fichier, son nom et son URL dans le `data` des nœuds
// reçus, et ne rendait rien. Ses trois appelants lui passaient des nœuds neufs, pas encore posés, si
// bien que l'état de React n'était jamais touché ; mais rien ne l'empêchait, et un appelant qui lui
// aurait passé les nœuds vivants les aurait modifiés sans `setNodes`, sans que rien ne le dise. Un
// nœud qui reçoit un fichier revient donc copié, lui et son `data` ; un nœud qui ne reçoit rien
// revient tel quel. Voir `rechargerFichiers.test.ts`, qui la nourrit de nœuds gelés.
//
// ELLE RELIT PAR GENRE, ET NON PAR FICHE, depuis le 2026-12-13 (décision V1 de Fabien). Elle ne
// connaissait que cinq fiches et la prise au micro : l'échantillon des deux Samplers, la réponse
// impulsionnelle, le patch Pure Data, le modèle et le PDF ne revenaient jamais, et rien ne le disait.
// Le chemin de chaque fichier est là où `ui/fichiers-relus.ts` dit que sa fiche le garde.
//
// SES URL NAISSENT PAR LE REGISTRE de `ui/urls-medias.ts`, qui les révoquera quand plus rien ne les
// tiendra. Entre deux lectures, celles déjà créées ne sont encore sur aucun nœud : le registre les
// tient pour naissantes, et n'en révoque aucune avant de l'avoir vue posée.

import { creerUrlMedia } from "./urls-medias";
import { typeImageRelue } from "../core/type-image";
import { GENRES_A_FICHIER } from "../core/saisies";
import { typeDeLaPrise } from "./prises";
import { avecLeCheminHerite, cheminDuFichier } from "./fichiers-relus";
import type { PontDesFichiers } from "../../types/canaux-des-fichiers";

export type NoeudAtelier = any;

/** Ce que le pont rend d'un fichier lu. */
type Lu = { nom: string; donnees: Uint8Array | ArrayBuffer; url?: string };

/** Le type d'un son relu : celui de l'adresse que le pont donne, sinon celui de son extension. */
function typeDuSon(lu: Lu): string {
  const duPont = lu.url?.match(/data:([^;]+);base64/)?.[1];
  if (duPont) return duPont;
  const ext = lu.nom.split(".").pop()?.toLowerCase();
  return ({ mp3: "audio/mpeg", ogg: "audio/ogg", flac: "audio/flac", webm: "audio/webm", m4a: "audio/mp4" } as Record<string, string>)[ext ?? ""] ?? "audio/wav";
}

/**
 * COMMENT CHAQUE GENRE SE RELIT : son type, et l'adresse écoutable qu'il reçoit. Le son passe par
 * `lireFichierAudio`, qui donne aussi son type ; le reste par `lireBinaire`. La prise au micro
 * revient en `Blob`, sans nom, comme l'enregistreur l'avait rendue.
 */
const RELECTURES: Readonly<Record<string, { son?: true; type?: (lu: Lu, chemin: string) => string; url?: string; blob?: true }>> = {
  audio: { son: true, url: "audioUrl" },
  midi: { type: () => "audio/midi" },
  image: { type: (lu) => typeImageRelue(lu.donnees instanceof Uint8Array ? lu.donnees : new Uint8Array(lu.donnees), lu.nom) },
  svg: { type: () => "image/svg+xml" },
  pdf: { type: () => "application/pdf" },
  reponseImpulsionnelle: {},
  modele: {},
  pureData: {},
  enregistrement: { blob: true, url: "enregistrementUrl", type: (_lu, chemin) => typeDeLaPrise(chemin) },
};

/** Les genres que ce module sait relire : `rechargerFichiers.test.ts` les compare à la table. */
export const GENRES_RELUS: readonly string[] = Object.keys(RELECTURES);

/** Ce que le disque rend au fichier de ce genre, à poser sur le `data` du nœud ; `null` sans rien. */
async function genreRelu(
  genre: string, chemin: string, api: Pick<PontDesFichiers, "lireFichierAudio" | "lireBinaire">, adresses: boolean,
): Promise<Record<string, unknown> | null> {
  const g = GENRES_A_FICHIER.find((x) => x.genre === genre);
  const r = RELECTURES[genre];
  if (!g || !r) return null;
  const lu: Lu | null = r.son ? await api.lireFichierAudio?.(chemin) : await api.lireBinaire?.(chemin);
  if (!lu) return null;
  const type = r.son ? typeDuSon(lu) : r.type?.(lu, chemin) ?? "";
  const fichier = r.blob ? new Blob([lu.donnees as BlobPart], { type }) : new File([lu.donnees as BlobPart], lu.nom, { type });
  return {
    [g.fichier]: fichier,
    ...(g.nom && !r.blob ? { [g.nom]: lu.nom } : {}),
    ...(r.url && adresses ? { [r.url]: creerUrlMedia(fichier) } : {}),
  };
}

/** Ce que la relecture pose avec chaque fichier. */
export interface OptionsRelecture {
  /**
   * Faux pour les sous-nœuds d'un outil : aucune adresse `blob:` n'est créée. La définition d'un outil
   * n'est pas une racine du registre de `ui/urls-medias.ts`, et `nettoyerNoeud` de `core/meta.ts` écarte
   * déjà toute adresse d'un sous-nœud : l'exécution lit le fichier, non son adresse.
   */
  adresses?: boolean;
  /**
   * Faux : rien n'est lu sur le disque. La séance qui a tué la page deux fois de suite en relisant ses
   * fichiers se rouvre ainsi (D23-B, voir `ui/ouverture-gardee.ts`).
   */
  relire?: boolean;
  /**
   * Les seuls chemins à lire ; tous par défaut. La relecture d'avant la passe écarte ceux que le secours
   * a sautés (D52-A, voir `ui/fichiers-revenus.ts`).
   */
  seulement?: (chemin: string) => boolean;
}

/** Les nœuds, dans le même ordre, ceux qui ont reçu un fichier étant des copies. */
export async function rechargerFichiersPersistes(
  nodes: readonly NoeudAtelier[], { adresses = true, relire = true, seulement }: OptionsRelecture = {},
): Promise<NoeudAtelier[]> {
  const api = window.api;
  // LE CHEMIN NON DÉCLARÉ D'UN PROJET ANCIEN passe d'abord à sa place, même sans pont : sans cela,
  // l'ouverture le dirait « réglage perdu ». Voir `HERITAGES_DU_CHEMIN`.
  const herites = nodes.map((n) => (n?.data?.ficheId ? avecLeCheminHerite(n) : n));
  if (!api || !relire) return herites;
  const rendus: NoeudAtelier[] = [];
  for (const n of herites) {
    let recu: Record<string, unknown> = {};
    if (n.data?.ficheId) {
      for (const { genre, fichier } of GENRES_A_FICHIER) {
        const chemin = cheminDuFichier(n.data, genre);
        if (!chemin || n.data[fichier] instanceof Blob || (seulement && !seulement(chemin))) continue;
        try {
          recu = { ...recu, ...(await genreRelu(genre, chemin, api, adresses)) };
        } catch (e) {
          console.warn(`[attic] Impossible de recharger ${chemin}`, e);
        }
      }
    }
    rendus.push(Object.keys(recu).length ? { ...n, data: { ...n.data, ...recu } } : n);
  }
  return rendus;
}
