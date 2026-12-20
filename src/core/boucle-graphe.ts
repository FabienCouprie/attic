// core/boucle-graphe.ts — Déplier une boucle de graphe en une chaîne.
//
// Le moteur d'Attic exécute un graphe ACYCLIQUE : chaque nœud une fois, dans l'ordre
// topologique. Une boucle est un cycle, et un cycle n'a pas d'ordre topologique. Plutôt
// que d'apprendre au moteur à revenir en arrière — ce qui demanderait de casser le cache,
// les statuts et l'annulation —, on déplie : les nœuds entre le début et la fin de boucle
// sont recopiés n fois, chaque copie recevant le résultat de la précédente — sauf si le début de
// boucle redonne au contraire son entrée à chaque tour, ce que le rôle déclaré par sa fiche tranche.
//
// C'est exactement la sémantique demandée. Si la chaîne interne transpose d'un demi-ton,
// la deuxième copie transpose le résultat déjà transposé : au deuxième tour, deux
// demi-tons. Et les n résultats arrivent tous sur le nœud de fin, qui en fait ce que sa
// variante annonce — bout à bout (A), le dernier seul (B), ou empilés (C).
//
// Le même procédé sert déjà aux méta-composants (`aplatirGraphe`) : le graphe exécuté
// n'est pas celui qu'on voit, et c'est sans conséquence puisque les statuts remontent aux
// nœuds visibles.
import { choisirLeDebut } from "./boucle-emboitement";
import { ancetres, descendants } from "./graphe";
import type { AreteG, NoeudG } from "./meta";
import type { IndicesMoteur } from "./types";

/**
 * Ce que le dépliage lit d'une fiche : son rôle dans une boucle, tel qu'elle le déclare.
 *
 * LE CŒUR LIT LE RÔLE SUR LA FICHE, IL NE NOMME PLUS LES IDENTIFIANTS, depuis la pièce P2 du plan des
 * identifiants, le 2026-11-21. Ce module tenait la liste des débuts, des fins, de ceux qui rebouclent
 * et des boucles par passes, en identifiants audio, au motif que « le moteur nomme les identifiants
 * dont il dépend, il ne lit pas les fiches ». La préparation qui l'appelle lisait pourtant déjà
 * `executerEnDernier` sur la fiche, et la liste avait deux défauts. Un second domaine ne pouvait avoir
 * de boucle qu'en empruntant ces noms. Et une fin posée sous l'ancien identifiant
 * `boucle-graphe-fin-a`, que le registre ouvre bien, ne refermait rien : MESURÉ par `preparerLaPasse`
 * sur le vrai registre, zéro boucle dépliée et `debut-sans-fin`, contre trois tours sous
 * l'identifiant canonique. Le rôle passe désormais par `trouverDef`, alias compris, et le dépliage
 * reste une fonction pure : il reçoit une fonction, non le registre.
 *
 * DEUX SORTES DE DÉBUT, ET UNE SEULE CHOSE LES SÉPARE : « reboucle » part du résultat du tour
 * précédent, « repete » repart de l'entrée du début. Ce n'est pas un réglage, parce qu'un plan ne
 * demande pas une variante du rebouclage mais son contraire, et qu'un graphe doit dire depuis le
 * canevas lequel des deux déroulés il décrit. MESURÉ DANS L'APPLICATION quand la boucle sur un plan
 * est née : branchée sur le rebouclage, son deuxième tour recevait l'audio du premier sur une entrée
 * texte, et la fin annonçait « Entrée en erreur : d#1::tm ».
 *
 * TROIS FINS, ET UN SEUL RÔLE. Ce qui les sépare n'est pas la façon de répéter la chaîne, qui est
 * identique, mais ce que chacune fait des n résultats une fois qu'ils sont là : le dépliage n'a pas à
 * les distinguer.
 *
 * ET CE QUE LA BOUCLE PORTE SE LIT SUR SES PORTS, depuis qu'un son et un MIDI ont chacun la leur : une
 * fin ne referme un début qui reboucle que si ce qu'elle reçoit peut en ressortir. Voir
 * `core/boucle-emboitement.ts`.
 */
