// ui/services-apercu.ts — Ce que le shell demande au domaine sur les valeurs qu'un nœud a produites.
//
// POURQUOI CE CINQUIÈME POTEAU, ET C'ÉTAIT LE DERNIER VRAI COUPLAGE DU SHELL.
//
// `ui/hooks/useExecutionGraphe.ts` est le chemin d'exécution de TOUS les domaines : il trie le
// graphe, appelle les exécuteurs, tient le cache, et compose ce que chaque nœud montre. Il importait
// huit fonctions du domaine audio pour la dernière de ces tâches, et nommait `AudioBuffer` à trois
// endroits — pour trouver la sortie représentative, pour en lire la durée, pour écrire son WAV.
//
// AUCUNE DE CES QUESTIONS N'EST CELLE DU SHELL. Lesquelles de mes sorties représentent ce que j'ai
// produit ? Combien de temps cela dure-t-il ? Comment en fait-on un aperçu qu'on puisse écouter et
// enregistrer ? De combien le niveau a-t-il changé ? Un domaine d'images, de données ou de texte y
// répondrait autrement, et aucun ne répondrait par un tampon audio.
//
// LES DÉFAUTS SONT NEUTRES. Un domaine qui ne déclare rien n'a pas d'aperçu : pas de lecteur, pas de
// pastille d'écart, pas de croquis de courbe. Le graphe s'exécute, les valeurs circulent, et le
// canevas ne montre que ce qu'un nœud rend de lui-même. Rien ne casse.

/**
 * Ce qu'un aperçu a besoin de savoir pour être RÉÉCRIT à l'identique, la profondeur près.
 *
 * LE NOM POUR LES MÉTADONNÉES NE SE REDÉRIVE PAS D'UN NŒUD : il vient de sa fiche. Le moteur le
 * dépose donc à côté de l'adresse de l'aperçu, et `ui/refaire-apercus.ts` le relit. Refaire sans
 * lui produirait un fichier qui a perdu sa provenance. L'affichage du run y est déposé pour la même
 * raison : refaire sans lui produirait un fichier qui a perdu sa pochette.
 */
export interface ApercuRefaisable {
  bits: OptionsApercu["bits"];
  reecriture: Pick<OptionsApercu, "securiser" | "nomPourMetadonnees" | "affichage">;
}

/** Ce qu'il faut pour fabriquer l'aperçu d'une valeur. */
export interface OptionsApercu {
  /** La sortie peut tomber hors de la plage valide : la ramener avant d'écrire. */
  securiser: boolean;
  /** La profondeur d'écriture choisie dans la barre d'outils. */
  bits: 16 | 24 | 32;
  /**
   * Le nom du nœud, pour les métadonnées du fichier. Fourni SEULEMENT quand l'aperçu de ce nœud est
   * le fichier qu'il livre (`apercuEstLeFichier`) : calculer ces métadonnées parcourt la valeur
   * entière, et un aperçu intermédiaire n'est jamais livré.
   */
  nomPourMetadonnees?: string;
  /**
   * Ce que le run a rendu par son canal d'affichage, fourni AUX MÊMES CONDITIONS que le nom : quand
   * l'aperçu est le fichier livré.
   *
   * POURQUOI LE SHELL LE TRANSMET SANS LE LIRE. Un fichier livré peut avoir à porter ce que son nœud
   * a préparé à côté de la valeur : côté audio, la pochette que « Sortie audio » a reçue. Ce que ce
   * canal contient appartient au domaine, qui l'a écrit par l'exécuteur et le relit ici ; le shell
   * ne fait que le porter de l'un à l'autre, et ne nomme rien de ce qu'il porte.
   */
  affichage?: Readonly<Record<string, unknown>>;
  /** De quoi rendre la main entre deux tranches d'écriture, pour ne pas figer l'interface. */
  souffle: { tour: () => Promise<boolean> };
  /**
   * Où en est l'écriture, de 0 à 1, appelé à chaque tranche.
   *
   * POURQUOI LE SHELL LE DEMANDE. Écrire l'aperçu d'une heure de son prend quarante-six secondes,
   * et le nœud a déjà dit « terminé ». Sans cela, l'attente est muette.
   */
  onAvance?: (fraction: number) => void;
}

