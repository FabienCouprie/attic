// plugins/boucleSequencesGlobal.ts — L'état ambiant d'une boucle qui itère sur une VALEUR.
//
// CE QUE CELLE-CI AJOUTE AUX TROIS AUTRES. Attic répétait déjà de trois façons : la boucle de
// graphe et l'instrument recopient la chaîne avant l'exécution, la boucle de collection rejoue le
// graphe une fois par fichier. Les trois ont en commun de connaître leur compte AVANT d'exécuter
// quoi que ce soit : un paramètre pour les deux premières, un dossier lu pour la troisième. Aucune
// ne sait itérer sur ce qui arrive par un câble, dont le compte ne se connaît qu'une fois l'amont
// exécuté. C'est ce que `COMPOSITION-ASSISTEE.md` désignait derrière les fonctions d'ordre
// supérieur et la seconde moitié de la maquette : la même difficulté sous deux noms.
//
// LA PREMIÈRE PASSE DÉCOUVRE, LES SUIVANTES RÉPÈTENT. Le pilote lance une passe sans savoir combien
// il en faudra ; le nœud de début, en s'exécutant, lit son entrée, en tire les morceaux et les
// publie ici. Le pilote lit alors le compte et poursuit. C'est la seule façon de connaître une
// valeur sans exécuter ce qui la produit, et elle ne coûte rien : la passe de découverte est la
// première passe utile, non une passe de plus.
//
// POURQUOI DES PASSES ET NON UN DÉPLIAGE, la raison est celle de la boucle de collection : déplier
// demanderait de connaître le compte d'avance, ce qui est précisément ce qui manque.
//
// LE MOTIF DE L'ÉTAT AMBIANT EST CELUI DU DÉPÔT, déjà en place dans `lotGlobal.ts`,
// `grapheGlobal.ts` et `soundfontGlobal.ts` : le contrat d'exécution donne à un nœud ses entrées et
// ses paramètres, rien d'autre. Un nœud qui a besoin de savoir à quelle passe il en est lit un
// module à part, que l'interface pose avant chaque passe.

import type { Sequence } from "../audio/sequence";
import { GRAINES_PAR_TOUR, REGLAGE_GRAINES } from "../core/boucle-graphe";
import { reglagePartage } from "./fiche";
import { FICHES_LOT_DEBUT } from "./lotGlobal";
import { apparierLesFins, ordonnerLesBoucles, type BouclePlanifiee, type BoutDeBoucle } from "./plan-des-passes";

export const FICHE_BOUCLE_DEBUT = "boucle-voix-debut";
export const FICHE_BOUCLE_FIN = "boucle-voix-fin";
export const FICHE_CANAL_DEBUT = "boucle-canal-midi-debut";
export const FICHE_CANAL_FIN = "boucle-canal-midi-fin";
export const FICHE_CRENEAU_DEBUT = "boucle-creneau-debut";
export const FICHE_CRENEAU_FIN = "boucle-creneau-fin";
export const FICHE_CRENEAU_FIN_MIDI = "boucle-creneau-midi-fin";
export const FICHE_CRENEAU_FIN_AUDIO = "boucle-creneau-audio-fin";
export const FICHE_CERCLE_DEBUT = "cercle-boucle-debut";
export const FICHE_CERCLE_FIN = "cercle-boucle-fin";
export const FICHE_CORPUS_DEBUT = "corpus-fabriquer-debut";
export const FICHE_CORPUS_FIN = "corpus-fabriquer-fin";

/**
 * Le libellé de l'option « Une par pièce » du réglage `REGLAGE_GRAINES` d'un début de corpus, dont
 * l'identifiant est `GRAINES_PAR_TOUR` (`core/boucle-graphe.ts`), comme sur les débuts de boucle de
 * graphe.
 */
export const GRAINES_PAR_PIECE = "Une par pièce";

/** Le libellé de la même option sur les débuts de boucle par voix, par canal, par créneau, par cercle et collection. */
export const GRAINES_PAR_PASSE = "Une par passe";