export type RoleDeBoucle = Pick<IndicesMoteur, "debutDeBoucle" | "finDeBoucle" | "boucleParPasses"> & {
  entrees?: readonly { type: string }[];
  sorties?: readonly { type: string }[];
};

/** Le rôle de la fiche qu'un nœud porte, par son identifiant ; `undefined` pour une fiche inconnue. */
export type LireRoleDeBoucle = (ficheId: string) => RoleDeBoucle | undefined;

/**
 * Les réglages qu'un début de boucle déclare et que le dépliage lit. Les fiches du domaine prennent
 * leur nom ici : c'est le cœur qui définit ce qu'un début de boucle doit porter.
 */
export const REGLAGE_TOURS = "Tours";
export const REGLAGE_GRAINES = "Graines";

/**
 * Un tour au moins, et AUCUN PLAFOND — décidé par Fabien : « je n'aime pas l'idée des boucles
 * plafonnées à 32, nous allons déroger à une règle et laisser le champ ouvert pour l'utilisateur ».
 *
 * CE QUI EST PERDU, ET CE QUI NE L'EST PAS. Le réglage était borné à trente-deux, et l'on tenait
 * donc le coût par une valeur qu'aucune main ne pouvait dépasser. Ce qui coûte n'est pourtant pas le
 * nombre de tours : c'est le nombre de COPIES, et `COPIES_MAX` le borne déjà, pour toutes les
 * boucles à la fois, imbrications comprises. Un ventre d'un seul nœud supporte donc mille tours,
 * quand un ventre de trente-deux n'en supporte que trente-deux : c'est la même limite, mais posée là
 * où la mémoire se dépense.
 *
 * ET LE REFUS SE VOIT, là où un bornage silencieux mentait. Un réglage clos à trente-deux ramenait
 * « 999 » à trente-deux sans rien dire ; le plafond des copies, lui, refuse en NOMMANT ce qu'il
 * aurait fallu. Un utilisateur qui demande trop l'apprend, au lieu d'obtenir autre chose que ce
 * qu'il a écrit.
 */
const TOURS_MIN = 1;

/**
 * Le nombre total de copies qu'un dépliage a le droit de fabriquer.
 *
 * POURQUOI UN PLAFOND SUR LE TOTAL, ET PAS SEULEMENT PAR BOUCLE. Le réglage d'une boucle est
 * OUVERT ; c'est ici que le coût se tient, et nulle part ailleurs. Des boucles IMBRIQUÉES
 * multiplient : une chaîne de quatre nœuds sous deux boucles de trente-deux tours en fabriquerait
 * plus de quatre mille, dont chacune tient un tampon audio le temps du run. Sans ce plafond, le
 * dépliage réussirait et c'est l'exécution qui s'effondrerait, sans que rien n'ait prévenu.
 *
 * MILLE VINGT-QUATRE, ET NON UN NOMBRE ROND CHOISI AU HASARD : c'est ce qu'un ventre de quatre nœuds
 * donne sous deux boucles de seize tours, ou huit nœuds sous seize et huit. Mesuré sur le banc de
 * deux boucles en série, 256 copies d'une découpe aléatoire tiennent 1 260 Mo de tampons ; quatre
 * fois plus en tiendrait cinq gigaoctets, ce qu'aucune machine ordinaire ne rend sans souffrir.
 */
export const COPIES_MAX = 1024;

export type ProblemeBoucle =
  /** Une fin de boucle sans début en amont. */
  | "fin-sans-debut"
  /** Un début de boucle sans fin en aval. */
  | "debut-sans-fin"
  /** Deux débuts en amont d'une même fin : on ne sait pas lequel referme la boucle. */
  | "debuts-multiples"
  /** La fin ne porte pas le même type que le début qu'elle refermerait, et qui n'a pas de fin à lui. */
  | "types-differents"
  /** Une boucle restée ouverte est dans le ventre de celle-ci. */
  | "boucle-imbriquee"
  /** Le dépliage fabriquerait plus de copies que `COPIES_MAX` : l'exécution s'effondrerait. */
  | "trop-de-copies"
  /** Une boucle menée PAR PASSES est dans le ventre : ses copies ne boucleraient pas. */
  | "boucle-par-passe-dedans"
  /** Rien entre le début et la fin : il n'y a rien à répéter. */
  | "boucle-vide";

