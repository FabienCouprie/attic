// core/graphe.ts — Logique de graphe PURE utilisée par le moteur d'exécution
// (boucle `lancer` d'App.tsx). Extraite ici pour être testable indépendamment
// de React : c'est le FILET DE SÉCURITÉ qui permettra de décomposer App.tsx en
// hooks sans régression (les fonctions ci-dessous sont figées par des tests).
//
// Domaine-neutre : ces fonctions ne connaissent ni l'audio ni React ; elles
// opèrent sur des ids de nœuds, des arêtes et une table de résultats opaque.
import type { AreteG } from "./meta";
import { servicesDomaine } from "./services-domaine";

// Tri topologique (algorithme de Kahn) d'un DAG. Renvoie les ids de nœuds dans
// un ordre d'exécution valide (une source avant ses cibles). Réplique exacte de
// la logique historiquement inline dans `lancer`.
export function ordreTopologique(ids: string[], aretes: AreteG[]): string[] {
  const indegree = new Map<string, number>();
  for (const id of ids) indegree.set(id, 0);
  for (const a of aretes) indegree.set(a.target, (indegree.get(a.target) ?? 0) + 1);
  const file: string[] = [];
  for (const id of ids) if (indegree.get(id) === 0) file.push(id);
  const ordonnees: string[] = [];
  while (file.length > 0) {
    const id = file.shift()!;
    ordonnees.push(id);
    for (const a of aretes) {
      if (a.source === id) {
        const d = (indegree.get(a.target) ?? 1) - 1;
        indegree.set(a.target, d);
        if (d === 0) file.push(a.target);
      }
    }
  }
  return ordonnees;
}

/**
 * Les nœuds qu'un tri topologique ne parvient pas à classer : la preuve qu'un cycle existe.
 *
 * C'EST LA PREUVE, ET NON UN INDICE. Kahn n'émet un nœud que lorsque son degré entrant tombe à
 * zéro ; un nœud pris dans un cycle attend une arête qui ne sera jamais consommée, et n'est donc
 * jamais émis. Ce qui manque à l'ordre est EXACTEMENT l'ensemble des nœuds dont un cycle est
 * atteignable en remontant. Le résultat vide veut dire acyclique, sans réserve.
 *
 * POURQUOI CE N'EST PAS `ordreTopologique` QUI LE DIT. Sa signature est figée par ses tests et par
 * le moteur, qui attend une liste d'ids : lui faire rendre un couple aurait touché tous ses
 * appelants pour un besoin qui n'est pas le leur. Le coût est un second passage, négligeable devant
 * une exécution de graphe, et le calcul reste écrit une seule fois.
 *
 * L'ORDRE RENDU EST CELUI DE `ids`, pour qu'un message qui les nomme soit stable d'une fois sur
 * l'autre : un ensemble rendu dans l'ordre de parcours changerait de forme sans que rien ne bouge.
 */
export function noeudsEnCycle(ids: string[], aretes: AreteG[]): string[] {
  const classes = new Set(ordreTopologique(ids, aretes));
  return ids.filter((id) => !classes.has(id));
}

/**
 * Cette arête refermerait-elle un cycle ?
 *
 * À EXÉCUTER AVANT CHAQUE POSE. Le moteur exécute un graphe acyclique, et rien d'autre : un cycle
 * n'a pas d'ordre topologique, si bien que les nœuds qu'il contient ne sont jamais exécutés. Refuser
 * l'arête au moment où on la tire est le seul endroit où le refus ne coûte rien à personne.
 *
 * LA QUESTION EST UNE ATTEIGNABILITÉ, ET ELLE S'ARRÊTE TÔT. Poser `source → cible` referme un cycle
 * si et seulement si `source` est DÉJÀ atteignable depuis `cible`. On descend donc de `cible` en
 * cherchant `source`, et l'on rend la main dès qu'on la trouve — inutile de classer le graphe entier
 * pour répondre à une question sur deux nœuds. Un graphe déjà cyclique ne fait pas boucler la
 * recherche : l'ensemble des nœuds vus l'en empêche, comme dans `descendants`.
 *
 * UNE BOUCLE D'ATTIC N'EN EST PAS UNE AU SENS DU GRAPHE, et ce contrôle ne la gêne pas. « Début de
 * boucle » et « Fin de boucle » sont deux nœuds distincts reliés vers l'aval : la répétition se fait
 * par dépliage avant l'exécution, ou par passes successives, jamais par une arête qui remonte.
 */
