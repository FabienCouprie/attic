// ui/prises.ts — Une prise enregistrée depuis un nœud est écrite sur le disque, et le nœud garde son chemin.
//
// LE DÉFAUT, RELEVÉ PAR LA REVUE DU PROGRAMME ET MESURÉ LE 2026-12-12. La prise au micro de
// « Enregistreur », comme celle de « Capture système audio », ne vivait que dans la mémoire de la
// fenêtre, sous la forme d'un `Blob`. Le projet `.json` ne l'écrivait pas, la séance reprise au
// lancement suivant non plus, et rien ne le disait : rouvert puis lancé, le nœud tombait en « Aucun
// enregistrement. », comme si l'on n'avait jamais enregistré. Seul l'export `.attic` l'emportait.
//
// CE QUE FABIEN A DÉCIDÉ, le 2026-12-12 : la prise est écrite DÈS L'ARRÊT DE L'ENREGISTREMENT, telle
// que l'enregistreur du navigateur la rend (WebM/Opus, 16,2 Ko par seconde mesurés), dans le dossier
// `prises` du dossier de travail. Le nœud garde son chemin, `enregistrementChemin`, que le projet et
// la séance reprise écrivent comme tout réglage, et l'ouverture la relit de là
// (`ui/rechargerFichiers.ts`). Une prise remplacée par une nouvelle reste sur le disque : rien n'est
// effacé. Une écriture refusée se dit tout de suite, et une prise introuvable à l'ouverture se dit
// dans le rapport de chargement.
//
// POURQUOI DÈS L'ARRÊT, ET NON À L'ENREGISTREMENT DU PROJET : la prise est alors gardée avant même
// que le projet ait un fichier, par la séance reprise, et un plantage juste après la prise ne la perd
// plus. Le `.json` reste léger : il ne porte que le chemin.

import { traduire } from "../i18n";

/** Le sous-dossier du dossier de travail où vont les prises. */
export const DOSSIER_DES_PRISES = "prises";

/** Ce que ce module demande au pont d'Electron. */
export interface PontDesPrises {
  ecrireFichier?: (chemin: string, donnees: Uint8Array) => Promise<unknown>;
  obtenirRepertoireTravail?: () => Promise<unknown>;
}

/**
 * Les types que l'enregistreur du navigateur rend, et l'extension de chacun ; dans les deux sens.
 *
 * ET LE MIDI, depuis le 2026-12-13 : la performance d'une « Capture MIDI » est écrite à l'arrêt comme
 * une prise au micro, décidé par Fabien (V2). Elle ne vivait qu'en mémoire.
 */
const EXTENSIONS: readonly [string, string][] = [
  ["audio/webm", "webm"], ["audio/ogg", "ogg"], ["audio/wav", "wav"], ["audio/mp4", "m4a"], ["audio/mpeg", "mp3"],
  ["audio/midi", "mid"],
];

/** L'extension d'une prise d'après son type, paramètres de codec écartés ; `bin` pour un type inconnu. */
export function extensionDeLaPrise(type: string): string {
  const base = type.split(";")[0].trim().toLowerCase();
  return EXTENSIONS.find(([t]) => t === base)?.[1] ?? "bin";
}

/** Le type d'une prise relue d'après son extension ; vide pour une extension inconnue. */
export function typeDeLaPrise(chemin: string): string {
  const ext = chemin.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSIONS.find(([, e]) => e === ext)?.[0] ?? "";
}

/**
 * Le nom du fichier d'une prise : l'instant, en temps universel, puis le nœud.
 *
 * L'INSTANT AU MILLIÈME, pour que deux prises du même nœud ne s'écrasent pas : une prise remplacée
 * reste sur le disque, décidé par Fabien. L'identifiant ne garde que ce qu'un nom de fichier admet
 * partout.
 */
export function nomDeLaPrise(idNoeud: string, quand: Date, type: string): string {
  const instant = quand.toISOString().replace(/[:.]/g, "-");
  const id = idNoeud.replace(/[^A-Za-z0-9_-]/g, "_") || "noeud";
  return `prise-${instant}-${id}.${extensionDeLaPrise(type)}`;
}

