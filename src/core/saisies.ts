// core/saisies.ts — Ce que la personne pose sur un nœud, déclaré une fois.
//
// POURQUOI CE MODULE EXISTE, demandé par Fabien après le constat qu'une petite modification oblige à
// revoir les composants un à un. Les mêmes noms de champ étaient énumérés à la main dans huit
// endroits, chacun avec un sous-ensemble différent : ce qu'une remise à zéro protège, ce qu'un
// copier-coller emporte, ce qu'un projet enregistre, ce qu'une session reprend, ce qu'un
// méta-composant transporte, ce qu'un export signale comme perdu. Huit énumérations du même savoir
// ne restent pas d'accord, et elles ne l'étaient plus.
//
// CE QUE LA DIVERGENCE AVAIT LAISSÉ DEHORS, et que cette table remet dedans : le chemin d'un fichier
// SFZ et son nom, la mélodie jouée au clavier d'un nœud, le nom du fichier d'origine, le patch Pure
// Data chargé. Tous étaient enregistrés dans le projet et relus à l'ouverture, mais aucun ne
// figurait parmi les saisies : **un nœud copié les perdait en silence**. Le patch Pure Data, lui,
// n'était nommé que dans la liste des fichiers rechargeables, et nulle part ailleurs.
//
// LA TABLE EST PAR GENRE, ET NON PAR COMPOSANT. Un genre de saisie décrit une matière que l'on pose
// sur un nœud : un son, un fichier MIDI, une image, un patch. Les listes se dérivent de là, et un
// genre nouveau se déclare une fois au lieu d'être ajouté à huit endroits.

/** Ce qu'un genre de saisie pose sur un nœud, et ce qu'il advient de chaque champ. */
export interface GenreDeSaisie {
  /** Tous les champs que ce genre pose. */
  champs: readonly string[];
  /**
   * Ce qui se réécrit dans le projet.
   *
   * Le reste ne survit pas à `JSON.stringify` : un `File`, un `Blob`, une URL d'objet. C'est
   * `core/pertes.ts` qui le dit à la personne plutôt que de le perdre en silence.
   */
  conserves: readonly string[];
  /**
   * LE FICHIER LUI-MÊME, un `File` ou un `Blob`, que JSON ne garde pas. L'ouverture et la séance
   * reprise le relisent du disque (`ui/rechargerFichiers.ts`), et disent quand elles ne le peuvent pas.
   *
   * « RECHARGEABLE » DISAIT DEUX CHOSES, séparées le 2026-12-13 (décision V8 de Fabien) : que
   * l'ouverture le relit, ce qui taisait sa perte à l'enregistrement, et que le paquet `.attic`
   * l'emporte. Le PDF n'était ni l'un ni l'autre, le modèle non plus, et rien ne le disait. Le
   * premier sens est `fichier`, le second `dansLePaquet`.
   */
  fichier?: string;
  /** Le champ qui tient son nom, celui que la vue montre et que le rapport cite. */
  nom?: string;
  /**
   * LE CHAMP CONSERVÉ QUI TIENT SON CHEMIN SUR LE DISQUE, pour les fiches qui n'ont pas de réglage
   * « Chemin ». Celles qui en ont un, l'« Entrée audio » par exemple, y gardent le leur.
   */
  chemin?: string;
  /** Vrai quand le paquet `.attic` emporte le fichier ; faux, il ne revient que par son chemin. */
  dansLePaquet?: boolean;
  /**
   * Vrai quand c'est un média chargé sur CE nœud.
   *
   * Un média est gardé par une remise à zéro, et n'est PAS dupliqué par un copier-coller : un nœud
   * collé doit arriver vierge et recevoir son propre fichier, plutôt que d'en recopier un de cent
   * mégaoctets. Une saisie légère, elle, suit la copie : perdre la mélodie jouée au clavier en
   * copiant le nœud qui la porte n'a aucun sens.
   */
  mediaLocal: boolean;
}

