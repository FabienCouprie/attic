// audio/compositeur-roles.ts — Les sortes de rôle du compositeur : quels nœuds une voix pose, et comment
// ils se câblent entre eux, à l'harmonie, à la matrice et au mélangeur.
//
// CHANTIER « COMPOSER À LA SOUNDHELIX », lot 3 (plan du 2026-11-28). Le partage est voulu : le CODE
// tient la sorte de chaque rôle, ses fiches et ses câbles, si bien qu'une grille modifiée ne peut pas
// casser le câblage ; la GRILLE tient les rôles eux-mêmes et leurs réglages, sous `[toujours]`, et un
// rôle neuf s'y ajoute par une ligne de `[voix]` et un `.genre`.
//
// LE CÂBLAGE EST CELUI DES DEUX EXEMPLES, port pour port : `exemples/un-morceau-a-la-soundhelix.json`
// et `exemples/une-valse-a-la-soundhelix.json`. Une voix sur l'accord prend l'harmonie sur in:0, la
// matrice sur in:1 et un motif sur in:2 ; la batterie prend sa grosse caisse d'un motif par fragments
// sur in:2, puis passe par le roulement, qu'un motif en crescendo nourrit sur in:3, et par la cymbale ;
// les claves viennent d'un rythme euclidien (sortie MIDI out:1) masqué par la matrice.

/** Un nœud d'une sorte : son nom de sous-cible ("" pour le nœud principal) et sa fiche. */
export interface NoeudDeSorte {
  sous: string;
  ficheId: string;
  /** Retirable par `.present=non` sur sa sous-cible. */
  facultatif?: boolean;
  /** Posé seulement si ce sous-nœud l'est aussi. */
  avec?: string;
}

/** Un câble interne, entre deux nœuds d'une même sorte. */
export interface CableDeSorte { de: string; sortie: number; vers: string; entree: number }

/** Une sorte de rôle. */
export interface Sorte {
  noeuds: NoeudDeSorte[];
  /** La chaîne MIDI : chaque nœud posé prend le précédent sur in:0, le dernier va au mélangeur. */
  chaine: string[];
  cables: CableDeSorte[];
  harmonie: { vers: string; entree: number }[];
  matrice: { vers: string; entree: number }[];
  /** Joue sur le canal 10 : le mélangeur ne la transpose pas. */
  percussions?: boolean;
}

const SIMPLE = (ficheId: string): Sorte => ({
  noeuds: [{ sous: "", ficheId }], chaine: [""], cables: [],
  harmonie: [{ vers: "", entree: 0 }], matrice: [{ vers: "", entree: 1 }],
});