export interface ResultatDepliage {
  noeuds: NoeudG[];
  aretes: AreteG[];
  /** Copie → nœud d'origine, pour que les statuts remontent au nœud visible. */
  origines: Map<string, string>;
  /** Ce qui empêche une boucle de se déplier, à signaler sur le nœud concerné. */
  problemes: { noeudId: string; code: ProblemeBoucle }[];
  /**
   * Les boucles effectivement dépliées, et en combien de tours.
   *
   * POURQUOI LE DÉPLIAGE LE DIT PLUTÔT QUE QUELQU'UN NE LE DEVINE. Un début de boucle est RETIRÉ du
   * graphe exécuté : il ne tourne jamais, ne rend rien, et restait donc « En attente » pour
   * toujours, ce qui ne dit rien de ce qui s'est passé. Relevé par Fabien. Le nombre de tours se
   * lirait bien dans les identifiants engendrés, mais le déduire d'une convention de nommage est
   * précisément ce qu'on ne veut pas : le dépliage le SAIT, il le rend.
   */
  /**
   * Les boucles dépliées, avec ce qui les traverse.
   *
   * LES DEUX TRAVERSÉES SONT LICITES ET LEUR SENS NE SE DEVINE PAS — relevé par Fabien. Une entrée
   * venue du dehors alimente CHAQUE tour à l'identique ; une sortie prise ailleurs que par la fin
   * ne sort QU'UNE FOIS, au dernier tour. Un seul câble, et une valeur sur trente-deux qui
   * s'échappe : rien à l'écran ne le disait, et c'est le début de boucle qui le dira.
   */
  depliees: {
    debutId: string;
    /** La fin qui referme cette boucle : le seul nœud visible qui rende ce que les tours ont fait. */
    finId: string;
    /**
     * Les copies qui forment son corps dans le graphe rendu, que le moteur lâche en fin de run.
     *
     * VIDE POUR UNE BOUCLE INTÉRIEURE, et c'est juste : l'extérieure a recopié ses copies sous des
     * identifiants neufs, qui appartiennent au corps de l'extérieure. C'est celle-ci qui se saute.
     */
    copies: string[];
    tours: number;
    /** Combien d'arêtes entrent dans le ventre depuis le dehors, autrement que par le début. */
    entreesDuDehors: number;
    /** Combien en sortent vers le dehors, autrement que par la fin : du ventre, ou du début lui-même. */
    sortiesVersDehors: number;
  }[];
  /**
   * Le numéro de tour de chaque copie, quand sa boucle demande des graines qui varient.
   *
   * VIDE PAR DÉFAUT, ET C'EST VOULU : l'option est EXPLICITE, demandée par Fabien. Sans elle, une
   * boucle recopie ses nœuds à l'identique, graine comprise, et rend donc la même chose à chaque
   * tour — ce que fait tout graphe enregistré jusqu'ici, et qui ne doit pas changer sous les pieds
   * de qui l'a réglé ainsi.
   *
   * LE TOUR NE SE POSE PAS DANS LES DONNÉES DU NŒUD, mais se rend à part. Un champ ajouté aux
   * données d'une copie remonterait au nœud visible par le report des champs, et décrirait une
   * exécution qui n'a plus lieu ; c'est la faute même que le contrat de composant existe pour
   * empêcher. Le moteur lit cette table et mélange le tour à la graine.
   */
  toursDesCopies: Map<string, number>;
}

/** Ce que le réglage « Graines » d'un début de boucle peut valoir. */
export const GRAINES_PAR_TOUR = "Une par tour";

const nombreDeTours = (n: NoeudG): number => {
  const brut = Number((n.data.parametres as Record<string, unknown> | undefined)?.[REGLAGE_TOURS] ?? 3);
  if (!Number.isFinite(brut)) return 3;
  return Math.max(TOURS_MIN, Math.round(brut));
};