export function fermeraitUnCycle(source: string, cible: string, aretes: AreteG[]): boolean {
  // Une arête d'un nœud vers lui-même est le plus court des cycles, et aucune descente ne la verrait.
  if (source === cible) return true;
  const vus = new Set<string>([cible]);
  const pile = [cible];
  while (pile.length > 0) {
    const id = pile.pop()!;
    for (const a of aretes) {
      if (a.source !== id) continue;
      if (a.target === source) return true;
      if (vus.has(a.target)) continue;
      vus.add(a.target);
      pile.push(a.target);
    }
  }
  return false;
}

// Repousse en fin d'ordre les nœuds qui doivent passer APRÈS tous les autres — un nœud qui montre
// le travail du graphe entier sans en recevoir aucune valeur par ses entrées. Sans entrée, le tri
// topologique peut le placer n'importe où, y compris en tête ; il n'y a pas d'arête pour le dire.
// L'ordre relatif est conservé des deux côtés, et un nœud « dernier » qui aurait des descendants
// les emmène avec lui, pour que l'ordre reste topologique.
export function placerEnDernier(ordre: string[], estDernier: (id: string) => boolean, aretes: AreteG[] = []): string[] {
  const derniers = new Set<string>();
  for (const id of ordre) {
    if (!estDernier(id)) continue;
    derniers.add(id);
    for (const d of descendants(id, aretes)) derniers.add(d);
  }
  if (!derniers.size) return ordre;
  return [...ordre.filter((id) => !derniers.has(id)), ...ordre.filter((id) => derniers.has(id))];
}

// Ensemble des ancêtres (amont transitif) d'un nœud, le nœud cible INCLUS.
// Sert au mode « priorité » : n'exécuter que ce dont dépend un nœud donné.
export function ancetres(cible: string, aretes: AreteG[]): Set<string> {
  const set = new Set<string>();
  const collecter = (id: string) => {
    if (set.has(id)) return;
    set.add(id);
    for (const a of aretes) if (a.target === id) collecter(a.source);
  };
  collecter(cible);
  return set;
}

/**
 * Le périmètre d'un run CIBLÉ : les cibles, leur amont, et leur aval quand on le demande.
 *
 * DEUX APPELANTS, DEUX INTENTIONS, ET C'EST TOUT LE SUJET. Cliquer le ▶ d'un nœud veut dire
 * « calcule jusqu'ici » : l'aval n'a pas été demandé. Une relance automatique après réglage, elle,
 * n'a pas été demandée du tout — elle répare l'effacement qu'un réglage vient de causer, et doit
 * donc refaire tout ce qui a été effacé, aval compris.
 *
 * LE DÉFAUT QUE CECI RÉPARE, relevé par Fabien sur le gain du montage : la relance automatique
 * passait par le même chemin qu'un run ciblé, donc n'embrassait que l'amont. Le nœud se recalculait
 * bien, mais tout ce qui le suivait restait à « En attente », ses résultats venant d'être effacés.
 * Depuis l'aval — où l'on écoute et où l'on exporte — le réglage paraissait mort.
 */
export function perimetreCible(
  cibles: readonly string[], aretes: AreteG[], versLAval = false,
): Set<string> {
  const dedans = new Set<string>();
  for (const c of cibles) for (const a of ancetres(c, aretes)) dedans.add(a);
  if (versLAval) for (const c of cibles) for (const d of descendants(c, aretes)) dedans.add(d);
  return dedans;
}