/**
 * Le réglage « Graines » des débuts de boucle par voix, par canal, par créneau, par cercle et collection, le même
 * pour tous. Ce n'est pas une graine et il ne porte donc pas le rôle : c'est un choix que le
 * pilote lit (`ui/moteur/pilotes.ts`), et que l'exécuteur du début ne lit pas.
 */
export const REGLAGE_GRAINES_DES_PASSES = reglagePartage({
  nom: REGLAGE_GRAINES, nomEn: "Seeds", type: "choix",
  options: [GRAINES_PAR_PASSE, "Identiques"], optionsEn: ["One per pass", "Identical"],
  optionIds: [GRAINES_PAR_TOUR, "Identiques"], defaut: GRAINES_PAR_PASSE, defautEn: "One per pass",
  doc: "Ce que deviennent les réglages « Graine » des composants rejoués à chaque passe. « Une par passe » mêle le numéro de la passe à chaque graine, « Identiques » leur donne à toutes la même. Une graine à zéro est tirée une fois pour toutes les passes, et la reposer les refait toutes.",
  docEn: "What becomes of the « Seed » settings of the nodes replayed at each pass. « One per pass » mixes the number of the pass into every seed, « Identical » gives them all the same one. A seed at zero is drawn once for all the passes, and putting it back makes them all again.",
});

/** Les libellés qu'un graphe écrit à la main peut porter pour l'option qui mêle la passe, en plus de son identifiant. */
const LIBELLES_PAR_PASSE: readonly unknown[] = [GRAINES_PAR_PIECE, "One per piece", GRAINES_PAR_PASSE, "One per pass"];

/**
 * Ce qu'une boucle à passes demande de ses graines, lu sur son nœud de début, ou `null`.
 *
 * TOUTES LES BOUCLES À PASSES LE DEMANDENT DEPUIS LE 2026-11-29 : le corpus, les boucles par voix, par
 * créneau et par cercle, et le lot. Avant, seul le corpus le faisait ; dans les autres, une graine à
 * zéro se tirait à neuf à chaque passe, et le message ne rendait que celle de la dernière, si bien que
 * rien ne se rejouait. Le défaut est « Une par passe », décision de Fabien du 2026-11-29, et vaut pour
 * les graphes enregistrés, qui n'ont pas le réglage : une graine fixe posée dans le corps d'une de ces
 * boucles y rend désormais une graine différente à chaque passe. LE RÉGLAGE EST LU BRUT, comme celui
 * d'une boucle de graphe (`deplierBoucles`) : sa valeur rangée est l'identifiant, et un graphe écrit à
 * la main qui porterait le libellé est lu de même.
 */
export function grainesDeLaBoucle(
  debut: { data?: { ficheId?: string; parametres?: Record<string, unknown> } } | undefined,
  reglage: string, parTour: string,
): "identiques" | "par-passe" | null {
  const ficheId = debut?.data?.ficheId;
  if (!ficheId || !(FICHES_BOUCLE_DEBUT.includes(ficheId) || FICHES_LOT_DEBUT.includes(ficheId))) return null;
  const brut = debut?.data?.parametres?.[reglage];
  if (brut === undefined || brut === parTour || LIBELLES_PAR_PASSE.includes(brut)) return "par-passe";
  return "identiques";
}

/**
 * Les sortes de boucle par passes : le nœud qui ouvre chacune, et ceux qui la referment.
 *
 * LE PILOTE N'A PAS À LES CONNAÎTRE UNE PAR UNE. Ce qui fait une boucle n'est pas ce sur quoi elle
 * itère, c'est qu'elle découvre son compte en s'exécutant : voix, créneaux ou ce qu'on voudra, le
 * pilote lance une passe et regarde. Un début de boucle qui découperait par mesure ou par accord
 * s'ajoute ici, et rien d'autre ne bouge.
 *
 * UNE FIN PAR TYPE RENDU, QUAND LE DÉBUT N'EN IMPOSE AUCUN. Un créneau ne dit qu'un instant et une durée :
 * la chaîne peut y calculer une séquence, un fichier MIDI ou un son (lot 4 du plan « Les mêmes boucles
 * pour l'audio, la séquence et le MIDI », 2026-12-19). Une boucle par voix rend des voix, et n'a qu'une fin.
 */