/**
 * Déplie toutes les boucles d'un graphe, le rôle de chaque nœud lu sur sa fiche par `roleDe`.
 *
 * Les graphes sans nœud de boucle ressortent inchangés — c'est le cas courant, et il ne
 * doit rien coûter.
 *
 * `fluxCompatibles` dit si une valeur d'un type peut entrer dans un port d'un autre : il apparie chaque
 * fin à un début de son type. Sans lui, ou sans ports déclarés, toute fin referme tout début.
 */
export function deplierBoucles(
  noeuds: NoeudG[], aretes: AreteG[], roleDe: LireRoleDeBoucle,
  fluxCompatibles: (source: string, cible: string) => boolean = () => true,
): ResultatDepliage {
  const role = (ficheId: string | undefined) => (ficheId === undefined ? undefined : roleDe(ficheId));
  const estDebutDeBoucle = (ficheId: string | undefined) => role(ficheId)?.debutDeBoucle !== undefined;
  const estFinDeBoucle = (ficheId: string | undefined) => role(ficheId)?.finDeBoucle === true;
  const fins = noeuds.filter((n) => estFinDeBoucle(n.data.ficheId));
  const debuts = noeuds.filter((n) => estDebutDeBoucle(n.data.ficheId));
  if (fins.length === 0 && debuts.length === 0) {
    return { noeuds, aretes, origines: new Map(), problemes: [], depliees: [], toursDesCopies: new Map() };
  }

  let courantN = noeuds.map((n) => ({ ...n }));
  let courantE = aretes.map((a) => ({ ...a }));
  const origines = new Map<string, string>();
  const problemes: { noeudId: string; code: ProblemeBoucle }[] = [];
  const depliees: ResultatDepliage["depliees"] = [];
  const toursDesCopies = new Map<string, number>();
  const debutsTraites = new Set<string>();

  const finsTraitees = new Set<string>();
  let copiesProduites = 0;

  // LES BOUCLES SE DÉPLIENT DE LA PLUS INTÉRIEURE VERS LA PLUS EXTÉRIEURE, et c'est tout ce qu'il
  // aura fallu pour prendre l'imbrication en charge. Une fois l'intérieure dépliée, son début a
  // disparu et sa chaîne est devenue des copies ordinaires : l'extérieure ne voit plus alors aucune
  // boucle dans son ventre, et l'algorithme d'une boucle seule s'y applique sans rien changer. La
  // fin intérieure, elle, reste — et se recopie à chaque tour de l'extérieure, ce qui est justement
  // ce qu'on veut, chaque tour du dehors ayant besoin de son propre résultat du dedans.
  //
  // L'ORDRE SE LIT SUR LES ARÊTES : une fin est intérieure à une autre quand elle est son ancêtre.
  // On compte donc, pour chaque fin, combien d'autres fins la précèdent, et l'on traite les plus
  // petits comptes d'abord. Deux boucles côte à côte ont le même compte et gardent leur ordre.
  const ancetresDe = new Map(fins.map((f) => [f.id, ancetres(f.id, aretes)]));
  const profondeur = new Map(fins.map((f) => [
    f.id, fins.filter((g) => g.id !== f.id && ancetresDe.get(f.id)!.has(g.id)).length,
  ]));
  const ordreDesFins = [...fins].sort((x, y) => profondeur.get(x.id)! - profondeur.get(y.id)!);

  // UNE FIN REFERME UN DÉBUT QUI REBOUCLE SI CE QU'ELLE REÇOIT PEUT EN RESSORTIR, et tout début qui
  // répète, dont les tours repartent de sa propre entrée.
  const ficheIdDe = new Map(noeuds.map((n) => [n.id, n.data.ficheId]));
  const peutRefermer = (finId: string, debutId: string): boolean => {
    const debut = role(ficheIdDe.get(debutId));
    const recu = role(ficheIdDe.get(finId))?.entrees?.[0]?.type, rendu = debut?.sorties?.[0]?.type;
    return debut?.debutDeBoucle === "repete" || !recu || !rendu || fluxCompatibles(recu, rendu);
  };
  /** Les débuts qu'un autre début, resté ouvert dans leur ventre, empêche de se refermer. */
  const bloques = new Set<string>();

  for (const fin of ordreDesFins) {
    const enAmont = ancetres(fin.id, courantE);
    const debutsAmont = [...enAmont].filter(
      (id) => estDebutDeBoucle(courantN.find((n) => n.id === id)?.data.ficheId) && !debutsTraites.has(id),
    );
    if (debutsAmont.length === 0) { problemes.push({ noeudId: fin.id, code: "fin-sans-debut" }); continue; }

    // PLUSIEURS DÉBUTS EN AMONT NE VEULENT PAS DIRE UN GRAPHE FAUTIF : c'est même la forme normale
    // d'une imbrication, la fin du dedans ayant les deux débuts derrière elle. Celui qui lui revient
    // est LE PLUS INTÉRIEUR, c'est-à-dire celui qui descend de tous les autres. Quand aucun ne
    // descend de tous — deux boucles parallèles qui aboutissent à la même fin —, il n'y a pas
    // d'imbrication à lire, et le graphe est ambigu, sauf si les types ne laissent qu'une lecture.
    const choix = choisirLeDebut(fin.id, debutsAmont, {
      descendDe: (c, o) => ancetres(c, courantE).has(o),
      peutRefermer,
      finsEnAval: fins.filter((g) => ancetresDe.get(g.id)!.has(fin.id) && !finsTraitees.has(g.id)).map((g) => g.id),
    });
    if ("ambigu" in choix) { problemes.push({ noeudId: fin.id, code: "debuts-multiples" }); continue; }
    if ("autreType" in choix) {
      // LES DEUX BOUTS LE DISENT, chacun une fois : le début qui attend une fin de son type, et la fin
      // qui ne peut pas le refermer.
      for (const id of [fin.id, choix.autreType]) {
        if (!problemes.some((p) => p.noeudId === id)) problemes.push({ noeudId: id, code: "types-differents" });
      }
      for (const id of debutsAmont) if (id !== choix.autreType) bloques.add(id);
      continue;
    }
    const { debutId } = choix;

    const debut = courantN.find((n) => n.id === debutId)!;
    const enAval = descendants(debutId, courantE);
    const interieur = [...enAval].filter((id) => id !== fin.id && enAmont.has(id));

    // CE QUI RESTE D'UNE BOUCLE NON DÉPLIÉE DANS LE VENTRE, et non plus toute trace de boucle. Une
    // fin déjà traitée y est légitime : c'est l'intérieure, qu'on recopie à chaque tour. Ce qui ne
    // l'est pas, c'est une boucle qu'on n'a pas su déplier, et dont les copies seraient fausses.
    const restants = interieur.filter((id) => {
      const f = courantN.find((n) => n.id === id)?.data.ficheId;
      if (!estDebutDeBoucle(f) && !estFinDeBoucle(f)) return false;
      // ON REMONTE À L'ORIGINE, et il le faut dès le troisième niveau : la fin d'une boucle déjà
      // dépliée est elle-même recopiée par celle qui l'englobe, sous un identifiant neuf que rien
      // ne reconnaîtrait. `origines` dit de quel nœud visible une copie descend, et c'est ce nœud
      // qu'on a traité. Sans cela, trois boucles emboîtées refusaient la troisième.
      const origine = origines.get(id) ?? id;
      return !debutsTraites.has(origine) && !finsTraitees.has(origine);
    });
    if (restants.length > 0) { problemes.push({ noeudId: debutId, code: "boucle-imbriquee" }); continue; }

    // UNE BOUCLE PAR PASSES DANS LE VENTRE EST REFUSÉE, PLUTÔT QUE RECOPIÉE EN SILENCE. Elle
    // s'apparie par identifiant, et le dépliage lui en donnerait un autre : les copies ne
    // boucleraient pas, le graphe aboutirait tout de même, et l'on ne verrait rien. MESURÉ : seule,
    // une boucle par voix annonce « voix 1/1 · 10 notes » ; la même, posée dans un ventre, n'annonçait
    // rien. En refusant, la boucle par passes garde son identifiant et tourne normalement, et le début
    // de boucle de graphe DIT pourquoi il ne s'est pas déplié. C'est la fiche qui porte ce rôle,
    // `boucleParPasses`, jamais son nom.
    const parPasse = interieur.filter((id) => role(courantN.find((n) => n.id === id)?.data.ficheId)?.boucleParPasses === true);
    if (parPasse.length > 0) { problemes.push({ noeudId: debutId, code: "boucle-par-passe-dedans" }); continue; }

    if (interieur.length === 0) { problemes.push({ noeudId: debutId, code: "boucle-vide" }); continue; }

    // ET UN PLAFOND SUR LE TOTAL, que l'imbrication rend nécessaire. Une boucle seule coûte au plus
    // trente-deux fois son ventre ; deux imbriquées le multiplient, et trente-deux sur trente-deux
    // fabriqueraient des milliers de copies dont chacune tient un tampon audio. Sans plafond, le
    // dépliage réussirait et c'est l'exécution qui s'effondrerait, sans que rien n'ait prévenu.
    const tours = nombreDeTours(debut);
    const aProduire = interieur.length * tours;
    if (copiesProduites + aProduire > COPIES_MAX) {
      problemes.push({ noeudId: debutId, code: "trop-de-copies" });
      continue;
    }
    copiesProduites += aProduire;

    debutsTraites.add(debutId);
    finsTraitees.add(fin.id);
    // CE QUI TRAVERSE LE VENTRE SE COMPTE ICI, sur le graphe tel qu'il est avant d'être recopié :
    // après, chaque traversée existe en autant d'exemplaires qu'il y a de tours, et le compte ne
    // dirait plus rien de ce que l'on a câblé. Les deux catégories sont celles que `deplierUne`
    // traite.
    const dedans = new Set(interieur);
    const entreesDuDehors = courantE.filter(
      (a) => dedans.has(a.target) && !dedans.has(a.source) && a.source !== debutId).length;
    const sortiesVersDehors = courantE.filter(
      (a) => (a.source === debutId || dedans.has(a.source)) && !dedans.has(a.target) && a.target !== fin.id).length;
    depliees.push({ debutId, finId: fin.id, copies: [], tours, entreesDuDehors, sortiesVersDehors });
    const avant = new Set(origines.keys());
    const reboucle = role(debut.data.ficheId)?.debutDeBoucle === "reboucle";
    const { noeuds: nn, aretes: ne } = deplierUne(courantN, courantE, debut, fin, interieur, origines, reboucle);
    courantN = nn;
    courantE = ne;

    // LE NUMÉRO DU TOUR DE CHAQUE COPIE QUE CETTE BOUCLE VIENT DE FAIRE.
    //
    // Il se lit une seule fois ici, dans l'identifiant que `deplierUne` vient de former — « d1#3::x »
    // —, et il est ensuite RENDU par une table : nulle part ailleurs personne n'a à déduire quoi que
    // ce soit d'une convention de nommage.
    //
    // ET LES TOURS S'EMPILENT AVEC LES BOUCLES. Une copie portée par une boucle plus extérieure
    // garde ce que l'intérieure a décidé : si l'intérieure fait varier ses graines, chacun de ses
    // tours doit rester distinct DANS chaque tour du dehors. Les deux numéros se combinent donc en
    // un seul.
    //
    // LE MULTIPLICATEUR EST LE NOMBRE DE TOURS DE CETTE BOUCLE-CI, et non un plafond. C'était
    // `TOURS_MAX`, ce qui tenait tant qu'un réglage ne pouvait pas le dépasser ; le réglage est
    // maintenant ouvert, et un décalage plus petit que le nombre de tours ferait se confondre deux
    // copies. Multiplier par `tours` est la numération à bases mêlées : elle est injective par
    // construction, et le nombre obtenu reste inférieur au PRODUIT des tours, donc à `COPIES_MAX`.
    const demandeDesGraines = String(
      (debut.data.parametres as Record<string, unknown> | undefined)?.[REGLAGE_GRAINES] ?? "",
    ) === GRAINES_PAR_TOUR;
    const marque = new RegExp(`^${debutId.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}#(\\d+)::(.+)$`);
    for (const id of origines.keys()) {
      if (avant.has(id)) continue;
      const m = marque.exec(id);
      if (!m) continue;
      const k = Number(m[1]);
      const herite = toursDesCopies.get(m[2]);
      if (demandeDesGraines) toursDesCopies.set(id, herite === undefined ? k : herite * tours + k);
      else if (herite !== undefined) toursDesCopies.set(id, herite);
    }
  }

  for (const d of debuts) {
    if (!debutsTraites.has(d.id) && !problemes.some((p) => p.noeudId === d.id)) {
      problemes.push({ noeudId: d.id, code: bloques.has(d.id) ? "boucle-imbriquee" : "debut-sans-fin" });
    }
  }

  // LA TABLE DES TOURS NE DÉCRIT QUE LE GRAPHE RENDU. Une boucle extérieure REMPLACE les copies de
  // l'intérieure par les siennes : les premières n'existent plus, et leurs entrées ne désigneraient
  // que des nœuds que personne n'exécutera. On les retire, faute de quoi la table dirait plus de
  // choses que le graphe n'en contient.
  const vivants = new Set(courantN.map((n) => n.id));
  for (const id of [...toursDesCopies.keys()]) if (!vivants.has(id)) toursDesCopies.delete(id);
  // LE CORPS DE CHAQUE BOUCLE SE LIT SUR LE GRAPHE RENDU, une fois toutes les boucles dépliées :
  // c'est le seul moment où l'on sait quelles copies existent encore.
  for (const d of depliees) d.copies = [...vivants].filter((id) => id.startsWith(`${d.debutId}#`));

  return { noeuds: courantN, aretes: courantE, origines, problemes, depliees, toursDesCopies };
}

