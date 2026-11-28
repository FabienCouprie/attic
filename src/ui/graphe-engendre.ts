// ui/graphe-engendre.ts — Ce qu'un composant qui ENGENDRE un graphe demande au canevas de poser.
//
// POURQUOI CE MODULE EXISTE. Le calcul tenait dans la fonction de rappel d'`App.tsx`, et il y
// tenait DANS L'UPDATER de `setNodes` : les arêtes y étaient créées par un `setEdges` appelé au
// milieu du calcul du nouvel état. Un updater de React doit être pur, et celui-ci ne l'était pas ;
// sous `StrictMode`, qui l'appelle deux fois pour débusquer exactement cela, les trois arêtes
// engendrées étaient posées DEUX FOIS avec les mêmes identifiants. React s'en plaignait par
// « Encountered two children with the same key », et le graphe enregistré portait les doublons.
//
// Les nœuds, eux, ne doublaient pas : l'updater RENDAIT le tableau des nœuds, dont React ne garde
// que le dernier. C'est ce qui rendait le défaut difficile à voir, la moitié visible du résultat
// étant juste.
//
// LE PLAN EST DONC CALCULÉ ICI, SANS REACT, et la fonction de rappel ne fait plus qu'en construire
// les objets et appeler les deux poseurs, chacun avec un updater qui ne fait qu'ajouter.
//
// UN GRAPHE RÉGLÉ S'Y AJOUTE LE 2026-11-28 (lot L2 du chantier « Composer à la SoundHelix »). La
// demande peut porter des réglages, des ports, des positions, des reprises et une signature : voir
// `GrapheACreer` dans `core/types.ts`. Une demande qui n'en porte aucun se pose exactement comme
// avant, et `ui/pose-graphe-engendre.test.ts` l'épingle sur une demande de l'ancienne forme.
import { fermeraitUnCycle } from "../core/graphe";
import type { AreteG } from "../core/meta";
import type { GrapheACreer, ParametreDef } from "../core/types";
import { defautCanoniqueChoix, defautParametre, valeurCanoniqueChoix, type Langue } from "../i18n";
import { idUnique } from "./ids";

export type SpecGrapheEngendre = GrapheACreer;

export interface PlanGrapheEngendre {
  /** L'identifiant attribué à chaque nœud de la spécification, dans son ordre. */
  ids: string[];
  /** Les arêtes à poser, AVEC LE RANG DES PORTS : `out:0 → in:0` n'est pas toujours celui qui va. */
  aretes: { id: string; source: string; target: string; sortie: number; entree: number }[];
  /** Les arêtes écartées parce qu'elles refermaient un cycle, pour qu'on puisse le dire. */
  cycles: { source: number; target: number }[];
  /**
   * Celles écartées parce que leurs ports ne s'accordent pas, pour la même raison : aucun couple
   * trouvé, ou le couple que la demande donnait, nommé avec elle.
   */
  incompatibles: { source: number; target: number; sortie?: number; entree?: number }[];
  /** Les reprises qui n'ont pas pu se faire, et pourquoi. */
  reprisesNonResolues: (NonNullable<GrapheACreer["reprises"]>[number] & {
    raison: "noeud-absent" | "sans-cable" | "incompatible";
  })[];
}

/**
 * Le couple de ports qui relie deux fiches, ou `null` si aucun ne va.
 *
 * INJECTÉE, et non calculée ici : ce module ne connaît pas le domaine, et `frontiere-domaine.test.ts`
 * compte les fichiers du shell qui s'y couplent. L'appelant la bâtit sur le registre.
 */
export type LienEntreFiches = (ficheIdSource: string, ficheIdCible: string)
=> { sortie: number; entree: number } | null;

/** Ce couple de ports-ci s'accorde-t-il ? Injectée pour la même raison que `LienEntreFiches`. */
export type PortsCompatibles = (ficheIdSource: string, sortie: number, ficheIdCible: string, entree: number) => boolean;

/** Un nœud déjà sur le canevas, tel que le plan le lit. */
export interface NoeudExistant { id: string; data?: { ficheId?: string } }

/** Le nœud qui demande, et ce que le canevas sait autour de lui. */
export interface Demandeur {
  id: string;
  /** Les arêtes du canevas, où se lisent les câbles que les reprises recopient. */
  aretes: readonly { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }[];
  portsCompatibles: PortsCompatibles;
}

