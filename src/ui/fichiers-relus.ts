// ui/fichiers-relus.ts — Où un fichier posé sur un nœud garde son chemin, et ce qu'une ouverture n'a pas retrouvé.
//
// DEUX FAÇONS DE GARDER UN CHEMIN, et ce module est le seul à les connaître toutes les deux. Sept
// fiches ont un réglage « Chemin » caché, qui est le chemin du fichier chargé : l'« Entrée audio »,
// les « Métadonnées audio », « Écrire les métadonnées », le « Lecteur MIDI », l'« Entrée image », le
// « Lecteur SVG » et l'« Entrée PDF ». Les autres gardent le leur dans le champ de chemin de son genre, `chemin` dans
// `core/saisies.ts` : l'échantillon d'un Sampler, la réponse impulsionnelle, le patch Pure Data, le
// modèle, la performance d'une Capture MIDI, la prise au micro.
//
// LE SAMPLER PERSONNALISÉ RECEVAIT UN RÉGLAGE « CHEMIN » QUE SA FICHE NE DÉCLARE PAS : le geste de
// chargement l'écrivait sur tout nœud. Mesuré le 2026-12-12, l'ouverture le disait alors « réglage
// perdu » sans rien dire de l'échantillon, qu'elle ne relisait pas. Fabien a décidé (V1) que le chemin
// et le nom sont gardés et relus, et que ce réglage n'est plus écrit ; un projet ancien qui le porte
// le voit passer dans `audioChemin` à l'ouverture (`HERITAGES_DU_CHEMIN`).
//
// ET CE QUI N'EST PAS RETROUVÉ SE DIT (V3), à l'ouverture d'un fichier comme à la reprise de la
// séance : tout fichier que le nœud nomme sans le porter, par `core/fichier-nomme.ts`. La prise au
// micro le disait seule depuis la PR #632.
import { trouverMeta } from "../core";
import { GENRES_A_FICHIER, GENRES_DE_SAISIE } from "../core/saisies";
import { fichierEnClair, fichierNommeAbsent } from "../core/fichier-nomme";
import { perteAuChargementVide, rapportDuChargement, rienDePerduAuChargement } from "../core/format-projet";
import { traduire } from "../i18n";

/** Les fiches dont le réglage « Chemin » est le chemin du fichier chargé, et le genre de ce fichier. */
export const FICHES_AU_CHEMIN: Readonly<Record<string, string>> = {
  "entree-audio": "audio", "metadonnees-audio": "audio", "ecrire-metadonnees-audio": "audio",
  "effacer-metadonnees-audio": "audio",
  "lecteur-midi": "midi", "entree-image": "image", "lecteur-svg": "svg", "entree-pdf": "pdf",
};

/**
 * Les fiches qui ont reçu un réglage « Chemin » sans le déclarer, et le genre où il passe.
 *
 * Le seul cas relevé : le Sampler personnalisé, chargé par la même vue que l'« Entrée audio ».
 */
export const HERITAGES_DU_CHEMIN: Readonly<Record<string, string>> = { "sampler-personnalise": "audio" };

/**
 * Les fiches dont un réglage nommait le fichier chargé avant que son genre garde son nom, et ce genre.
 *
 * Mesuré le 2026-12-13 (H3) : un projet Pure Data enregistré avant ce jour ne garde son patch que dans
 * « Patch » (« synth.pd@1797120000000 ») ; l'ouverture n'en disait rien.
 */
export const NOMS_AU_REGLAGE: Readonly<Record<string, { genre: string; reglage: string }>> = {
  "pure-data": { genre: "pureData", reglage: "Patch" },
};

type Data = Record<string, unknown> | undefined;

/** Le réglage qui nommait le fichier de ce genre sur ce nœud, s'il en a un ; vide sinon. */
export function nomRegle(data: Data, genre: string): string {
  const r = NOMS_AU_REGLAGE[String(data?.ficheId ?? "")];
  if (r?.genre !== genre) return "";
  const v = (data?.parametres as Record<string, unknown> | undefined)?.[r.reglage];
  return typeof v === "string" ? v : "";
}

/** Le réglage « Chemin » d'un nœud, s'il est celui de son fichier de ce genre ; vide sinon. */
export function cheminRegle(data: Data, genre: string): string {
  if (FICHES_AU_CHEMIN[String(data?.ficheId ?? "")] !== genre) return "";
  const c = (data?.parametres as Record<string, unknown> | undefined)?.Chemin;
  return typeof c === "string" ? c : "";
}

/** Où relire le fichier de ce genre : le champ de chemin du genre, ou le réglage « Chemin » de la fiche. */
export function cheminDuFichier(data: Data, genre: string): string {
  const champ = GENRES_DE_SAISIE[genre]?.chemin;
  const propre = champ ? data?.[champ] : undefined;
  return (typeof propre === "string" && propre) || cheminRegle(data, genre);
}

/**
 * Les champs à poser avec un fichier qu'on vient de choisir : son chemin, là où sa fiche le garde.
 *
 * UN FICHIER SANS CHEMIN, en mode web, EFFACE celui du fichier d'avant : sans cela, l'ouverture
 * relirait l'ancien à la place du nouveau.
 */
