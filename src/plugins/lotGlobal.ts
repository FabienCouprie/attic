// plugins/lotGlobal.ts — Le fichier en cours de traitement, mis à disposition des deux nœuds
// qui encadrent une boucle collection.
//
// POURQUOI CE DÉTOUR, ET IL EST LE MÊME QUE POUR LE GRAPHE. Le contrat d'exécution du cœur donne
// à un nœud ses entrées et ses paramètres, rien d'autre : il ne connaît ni le run, ni son rang
// dans une suite de runs, et ce n'est pas à lui de les connaître. Or un début de boucle collection
// a besoin de savoir QUEL fichier il doit lire à cette passe-ci, et une fin de boucle a besoin du
// nom du fichier d'origine pour nommer ce qu'elle écrit. C'est un état ambiant du domaine, posé par
// l'interface avant chaque passe et lu par les deux nœuds qui le veulent — le motif déjà en place
// dans `grapheGlobal.ts` et `soundfontGlobal.ts`.
//
// POURQUOI DES PASSES ET NON UN DÉPLIAGE. Les autres répétitions du projet — la boucle de graphe,
// l'instrument — recopient la chaîne avant l'exécution, et tous les tours vivent alors ensemble.
// C'est sans conséquence sur une note de deux secondes ; c'en est une sur un traitement par lot,
// où les fichiers font des minutes. Un morceau de trois minutes en stéréo pèse 63 Mo par nœud :
// une chaîne de quatre nœuds sur trente fichiers demanderait 7,5 Go, et le dépliage ne tient tout
// simplement pas à cette échelle. Le graphe est donc exécuté une fois PAR FICHIER, l'un après
// l'autre, et la mémoire d'une passe est rendue avant la suivante. Le coût est un peu de machinerie
// dans `useExecutionGraphe`, et le gain est un traitement par lot qui mérite son nom.

/**
 * Les deux identifiants, déclarés ICI et non dans la fiche.
 *
 * Le moteur doit reconnaître un début de boucle collection pour savoir qu'il a un lot à mener, et
 * il ne doit pas pour autant dépendre d'un fichier de plugin — c'est la règle du projet, et le
 * motif est le même que pour `grapheGlobal.ts` : l'état ambiant du domaine tient dans un module à
 * lui, que l'interface et les nœuds partagent sans se connaître.
 */
export const FICHE_LOT_DEBUT = "boucle-collection-debut";
export const FICHE_LOT_FIN = "boucle-collection-fin";
/** La fin qui rassemble toutes les passes en un seul fichier. */
export const FICHE_LOT_FIN_UN_FICHIER = "boucle-collection-fin-un-fichier";
export const FICHE_LOT_MIDI_DEBUT = "boucle-collection-midi-debut";
export const FICHE_LOT_MIDI_FIN = "boucle-collection-midi-fin";
export const FICHE_LOT_MIDI_FIN_UN_FICHIER = "boucle-collection-midi-fin-un-fichier";
export const FICHE_LOT_SEQUENCE_DEBUT = "boucle-collection-sequence-debut";
export const FICHE_LOT_SEQUENCE_FIN = "boucle-collection-sequence-fin";
export const FICHE_LOT_SEQUENCE_FIN_UN_FICHIER = "boucle-collection-sequence-fin-un-fichier";
/** Le début sans dossier : il demande un nombre de pièces, que la chaîne fabrique. */
export const FICHE_LOT_NOMBRE_DEBUT = "boucle-collection-nombre-debut";

/**
 * Les débuts de lot, un par type et un sans dossier. N'IMPORTE QUELLE FIN REFERME N'IMPORTE QUEL DÉBUT :
 * une fin ne rend rien au début, et un dossier de fichiers MIDI peut sortir en dossier de sons.
 */
export const FICHES_LOT_DEBUT: readonly string[] =
  [FICHE_LOT_DEBUT, FICHE_LOT_MIDI_DEBUT, FICHE_LOT_SEQUENCE_DEBUT, FICHE_LOT_NOMBRE_DEBUT];