/** Les sortes, par le nom qu'en donne `.genre`. */
export const SORTES: Record<string, Sorte> = {
  nappe: SIMPLE("nappe-accords"),
  accord: SIMPLE("voix-sur-accord"),
  arpege: SIMPLE("arpege-duree-accord"),
  melodie: SIMPLE("melodie-harmonie"),
  "accord-hasard": {
    ...SIMPLE("voix-sur-accord"),
    noeuds: [{ sous: "", ficheId: "voix-sur-accord" }, { sous: "hasard", ficheId: "motif-au-hasard" }],
    cables: [{ de: "hasard", sortie: 0, vers: "", entree: 2 }],
  },
  // LOT L1 DU 2026-11-29 : une voix sur l'accord dont le motif s'assemble de fragments écrits par le
  // style, que la graine tire. C'est ce qui fait varier la basse d'une graine à l'autre : le « Motif »
  // d'une voix sur l'accord se joue tel quel, et ce nœud n'a pas de graine.
  "accord-fragments": {
    ...SIMPLE("voix-sur-accord"),
    noeuds: [{ sous: "", ficheId: "voix-sur-accord" }, { sous: "fragments", ficheId: "motif-par-fragments" }],
    cables: [{ de: "fragments", sortie: 0, vers: "", entree: 2 }],
  },
  // DÉCISION F4 DU 2026-12-01 : la mélodie au rythme du style tire le sien mesure par mesure, parmi les
  // mesures que le style écrit, par un motif par fragments sur son entrée « Motif » (in:2).
  "melodie-fragments": {
    ...SIMPLE("melodie-harmonie"),
    noeuds: [{ sous: "", ficheId: "melodie-harmonie" }, { sous: "fragments", ficheId: "motif-par-fragments" }],
    cables: [{ de: "fragments", sortie: 0, vers: "", entree: 2 }],
  },
  // DÉCISION F5 DU 2026-12-01 : l'arpège de même, sur son entrée « Motif » (in:2). Il reprend le motif à
  // chaque accord, si bien qu'il n'en joue la fin que sous un accord assez long.
  "arpege-fragments": {
    ...SIMPLE("arpege-duree-accord"),
    noeuds: [{ sous: "", ficheId: "arpege-duree-accord" }, { sous: "fragments", ficheId: "motif-par-fragments" }],
    cables: [{ de: "fragments", sortie: 0, vers: "", entree: 2 }],
  },
  batterie: {
    noeuds: [
      { sous: "", ficheId: "batterie-motifs" },
      { sous: "fragments", ficheId: "motif-par-fragments", facultatif: true },
      { sous: "roulement", ficheId: "motif-conditionnel", facultatif: true },
      { sous: "crescendo", ficheId: "motif-crescendo", facultatif: true, avec: "roulement" },
      { sous: "cymbale", ficheId: "motif-conditionnel", facultatif: true },
    ],
    chaine: ["", "roulement", "cymbale"],
    cables: [
      { de: "fragments", sortie: 0, vers: "", entree: 2 },
      { de: "crescendo", sortie: 0, vers: "roulement", entree: 3 },
    ],
    harmonie: [{ vers: "", entree: 0 }, { vers: "roulement", entree: 1 }, { vers: "cymbale", entree: 1 }],
    matrice: [{ vers: "", entree: 1 }, { vers: "roulement", entree: 2 }, { vers: "cymbale", entree: 2 }],
    percussions: true,
  },
  // LOT L1 : les percussions d'un style, jouées par une seconde batterie à motifs. Le rythme euclidien
  // des claves ne propose que treize frappes, sans le shaker, le tambourin ni les congas qu'un style
  // demande ; une ligne de batterie prend n'importe quelle hauteur General MIDI.
  percussions: { ...SIMPLE("batterie-motifs"), percussions: true },
  claves: {
    noeuds: [{ sous: "", ficheId: "masque-activite" }, { sous: "euclide", ficheId: "rythme-euclidien" }],
    chaine: [""],
    cables: [{ de: "euclide", sortie: 1, vers: "", entree: 0 }],
    harmonie: [{ vers: "", entree: 1 }],
    matrice: [{ vers: "", entree: 2 }],
    percussions: true,
  },
};

/** Les nœuds fixes du graphe, par leur cible. */
export const FIXES: Record<string, string> = {
  harmonie: "harmonie-motifs", matrice: "matrice-activite", melange: "melangeur-midi",
  groove: "groove-midi", ecoute: "point-ecoute-midi",
};

/** Le mélangeur a huit entrées : au-delà, une voix ne peut pas s'entendre. */
export const VOIX_MAX = 8;

/** Les pseudo-réglages d'un rôle : ce qu'ils disent ne va pas dans un nœud, mais au constructeur. */
export const PSEUDO_ROLE = new Set(["genre", "present", "son", "synthe"]);

/** Les contraintes de matrice d'un rôle, et leur mot-clé français ; l'anglais y revient. */
export const CONTRAINTES: Record<string, string> = {
  part: "part", share: "part", entree: "entree", entry: "entree", sortie: "sortie", exit: "sortie",
  segments: "segments", longueur: "longueur", length: "longueur", pause: "pause",
  muette: "muette", silent: "muette", debut: "debut", fin: "fin",
};

/** L'ordre où les contraintes s'écrivent dans la ligne de la matrice. */
export const ORDRE_CONTRAINTES = ["part", "entree", "sortie", "segments", "longueur", "pause", "muette", "debut", "fin"];