export function cheminAPoser(data: Record<string, any>, genre: string, chemin: string): Record<string, unknown> {
  if (FICHES_AU_CHEMIN[String(data.ficheId ?? "")] === genre) return { parametres: { ...data.parametres, Chemin: chemin } };
  const champ = GENRES_DE_SAISIE[genre]?.chemin;
  return champ ? { [champ]: chemin || undefined } : {};
}

/** Le nœud d'un projet ancien, son réglage « Chemin » non déclaré passé dans le champ de son genre. */
export function avecLeCheminHerite<N extends { data?: Record<string, any> }>(n: N): N {
  const genre = HERITAGES_DU_CHEMIN[String(n.data?.ficheId ?? "")];
  const champ = genre ? GENRES_DE_SAISIE[genre]?.chemin : undefined;
  const chemin = n.data?.parametres?.Chemin;
  if (!champ || typeof chemin !== "string" || n.data?.[champ]) return n;
  const { Chemin: _ancien, ...parametres } = n.data!.parametres;
  return { ...n, data: { ...n.data, parametres, ...(chemin ? { [champ]: chemin } : {}) } };
}

type NoeudLu = { id: string; data?: Record<string, unknown> };

/**
 * Les fichiers qu'un graphe rouvert n'a pas retrouvés : `id (ficheId) · chemin`, ou le nom à défaut.
 *
 * ET CEUX DES SOUS-NŒUDS D'UN OUTIL, depuis le 2026-12-13 (H4) : `noeud-1 › rv (reverbe-convolution) ·
 * chemin`, le nœud de l'outil sur le canevas, puis le sous-nœud dans sa définition, à chaque niveau
 * d'imbrication. Un outil employé deux fois se dit deux fois : ses deux nœuds ont perdu le fichier. Un
 * outil qui se contient lui-même ne se parcourt qu'une fois par chemin.
 *
 * EN DEUX LISTES depuis le 2026-12-13 (R2), aux noms des natures de `PerteAuChargement` : ceux que le
 * projet désigne par un chemin, et ceux qu'il ne connaît que par leur nom. Mesuré dans l'application,
 * un fichier sans chemin se disait « introuvable à son chemin », et l'on demandait de l'y replacer.
 */
export function fichiersIntrouvables(
  noeuds: readonly NoeudLu[], outil: (ficheId: string) => { sousNoeuds: readonly NoeudLu[] } | undefined = trouverMeta,
): { medias: string[]; nomsSeuls: string[] } {
  const manquants = { medias: [] as string[], nomsSeuls: [] as string[] };
  const parcourir = (liste: readonly NoeudLu[], avant: string, vus: ReadonlySet<string>) => {
    for (const n of liste) {
      const ficheId = String(n.data?.ficheId ?? "?");
      for (const g of GENRES_A_FICHIER) {
        const absent = fichierNommeAbsent(n.data, g.genre, cheminRegle(n.data, g.genre), nomRegle(n.data, g.genre));
        if (absent) (absent.chemin ? manquants.medias : manquants.nomsSeuls).push(`${avant}${n.id} (${ficheId}) · ${fichierEnClair(absent)}`);
      }
      const interieur = vus.has(ficheId) ? undefined : outil(ficheId);
      if (interieur) parcourir(interieur.sousNoeuds, `${avant}${n.id} › `, new Set([...vus, ficheId]));
    }
  };
  parcourir(noeuds, "", new Set());
  return manquants;
}

/**
 * Le rapport de la séance reprise au démarrage, quand un fichier n'a pas été retrouvé ; vide sinon.
 *
 * LE MÊME RAPPORT QUE L'OUVERTURE D'UN FICHIER, `rapportDuChargement` du cœur, sous un titre qui dit
 * la séance et non un fichier. Les autres natures ne se calculent pas à la reprise : la séance a été
 * écrite par cette version, avec ses fiches. `ecartes` : les nœuds et les câbles abîmés que la reprise
 * n'a pas pu tenir, depuis le 2026-12-20 (`ui/projet-lu.ts`).
 */
export function rapportDeLaSeance(
  noeuds: readonly { id: string; data?: Record<string, unknown> }[], ecartes?: { noeuds: string[]; aretes: string[] },
): string {
  const perte = { ...perteAuChargementVide(), ...ecartes };
  const { medias, nomsSeuls } = fichiersIntrouvables(noeuds);
  perte.medias.push(...medias);
  perte.nomsSeuls.push(...nomsSeuls);
  if (rienDePerduAuChargement(perte)) return "";
  const nombre = (cle: string) => (n: number) => traduire(cle).replace("{nb}", String(n));
  const detail = rapportDuChargement(perte, {
    format: () => "", fiches: nombre("chargement.fichesInconnues"), reglages: nombre("chargement.reglagesPerdus"),
    aretes: nombre("chargement.aretesRejetees"), medias: nombre("chargement.fichiersIntrouvables"),
    nomsSeuls: nombre("chargement.fichiersNomSeul"), noeuds: nombre("chargement.noeudsAbimes"),
  });
  return `${traduire("chargement.titreSeance")}\n\n${detail}`;
}