export const FICHES_LOT_FIN: readonly string[] = [
  FICHE_LOT_FIN, FICHE_LOT_FIN_UN_FICHIER, FICHE_LOT_MIDI_FIN, FICHE_LOT_MIDI_FIN_UN_FICHIER,
  FICHE_LOT_SEQUENCE_FIN, FICHE_LOT_SEQUENCE_FIN_UN_FICHIER,
];

/** Un fichier de la collection, tel que l'interface Electron le décrit. */
export interface FichierDuLot {
  nom: string;
  /** Vide pour une pièce que la chaîne fabrique : aucun fichier ne la précède, et `nom` est le sien, sans extension. */
  chemin: string;
}

export interface LotCourant {
  /** Le nœud de début qui commande ce lot — de quoi invalider son cache à chaque passe. */
  debutId: string;
  /** Rang du fichier traité par cette passe, à partir de zéro. */
  index: number;
  fichiers: FichierDuLot[];
  /**
   * Les chemins que le lot a déjà écrits, en minuscules, pour repérer une collision
   * (`lot-fichier-par-passe.ts`), et qui les a écrits : quelle fin, à quel rang.
   *
   * L'AUTEUR COMPTE PARCE QU'UNE PASSE PEUT REVENIR : un réglage changé pendant le lot fait rejouer son
   * fichier, et la fin qui l'avait déjà écrit se serait refusé la place à elle-même. Voir `lot-fin.ts`.
   *
   * INDISPENSABLE DÈS QUE LE NOM SE COMMANDE PAR UN PORT. Tant que le nom venait de la source, deux
   * fichiers ne pouvaient pas s'appeler pareil — un dossier l'interdit. Un renommage, lui, peut
   * très bien rendre le même nom pour trente sources : le lot écrirait alors trente fois le même
   * fichier, n'en laisserait qu'un, et rien ne le signalerait. C'est la façon classique de perdre
   * un lot entier en croyant l'avoir traité.
   *
   * ET DEUX SOURCES QUI NE DIFFÈRENT QUE PAR L'EXTENSION donnent aussi le même nom : « air.mid » et
   * « air.musicxml » d'un même dossier.
   */
  nomsEcrits: Map<string, { noeudId: string; index: number }>;
  /**
   * Ce qu'une fin garde d'une passe à l'autre, par identifiant de nœud, pour la durée du lot : son
   * journal d'abord. Il était commun au lot, et deux fins d'un même graphe y mêlaient leurs lignes.
   *
   * UNE FIN QUI ÉCRIT UN SEUL FICHIER doit savoir, à la passe 12, où elle en est : le chemin ouvert,
   * le format fixé par le premier fichier, ce qui est déjà écrit. Le nœud ne garde rien sur lui (un
   * exécuteur n'écrit pas sur son nœud), et un état de module survivrait au lot. Le pilote crée
   * cette table au début du lot et la lâche à la fin, avec le reste.
   */
  etatsDesFins: Map<string, unknown>;
  /**
   * Ce qu'une fin fait quand le lot s'arrête, par identifiant de nœud : le pilote l'appelle à la sortie
   * du lot, avec `auBout` vrai quand toutes les passes ont tourné, faux après « Arrêter » ou une erreur.
   * UNE FIN QUI ÉCRIT UN SEUL FICHIER y clôt son fichier de travail (D73-A) : un lot arrêté sans elle
   * resterait inscrit, et se dirait coupé au lancement suivant alors qu'on l'a arrêté soi-même ; et une
   * dernière passe qui ne l'atteint pas ne lui donnerait jamais son nom. Voir `lot-un-fichier.ts`.
   */
  aLaFin: Map<string, (auBout: boolean) => Promise<unknown>>;
}

type GlobalAttic = typeof globalThis & { __attic_lot__?: LotCourant | null };

const g = globalThis as GlobalAttic;

/** Posé par le moteur avant chaque passe. `null` efface — hors lot, et dans un test. */
export function publierLot(lot: LotCourant | null): void {
  g.__attic_lot__ = lot;
}