// Ensemble des descendants (aval transitif) d'un nœud, le nœud de départ EXCLU.
//
// ATTENTION à l'asymétrie avec `ancetres`, qui inclut sa cible : ce n'est pas un
// oubli de part ni d'autre. `ancetres` sert au mode « priorité », qui doit
// exécuter le nœud demandé en plus de ce dont il dépend. Ici, l'exclusion est
// tout l'intérêt de la fonction — deux réinitialisations différentes s'en
// distinguent, et c'est au point d'appel de dire laquelle il veut :
//
//   changer de FICHIER sur un nœud  → { lui } ∪ descendants  (sa sortie change)
//   changer ses ZONES sélectionnées → descendants seuls       (sa sortie audio
//                                     est le fichier d'entrée transmis tel quel ;
//                                     effacer son résultat ferait disparaître sa
//                                     forme d'onde à chaque zone ajoutée)
//
// Le garde `set.has` n'est pas qu'une optimisation : il fait terminer la
// traversée sur un graphe cyclique, que l'interface n'interdit pas.
export function descendants(depart: string, aretes: AreteG[]): Set<string> {
  const set = new Set<string>();
  const collecter = (id: string) => {
    for (const a of aretes) {
      if (a.source !== id || set.has(a.target)) continue;
      set.add(a.target);
      collecter(a.target);
    }
  };
  collecter(depart);
  return set;
}

/** Le rang qu'une poignée désigne, tel que `resoudreEntree` le lit : absente, elle vaut son défaut. */
const rangDe = (poignee: string | null | undefined, defaut: string): number =>
  parseInt((poignee ?? defaut).split(":")[1]);

/** Ce par quoi commence une clé de câblage écrite depuis que les poignées y entrent. */
const MARQUE_DES_POIGNEES = "ports:";

/**
 * Empreinte du CÂBLAGE D'ENTRÉE d'un nœud (clé de cache « entrées ») : pour chaque câble qui arrive,
 * le rang de l'entrée, la source, et le rang de sa sortie.
 *
 * LES POIGNÉES Y SONT DEPUIS LE 2026-12-06, et la clé ne disait jusque-là que les sources. Un câble
 * déplacé d'une entrée à l'autre, deux câbles intervertis, ou la sortie 1 prise à la place de la
 * sortie 0 du même nœud laissaient donc la clé intacte. L'empreinte des valeurs ne rattrape rien dès
 * que les deux valeurs ont la même forme (`core/cache-execution.ts`) : le nœud rendait le résultat de
 * l'ancien câblage. Mesuré dans la boucle du moteur, sur quatre recâblages.
 *
 * ELLE DIT CE QUE LE NŒUD REÇOIT, ET RIEN DE PLUS. Les rangs sont ceux que `resoudreEntree` lit : une
 * poignée absente ou illisible s'y écrit comme le moteur la comprend. Les câbles sont rangés par
 * entrée, donc l'ordre du tableau ne compte pas entre deux entrées différentes. SUR UNE MÊME ENTRÉE
 * IL COMPTE, et c'est voulu : `valeursEntrantes` rend à un port dynamique ses câbles dans l'ordre du
 * tableau, et un assemblage de séquences ou un montage en dépend.
 *
 * SANS CÂBLE, LA CLÉ RESTE VIDE, comme avant : un nœud sans entrée garde la sienne.
 */