const SORTES: ReadonlyMap<string, readonly string[]> = new Map([
  [FICHE_BOUCLE_DEBUT, [FICHE_BOUCLE_FIN]],
  [FICHE_CANAL_DEBUT, [FICHE_CANAL_FIN]],
  [FICHE_CRENEAU_DEBUT, [FICHE_CRENEAU_FIN, FICHE_CRENEAU_FIN_MIDI, FICHE_CRENEAU_FIN_AUDIO]],
  [FICHE_CERCLE_DEBUT, [FICHE_CERCLE_FIN]],
  [FICHE_CORPUS_DEBUT, [FICHE_CORPUS_FIN]],
]);
/** La sorte d'un début et d'une fin, nommée par la fiche du début. */
const SORTE_DU_DEBUT: ReadonlyMap<string, string> = new Map([...SORTES.keys()].map((debut) => [debut, debut]));
const SORTE_DE_LA_FIN: ReadonlyMap<string, string> =
  new Map([...SORTES].flatMap(([debut, fins]) => fins.map((fin): [string, string] => [fin, debut])));

/** Les nœuds qui ouvrent une boucle sur une valeur, et ceux qui la referment. */
export const FICHES_BOUCLE_DEBUT: readonly string[] = [...SORTE_DU_DEBUT.keys()];
export const FICHES_BOUCLE_FIN: readonly string[] = [...SORTE_DE_LA_FIN.keys()];

export interface BoucleCourante {
  /** Le nœud de début qui commande cette boucle, pour invalider son cache à chaque passe. */
  debutId: string;
  /** Les nœuds qui la referment. */
  finsIds: string[];
  /** La passe en cours, à partir de zéro. */
  index: number;
  /**
   * Les morceaux à parcourir, publiés par le nœud de début à sa première passe.
   *
   * Vides tant que la découverte n'a pas eu lieu : le pilote lance alors une passe et regarde.
   *
   * LE TYPE EST OUVERT PARCE QUE LE PILOTE N'EN LIT QUE LA LONGUEUR. Ce sur quoi une boucle itère
   * ne le regarde pas : des voix et des créneaux sont des séquences, une boucle de transformation
   * parcourt des cercles. Chaque sorte de boucle relit ses morceaux avec son propre accesseur, et
   * c'est là que le type revient.
   */
  morceaux: unknown[];
  /**
   * Ce que chaque fin a recueilli, une entrée par passe, par l'identifiant de la fin.
   *
   * CHACUNE LA SIENNE, depuis qu'un début par créneau peut se refermer sur une séquence, un fichier MIDI et
   * un son à la fois (2026-12-19). D'une seule liste pour toutes, la dernière à passer écrasait les autres.
   */
  recoltes: Map<string, unknown[]>;
  /** Ce qui dépend de cette boucle : l'aval de son début et de ses fins. Posé par le pilote. */
  aval?: ReadonlySet<string>;
  /** Vrai à la dernière passe que la borne totale accorde, même s'il en reste à demander. Posé par le pilote. */
  derniere?: boolean;
}

/**
 * Les boucles en cours, de la plus extérieure à la plus intérieure.
 *
 * UNE PILE ET NON UNE SEULE BOUCLE, pour qu'elles s'emboîtent. Une boîte de maquette qui contient
 * une polyphonie demande deux boucles l'une dans l'autre : pour chaque créneau, pour chaque voix.
 * Le graphe s'exécutant d'un bloc, une passe correspond à UNE combinaison d'index, et le pilote les
 * énumère comme un compteur dont le chiffre des unités est la boucle la plus intérieure.
 *
 * CHAQUE NŒUD RETROUVE LA SIENNE PAR SON IDENTIFIANT, non par la position dans la pile : deux
 * boucles de même sorte ne se distingueraient pas autrement, et le début comme la fin doivent
 * pouvoir lire leur propre état.
 */