/** Le chemin de la prise sous le dossier de travail, avec le séparateur que ce dossier emploie. */
export function cheminDeLaPrise(dossier: string, nom: string): string {
  const sep = dossier.includes("\\") ? "\\" : "/";
  return `${dossier.replace(/[\\/]+$/, "")}${sep}${DOSSIER_DES_PRISES}${sep}${nom}`;
}

/**
 * Ce qu'est devenue l'écriture d'une prise : son chemin, le chemin refusé, ou l'absence de disque.
 *
 * SANS PONT, IL N'Y A PAS DE DISQUE : c'est le mode web, où aucun fichier posé sur un nœud n'a de
 * chemin non plus. Ce n'est pas un refus, et rien ne se dit.
 */
export type IssueDeLaPrise = { chemin: string } | { refus: string } | { sansDisque: true };

let dernierInstant = 0;

/**
 * Maintenant, mais jamais deux fois le même millième dans la séance.
 *
 * DEUX PRISES DU MÊME MILLIÈME AURAIENT LE MÊME NOM, et l'écriture la plus lente écraserait l'autre
 * sur le disque, sous le chemin que porte le nœud. Trouvé par `ui/hooks/prise-au-micro.test.ts`,
 * qui refait une prise pendant que la première s'écrit.
 */
export function instantNeuf(): Date {
  dernierInstant = Math.max(Date.now(), dernierInstant + 1);
  return new Date(dernierInstant);
}

/** Écrit la prise sous le dossier de travail réglé, ou celui que le pont donne par défaut. */
export async function garderLaPrise(
  api: PontDesPrises | undefined, blob: Blob, dossierRegle: string, idNoeud: string, quand = instantNeuf(),
): Promise<IssueDeLaPrise> {
  if (!api?.ecrireFichier) return { sansDisque: true };
  let dossier = dossierRegle;
  if (!dossier) {
    try { dossier = String((await api.obtenirRepertoireTravail?.()) ?? ""); } catch { dossier = ""; }
  }
  if (!dossier) return { refus: DOSSIER_DES_PRISES };
  const chemin = cheminDeLaPrise(dossier, nomDeLaPrise(idNoeud, quand, blob.type));
  try {
    const ecrit = await api.ecrireFichier(chemin, new Uint8Array(await blob.arrayBuffer()));
    return ecrit ? { chemin: String(ecrit) } : { refus: chemin };
  } catch {
    return { refus: chemin };
  }
}

type NoeudAPrise = { id: string; data: Record<string, unknown> };

/** Les deux champs d'une prise : celui qui la porte, celui qui garde son chemin. */
export interface ChampsDeLaPrise { porte: string; chemin: string }

/** La prise au micro ; la performance d'une Capture MIDI passe `midiFichier` et `midiChemin`. */
export const PRISE_AU_MICRO: ChampsDeLaPrise = { porte: "enregistrementBlob", chemin: "enregistrementChemin" };

/**
 * Les nœuds, celui qui porte ENCORE cette prise recevant son chemin.
 *
 * L'ÉCRITURE PREND DU TEMPS, et l'on a pu refaire la prise entre-temps : le chemin d'une prise
 * remplacée ne doit pas se poser sur la nouvelle, qu'il ferait relire à la place d'elle à
 * l'ouverture. Un nœud qui ne porte plus ce `Blob` est donc rendu tel quel.
 */
export function avecLeCheminDeLaPrise<N extends NoeudAPrise>(
  noeuds: N[], id: string, blob: Blob, chemin: string, champs: ChampsDeLaPrise = PRISE_AU_MICRO,
): N[] {
  return noeuds.map((n) => (n.id === id && n.data[champs.porte] === blob
    ? { ...n, data: { ...n.data, [champs.chemin]: chemin } }
    : n));
}

/** Ce qu'on dit d'une prise que le disque a refusée. */
export function messagePriseNonEcrite(issue: { refus: string }): string {
  return traduire("prise.nonEcrite", issue.refus);
}

// LES PRISES QU'UNE OUVERTURE N'A PAS RETROUVÉES se disent avec tous les fichiers d'un nœud, depuis
// le 2026-12-13 : voir `fichiersIntrouvables` et `rapportDeLaSeance` dans `ui/fichiers-relus.ts`.