/**
 * Ce que tout nœud porte, quelle que soit sa fiche.
 *
 * `bulle` ET `bulleOuverte` N'EN SONT PAS, et c'est délibéré. Ils disent à quelle bulle un nœud
 * appartient, donc une structure du graphe et non une saisie posée sur ce nœud : les recopier à un
 * collage ferait arriver le nœud dans une bulle qui n'existe peut-être pas. Ils ont leur table,
 * `CHAMPS_DE_STRUCTURE`, plus bas.
 */
export const SAISIES_UNIVERSELLES = {
  champs: ["ficheId", "nom", "nomEn", "parametres", "zonesSelectionnees", "nomFichier", "couleur"],
  conserves: ["ficheId", "nom", "nomEn", "parametres", "zonesSelectionnees", "nomFichier", "couleur"],
} as const;

/** Les matières qu'on pose sur un nœud, chacune déclarée une fois. */
export const GENRES_DE_SAISIE: Readonly<Record<string, GenreDeSaisie>> = {
  // `audioChemin` EST CONSERVÉ, décidé par Fabien le 2026-11-11 : le projet l'écrivait déjà sans que
  // la table le dise, et l'explorateur de musique y relit la piste choisie à l'ouverture.
  // `audioChemin` dit aussi où relire l'échantillon d'un Sampler personnalisé ou d'un Sampler MIDI,
  // qui n'ont pas de réglage « Chemin » : le premier en recevait un que sa fiche ne déclare pas, et
  // l'ouverture le disait perdu ; le second ne gardait rien.
  audio: {
    champs: ["audioFichier", "audioNom", "audioUrl", "audioChemin"],
    conserves: ["audioNom", "audioChemin"], fichier: "audioFichier", nom: "audioNom", chemin: "audioChemin",
    dansLePaquet: true, mediaLocal: true,
  },
  // `midiChemin` : la performance de la « Capture MIDI », écrite à l'arrêt comme une prise au micro.
  midi: {
    champs: ["midiFichier", "midiNom", "midiUrl", "midiChemin"],
    conserves: ["midiNom", "midiChemin"], fichier: "midiFichier", nom: "midiNom", chemin: "midiChemin",
    dansLePaquet: true, mediaLocal: true,
  },
  image: {
    champs: ["imageFichier", "imageNom", "imageUrl"],
    conserves: ["imageNom"], fichier: "imageFichier", nom: "imageNom", dansLePaquet: true, mediaLocal: true,
  },
  svg: {
    champs: ["svgFichier", "svgNom", "svgUrl"],
    conserves: ["svgNom"], fichier: "svgFichier", nom: "svgNom", dansLePaquet: true, mediaLocal: true,
  },
  // LE PDF PART DANS LE PAQUET depuis le 2026-12-13 (V8), et l'ouverture le relit de son « Chemin ».
  pdf: {
    champs: ["pdfFichier", "pdfNom"], conserves: ["pdfNom"], fichier: "pdfFichier", nom: "pdfNom",
    dansLePaquet: true, mediaLocal: true,
  },
  // L'IR, LE PATCH ET LE MODÈLE GARDENT LEUR NOM ET LEUR CHEMIN depuis le 2026-12-13 (V1) : le projet
  // n'écrivait rien d'eux, et la réverbération rouverte rendait en silence une IR générée.
  reponseImpulsionnelle: {
    champs: ["irFichier", "irNom", "irChemin"], conserves: ["irNom", "irChemin"],
    fichier: "irFichier", nom: "irNom", chemin: "irChemin", dansLePaquet: true, mediaLocal: true,
  },
  // `enregistrementChemin` EST CONSERVÉ, décidé par Fabien le 2026-12-12 : la prise est écrite sur le
  // disque dès l'arrêt de l'enregistrement (`ui/prises.ts`), et l'ouverture la relit de ce chemin.
  enregistrement: {
    champs: ["enregistrementBlob", "enregistrementUrl", "enregistrementChemin"],
    conserves: ["enregistrementChemin"], fichier: "enregistrementBlob", chemin: "enregistrementChemin",
    dansLePaquet: true, mediaLocal: true,
  },
  // LE MODÈLE NE PART PAS DANS LE PAQUET : il pèse des centaines de mégaoctets. Il revient par son
  // chemin, et l'export du paquet le dit.
  modele: {
    champs: ["modeleFichier", "modeleNom", "modeleChemin"], conserves: ["modeleNom", "modeleChemin"],
    fichier: "modeleFichier", nom: "modeleNom", chemin: "modeleChemin", dansLePaquet: false, mediaLocal: true,
  },
  // `pureDataNom`, LE NOM DU PATCH QUE SA VUE MONTRE, déclaré le 2026-11-11 : la vue l'écrivait sur
  // le nœud sans qu'aucune table le connaisse.
  pureData: {
    champs: ["pureDataFichier", "pureDataNom", "pureDataChemin"], conserves: ["pureDataNom", "pureDataChemin"],
    fichier: "pureDataFichier", nom: "pureDataNom", chemin: "pureDataChemin", dansLePaquet: true, mediaLocal: true,
  },
  // UN CHEMIN DE DISQUE, DONC SÉRIALISABLE ET LÉGER : il s'enregistre tel quel et suit une copie.
  sfz: {
    champs: ["sfzChemin", "sfzNom"], conserves: ["sfzChemin", "sfzNom"], mediaLocal: false,
  },
  // CE QUI A ÉTÉ JOUÉ AU CLAVIER D'UN NŒUD : un tableau de notes, léger et sérialisable.
  clavier: {
    champs: ["sequenceNotes"], conserves: ["sequenceNotes"], mediaLocal: false,
  },
  // CE QU'ON A DÉCOUPÉ SUR LA LIGNE DE TEMPS D'UN MONTAGE. Un tableau léger et sérialisable, du même
  // genre que la mélodie du clavier : ce que la personne a posé sur ce nœud. Il n'y figurait pas, et
  // c'est pourquoi un montage découpé revenait intact de sa sauvegarde.
  //
  // LES PISTES « VIDÉES » N'Y SONT PLUS, depuis la règle de Fabien du 2026-11-06 : une source
  // branchée apparaît toujours. Un projet ancien qui les porte s'ouvre sans les lire, et ne les
  // réécrit pas. Voir `morceauxCompletes` dans `audio/montage-morceaux.ts`.
  montage: {
    champs: ["morceaux"], conserves: ["morceaux"], mediaLocal: false,
  },
};