let pile: BoucleCourante[] = [];

/** Posée par l'interface avant chaque passe, et vidée quand les boucles sont finies. */
export function publierBoucles(boucles: readonly BoucleCourante[]): void {
  pile = [...boucles];
}

/** Compatible avec l'ancien appel : une seule boucle, ou aucune. */
export function publierBoucle(b: BoucleCourante | null): void {
  pile = b ? [b] : [];
}

/** Toutes les boucles en cours, de la plus extérieure à la plus intérieure. */
export function boucles(): readonly BoucleCourante[] {
  return pile;
}

/** La boucle la plus intérieure, ou null. Ce que lisait l'ancien appel. */
export function boucleCourante(): BoucleCourante | null {
  return pile.length > 0 ? pile[pile.length - 1] : null;
}

/** La boucle que commande ce nœud de début, ou null. */
export function boucleDuDebut(debutId: string): BoucleCourante | null {
  return pile.find((b) => b.debutId === debutId) ?? null;
}

/** La boucle que referme ce nœud de fin, ou null. */
export function boucleDeLaFin(finId: string): BoucleCourante | null {
  return pile.find((b) => b.finsIds.includes(finId)) ?? null;
}

/**
 * Inscrit les morceaux découverts par un début, si ce n'est pas déjà fait.
 *
 * LA DÉCOUVERTE N'A LIEU QU'UNE FOIS PAR TOUR DE LA BOUCLE QUI L'ENTOURE. Dans une boucle seule,
 * c'est une fois pour toutes : l'entrée ne change pas d'une passe à l'autre, et la réinscrire
 * ferait varier le compte en cours de route. Emboîtée, c'est autre chose : quand le créneau change,
 * les voix qu'il porte changent aussi, et la boucle intérieure doit redécouvrir. Le pilote efface
 * donc les morceaux des boucles intérieures quand il fait avancer une boucle extérieure.
 */
export function decouvrirPour(debutId: string, morceaux: readonly unknown[]): void {
  const b = boucleDuDebut(debutId);
  if (b && b.morceaux.length === 0) b.morceaux = [...morceaux];
}

/** Le morceau de la passe en cours, pour ce début : une séquence, ou le type que ce début a publié. */
export function morceauPour<T = Sequence>(debutId: string): T | null {
  const b = boucleDuDebut(debutId);
  return b ? ((b.morceaux[b.index] as T | undefined) ?? null) : null;
}

/** La fin de boucle dépose ce que la passe a produit, dans SA boucle. */
export function recolterPour(finId: string, valeur: unknown): void {
  const b = boucleDeLaFin(finId);
  if (!b) return;
  const siennes = b.recoltes.get(finId) ?? [];
  siennes[b.index] = valeur;
  b.recoltes.set(finId, siennes);
}

/** Ce que cette fin a déposé, une entrée par passe ; une passe où elle n'a rien déposé y laisse un trou. */
export const recoltesDe = (finId: string): readonly unknown[] => boucleDeLaFin(finId)?.recoltes.get(finId) ?? [];

/**
 * La boucle dont ce nœud dépend et qui n'a pas fini, ou null : ce qu'il reçoit n'est alors qu'un morceau.
 *
 * POUR QUI ÉCRIT UN FICHIER, et n'a donc pas de seconde chance. Une fin de boucle rend à chaque passe le
 * morceau de cette passe, et l'ensemble à la dernière seulement. Une fin de lot placée après elle
 * écrivait dès le premier : une pièce à quatre voix donnait le fichier de sa première voix, et le
 * résultat entier se voyait refuser la place, « déjà dans le dossier de sortie ». Trouvé le 2026-12-19
 * en emboîtant les collections et les boucles par voix.
 *
 * SEULEMENT POUR CE QUI EN DÉPEND. Un nœud d'une autre branche est servi par le cache dès la seconde
 * passe : lui dire d'attendre la dernière, c'est lui dire d'attendre une exécution qui ne viendra pas.
 */