/** Ce qu'un identifiant de nœud garde d'un nom : `::` et `#` ont un sens pour le moteur, membre de méta et copie de boucle. */
const jeton = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");
const rang = (k: unknown): k is number => Number.isInteger(k) && (k as number) >= 0;

/**
 * Le préfixe des identifiants d'une demande signée : `demandeur-signature`, suivi d'un numéro si un
 * nœud du canevas porte déjà l'un des identifiants voulus. Cela n'arrive que si deux signatures se
 * réduisent au même jeton ; la pose saute d'elle-même une signature déjà posée.
 */
function prefixeSigne(demandeur: string, signature: string, n: number, existants: readonly NoeudExistant[]): string {
  const pris = new Set(existants.map((e) => e.id));
  const base = `${jeton(demandeur)}-${jeton(signature)}`;
  let prefixe = base;
  for (let k = 2; Array.from({ length: n }, (_, i) => `${prefixe}-n${i}`).some((id) => pris.has(id)); k++) prefixe = `${base}-v${k}`;
  return prefixe;
}

/**
 * Les identifiants à attribuer et les arêtes à poser, sans rien de React.
 *
 * UN GRAPHE ÉCRIT PAR UN MODÈLE DE LANGUE PEUT BOUCLER, et rien dans la demande ne l'en empêche.
 * Les arêtes sont donc éprouvées UNE À UNE contre celles déjà acceptées : celle qui refermerait un
 * cycle est écartée et nommée, le reste du graphe restant utilisable. Poser le lot d'un coup aurait
 * rendu muettes toutes les branches prises dans la boucle.
 *
 * `marque` distingue une pose de la suivante. Dérivé du seul identifiant du nœud, l'identifiant
 * d'arête entrait en collision avec celui d'une pose PRÉCÉDENTE dès que le même composant
 * engendrait deux fois.
 *
 * ET LE MODÈLE PEUT AUSSI DEMANDER UN LIEN QUE LES PORTS REFUSENT, ce qui est le même genre de
 * demande impossible qu'une boucle. `out:0 → in:0` était écrit en dur par l'appelant : une sortie
 * « Cercle » arrivait donc dans une entrée audio, l'arête s'affichait en rouge, et rien ne
 * l'exécutait. Le port se cherche désormais comme le cycle se cherchait, et l'arête qui n'a aucun
 * couple possible est écartée ET NOMMÉE — le reste du graphe restant utilisable, comme pour les
 * cycles. Relevé par Fabien sur la dictée, qui portait le même défaut.
 *
 * UN COUPLE DONNÉ PAR LA DEMANDE EST VÉRIFIÉ, ET NON CHERCHÉ. Le premier couple compatible n'est
 * pas celui que veut un graphe réglé : une entrée de modulation et une entrée de contenu acceptent
 * souvent le même type. Un couple refusé par les ports est écarté et nommé avec ses deux rangs, et un
 * couple à moitié donné l'est aussi : chercher l'autre moitié serait deviner.
 *
 * UNE SIGNATURE REND LES IDENTIFIANTS DÉTERMINISTES, `demandeur-signature-n0` et suivants : la même
 * demande rend les mêmes, ce qui permet à la pose de reconnaître un graphe déjà posé. Sans signature,
 * ce sont des `noeud-N` libres, comme avant, et `marque` reste le seul garant des arêtes.
 */