const tous = Object.values(GENRES_DE_SAISIE);
const unir = (listes: readonly (readonly string[])[]) => new Set(listes.flat());

/** Tout ce que la personne pose sur un nœud : rien de cela ne s'efface jamais tout seul. */
export const CHAMPS_DE_SAISIE: ReadonlySet<string> =
  unir([SAISIES_UNIVERSELLES.champs, ...tous.map((g) => g.champs)]);

/** Les médias chargés sur ce nœud : gardés par une remise à zéro, non dupliqués par une copie. */
export const CHAMPS_MEDIA: ReadonlySet<string> =
  unir(tous.filter((g) => g.mediaLocal).map((g) => g.champs));

/** Ce qu'un projet enregistré réécrit ; le reste ne survit pas à JSON. */
export const CHAMPS_ENREGISTRES: ReadonlySet<string> =
  unir([SAISIES_UNIVERSELLES.conserves, ...tous.map((g) => g.conserves)]);

/** Les genres qui posent un fichier, avec leur nom de genre. */
export const GENRES_A_FICHIER: readonly (GenreDeSaisie & { genre: string; fichier: string })[] =
  Object.entries(GENRES_DE_SAISIE)
    .filter((e): e is [string, GenreDeSaisie & { fichier: string }] => !!e[1].fichier)
    .map(([genre, g]) => ({ ...g, genre }));