export function empreinteEntrees(nodeId: string, aretes: AreteG[]): string {
  const cables = aretes.filter((a) => a.target === nodeId)
    .map((a) => [rangDe(a.targetHandle, "in:-1"), a.source, rangDe(a.sourceHandle, "out:0")] as const);
  if (cables.length === 0) return "";
  // LE TRI EST STABLE (ECMAScript 2019) : deux câbles d'une même entrée gardent l'ordre du tableau.
  // Un rang illisible vaut NaN, que rien n'ordonne : il se range après les rangs lisibles, et
  // `JSON.stringify` l'écrit `null`.
  const ordre = (r: number) => (Number.isNaN(r) ? Number.MAX_SAFE_INTEGER : r);
  cables.sort((x, y) => ordre(x[0]) - ordre(y[0]));
  return MARQUE_DES_POIGNEES + JSON.stringify(cables);
}

/**
 * La clé de câblage D'AVANT les poignées : les sources seules, triées.
 *
 * ELLE NE SERT PLUS QU'À RELIRE. Un paquet `.attic` porte les clés de son cache, et « le cache se
 * reprend pour les versions futures » (`ui/paquet/format-paquet.ts`) : une entrée écrite avant le
 * 2026-12-06 se compare donc encore à cette forme, une fois, puis prend sa clé neuve. Voir
 * `cablageDEntreeTenu` dans `core/cache-execution.ts`.
 */
export function empreinteSourcesEntrantes(nodeId: string, aretes: AreteG[]): string {
  return aretes.filter((a) => a.target === nodeId).map((a) => a.source).sort().join(",");
}

/** Vrai pour une clé de câblage écrite avant que les poignées n'y entrent. La clé vide vaut les deux. */
export const estCleDAvantLesPoignees = (cle: string): boolean => !cle.startsWith(MARQUE_DES_POIGNEES);

/**
 * Empreinte des SORTIES branchées d'un nœud (clé de cache « sorties »).
 *
 * POURQUOI LE CÂBLAGE AVAL ENTRE DANS LA CLÉ. Depuis qu'un nœud peut savoir si une de ses sorties
 * est branchée, ce qu'il rend en dépend : une sortie chère n'est calculée que lorsqu'elle sert.
 * Sans cette empreinte, brancher un câble sur une sortie restée vide ne relançait rien, le cache
 * tenant les paramètres et les entrées pour inchangés ; on branchait l'audio, on lançait, et le
 * nœud d'aval annonçait « aucune entrée ». Relevé à l'écran.
 *
 * SEUL LE RANG DE LA POIGNÉE COMPTE, non le nœud d'arrivée : deux câbles partis de la même sortie
 * ne changent rien à ce qui est calculé, et rebrancher ailleurs non plus.
 *
 * UNE SORTIE SANS POIGNÉE S'Y ÉCRIT `out:0`, comme `sortieBranchee` la lit depuis le 2026-12-20 : la
 * clé dit ce que la question répond. Elle l'omettait, et un câble sans `sourceHandle` ajouté
 * derrière un nœud qui consulte ses sorties ne le faisait pas rejouer.
 */
export function empreinteSorties(nodeId: string, aretes: AreteG[]): string {
  const rangs = new Set<string>();
  for (const a of aretes) {
    const poignee = a.sourceHandle ?? "out:0";
    if (a.source === nodeId && poignee) rangs.add(poignee);
  }
  return [...rangs].sort().join(",");
}

// Empreinte des paramètres d'un nœud (clé de cache « paramètres »).
// NB : inclut quelques champs de données audio (sequenceNotes, nom de fichier) —
// c'est la clé actuelle ; à rendre injectable lors de la généralisation (§1 roadmap).
export function empreinteParametres(data: Record<string, unknown>): string {
  const f = data.audioFichier as { name?: string } | undefined;
  // LES MORCEAUX DU MONTAGE ENTRENT DANS LA CLÉ, au même titre que les notes enregistrées d'un
  // clavier : ils sont posés à la main et décident de ce que le composant rend. Sans eux, couper ou
  // déplacer un morceau n'aurait relancé personne, et l'on aurait entendu le montage d'avant.
  //
  // ET LES ZONES CHOISIES À LA MAIN AUSSI, depuis le 2026-11-19, pour la même raison. Sans elles, les
  // copies d'un « Sélecteur multi-zones » posé dans le corps d'une boucle rendaient les anciennes
  // zones depuis le cache : seul le nœud visible était oublié. Mesuré par
  // `tests-e2e/zones-dans-une-boucle-dans-application.spec.ts`. LA CLÉ NE LES PORTE QUE SI LE NŒUD EN
  // A : celle de tous les autres nœuds, et celle des paquets `.attic` déjà écrits, ne change pas.
  return JSON.stringify({
    p: data.parametres ?? {}, s: data.sequenceNotes ?? null, m: data.morceaux ?? null,
    f: f ? f.name : null,
    ...(data.zonesSelectionnees !== undefined ? { z: data.zonesSelectionnees } : {}),
  });
}