/** Ce que le domaine répond au shell sur les valeurs produites. */
export interface ServicesApercu {
  /**
   * Parmi les sorties d'un nœud, celle qui REPRÉSENTE ce qu'il a produit.
   *
   * Côté audio, le premier tampon : les autres sorties audio, quand il y en a, en sont des
   * sous-produits — la réponse impulsionnelle d'une réverbération, le résidu d'une analyse.
   */
  valeurRepresentative(valeurs: readonly unknown[]): unknown | undefined;

  /**
   * Garder un aperçu de cette valeur vaut-il ce qu'il coûte en mémoire ?
   *
   * LE MOTEUR POSAIT DEUX QUESTIONS, et il n'avait à en poser qu'une. Il demandait la DURÉE de la
   * valeur, puis la comparait à un seuil que `core/memoire.ts` portait — seuil justifié par le poids
   * d'un tampon de flottants 32 bits et de son aperçu WAV, c'est-à-dire par de l'arithmétique audio
   * logée dans le cœur. Ce que pèse une valeur et à partir de quand cela compte relèvent du même
   * domaine : la question est donc entière.
   *
   * `regarde` et `economie` sont des faits du shell — ce nœud est-il sélectionné ou terminal, la
   * bascule d'économie de mémoire est-elle active — et c'est lui qui les fournit. `facteurMemoire`
   * aussi : ce que le budget de `config.json` accorde, rapporté à une machine courante
   * (`ui/budget-memoire.ts`) ; le domaine décide de ce qu'il en fait.
   */
  apercuUtile(valeur: unknown, o: { regarde: boolean; economie: boolean; facteurMemoire?: number }): boolean;

  /** Un aperçu écoutable et enregistrable de cette valeur. */
  blobApercu(valeur: unknown, o: OptionsApercu): Promise<Blob | null>;

  /**
   * Les octets d'un média que le navigateur refuse, rendus sous une forme qu'il joue ; null quand le
   * domaine n'en sait pas plus que lui. Côté audio, un AIFF : voir `ui/source-ecoutable.ts`.
   */
  versionEcoutable(octets: ArrayBuffer): Promise<Blob | null>;

  /** Ce qu'une courbe produite donne à dessiner, réduit à quelques centaines de points. */
  apercuCourbe(valeurs: readonly unknown[]): number[] | undefined;

  /** De combien ce nœud a changé le niveau de ce qu'il a reçu, en décibels ; plus tard, pour un long son. */
  ecartNiveau(sorties: readonly unknown[], entrees: readonly unknown[]): number | undefined | Promise<number | undefined>;

  /**
   * Fait hériter aux sorties ce que les entrées portaient et que le calcul ne reproduit pas.
   *
   * Côté audio, la disposition des canaux : un effet ordinaire fabrique un tampon neuf, et sans cela
   * il effacerait au passage l'étiquette « 7.1.4 » que son entrée portait.
   */
  heriterDesEntrees(sorties: readonly unknown[], entrees: readonly unknown[]): void;

  /**
   * Les fréquences qui se mêlent sur les entrées de ce nœud, s'il y en a plusieurs.
   *
   * ═══ UN RECENSEMENT D'ABORD, UN GARDE D'INVARIANT ENSUITE ═══
   *
   * Point 5 d'une revue du dépôt : « aucune fréquence d'échantillonnage commune au graphe ». Elle a
   * d'abord servi à MESURER AVANT DE CONVERTIR, et le relevé a dit ce qu'il fallait savoir : sur une
   * carte à 48 kHz, deux des cinq graphes livrés rendaient à deux fréquences à la fois.
   *
   * MAINTENANT QUE `porterALaFrequenceDeTravail` EXISTE, ELLE NE DOIT PLUS JAMAIS RIEN RENDRE : tout
   * ce qui circule sur une arête est à la fréquence du projet, donc aucun nœud ne peut plus recevoir
   * deux fréquences. Si elle parle, c'est que la conversion n'a pas eu lieu — et c'est devenu sa
   * vraie valeur : elle est le garde de l'invariant, et non plus un compteur.
   *
   * ELLE REND LES FRÉQUENCES DISTINCTES, dans l'ordre, et une liste de moins de deux éléments
   * signifie qu'il n'y a rien à signaler. Ce que « fréquence » veut dire appartient au domaine : le
   * shell ne sait que l'endroit où la question se pose.
   */
  frequencesMelees(entrees: readonly unknown[]): number[];