export function boucleInacheveePour(noeudId: string): BoucleCourante | null {
  return pile.find((b) => b.aval?.has(noeudId) && inachevee(b)) ?? null;
}

/** Vrai quand il reste des passes à cette boucle, et que la borne totale les accorde. */
const inachevee = (b: BoucleCourante): boolean =>
  !b.derniere && b.index + 1 < Math.min(b.morceaux.length, PASSES_MAX_BOUCLE);

/**
 * Vrai quand cette fin n'a pas encore tout reçu : sa boucle a d'autres passes, ou une boucle qu'elle mène,
 * et dont la fin dépend, n'a pas fini la sienne.
 *
 * LES BOUCLES QUI LA MÈNENT NE COMPTENT PAS : à chaque tour d'elles, cette fin réunit et rend un ensemble.
 * POUR UNE FIN DONT LA RÉUNION COÛTE, étirer des sons par exemple : au dernier créneau, une boucle du dedans
 * la ferait recommencer à chacun de ses tours, sur un morceau. `leDedans` à faux ne regarde que sa boucle.
 */
export function finAttend(finId: string, leDedans = true): boolean {
  const rang = pile.findIndex((b) => b.finsIds.includes(finId));
  return rang >= 0 && (inachevee(pile[rang]) || (leDedans && pile.slice(rang + 1).some((b) => b.aval?.has(finId) && inachevee(b))));
}

/**
 * Ce que la fin a recueilli à la passe PRÉCÉDENTE qui a rendu quelque chose, pour ce début.
 *
 * C'EST LA RÉTROACTION, ET ELLE NE PASSE PAS PAR UNE ARÊTE. Une boucle qui transforme veut donner à
 * la passe k ce que la passe k−1 a produit : trois rotations d'une place sont une rotation de trois,
 * mais trois permutations tirées sont autre chose que la troisième. Relier la fin au début fermerait
 * un cycle, et le graphe l'interdit à juste titre. Le début s'exécutant avant la fin dans une passe,
 * il lit ici ce que la fin a déposé au tour d'avant : le graphe reste acyclique, et la valeur
 * chemine par le même module ambiant que le reste de la boucle.
 *
 * RIEN À LA PREMIÈRE PASSE, et l'appelant y met sa source : c'est ce qui amorce la chaîne. De plusieurs
 * fins, c'est la première du graphe qui a recueilli quelque chose qui répond.
 *
 * UNE PASSE EN ÉCHEC NE ROMPT PAS LA CHAÎNE : on remonte au dernier résultat rendu (décision de Fabien,
 * 2026-12-20). Faute de rien trouver à la passe d'avant, l'appelant reprenait sa source, et trois rotations
 * dont la deuxième échouait rendaient deux fois le même cercle.
 */
export function recoltePrecedentePour(debutId: string): unknown {
  const b = boucleDuDebut(debutId);
  if (!b) return null;
  for (let passe = b.index - 1; passe >= 0; passe--) {
    const rendu = b.finsIds.map((fin) => b.recoltes.get(fin)?.[passe]).find((r) => r !== undefined && r !== null);
    if (rendu !== undefined) return rendu;
  }
  return null;
}

/** Ce qu'une planification rend au pilote. */
export interface PlanBoucle {
  debutId: string;
  /**
   * Les fins de boucle du graphe, dont l'amont est le CORPS et doit rejouer à chaque passe.
   *
   * POURQUOI LA FIN ET PAS SEULEMENT LE DÉBUT. Le pilote invalidait le cache du début et de son
   * aval, ce qui suffit quand le corps lit le début. Une boucle par créneau n'y oblige pas : un
   * contenu qui ne consulte pas sa place n'est PAS un descendant du début, et le cache le gelait
   * alors, la boucle rendant trois fois la même passe. Relevé dans l'application, le début
   * annonçant « créneau 3/3 » quand la fin en était restée à « passe 1/3 ». Le corps se désigne
   * donc par l'autre bout : c'est ce qui alimente la fin.
   */
  finsIds: string[];
  /** Vrai quand plusieurs débuts se disputent le commandement. */
  plusieursDebuts: boolean;
}