/**
 * L'ordre dans lequel MONTRER les nœuds, par opposition à celui dans lequel les calculer.
 *
 * Le tri topologique est valide mais indifférent à la lecture : il calcule volontiers toutes les
 * sources d'abord, puis leurs traitements, si bien qu'un son et le traitement qu'il reçoit se
 * trouvaient séparés par des nœuds sans rapport. On suit ici les chaînes : parmi les nœuds prêts, on
 * prend d'abord un successeur du dernier montré, sinon le premier prêt dans l'ordre du moteur.
 * L'ordre reste topologique.
 *
 * ELLE VIVAIT DANS `audio/demonstration.ts`, ET C'EST UNE FONCTION DE GRAPHE. Elle ne connaît que
 * des identifiants et des arêtes : aucun tampon, aucune fréquence, rien du son. Elle y était parce
 * que son premier appelant était la démonstration filmée, et son seul autre appelant — le scénario
 * de cette démonstration, dans le shell — devait donc importer un module du domaine pour obtenir un
 * tri de graphe. C'était le dernier couplage du shell à n'avoir aucune raison d'être.
 */
export function ordreDeLecture(ordre: string[], aretes: { source: string; target: string }[]): string[] {
  const dans = new Set(ordre);
  const aretesUtiles = aretes.filter((a) => dans.has(a.source) && dans.has(a.target) && a.source !== a.target);
  const restant = new Map(ordre.map((id) => [id, 0]));
  for (const a of aretesUtiles) restant.set(a.target, (restant.get(a.target) ?? 0) + 1);
  const rang = new Map(ordre.map((id, i) => [id, i]));
  const faits = new Set<string>();
  const sortie: string[] = [];
  const pile: string[] = [];
  while (sortie.length < ordre.length) {
    const prets = ordre.filter((id) => !faits.has(id) && (restant.get(id) ?? 0) === 0);
    if (!prets.length) { sortie.push(...ordre.filter((id) => !faits.has(id))); break; }
    let choisi: string | undefined;
    // Le successeur prêt du nœud le plus récemment montré dont la chaîne n'est pas épuisée.
    while (pile.length && !choisi) {
      const dernier = pile[pile.length - 1];
      choisi = prets
        .filter((id) => aretesUtiles.some((a) => a.source === dernier && a.target === id))
        .sort((x, y) => (rang.get(x) ?? 0) - (rang.get(y) ?? 0))[0];
      if (!choisi) pile.pop();
    }
    choisi ??= prets[0];
    faits.add(choisi);
    sortie.push(choisi);
    pile.push(choisi);
    for (const a of aretesUtiles) if (a.source === choisi) restant.set(a.target, (restant.get(a.target) ?? 0) - 1);
  }
  return sortie;
}