/** Les fichiers posés sur un nœud : l'ouverture les relit, et dit ceux qu'elle ne retrouve pas. */
export const CHAMPS_FICHIER: ReadonlySet<string> = new Set(GENRES_A_FICHIER.map((g) => g.fichier));

/** Les fichiers que le paquet `.attic` emporte. */
export const CHAMPS_DU_PAQUET: ReadonlySet<string> =
  new Set(GENRES_A_FICHIER.filter((g) => g.dansLePaquet).map((g) => g.fichier));

/** Ce qu'il advient d'un champ de structure dans le fichier de projet. */
export interface ChampDeStructure {
  /** Vrai quand le projet le réécrit ; sinon l'ouverture le refait, ou ne le rend pas. */
  enregistre: boolean;
}

/**
 * La place d'un nœud dans le graphe, et non une matière posée sur lui.
 *
 * CES CHAMPS N'ÉTAIENT DÉCLARÉS NULLE PART jusqu'au 2026-11-11. La table des saisies écartait les
 * deux d'une bulle exprès, sans dire où ils allaient, et la liste du projet, écrite à la main dans
 * `ui/projet-a-ecrire.ts`, en nommait quatre sans qu'aucune table le sache.
 *
 * CE QUI VAUT POUR TOUS, et que `saisies.test.ts` vérifie. Aucun ne suit une copie ni un
 * couper-coller, qui n'emportent que des saisies : recopier `bulle` ferait arriver le nœud dans une
 * bulle qui n'existe peut-être pas. Aucun n'est effacé par une remise à zéro, qui n'efface que des
 * résultats. Ce qui les distingue est donc le fichier, et lui seul.
 */
export const CHAMPS_DE_STRUCTURE: Readonly<Record<string, ChampDeStructure>> = {
  // À quelle bulle le nœud appartient, et si elle est ouverte. Le reste d'une bulle est dérivé.
  bulle: { enregistre: true },
  bulleOuverte: { enregistre: true },
  // Combien de ports un nœud extensible montre, des deux côtés : sans eux, les emplacements libres
  // ouverts à la main revenaient refermés.
  portsVisibles: { enregistre: true },
  portsVisiblesSortie: { enregistre: true },
  // Ce qu'une bulle fermée cache, dérivé de `bulle` par `core/bulles.ts` et refait à l'ouverture.
  cacheParBulle: { enregistre: false },
  // Le nom d'un port exposé, posé sur les nœuds de bord de la vue interne d'un méta ; le méta le
  // garde dans ses entrées et ses sorties, et `core/meta.ts` le repose en entrant dans la vue.
  frontiereNom: { enregistre: false },
  // Le corps d'un nœud replié par le « − » de son en-tête. Le projet ne l'écrit pas, et un nœud
  // replié se rouvre déplié : c'est l'état relevé le 2026-11-11, non une décision.
  replie: { enregistre: false },
  // Qui a demandé ce nœud, et sous quelle signature, posé par la pose d'un graphe engendré quand la
  // demande est signée (`ui/hooks/usePoseGrapheEngendre.ts`). C'est par lui qu'un second lancer ne
  // repose pas le même graphe ; enregistré, pour que cela tienne après la réouverture. Il ne suit pas
  // une copie, comme tout champ de cette table : un nœud collé n'a pas été demandé, et s'il le
  // portait, il empêcherait de reposer le graphe une fois l'original supprimé. Ajouté le 2026-11-28.
  engendrePar: { enregistre: true },
};

/**
 * Ce que le fichier de projet écrit d'un nœud, dans cet ordre : les saisies conservées, puis la
 * structure enregistrée. `ui/projet-a-ecrire.ts` n'écrit rien d'autre, et rien de moins.
 */
export const CHAMPS_DU_PROJET: ReadonlySet<string> = new Set([
  ...CHAMPS_ENREGISTRES,
  ...Object.entries(CHAMPS_DE_STRUCTURE).filter(([, s]) => s.enregistre).map(([c]) => c),
]);