/** Le fichier en cours, ou `null` si le graphe ne tourne pas dans une boucle collection. */
export function lotCourant(): LotCourant | null {
  return g.__attic_lot__ ?? null;
}

/** Les extensions qu'une boucle collection accepte en entrée. */
export const EXTENSIONS_AUDIO = [".wav", ".wave", ".ogg", ".mp3", ".flac", ".m4a", ".aac", ".aif", ".aiff"];
export const EXTENSIONS_MIDI = [".mid", ".midi"];
/** Une collection de séquences se lit de fichiers MIDI et de partitions MusicXML. */
export const EXTENSIONS_SEQUENCE = [...EXTENSIONS_MIDI, ".musicxml", ".xml", ".mxl"];

/** Ce que chaque début lit d'un dossier. Celui par nombre n'en lit aucun. */
const EXTENSIONS_DU_DEBUT: Record<string, readonly string[]> = {
  [FICHE_LOT_DEBUT]: EXTENSIONS_AUDIO,
  [FICHE_LOT_MIDI_DEBUT]: EXTENSIONS_MIDI,
  [FICHE_LOT_SEQUENCE_DEBUT]: EXTENSIONS_SEQUENCE,
};

type NoeudDeGraphe = { id: string; data?: { ficheId?: string; parametres?: Record<string, unknown> } };

/** Le réglage où un début porte son dossier. */
const REGLAGE_DOSSIER = "Dossier";

/** Le dossier que ce nœud demande de lire, et les extensions qu'il y cherche ; `null` s'il n'en demande aucun. */
export function dossierDuDebut(n: NoeudDeGraphe): { dossier: string; extensions: readonly string[] } | null {
  const extensions = EXTENSIONS_DU_DEBUT[n.data?.ficheId ?? ""];
  const dossier = String(n.data?.parametres?.[REGLAGE_DOSSIER] ?? "").trim();
  return extensions && dossier ? { dossier, extensions } : null;
}