  /**
   * Les valeurs d'un nœud, portées à la fréquence de travail du projet.
   *
   * ═══ L'INVARIANT DU GRAPHE, ET IL TIENT EN UNE PHRASE ═══
   *
   * Tout ce qui circule sur une arête est à la fréquence du projet. Le moteur le demande à la SORTIE
   * de chaque nœud, et non à l'entrée : une valeur lue par trois nœuds serait sinon convertie trois
   * fois, et son aperçu — celui qu'on écoute et qu'on enregistre — ne serait à la bonne fréquence
   * sur aucun des trois.
   *
   * CE QUE LE DOMAINE DÉCIDE ICI, et que le shell ne peut pas savoir : ce qu'est une fréquence, quel
   * rééchantillonneur l'applique, et laquelle est celle du projet. Le shell ne sait que l'endroit où
   * la question se pose — le seul point où les sorties d'un nœud sont sous la main avant d'être
   * posées dans les résultats.
   *
   * ELLE REND LE MÊME TABLEAU quand il n'y a rien à faire, ce qui est le cas ordinaire : un graphe
   * entier à la fréquence du projet ne paie pas un échantillon.
   */
  porterALaFrequenceDeTravail(valeurs: readonly unknown[]): Promise<unknown[]>;
}

const NEUTRES: ServicesApercu = {
  valeurRepresentative: () => undefined,
  // Sans domaine, aucune valeur ne mérite d'aperçu : il n'y en a aucun à construire.
  apercuUtile: () => false,
  blobApercu: async () => null,
  versionEcoutable: async () => null,
  apercuCourbe: () => undefined,
  ecartNiveau: () => undefined,
  heriterDesEntrees: () => {},
  // Sans domaine, aucune valeur ne porte de fréquence : il n’y a rien à mêler, ni à convertir. Et
  // le tableau est rendu TEL QUEL — un domaine neutre ne doit pas perdre les valeurs du graphe.
  frequencesMelees: () => [],
  porterALaFrequenceDeTravail: async (valeurs) => [...valeurs],
};

let services: ServicesApercu = NEUTRES;

/** Le domaine répond au shell. Ce qu'il ne déclare pas garde la réponse neutre. */
export function configurerServicesApercu(partiels: Partial<ServicesApercu>): void {
  services = { ...NEUTRES, ...partiels };
}

/** Les réponses du domaine, neutres tant qu'aucune n'a été déposée. */
export const servicesApercu = (): ServicesApercu => services;

/** Rend les réponses neutres. Pour un test qui veut éprouver le shell seul. */
export function oublierServicesApercu(): void {
  services = NEUTRES;
}

/**
 * Ces valeurs atteignent-elles le seuil où un membre de bulle repliée les lâche ? Voir `resultatRetenu`.
 *
 * C'EST LA QUESTION DES APERÇUS, POSÉE POUR UN INTERMÉDIAIRE ET SANS LA BASCULE : une valeur dont le
 * domaine ne garderait pas l'aperçu d'un nœud non regardé est lourde. Le seuil reste donc écrit une
 * seule fois, dans le domaine ; la bascule, elle, est lue par `resultatRetenu`. Une seule sortie
 * lourde suffit : l'entrée de cache les retient toutes.
 *
 * ELLE VIT ICI, AVEC LA QUESTION QU'ELLE POSE, et non dans l'affichage : le moteur la pose en lâchant
 * son cache (`ui/moteur/menage-apres-passe.ts`), le correctif en choisissant ce qu'il garde, et le
 * moteur n'importe rien de ce qui pose dans les magasins.
 */
export const valeursLourdes = (valeurs: readonly unknown[] | undefined): boolean =>
  (valeurs ?? []).some((v) => v != null && !servicesApercu().apercuUtile(v, { regarde: false, economie: true, facteurMemoire }));

// LE FACTEUR DU BUDGET MÉMOIRE (pièce C2), que chaque question `apercuUtile` du shell transmet au
// domaine. IL VIT ICI ET NON DANS `ui/budget-memoire.ts` : le moteur pose cette question en lâchant
// son cache, et ce module n'importe rien ; le budget le pose une fois la configuration reçue.
let facteurMemoire = 1;

/** Le facteur en vigueur : 1 tant que la configuration n'est pas reçue, et hors d'Electron. */
export const facteurMemoireCourant = (): number => facteurMemoire;

/** Pose le facteur du budget ; un facteur illisible vaut 1. */
export function poserFacteurMemoire(f: number): void {
  facteurMemoire = f > 0 && Number.isFinite(f) ? f : 1;
}