export function planDeGrapheEngendre(
  spec: SpecGrapheEngendre, existants: readonly NoeudExistant[], marque: string,
  lien: LienEntreFiches, demandeur: Demandeur,
): PlanGrapheEngendre {
  const prefixe = spec.signature !== undefined
    ? prefixeSigne(demandeur.id, spec.signature, spec.nodes.length, existants) : null;
  const ids: string[] = [];
  for (let i = 0; i < spec.nodes.length; i++) {
    ids.push(prefixe ? `${prefixe}-n${i}` : idUnique([...existants, ...ids.map((id) => ({ id }))]));
  }
  const racineArete = prefixe ? `e-${prefixe}` : `e-prompt-${marque}`;
  const aretes: PlanGrapheEngendre["aretes"] = [];
  const cycles: PlanGrapheEngendre["cycles"] = [];
  const incompatibles: PlanGrapheEngendre["incompatibles"] = [];
  spec.edges.forEach((e, i) => {
    const source = ids[e.source];
    const target = ids[e.target];
    if (!source || !target) return;
    if (fermeraitUnCycle(source, target, aretes as unknown as AreteG[])) {
      cycles.push({ source: e.source, target: e.target });
      return;
    }
    const ficheSource = spec.nodes[e.source].ficheId, ficheCible = spec.nodes[e.target].ficheId;
    const explicite = e.sortie !== undefined || e.entree !== undefined;
    const ports = !explicite ? lien(ficheSource, ficheCible)
      : rang(e.sortie) && rang(e.entree) && demandeur.portsCompatibles(ficheSource, e.sortie, ficheCible, e.entree)
        ? { sortie: e.sortie, entree: e.entree } : null;
    if (!ports) {
      incompatibles.push(explicite ? { source: e.source, target: e.target, sortie: e.sortie, entree: e.entree }
        : { source: e.source, target: e.target });
      return;
    }
    aretes.push({ id: `${racineArete}-${i}`, source, target, ...ports });
  });
  // LES REPRISES SE RÉSOLVENT SUR LES CÂBLES DU CANEVAS : celui qui arrive sur l'entrée nommée du
  // demandeur repart, depuis la même sortie, vers le nœud neuf. Aucun cycle n'est à craindre, le
  // nœud neuf n'ayant encore aucune sortie vers le canevas.
  const reprisesNonResolues: PlanGrapheEngendre["reprisesNonResolues"] = [];
  (spec.reprises ?? []).forEach((r, i) => {
    const target = ids[r.target];
    if (!target) { reprisesNonResolues.push({ ...r, raison: "noeud-absent" }); return; }
    const cable = demandeur.aretes.find((a) => a.target === demandeur.id && a.targetHandle === `in:${r.entreeDuDemandeur}`);
    if (!cable) { reprisesNonResolues.push({ ...r, raison: "sans-cable" }); return; }
    const sortie = Number(/^out:(\d+)$/.exec(cable.sourceHandle ?? "")?.[1] ?? Number.NaN);
    const ficheSource = existants.find((n) => n.id === cable.source)?.data?.ficheId;
    if (!ficheSource || !rang(sortie) || !rang(r.entree)
      || !demandeur.portsCompatibles(ficheSource, sortie, spec.nodes[r.target].ficheId, r.entree)) {
      reprisesNonResolues.push({ ...r, raison: "incompatible" });
      return;
    }
    aretes.push({ id: `${racineArete}-r${i}`, source: cable.source, target, sortie, entree: r.entree });
  });
  return { ids, aretes, cycles, incompatibles, reprisesNonResolues };
}

/** Ce que la pose lit d'une fiche : ses réglages, et la taille d'un nœud neuf. Injectée, comme le lien. */
export interface FicheAPoser {
  parametres: readonly Pick<ParametreDef, "nom" | "type" | "defaut" | "defautEn" | "options" | "optionsEn" | "optionIds" | "optionsHeritees">[];
  taille: { width: number; height: number };
}

/** Un nœud du canevas tel que la pose le contourne : sa place et sa taille, mesurée ou déclarée. */
export interface BoiteExistante {
  position?: { x: number; y: number };
  width?: number; height?: number;
  measured?: { width?: number; height?: number };
}

export interface NoeudPlace {
  position: { x: number; y: number };
  width: number;
  height: number;
  parametres: Record<string, number | string>;
}

export interface PosePlacee {
  noeuds: NoeudPlace[];
  /** Les réglages de la demande que la pose écarte : une clé que la fiche n'a pas, ou un choix qu'elle n'offre pas. */
  ecartes: { noeud: number; ficheId: string; cle: string; raison: "inconnu" | "valeur" }[];
  /** De combien le bloc est descendu pour ne rien chevaucher, en pixels. */
  descente: number;
}

/** La taille d'un nœud que la pose ne connaît pas. */
const TAILLE_INCONNUE = { width: 230, height: 200 };
/** L'écart laissé entre le bloc posé et ce qu'il contourne. */
const MARGE = 40;

/**
 * La forme qu'un choix garde, ou `undefined` si le réglage ne l'offre pas.
 *
 * SANS `optionIds`, la forme gardée est le libellé français, la valeur de l'`<option>` du menu : un
 * libellé anglais y est ramené. Une liste vide se remplit ailleurs, et ne se vérifie pas ici.
 */