/** Les fichiers d'une liste de dossier qui portent une de ces extensions, triés par nom pour que l'ordre soit reproductible. */
export function fichiersDExtension(
  entrees: readonly { nom: string; chemin: string }[] | null | undefined, extensions: readonly string[],
): FichierDuLot[] {
  return (entrees ?? [])
    .filter((f) => extensions.includes(f.chemin.slice(f.chemin.lastIndexOf(".")).toLowerCase()))
    .map((f) => ({ nom: f.nom, chemin: f.chemin }))
    // L'ordre d'un `readdir` n'est pas garanti d'un système à l'autre. Un lot dont l'ordre change
    // d'une exécution à l'autre rendrait tout journal incomparable, et toute reprise impossible.
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Le réglage du début qui dit l'ordre des passes, lu par le plan et non par l'exécuteur. */
export const REGLAGE_ORDRE = "Ordre";

/** Les deux ordres d'un lot. L'alphabétique est le défaut, celui des lots d'avant le réglage. */
export type OrdreDuLot = "alphabetique" | "numerique";

/** Les écritures que le réglage peut porter : l'identifiant rangé, et les libellés d'un graphe écrit à la main. */
const LIBELLES_NUMERIQUE: readonly unknown[] = ["numerique", "Numérique", "Numeric"];

/** L'ordre que porte la valeur brute du réglage. Toute autre valeur, absence comprise, est l'alphabétique. */
export function ordreDuLot(brut: unknown): OrdreDuLot {
  return LIBELLES_NUMERIQUE.includes(brut) ? "numerique" : "alphabetique";
}

/**
 * Les fichiers dans l'ordre demandé.
 *
 * L'ALPHABÉTIQUE COMPARE CARACTÈRE PAR CARACTÈRE, et « Piste 10 » passe donc avant « Piste 2 ». Le
 * numérique lit les chiffres comme des nombres : « Piste 2 » avant « Piste 10 », ce qu'attend un
 * dossier numéroté sans zéros devant. Relevé le 2026-12-12 en rassemblant un dossier en un fichier,
 * où l'ordre des passes est celui de l'écoute.
 */
export function trierFichiers(fichiers: readonly FichierDuLot[], ordre: OrdreDuLot): FichierDuLot[] {
  const options = ordre === "numerique" ? { numeric: true } : undefined;
  return [...fichiers].sort((a, b) => a.nom.localeCompare(b.nom, "fr", options));
}

/** Le nom de sortie : celui de la source, son extension remplacée. */
export function nomDeSortie(nomSource: string, extension: string, suffixe = ""): string {
  const sansExtension = nomSource.replace(/\.[^.]+$/, "");
  return `${sansExtension}${suffixe}.${extension}`;
}

/**
 * Le nom du fichier qu'une passe écrit.
 *
 * LE NOM D'UNE PIÈCE FABRIQUÉE N'A PAS D'EXTENSION À RETIRER : avec « v1.2 » pour préfixe, retirer ce
 * qui suit le dernier point ramènerait « v1.2-001 » et toutes les autres pièces à « v1 ».
 */
export function nomDuResultat(fichier: FichierDuLot, extension: string, suffixe = ""): string {
  return fichier.chemin ? nomDeSortie(fichier.nom, extension, suffixe) : `${fichier.nom}${suffixe}.${extension}`;
}

/** Les noms que Windows réserve à ses périphériques, quelle que soit l'extension. */
const RESERVES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/**
 * Assainit un nom venu d'un port, avant qu'il ne devienne un chemin.
 *
 * CE NOM N'EST PAS CELUI DE L'UTILISATEUR : IL SORT D'UN NŒUD. Il a pu passer par « Modifier le
 * texte », par un modèle de langue, par n'importe quelle transformation du graphe — et il part
 * ensuite directement dans un chemin de fichier. Un nom contenant `..\..\` écrirait HORS du dossier
 * de sortie, ce qui n'est pas de la paranoïa quand la chaîne peut contenir un générateur de texte.
 * Tout séparateur est donc retiré, et non remplacé par un autre séparateur.
 *
 * Le reste suit les règles du système : les caractères que Windows refuse, les noms qu'il réserve à
 * ses périphériques, et les points ou espaces de fin, qu'il supprime silencieusement — un fichier
 * nommé « piste. » devenant « piste », deux noms distincts se retrouveraient à s'écraser.
 *
 * Rend une chaîne vide quand il ne reste rien d'utilisable : c'est à l'appelant de retomber sur le
 * nom de la source plutôt que d'écrire un fichier sans nom.
 */
export function assainirNomFichier(brut: string): string {
  return (brut ?? "")
    // Les séparateurs et les deux-points disparaissent : ni chemin relatif, ni lettre de lecteur.
    .replace(/[\\/]+/g, "")
    // Les caractères refusés par le système, et les caractères de contrôle.
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"|?*\x00-\x1f]/g, "")
    // Un nom réduit à des points serait `.` ou `..`, c'est-à-dire un dossier.
    .replace(/^\.+$/, "")
    .trim()
    // Windows retire les points et espaces de fin sans le dire : autant le faire nous-mêmes, pour
    // que deux noms distincts ne se retrouvent pas identiques une fois écrits.
    .replace(/[. ]+$/, "")
    .slice(0, 200)
    .replace(RESERVES, "")
    .trim();
}

/** Les deux réglages du début par nombre, que le plan lit et non l'exécuteur : il est fait avant la première passe. */
export const REGLAGE_PIECES = "Pièces";
export const REGLAGE_PREFIXE = "Préfixe";
export const PIECES_PAR_DEFAUT = 8;
export const PREFIXE_PAR_DEFAUT = "piece";
/** Le plus grand nombre de pièces d'un lot : la liste des passes est dressée d'avance, et tient en mémoire. */
export const PIECES_MAX = 100_000;

/**
 * Les pièces qu'un début par nombre demande, nommées d'avance : « piece-001 », « piece-002 ».
 *
 * LE RANG A TROIS CHIFFRES AU MOINS, et assez pour le dernier : l'ordre des noms reste celui des
 * pièces, dans un dossier comme dans un second lot qui lirait ce dossier.
 */
export function piecesAFabriquer(parametres: Record<string, unknown> | undefined): FichierDuLot[] {
  const voulues = Math.round(Number(parametres?.[REGLAGE_PIECES] ?? PIECES_PAR_DEFAUT));
  const combien = Number.isFinite(voulues) ? Math.min(PIECES_MAX, Math.max(1, voulues)) : PIECES_PAR_DEFAUT;
  const prefixe = assainirNomFichier(String(parametres?.[REGLAGE_PREFIXE] ?? PREFIXE_PAR_DEFAUT));
  const chiffres = Math.max(3, String(combien).length);
  return Array.from({ length: combien }, (_, i) => {
    const rang = String(i + 1).padStart(chiffres, "0");
    return { nom: prefixe ? `${prefixe}-${rang}` : rang, chemin: "" };
  });
}

/** Ce qu'il y a à mener : le début qui commande, et une entrée par passe. */
export interface PlanDeLot {
  debutId: string;
  /** Vide pour un début par nombre. */
  dossier: string;
  fichiers: FichierDuLot[];
  passes: number;
  plusieursDebuts: boolean;
  /** Vrai quand les pièces sont fabriquées : ce qui alimente les fins est alors rejoué à chaque passe. */
  parNombre: boolean;
}

/**
 * Ce qu'il y a à mener, à partir du graphe visible : quel début commande le lot, et combien de
 * passes il faut.
 *
 * PURE, PARCE QUE C'EST LÀ QUE LES DÉCISIONS SE PRENNENT. L'enveloppe qui rejoue le graphe dans
 * `ui/moteur/pilotes.ts` ne fait qu'appliquer ce qui est décidé ici, et n'a donc presque rien à
 * vérifier. Les trois cas qui comptent — aucun début, plusieurs débuts, dossier sans rien
 * à lire — se règlent et se testent sans React ni système de fichiers.
 *
 * LE PREMIER DÉBUT COMMANDE, quel que soit son type. Un second le dit à l'exécution (`refusDuDebut`).
 */
export function planifierLot(
  noeuds: readonly NoeudDeGraphe[],
  fichiersParDossier: (dossier: string) => FichierDuLot[],
): PlanDeLot | null {
  const debuts = noeuds.filter((n) => FICHES_LOT_DEBUT.includes(n.data?.ficheId ?? ""));
  if (debuts.length === 0) return null;
  const debut = debuts[0];
  if (debut.data?.ficheId === FICHE_LOT_NOMBRE_DEBUT) {
    const fichiers = piecesAFabriquer(debut.data.parametres);
    return { debutId: debut.id, dossier: "", fichiers, passes: fichiers.length, plusieursDebuts: debuts.length > 1, parNombre: true };
  }
  const demande = dossierDuDebut(debut);
  // UN DOSSIER PEUT PORTER PLUSIEURS TYPES : chaque début ne garde que les fichiers du sien.
  const fichiers = demande
    ? trierFichiers(fichiersDExtension(fichiersParDossier(demande.dossier), demande.extensions), ordreDuLot(debut.data?.parametres?.[REGLAGE_ORDRE]))
    : [];
  return {
    debutId: debut.id,
    dossier: demande?.dossier ?? "",
    fichiers,
    parNombre: false,
    // UN LOT VIDE FAIT QUAND MÊME UNE PASSE. Sans elle, un dossier mal réglé rendrait un graphe
    // muet sans que rien ne dise pourquoi ; avec elle, le nœud de début s'exécute et affiche ce
    // qui ne va pas — dossier absent, vide, ou sans rien à lire.
    passes: Math.max(1, fichiers.length),
    plusieursDebuts: debuts.length > 1,
  };
}

/** Joint un dossier et un nom de fichier sans doubler le séparateur. */
export function joindre(dossier: string, nom: string): string {
  const propre = dossier.replace(/[\\/]+$/, "");
  return `${propre}${propre.includes("/") && !propre.includes("\\") ? "/" : "\\"}${nom}`;
}