/**
 * Cherche un début de boucle dans le graphe.
 *
 * ELLE NE DIT PAS COMBIEN DE PASSES, et c'est toute la différence avec la planification d'un lot :
 * le compte n'existe pas encore. Elle dit seulement qu'il y a une boucle à mener, ce qui suffit au
 * pilote pour lancer la première passe et regarder ce qu'elle a découvert.
 */
export function planifierBoucle(
  noeuds: readonly { id: string; data?: { ficheId?: string } }[],
): PlanBoucle | null {
  const debuts = noeuds.filter((n) => FICHES_BOUCLE_DEBUT.includes(n.data?.ficheId ?? ""));
  if (debuts.length === 0) return null;
  return {
    debutId: debuts[0].id,
    finsIds: noeuds.filter((n) => FICHES_BOUCLE_FIN.includes(n.data?.ficheId ?? "")).map((n) => n.id),
    plusieursDebuts: debuts.length > 1,
  };
}

export interface PlanBoucles {
  /** Les boucles, de la plus extérieure à la plus intérieure. */
  boucles: BouclePlanifiee[];
  /**
   * Vrai quand deux boucles ne s'emboîtent pas, aucune ne contenant l'autre.
   *
   * CE CAS N'EST PAS SUPPORTABLE TEL QUEL, et il vaut mieux le dire. Le graphe s'exécutant d'un
   * bloc, une passe est une combinaison d'index : deux boucles indépendantes tourneraient l'une
   * DANS l'autre, chacune autant de fois que le produit, au lieu de tourner côte à côte. Le pilote
   * les mène donc emboîtées et le signale, plutôt que de rendre un résultat qu'on croirait juste.
   */
  independantes: boolean;
}

/**
 * Repère toutes les boucles et les ordonne de l'extérieure à l'intérieure.
 *
 * L'EMBOÎTEMENT SE LIT DANS LE GRAPHE, non dans un réglage : `plan-des-passes.ts` rattache chaque fin à
 * son début, puis dit quelle boucle mène l'autre.
 */
export function planifierBoucles(
  noeuds: readonly { id: string; data?: { ficheId?: string } }[],
  descendantsDe: (id: string) => readonly string[],
  ancetresDe: (id: string) => readonly string[],
): PlanBoucles | null {
  const bouts = (sortes: ReadonlyMap<string, string>): BoutDeBoucle[] => noeuds.flatMap((n) => {
    const sorte = sortes.get(n.data?.ficheId ?? "");
    return sorte === undefined ? [] : [{ id: n.id, sorte }];
  });
  const debuts = bouts(SORTE_DU_DEBUT);
  if (debuts.length === 0) return null;
  const liens = { descendantsDe, ancetresDe };
  return ordonnerLesBoucles(apparierLesFins(debuts, bouts(SORTE_DE_LA_FIN), liens), liens);
}

/** Le nombre de passes qui restent après la découverte. Zéro quand rien n'a été découvert. */
export const passesRestantes = (b: BoucleCourante | null): number =>
  Math.max(0, (b?.morceaux.length ?? 0) - 1);

/**
 * Le nombre total de passes qu'une exécution accepte, quelle que soit la profondeur.
 *
 * CHAQUE PASSE EST UNE EXÉCUTION DU GRAPHE ENTIER, et c'est ce qui fixe l'ordre de grandeur : deux
 * cent cinquante-six passes sont déjà longues sur une pièce ordinaire. La borne n'est pas cachée :
 * le composant de début donne le rang atteint SUR LE NOMBRE DEMANDÉ, « créneau 256/300 », de sorte
 * qu'une valeur qu'elle ne laisse pas atteindre se voit.
 */
export const PASSES_MAX_TOTAL = 256;