// Empreinte stable d'une valeur individuelle (utilisée pour les entrées).
// Permet au cache d'invalidation d'être basé sur les valeurs réelles reçues,
// pas seulement sur les ids des nœuds amont. Traite les types que le cœur
// connaît du LANGAGE : primitifs, File/Blob, tableaux typés, tableaux, objets
// simples. Les valeurs propres au domaine sont empreintes par le domaine.
//
// LE DOMAINE RÉPOND AVANT LES CAS GÉNÉRIQUES, et après les primitifs seulement : une valeur de
// domaine n'est jamais une chaîne ni un nombre, et la placer là garde le comportement d'avant au
// caractère près — c'est exactement la position qu'occupait le test `instanceof AudioBuffer`.
export function empreinteValeur(valeur: unknown): string {
  if (valeur === null) return "null";
  if (valeur === undefined) return "undefined";
  const type = typeof valeur;
  if (type === "string" || type === "number" || type === "boolean") return String(valeur);
  const duDomaine = servicesDomaine().empreinte(valeur);
  if (duDomaine !== null) return duDomaine;
  if (valeur instanceof File) return `File(${valeur.name},${valeur.size},${valeur.type})`;
  if (valeur instanceof Blob) return `Blob(${valeur.size},${valeur.type})`;
  if (Array.isArray(valeur)) return `[${valeur.map(empreinteValeur).join(",")}]`;
  if (valeur instanceof Uint8Array || valeur instanceof Int8Array || valeur instanceof Float32Array) {
    return `TypedArray(${(valeur as ArrayBufferView).constructor.name},${valeur.length})`;
  }
  if (type === "object") {
    const obj = valeur as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${k}:${empreinteValeur(obj[k])}`).join(",")}}`;
  }
  return `other(${String(valeur)})`;
}

// Empreinte des valeurs effectivement branchées en entrée d'un nœud.
// Si un amont est recalculé et produit une valeur différente, l'empreinte change
// et force la réexécution du nœud — même si la liste des ids amont n'a pas changé.
// Les arêtes sont triées par index d'entrée pour que l'ordre de l'array ne change
// pas l'empreinte (seuls les ports réellement connectés comptent).
export function empreinteValeursEntrantes<T = unknown>(
  nodeId: string,
  aretes: AreteG[],
  resultats: Map<string, T[]>,
): string {
  const aretesTriees = aretes
    .filter((a) => a.target === nodeId)
    .sort((a, b) => {
      const ia = parseInt((a.targetHandle ?? "in:-1").split(":")[1]);
      const ib = parseInt((b.targetHandle ?? "in:-1").split(":")[1]);
      if (ia !== ib) return ia - ib;
      const sa = `${a.source}:${a.sourceHandle ?? "out:0"}`;
      const sb = `${b.source}:${b.sourceHandle ?? "out:0"}`;
      return sa.localeCompare(sb);
    });
  const valeurs = aretesTriees.map((a) => {
    const si = parseInt((a.sourceHandle ?? "out:0").split(":")[1]);
    return resultats.get(a.source)?.[si] ?? null;
  });
  return empreinteValeur(valeurs);
}

// Résout la valeur branchée sur l'entrée `index` d'un nœud, depuis les arêtes et
// la table des résultats déjà calculés. Renvoie null si l'entrée n'est pas connectée.
export function resoudreEntree<T = unknown>(
  nodeId: string, index: number, aretes: AreteG[], resultats: Map<string, T[]>,
): T | null {
  const arc = aretes.find((a) => a.target === nodeId && parseInt((a.targetHandle ?? "in:-1").split(":")[1]) === index);
  if (!arc) return null;
  const si = parseInt((arc.sourceHandle ?? "out:0").split(":")[1]);
  return resultats.get(arc.source)?.[si] ?? null;
}

// Toutes les valeurs branchées en entrée d'un nœud (dans l'ordre des arêtes),
// null pour les sources non encore calculées. Base des entrées variadiques.
export function valeursEntrantes<T = unknown>(
  nodeId: string, aretes: AreteG[], resultats: Map<string, T[]>,
): (T | null)[] {
  return aretes.filter((a) => a.target === nodeId).map((a) => {
    const si = parseInt((a.sourceHandle ?? "out:0").split(":")[1]);
    return resultats.get(a.source)?.[si] ?? null;
  });
}