/**
 * LA CHAÎNE DES SONS (lot 5) : posée dès qu'une voix joue sur un son branché au compositeur. Le
 * répartiteur coupe le MIDI mêlé, le point d'écoute rend le reste par le SoundFont, et le mélangeur
 * audio réunit son rendu et ceux des samplers avant la sortie.
 */
export const FIXES_SONS: Record<string, string> = {
  repartition: "repartiteur-midi", mix: "melangeur", sortie: "sortie-audio",
};

/** Ce qu'une voix prend quand elle joue sur un son : une banque faite du son, et un sampler qui la joue. */
export const NOEUDS_DU_SON: readonly NoeudDeSorte[] = [
  { sous: "banque", ficheId: "banque-clavier" }, { sous: "sampler", ficheId: "sampler-multizones" },
];

/** Le compositeur a trois entrées de son, et le répartiteur trois parties. */
export const SONS_MAX = 3;

/**
 * CE QU'UNE VOIX PREND QUAND ELLE JOUE AU SYNTHÉ (décision 7 du plan du synthé, Fabien, 2026-12-02,
 * « Option A ») : après sa place, son propre groove, puis un « Synthé soustractif » réglé par son
 * préréglage, qui rend l'audio au mélangeur audio. Elle ne passe ni par le mélangeur MIDI ni par le
 * répartiteur, dont les trois parties sont prises par « Son 1 » à « Son 3 ».
 */
export const NOEUDS_DU_SYNTHE: readonly NoeudDeSorte[] = [
  { sous: "groove", ficheId: "groove-midi" }, { sous: "synthe", ficheId: "synthe-soustractif" },
];

/**
 * LA PLACE D'UNE VOIX DANS L'ESPACE STÉRÉO (décisions de Fabien du 2026-11-30) : un « Panoramique
 * MIDI » au bout de la chaîne de chaque voix, juste avant le mélangeur, qu'on garde ou qu'on retire.
 * Une voix jouée par un son n'en a pas : son sampler ne lit pas le panoramique.
 */
export const NOEUD_DE_PLACE: NoeudDeSorte = { sous: "place", ficheId: "panoramique-midi" };

/**
 * LA CHAÎNE DE FIN (décision S4 de Fabien, 2026-11-30, « Option 2 ») : une réverbération, puis un
 * normaliseur en sonie, puis un limiteur à crête vraie, dans cet ordre, au bout du graphe. Ce sont des
 * nœuds du catalogue, posés en complément, chacun indépendant : on les garde ou on les retire. Leurs
 * réglages viennent de `communs.json`, que chaque style peut corriger, et non de l'inspecteur.
 */
export const CHAINE_DE_FIN: readonly { cle: string; ficheId: string }[] = [
  { cle: "reverbe", ficheId: "reverberation" }, { cle: "sonie", ficheId: "normaliseur" }, { cle: "limite", ficheId: "limiteur-crete-vraie" },
];

/** La fiche d'une cible, connaissant la sorte de chaque rôle : `batterie.roulement` → motif-conditionnel. */
export function ficheDeCible(cible: string, sorteDuRole: (role: string) => string | undefined): string | undefined {
  if (FIXES[cible]) return FIXES[cible];
  if (FIXES_SONS[cible]) return FIXES_SONS[cible];
  const fin = CHAINE_DE_FIN.find((n) => n.cle === cible);
  if (fin) return fin.ficheId;
  const [role, ...reste] = cible.split(".");
  const sorte = SORTES[sorteDuRole(role) ?? ""];
  const sous = reste.join(".");
  if (sorte && sous === NOEUD_DE_PLACE.sous) return NOEUD_DE_PLACE.ficheId;
  // LE SYNTHÉ D'UNE VOIX PERCUSSIVE est la batterie synthétisée (décision 7 du plan de la batterie).
  if (sorte?.percussions && sous === "synthe") return "batterie-synthetisee";
  return sorte?.noeuds.find((n) => n.sous === sous)?.ficheId
    ?? (sorte && !sorte.percussions ? NOEUDS_DU_SON.find((n) => n.sous === sous)?.ficheId : undefined)
    ?? (sorte ? NOEUDS_DU_SYNTHE.find((n) => n.sous === sous)?.ficheId : undefined);
}