function deplierUne(
  noeuds: NoeudG[],
  aretes: AreteG[],
  debut: NoeudG,
  fin: NoeudG,
  interieur: string[],
  origines: Map<string, string>,
  reboucle: boolean,
): { noeuds: NoeudG[]; aretes: AreteG[] } {
  const tours = nombreDeTours(debut);
  const dedans = new Set(interieur);
  const parId = new Map(noeuds.map((n) => [n.id, n]));

  const entreesDuDebut = aretes.filter((a) => a.target === debut.id);
  // CE QUI PART DU DÉBUT SANS MENER À SA FIN REÇOIT CE DONT PART LE DERNIER TOUR, décidé par Fabien le
  // 2026-12-19 : la règle de ce qui sort du ventre, et ce que fait déjà une boucle par passes. Ces câbles
  // disparaissaient avec le début. MESURÉ : le composant du dehors se disait « non connecté » sur une
  // entrée obligatoire que l'on voyait branchée, et sur une entrée facultative il se disait terminé, sans
  // cette valeur et sans un mot.
  //
  // UN CÂBLE DU DÉBUT À SA FIN N'EN EST PAS UN : la fin prendrait cette valeur pour un tour de plus. Le
  // canevas n'en pose pas à côté d'un autre, l'entrée d'une fin ne tenant qu'un câble.
  const duDebutVersDehors = new Set(
    aretes.filter((a) => a.source === debut.id && !dedans.has(a.target) && a.target !== fin.id));
  const versLaFin = aretes.filter((a) => a.target === fin.id && dedans.has(a.source));
  const interieurVersDehors = new Set(
    aretes.filter((a) => dedans.has(a.source) && !dedans.has(a.target) && a.target !== fin.id));

  const idCopie = (k: number, id: string) => `${debut.id}#${k}::${id}`;
  const nouveauxN: NoeudG[] = [];
  const nouvellesA: AreteG[] = [];

  /** Un câble du début, refait vers `cible` depuis ce dont part le tour `k`. */
  const refaire = (a: AreteG, k: number, cible: string): AreteG[] => {
    // D'OÙ PART CE TOUR-CI. Le premier part toujours de ce qui entrait dans le début de boucle.
    // Les suivants dépendent de la sorte de début : une boucle qui REBOUCLE leur donne le
    // résultat du tour précédent — c'est elle qui compose, un demi-ton par tour devenant n
    // demi-tons au n-ième —, et une boucle qui ne reboucle pas leur redonne la même entrée, ce
    // qui rend n tours INDÉPENDANTS du même descriptif.
    const reprises = k === 0 || !reboucle
      ? entreesDuDebut.map((e) => ({ ref: e.id, source: e.source, sourceHandle: e.sourceHandle }))
      : versLaFin.map((r) => ({ ref: r.id, source: idCopie(k - 1, r.source), sourceHandle: r.sourceHandle }));
    return reprises.map((s) => ({
      ...a, id: `${a.id}#${k}<${s.ref}`, source: s.source, sourceHandle: s.sourceHandle, target: cible,
    }));
  };

  for (let k = 0; k < tours; k++) {
    for (const id of interieur) {
      const original = parId.get(id)!;
      const copie = { ...original, id: idCopie(k, id) };
      // Les copies ne sont pas affichées : leur position n'a pas d'importance, mais on
      // la décale pour qu'un graphe exporté reste lisible si quelqu'un l'ouvre.
      if (original.position) copie.position = { x: original.position.x, y: original.position.y + k * 40 };
      nouveauxN.push(copie);
      origines.set(copie.id, origines.get(id) ?? id);
    }
    // CHAQUE CÂBLE DU VENTRE EST REFAIT À SON RANG, décidé par Fabien le 2026-12-20 : un composant à entrée
    // dynamique lit ses câbles dans l'ordre du tableau. Ils étaient refaits par sorte, internes, venus du
    // dehors, puis venus du début. MESURÉ : « Réunir des voix », câblé sur le début puis sur sa
    // transposition, donnait la voix 0 à la transposition, dans quelque ordre qu'on pose les deux câbles.
    for (const a of aretes) {
      const part = dedans.has(a.source), arrive = dedans.has(a.target);
      if (part && arrive) {
        nouvellesA.push({ ...a, id: `${a.id}#${k}`, source: idCopie(k, a.source), target: idCopie(k, a.target) });
      } else if (arrive && a.source === debut.id) {
        nouvellesA.push(...refaire(a, k, idCopie(k, a.target)));
      } else if (arrive) {
        // Une entrée venue de l'extérieur alimente CHAQUE tour à l'identique : c'est un
        // réglage ou une source constante, pas ce qui circule dans la boucle.
        nouvellesA.push({ ...a, id: `${a.id}#${k}`, target: idCopie(k, a.target) });
      } else if (part && a.target === fin.id) {
        // Chaque tour dépose son résultat sur le nœud de fin, dans l'ordre : c'est cet
        // ordre d'arêtes que la fin de boucle lit pour mettre les tours bout à bout.
        nouvellesA.push({ ...a, id: `${a.id}#${k}`, source: idCopie(k, a.source) });
      }
    }
  }

  const aSupprimer = new Set([debut.id, ...interieur]);
  const dernier = tours - 1;
  // CE QUI VA VERS LE DEHORS EST REFAIT À SA PLACE, pour la même raison : l'original câblé avant le résultat
  // doit rester le premier. Les câbles du ventre partaient en fin de liste. MESURÉ : une boucle dans un
  // instrument, la fin d'instrument câblée sur l'intérieur et sur la fin de la boucle, rendait quatre
  // touches fausses sur six, et annonçait « 6 notes rendues ».
  const restantes = aretes.flatMap((a) => {
    if (duDebutVersDehors.has(a)) return refaire(a, dernier, a.target);
    // Ce qui sort de la boucle ailleurs que par la fin ne sort qu'une fois, au
    // dernier tour : sinon un même nœud extérieur recevrait n valeurs sans savoir
    // laquelle est la bonne.
    if (interieurVersDehors.has(a)) return [{ ...a, id: `${a.id}#${dernier}`, source: idCopie(dernier, a.source) }];
    return aSupprimer.has(a.source) || aSupprimer.has(a.target) ? [] : [a];
  });
  return {
    noeuds: [...noeuds.filter((n) => !aSupprimer.has(n.id)), ...nouveauxN],
    aretes: [...restantes, ...nouvellesA],
  };
}