function choixGarde(p: FicheAPoser["parametres"][number], valeur: string | number): string | number | undefined {
  const v = String(valeurCanoniqueChoix(p, valeur));
  if (p.optionIds?.length) return p.optionIds.includes(v) ? v : undefined;
  if (!p.options?.length) return valeur;
  const k = p.options.includes(v) ? p.options.indexOf(v) : (p.optionsEn?.indexOf(v) ?? -1);
  return k >= 0 ? p.options[k] : undefined;
}

/**
 * Les réglages, la place et la taille de chaque nœud à poser, sans rien de React.
 *
 * LES RÉGLAGES PARTENT DES DÉFAUTS DE LA FICHE, que la demande remplace clé par clé. Tout choix passe
 * par sa forme canonique, y compris SANS `optionIds` : la valeur stockée doit correspondre à
 * l'`<option value>` du menu, qui reste le terme français. Restreindre ce traitement aux seuls
 * `optionIds` créait, en anglais, des nœuds dont le paramètre valait par ex. "Center", absent du menu
 * (donc affiché comme « Left ») et refusé par l'exécution. Une clé que la fiche n'a pas, et un choix
 * qu'elle n'offre pas, sont écartés et nommés : posés, ils ne seraient lus par personne.
 *
 * LA PLACE DONNÉE PAR LA DEMANDE EST RELATIVE AU DEMANDEUR, et le bloc entier descend jusqu'à ne
 * chevaucher aucun nœud du canevas : une lecture nouvelle se pose à côté de la précédente, sans la
 * recouvrir. UNE DEMANDE SANS AUCUNE POSITION GARDE LA RANGÉE D'AVANT, TELLE QUELLE et sans descente :
 * c'est celle de l'ancien producteur, et sa pose ne change pas.
 */
export function posePlacee(
  spec: SpecGrapheEngendre, demandeur: { x: number; y: number }, existants: readonly BoiteExistante[],
  fiche: (ficheId: string) => FicheAPoser | undefined, lang: Langue,
): PosePlacee {
  const ecartes: PosePlacee["ecartes"] = [];
  const noeuds = spec.nodes.map((s, i): NoeudPlace => {
    const def = fiche(s.ficheId);
    const parametres: Record<string, number | string> = {};
    for (const p of def?.parametres ?? []) {
      parametres[p.nom] = p.type === "choix" ? defautCanoniqueChoix(p) : defautParametre(p, lang);
    }
    for (const [cle, valeur] of Object.entries(s.parametres ?? {})) {
      const p = def?.parametres.find((q) => q.nom === cle);
      const garde = !p ? undefined : p.type === "choix" ? choixGarde(p, valeur) : valeur;
      if (garde === undefined) ecartes.push({ noeud: i, ficheId: s.ficheId, cle, raison: p ? "valeur" : "inconnu" });
      else parametres[cle] = garde;
    }
    const rel = s.position ?? { x: 250 + i * 260, y: 40 };
    return { position: { x: demandeur.x + rel.x, y: demandeur.y + rel.y }, ...(def?.taille ?? TAILLE_INCONNUE), parametres };
  });
  if (!spec.nodes.some((s) => s.position)) return { noeuds, ecartes, descente: 0 };

  const boites = existants.flatMap((n) => (n.position ? [{
    x: n.position.x, y: n.position.y,
    w: n.measured?.width ?? n.width ?? TAILLE_INCONNUE.width, h: n.measured?.height ?? n.height ?? TAILLE_INCONNUE.height,
  }] : []));
  // CHAQUE TOUR RÈGLE AU MOINS UN CHEVAUCHEMENT POUR DE BON, le bloc passant sous le nœud qui le
  // pousse le plus loin : descendre encore ne le fait plus chevaucher. La boucle finit donc.
  let descente = 0;
  for (;;) {
    let pousse = 0;
    for (const n of noeuds) {
      const y = n.position.y + descente;
      for (const b of boites) {
        const chevauche = n.position.x < b.x + b.w + MARGE && b.x < n.position.x + n.width + MARGE
          && y < b.y + b.h + MARGE && b.y < y + n.height + MARGE;
        if (chevauche) pousse = Math.max(pousse, b.y + b.h + MARGE - y);
      }
    }
    if (pousse <= 0) break;
    descente += pousse;
  }
  for (const n of noeuds) n.position.y += descente;
  return { noeuds, ecartes, descente };
}