/**
 * Combien de tours au plus pour UNE boucle.
 *
 * ELLE VALAIT TRENTE-DEUX, ET C'EST FINI — décidé par Fabien : « je n'aime pas l'idée des boucles
 * plafonnées à 32, nous allons déroger à une règle et laisser le champ ouvert pour l'utilisateur ».
 * Sa raison d'être était que le compte vient des DONNÉES — une boucle par voix fait un tour par
 * voix — et que trente-deux était la borne que le dépliage de boucle appliquait déjà à son propre
 * compte de tours. Ce compte-là est ouvert maintenant, et la boucle par créneau comme la boucle par
 * cercle tiennent le leur d'un RÉGLAGE que l'utilisateur écrit : une borne plus basse que le total
 * rognerait ce qu'il a demandé sans autre raison qu'une habitude.
 *
 * ELLE NE DISPARAÎT PAS POUR AUTANT, et c'est ce qui fait tenir la preuve d'arrêt : le compteur de
 * `avancerBoucles` a besoin qu'aucun rang ne puisse croître sans fin. Elle vaut donc le budget
 * entier, ce qui la rend inoffensive sur une boucle seule et laisse le total faire son office dès
 * qu'elles s'emboîtent.
 */
export const PASSES_MAX_BOUCLE = PASSES_MAX_TOTAL;

/**
 * Fait avancer le compteur, la boucle la plus INTÉRIEURE d'abord, et dit s'il reste un tour.
 *
 * C'EST UN COMPTEUR KILOMÉTRIQUE, et il se termine pour la même raison qu'un compteur : chaque
 * appel augmente d'un cran le rang le plus à droite qui peut l'être, et remet à zéro tout ce qui
 * suit. Aucun rang ne dépasse `PASSES_MAX_BOUCLE`, donc le nombre d'états est fini, donc la suite
 * des appels s'arrête — elle rend `false` quand tous les rangs sont au bout.
 *
 * QUAND UNE BOUCLE EXTÉRIEURE AVANCE, CE QU'ELLE CONTIENT EST OUBLIÉ. Les voix d'un créneau ne sont
 * pas celles du suivant : une boucle intérieure doit redécouvrir ses morceaux, faute de quoi elle
 * rejouerait ceux du premier tour pendant toute la pièce. C'est ce qui permet aussi aux morceaux de
 * GRANDIR d'un tour à l'autre sans que la terminaison en souffre : la borne ne bouge pas.
 *
 * SORTI DU HOOK POUR ÊTRE ÉPROUVÉ. Une mécanique qui doit s'arrêter ne se vérifie pas à l'œil, et un
 * compteur enfermé dans un composant React n'est atteignable par aucun test de ce dépôt.
 */
export function avancerBoucles(etats: BoucleCourante[]): boolean {
  for (let k = etats.length - 1; k >= 0; k--) {
    const combien = Math.min(etats[k].morceaux.length, PASSES_MAX_BOUCLE);
    // LE RANG EST RAMENÉ DANS SES BORNES AVANT D'ÊTRE LU. Aucun chemin d'aujourd'hui ne pose un rang
    // négatif — il naît à zéro et n'est qu'incrémenté ou remis à zéro —, mais le compteur le
    // suivrait s'il en trouvait un : à moins cinq sur une boucle sans morceau, il rendrait `true`
    // cinq fois, c'est-à-dire cinq exécutions du graphe entier pour une boucle vide. Mesuré, puis
    // clos. Une fonction dont tout l'intérêt est de s'arrêter doit s'arrêter sur n'importe quelle
    // entrée que sa signature permet, et non seulement sur celles que ses appelants lui donnent.
    const rang = Math.max(0, Math.floor(etats[k].index));
    etats[k].index = rang;
    if (rang + 1 < combien) {
      etats[k].index = rang + 1;
      for (let p = k + 1; p < etats.length; p++) {
        etats[p].index = 0;
        etats[p].morceaux = [];
        etats[p].recoltes = new Map();
      }
      return true;
    }
  }
  return false;
}
