// core/execution.ts — Logique d'interprétation du résultat d'un plugin.
// Extraite du hook useExecutionGraphe pour la rendre testable et éviter que la
// règle « tout-null = échec » ne marque des états légitimes (clavier où rien n'a
// été joué, nœuds-frontière) lorsqu'ils déclarent sortieNullePermise.
//
// ET CE QU'UNE PASSE FAIT D'UN NŒUD AVANT DE L'EXÉCUTER, sorti d'`ui/hooks/useExecutionGraphe.ts`
// le 2026-11-11 à l'identique (pièce 1 du plan `work/plan-runtime-execution-2026-11-11.md`, qui sort
// du moteur la boucle nœud par nœud et l'amène ici). La décision rend un verdict ; c'est le moteur
// qui l'applique, aux tables, aux statuts et aux temps, comme il le faisait.
//
// ET CE QUE LE MOTEUR FAIT DU RETOUR D'UN EXÉCUTEUR, sorti de même le 2026-11-11 (pièce 2) :
// `enregistrerLeRetour` et `enregistrerLEchec`, plus bas. Le domaine, la fiche, le cache et la pose
// des statuts leur sont prêtés ; la console et l'horloge restent celles du langage, comme dans
// `core/types-au-port.ts`.
//
// ET LA BOUCLE ELLE-MÊME, `executerLesNoeuds`, sortie de même le 2026-11-11 (pièce 3) : elle
// compose les deux précédentes avec le contexte d'un nœud et la respiration entre deux nœuds. Le
// crochet ne garde que React, le contrôleur d'annulation, l'`AudioContext` et ce qui écrit dans les
// magasins du shell. Le runtime reste générique : le cœur ne nomme aucun type du domaine.
import type { DemandeAuMoteur, FonctionPlugin, PluginDef } from "./types";
import {
  peutReutiliserLeCache, sourceRetraitee, type CachePrecedent, type EmpreintesDuRun, type EntreeDeCache,
} from "./cache-execution";
import { annoterValeursInconnues, contexteDePasse, executerEtRecueillir, type OptionsContexteDePasse, type ValeurInconnue } from "./contexte-de-passe";
import {
  empreinteEntrees, empreinteParametres, empreinteSorties, empreinteSourcesEntrantes, empreinteValeursEntrantes,
  estCleDAvantLesPoignees, valeursEntrantes,
} from "./graphe";
import type { AreteG, NoeudG } from "./meta";
import { respirer } from "./respirer";
import { servicesDomaine } from "./services-domaine";
import type { EvenementDuMoteur, QuestionsAuShell } from "./protocole-moteur";
import { choisirLeRendu, type TablesDuRendu } from "./rendu-du-visible";
import { creerPoseDesStatuts, type PoseDesStatuts } from "./statuts-de-passe";
import { signalerEcartsDeType, type TypeVerifiable } from "./types-au-port";

export function estResultatEnErreur<TV, TR>(
  def: PluginDef<TV, TR> | undefined,
  res: { valeurs: TV[]; erreur?: boolean },
): boolean {
  if (res.erreur) return true;
  const aDesSorties = (def?.sorties.length ?? 0) > 0 && !def?.sortieNullePermise;
  const toutNul =
    Array.isArray(res.valeurs) &&
    res.valeurs.length > 0 &&
    (res.valeurs as unknown[]).every((v) => v == null);
  return aDesSorties && toutNul;
}

/**
 * Ce qu'une passe fait d'un nœud avant de l'exécuter, dans l'ordre où elle se le demande.
 *
 *   — `dejaEnErreur` : la préparation ou un échec d'exécution l'a déjà marqué ; on le saute.
 *   — `entreeEnErreur` : une de ses entrées vient d'un nœud en erreur. Il ne peut pas produire un
 *     résultat correct, et le moteur le marque en erreur au lieu de le laisser « réussir » en silence
 *     avec une entrée manquante : le cas d'un mélangeur en aval de branches parallèles dont une a
 *     échoué. L'ordre topologique garantit que la source est déjà traitée. Une fiche qui porte
 *     `recoitLesEchecs` y échappe : elle passe aux verdicts suivants, l'entrée fautive vide.
 *   — `absent` : il n'est pas dans le graphe exécuté.
 *   — `copieSautee` : une copie d'une boucle inchangée, que `core/saut-de-boucle.ts` saute.
 *   — `cache` : il rend son résultat d'avant, et l'entrée de cache le porte. `rajeunie` dit que cette
 *     entrée portait une clé de câblage d'avant les poignées et vient de recevoir la neuve : la boucle
 *     la range, et elle ne se relit plus à l'ancienne manière.
 *   — `executer` : il tourne, avec les quatre empreintes que l'entrée de cache rangera.
 */
export type DecisionDuNoeud<TEntree> =
  | { genre: "dejaEnErreur" }
  | { genre: "entreeEnErreur"; source: string }
  | { genre: "absent" }
  | { genre: "copieSautee"; noeud: NoeudG }
  | { genre: "cache"; noeud: NoeudG; entree: TEntree; rajeunie?: true }
  | { genre: "executer"; noeud: NoeudG; empreintes: EmpreintesDuRun };

/** Ce que le moteur prête pour décider. */
export interface EntreesDeDecision<TEntree extends CachePrecedent> {
  /** Les nœuds en erreur, de validation ou d'exécution ; le moteur y ajoute en chemin. */
  noeudsEnErreur: ReadonlySet<string>;
  /** Les nœuds du graphe exécuté, aplati et déplié. */
  noeuds: NoeudG[];
  /** Ses arêtes. */
  aretes: AreteG[];
  /** Les valeurs déjà rendues pendant ce run. */
  resultats: Map<string, unknown[]>;
  /** Les nœuds qui ont tourné pendant ce run. */
  traitesCeRun: ReadonlySet<string>;
  /** L'entrée de cache d'un nœud, lue au moment de décider. */
  lireCache: (id: string) => TEntree | undefined;
  /** Les deux questions que le moteur pose aux sauts de boucle. Voir `core/saut-de-boucle.ts`. */
  sauts: { copieSautee(id: string, retraites: ReadonlySet<string>): boolean; finReprise(id: string): boolean };
  /** La fiche d'un nœud, pour savoir si elle refuse le cache, et si elle reçoit les échecs. */
  trouverDef: (ficheId: string) => { jamaisCache?: boolean; recoitLesEchecs?: boolean } | undefined;
}

export function deciderDuNoeud<TEntree extends CachePrecedent>(
  nodeId: string, d: EntreesDeDecision<TEntree>,
): DecisionDuNoeud<TEntree> {
  if (d.noeudsEnErreur.has(nodeId)) return { genre: "dejaEnErreur" };
  const noeud = d.noeuds.find((n) => n.id === nodeId);
  const entreeFautive = d.aretes.find((a) => a.target === nodeId && d.noeudsEnErreur.has(a.source));
  // UNE FICHE QUI REÇOIT LES ÉCHECS TOURNE QUAND MÊME, l'entrée fautive vide : voir `recoitLesEchecs`.
  // La fiche n'est demandée que sur une entrée fautive : ailleurs, les questions restent celles d'avant.
  if (entreeFautive && !(noeud && d.trouverDef(noeud.data.ficheId as string)?.recoitLesEchecs === true)) {
    return { genre: "entreeEnErreur", source: entreeFautive.source };
  }
  if (!noeud) return { genre: "absent" };
  if (d.sauts.copieSautee(nodeId, d.traitesCeRun)) return { genre: "copieSautee", noeud };

  const sourceReprocessee = sourceRetraitee(nodeId, d.aretes, d.traitesCeRun);
  const empreintes: EmpreintesDuRun = {
    // LES RÉGLAGES DE PROJET DU DOMAINE ENTRENT DANS LA CLÉ, et c'est un défaut évité de peu :
    // changer la fréquence de travail d'un projet ne relançait rien, et le lancement suivant
    // reposait les tampons du cache — à l'ancienne fréquence. Le réglage aurait paru inopérant au
    // deuxième run, ce qui est la pire espèce de panne. Le moteur ne sait pas ce qu'il hache : il
    // demande au domaine, à chaque nœud, par `core/services-domaine.ts`.
    hashParams: empreinteParametres(noeud.data) + JSON.stringify(servicesDomaine().reglagesDeProjet()),
    hashEntree: empreinteEntrees(nodeId, d.aretes),
    // LE CÂBLAGE AVAL ENTRE DANS LA CLÉ depuis qu'un nœud peut savoir si une de ses sorties est
    // branchée : ce qu'il rend en dépend. Voir `empreinteSorties`.
    hashSorties: empreinteSorties(nodeId, d.aretes),
    hashValeursEntree: empreinteValeursEntrantes(nodeId, d.aretes, d.resultats),
  };
  const entree = d.lireCache(nodeId);
  // Certains nœuds (sans sortie, avec I/O fichiers) ne doivent jamais être cachés — la fiche le
  // déclare, le moteur ne connaît aucun id en dur.
  const jamaisCache = d.trouverDef(noeud.data.ficheId as string)?.jamaisCache === true;
  // LA DÉCISION EST DANS `core/cache-execution.ts`, AVEC SES CAS ET SON PRIX. Une fin de boucle
  // reprise rend son entrée sans comparer ses empreintes : c'est la boucle entière qui a été jugée.
  const cacheIdentique = entree && (d.sauts.finReprise(nodeId) || peutReutiliserLeCache(
    jamaisCache, sourceReprocessee, entree, empreintes, empreinteSourcesEntrantes(nodeId, d.aretes),
  ));
  if (!cacheIdentique) return { genre: "executer", noeud, empreintes };
  // UNE ENTRÉE D'AVANT LES POIGNÉES PREND ICI SA CLÉ NEUVE. Elle vient d'un paquet `.attic` écrit avant
  // le 2026-12-06, et sa clé de câblage ne dit que les sources. Reconnue une fois à l'ancienne manière,
  // ici ou par `peutSauterLaBoucle` pour une fin de boucle, elle repart avec la clé du câblage qu'elle
  // retrouve : le recâblage suivant se verra. Voir `core/cache-execution.ts`.
  if (estCleDAvantLesPoignees(entree.hashEntree) && entree.hashEntree !== empreintes.hashEntree) {
    return { genre: "cache", noeud, entree: { ...entree, hashEntree: empreintes.hashEntree }, rajeunie: true };
  }
  return { genre: "cache", noeud, entree };
}

// ═══ CE QUE LE MOTEUR FAIT DU RETOUR D'UN EXÉCUTEUR ═══

/** Ce qu'un exécuteur rend. */
export type RetourDeNoeud = Awaited<ReturnType<FonctionPlugin<unknown, unknown>>>;

/** Ce que le moteur demande au domaine sur les valeurs qu'un nœud vient de rendre. Voir `ui/services-apercu.ts`. */
export interface QuestionsDuRetour {
  porterALaFrequenceDeTravail(valeurs: readonly unknown[]): Promise<unknown[]>;
  heriterDesEntrees(sorties: readonly unknown[], entrees: readonly unknown[]): void;
  ecartNiveau(sorties: readonly unknown[], entrees: readonly unknown[]): number | undefined | Promise<number | undefined>;
  frequencesMelees(entrees: readonly unknown[]): number[];
}

/** Ce que la passe prête pour ranger le retour de ses nœuds : ses tables, telles quelles, et ses prêts. */
export interface PretsDuRetour {
  aretes: AreteG[];
  /** Le nœud visible dont vient chaque identifiant aplati ou recopié : le temps s'y cumule. */
  expansions: ReadonlyMap<string, string>;
  resultats: Map<string, unknown[]>;
  messages: Map<string, string>;
  affichageParNoeud: Map<string, Record<string, unknown>>;
  designeParNoeud: Map<string, Record<string, unknown>>;
  demandesParNoeud: Map<string, DemandeAuMoteur>;
  ecartsParNoeud: Map<string, number>;
  tempsParVisible: Map<string, number>;
  noeudsEnErreur: Set<string>;
  /** Range une entrée de cache. Toute écriture du cache par le moteur passe par là : un résultat, ou une clé rajeunie. */
  ecrireCache: (id: string, entree: EntreeDeCache) => void;
  /** Pour une fin de boucle, l'empreinte de sa boucle entière. Voir `core/saut-de-boucle.ts`. */
  empreinteBoucle: (id: string) => string | undefined;
  /** Le jeton du run : périmé, il interdit d'écrire dans le cache. Voir `ui/moteur/ordonnanceur-runs.ts`. */
  jeton?: { readonly generation: number; perime(): boolean };
  trouverDef: (ficheId: string) => PluginDef<unknown, unknown> | undefined;
  typeFlux: (id: string) => TypeVerifiable | undefined;
  /** Les réponses du domaine, demandées à chaque question. */
  questions: () => QuestionsDuRetour;
  poserStatut: PoseDesStatuts["poserStatut"];
  marquerMetaEnEchec: PoseDesStatuts["marquerMetaEnEchec"];
}

/** Le nœud qui vient de tourner, et ce que sa décision et son contexte ont retenu de lui. */
export interface NoeudQuiATourne {
  id: string;
  noeud: NoeudG;
  /** Les quatre empreintes que `deciderDuNoeud` a calculées. */
  empreintes: EmpreintesDuRun;
  /** A-t-il demandé si ses sorties étaient branchées ? Voir `core/contexte-de-passe.ts`. */
  aConsulteSesSorties: () => boolean;
  /** L'instant, par `performance.now()`, où son exécution a commencé. */
  debut: number;
}

/** Cumule un temps de calcul sur le nœud VISIBLE, méta compris. */
function ajouterTemps(p: PretsDuRetour, nodeId: string, ms: number): void {
  const visibleId = p.expansions.get(nodeId) ?? nodeId;
  p.tempsParVisible.set(visibleId, (p.tempsParVisible.get(visibleId) ?? 0) + ms);
}

/**
 * Range ce qu'un exécuteur vient de rendre : valeurs converties, canaux, demandes, statut, cache, temps.
 *
 * TOUT CE QUI LÈVE ICI EST L'ÉCHEC DU NŒUD, comme dans le moteur : le crochet l'appelle dans le même
 * `try` que l'exécuteur, et une conversion qui lève passe donc par `enregistrerLEchec`.
 */
export async function enregistrerLeRetour(n: NoeudQuiATourne, res: RetourDeNoeud, p: PretsDuRetour): Promise<void> {
  const { id: nodeId, noeud: node, aConsulteSesSorties } = n;
  const { hashParams, hashEntree: monHashEntree, hashSorties, hashValeursEntree } = n.empreintes;
  // ═══ L'INVARIANT : TOUT CE QUI CIRCULE SUR UNE ARÊTE EST À LA FRÉQUENCE DU PROJET ═══
  //
  // Point 5 d'une revue du dépôt. À LA SORTIE ET NON À L'ENTRÉE : une valeur lue par trois
  // nœuds serait sinon convertie trois fois, et son aperçu — celui qu'on écoute et qu'on
  // enregistre — ne serait à la bonne fréquence sur aucun des trois. Le domaine décide de
  // tout : ce qu'est une fréquence, laquelle est celle du projet, quel rééchantillonneur
  // l'applique. Gratuit dans le cas ordinaire, où il rend le même tableau.
  const valeurs = await p.questions().porterALaFrequenceDeTravail(res.valeurs as unknown[]);
  p.resultats.set(nodeId, valeurs);
  // CE QUE LES SORTIES HÉRITENT DES ENTRÉES, et que le calcul ne reproduit pas : côté audio,
  // la disposition des canaux. C'est ici, et seulement ici, que les entrées et les sorties
  // sont toutes deux sous la main — d'où la question posée depuis ce point du moteur.
  const entrantes = () => valeursEntrantes<unknown>(nodeId, p.aretes, p.resultats) as unknown[];
  p.questions().heriterDesEntrees(valeurs, entrantes());
  // DE COMBIEN CE NŒUD A CHANGÉ LE NIVEAU DE CE QU'IL A REÇU, porté sur le nœud à côté du
  // temps d'exécution. Ce que « niveau » veut dire appartient au domaine, et c'est lui qui
  // mesure ; le moteur ne sait que l'endroit où la question se pose. LA RÉPONSE PEUT VENIR PLUS TARD : un long son
  // se mesure hors du fil, qui gelait l'application 750 ms sur 3 min 56 de stéréo (`plugins/apercu-domaine.ts`).
  const ecart = await p.questions().ecartNiveau(valeurs, entrantes());
  if (ecart !== undefined) p.ecartsParNoeud.set(nodeId, ecart);
  // ET LE GARDE DE L'INVARIANT : ce recensement a d'abord servi à mesurer avant de convertir,
  // il ne doit désormais PLUS JAMAIS PARLER — toute valeur posée dans les résultats est à la
  // fréquence du projet, donc aucun nœud n'en reçoit deux. S'il parle, la conversion n'a pas
  // eu lieu, et c'est l'unique symptôme qu'on en aurait.
  const melees = p.questions().frequencesMelees(entrantes()); if (melees.length) console.warn(`[frequence] ${nodeId}(${node.data.ficheId}) reçoit ${melees.join(" et ")} Hz : la conversion du moteur n'a pas eu lieu`);
  if (res.message) p.messages.set(nodeId, res.message);
  if (res.affichage) p.affichageParNoeud.set(nodeId, res.affichage);
  if (res.designe) p.designeParNoeud.set(nodeId, res.designe);
  if (res.moteur) p.demandesParNoeud.set(nodeId, res.moteur);
  // Un nœud qui A des sorties mais ne renvoie QUE des null n'a pas réussi (entrée manquante, pas
  // assez d'entrées, fichier absent…) : le marquer « erreur » (et donc le propager) au lieu de
  // « terminé ». Sinon un mélangeur en aval « aboutit » alors qu'aucun résultat n'a été produit.
  // …SAUF si la fiche déclare qu'une sortie nulle est un résultat valide (sortieNullePermise) :
  // « aucune note détectée » d'un transcripteur ou un nœud-frontière ne sont pas des échecs.
  const defRes = p.trouverDef(node.data.ficheId as string);
  if (estResultatEnErreur(defRes, res)) {
    p.noeudsEnErreur.add(nodeId);
    p.poserStatut(nodeId, "erreur", res.message);
    p.marquerMetaEnEchec(nodeId, node.data.ficheId as string);
    ajouterTemps(p, nodeId, performance.now() - n.debut);
  } else {
    const elapsed = performance.now() - n.debut;
    const { jeton } = p;
    // ═══ UNE EXÉCUTION PÉRIMÉE N'ÉCRIT PLUS DANS LE CACHE ═══
    //
    // C'est la seule écriture d'un RÉSULTAT dans le cache, et c'est donc là que ce jeton compte ;
    // l'autre écriture, une clé rajeunie sur un coup de cache, le consulte aussi. La sérialisation
    // empêche deux runs de tourner ensemble ; ce qu'elle ne peut
    // pas empêcher, c'est qu'un composant lance son propre travail asynchrone sans consulter
    // son signal — « continue en arrière-plan et écrase l'état qu'on vient de réinitialiser »,
    // ce que `reinitialiserIds` dit déjà de lui. Son résultat arriverait alors dans le cache
    // d'un graphe qui tourne maintenant.
    // `consulteSorties` est ce que le nœud vient de DEMANDER, et non ce qu'une fiche déclare :
    // sans lui, le câblage aval de tous entrerait dans la clé pour la raison d'un seul.
    // LE CACHE GARDE LES VALEURS CONVERTIES, et non celles que le composant a rendues : un
    // coup de cache les repose telles quelles dans les résultats, et garder les brutes aurait
    // rompu l'invariant de fréquence sur tout nœud rejoué depuis le cache — c'est-à-dire la
    // plupart, et seulement au deuxième run. Le genre de défaut qu'on ne reproduit jamais.
    if (!jeton?.perime()) p.ecrireCache(nodeId, { valeurs, message: res.message, affichage: res.affichage, designe: res.designe, hashParams, hashEntree: monHashEntree, hashSorties, hashValeursEntree, consulteSorties: aConsulteSesSorties(), tempsExecution: elapsed, empreinteBoucle: p.empreinteBoucle(nodeId) });
    else console.warn(`[cache] resultat perime ecarte : ${nodeId} (generation ${jeton.generation})`);
    // ═══ CE QUE LE COMPOSANT REND EST-IL DU TYPE QU'IL PROMET ? ═══
    //
    // Point 6 d'une revue du dépôt : rien ne le vérifiait. Le prédicat vit sur le TYPE DE FLUX, que
    // le domaine déclare ; le moteur ne fait que poser la question. Il RAPPORTE et ne refuse pas :
    // un écart est un défaut du composant, et refuser casserait le graphe de quelqu'un qui n'y peut
    // rien. Voir `core/types-au-port.ts`.
    signalerEcartsDeType(nodeId, String(node.data.ficheId), defRes?.sorties ?? [], valeurs, p.typeFlux);
    p.poserStatut(nodeId, "termine");
    ajouterTemps(p, nodeId, elapsed);
  }
}

/**
 * Range l'échec d'un nœud dont l'exécuteur, ou ce qui suit son retour, a levé.
 *
 * Spec §6.5 : toute exception d'un exécuteur est journalisée (`console.error`) ET remontée sur le nœud
 * (statut « erreur » et message). Une exception levée APRÈS une annulation n'arrive pas ici : le
 * crochet sort de sa boucle avant, sans marquer le nœud.
 */
export function enregistrerLEchec(n: NoeudQuiATourne, e: unknown, p: PretsDuRetour): void {
  const { id: nodeId, noeud: node } = n;
  const elapsed = performance.now() - n.debut;
  console.error(`[attic] Nœud « ${node.data.ficheId} » (id=${nodeId}) a échoué :`, e);
  p.noeudsEnErreur.add(nodeId);
  p.resultats.set(nodeId, [null]);
  // LE DOMAINE DIT LA CAUSE quand il la reconnaît ; la console garde l'exception telle quelle.
  // UNE BIBLIOTHÈQUE PEUT LEVER UN TEXTE, et non une erreur : il est alors la cause. Mesuré le 2026-12-20,
  // un fichier qui n'était pas du MIDI laissait un nœud rouge sans un mot.
  const message = servicesDomaine().messageDEchec(e)
    ?? (typeof e === "string" ? e : (e as { message?: unknown } | null | undefined)?.message);
  p.poserStatut(nodeId, "erreur", message ? String(message) : undefined);
  p.marquerMetaEnEchec(nodeId, node.data.ficheId as string);
  ajouterTemps(p, nodeId, elapsed);
}

// ═══ LA BOUCLE D'UNE PASSE ═══

/** Les tables qu'une passe remplit, et que le crochet lit pendant la boucle et après elle. */
export interface TablesDePasse {
  resultats: Map<string, unknown[]>;
  messages: Map<string, string>;
  affichageParNoeud: Map<string, Record<string, unknown>>;
  designeParNoeud: Map<string, Record<string, unknown>>;
  demandesParNoeud: Map<string, DemandeAuMoteur>;
  ecartsParNoeud: Map<string, number>;
  tempsParVisible: Map<string, number>;
}

/** Des tables vides. Le crochet les crée avant la boucle : il publie les deux premières avant elle. */
export function creerTablesDePasse(): TablesDePasse {
  return {
    resultats: new Map(), messages: new Map(), affichageParNoeud: new Map(), designeParNoeud: new Map(),
    demandesParNoeud: new Map(), ecartsParNoeud: new Map(), tempsParVisible: new Map(),
  };
}

/** Ce que la boucle lit du plan de la passe. Voir `core/preparation-passe.ts`. */
export interface PlanDeLaBoucle {
  /** L'ordre réellement exécuté, sur le graphe aplati et déplié. */
  ordreFiltre: string[];
  nds: NoeudG[];
  aretesG: AreteG[];
  /** Les nœuds en erreur à la préparation ; la boucle y ajoute ceux qui échouent. */
  noeudsEnErreur: Set<string>;
  plat: { expansions: Map<string, string>; noeuds: NoeudG[] };
  /** Ce que le choix des valeurs d'un nœud visible lit en plus des tables. Voir `core/rendu-du-visible.ts`. */
  tousNoeudsG: NoeudG[];
  aretesReelles: AreteG[];
  estMetaEnScope: (id: string) => boolean;
}

/**
 * Ce que la boucle dit à l'interface, en événements du protocole (`core/protocole-moteur.ts`) : le
 * statut d'un nœud visible, l'état d'un nœud invisible rattaché au visible qu'il sert, et la fin d'un
 * nœud qui vient de tourner, avec ce que le nœud visible montre, choisi au cœur depuis la pièce P4b.
 */
export type EvenementDeLaBoucle = Extract<EvenementDuMoteur<unknown>, { genre: "statut" | "statutOmbre" | "enDirect" | "noeudFini" }>;

/** Ce que le crochet prête à la boucle. */
export interface PretsDeLaBoucle<TRuntime> {
  runtime: TRuntime;
  repertoireTravail: string;
  signal: AbortSignal;
  jeton?: PretsDuRetour["jeton"];
  trouverDef: PretsDuRetour["trouverDef"];
  trouverPlugin: (ficheId: string) => FonctionPlugin<unknown, TRuntime> | undefined;
  typeFlux: PretsDuRetour["typeFlux"];
  canoniser: OptionsContexteDePasse<unknown, TRuntime>["canoniser"];
  graineDuNoeud: OptionsContexteDePasse<unknown, TRuntime>["graineDuNoeud"];
  /** La ligne qui dit les valeurs de choix inconnues qu'un nœud a lues, dans la langue de l'interface. */
  direValeursInconnues?: (inconnues: readonly ValeurInconnue[]) => string;
  /** L'entrée de cache d'un nœud, lue au moment de décider. */
  lireCache: (id: string) => EntreeDeCache | undefined;
  ecrireCache: PretsDuRetour["ecrireCache"];
  /** Les sauts de boucle du run, construits par le crochet avant sa première respiration. */
  sauts: EntreesDeDecision<EntreeDeCache>["sauts"] & { empreintePour(id: string): string | undefined };
  questions: PretsDuRetour["questions"];
  t: (cle: string) => string;
  /**
   * Dire un événement de la boucle au récepteur de l'interface, `ui/recepteur-moteur.ts`.
   *
   * C'EST LE SEUL CHEMIN DE LA BOUCLE VERS LES MAGASINS. Il remplace les trois prêts d'avant, la pose
   * d'un statut, celle d'une ombre et `quandUnNoeudAFini`, un événement pour un appel, dans le même
   * ordre. L'envoi est SYNCHRONE, sans `queueMicrotask` ni `MessageChannel` : un tour de microtâche de
   * plus changerait ce qu'on voit.
   *
   * IL NE REND UNE PROMESSE QUE S'IL Y A À ATTENDRE, et la boucle n'attend qu'alors : après
   * `noeudFini`, la pose d'un nœud regardé. Le moteur n'attendait que celle-là ; attendre à chaque
   * événement ajouterait un tour que le moteur ne faisait pas.
   */
  emettre: (evenement: EvenementDeLaBoucle) => Promise<void> | void;
  /**
   * Le nœud visible de cet identifiant, lu au moment où il finit, ou rien : un nœud interne de méta,
   * une copie de boucle, un nœud retiré pendant la passe. C'est sur lui que se choisit ce que
   * `noeudFini` porte, comme la pose le choisissait sur le nœud vivant.
   */
  noeudVisible: QuestionsAuShell["noeudVisible"];
  /**
   * Vrai pour une passe qui ne fait que REPOSER ce que le cache tient, sans rien exécuter.
   *
   * C'EST CE QUE DEMANDE UN PAQUET `.attic` ROUVERT : ses résultats sont dans le cache, et ils doivent
   * paraître sans qu'un seul nœud ne tourne. Un nœud que le cache ne couvre pas reste en attente, et
   * son aval aussi : ce qu'il reçoit manquant, l'empreinte de ses entrées ne correspond plus.
   */
  cacheSeulement?: boolean;
}

/**
 * La boucle nœud par nœud d'une passe : décider, appliquer la décision, exécuter, ranger le retour.
 *
 * SORTIE D'`ui/hooks/useExecutionGraphe.ts` À L'IDENTIQUE, ses trois points d'annulation compris.
 * Annulée en tête de tour, après la respiration d'avant un nœud ou au retour de son exécuteur, elle
 * s'arrête sans statuer sur le nœud en cours, et rend la main : le crochet fait alors son ménage
 * comme avant. Seule l'annulation pendant la respiration d'avant la boucle saute le ménage, et elle
 * est restée au crochet.
 */
export async function executerLesNoeuds<TRuntime>(
  plan: PlanDeLaBoucle, tables: TablesDePasse, p: PretsDeLaBoucle<TRuntime>,
): Promise<void> {
  const { ordreFiltre, nds, aretesG, noeudsEnErreur, plat } = plan;
  const { resultats, messages, affichageParNoeud, designeParNoeud, tempsParVisible } = tables;
  const { signal, sauts, trouverDef, t } = p;
  const traitesCeRun = new Set<string>();
  // CHAQUE ÉVÉNEMENT PORTE LA GÉNÉRATION DE SA PASSE, celle de son jeton. Une passe sans jeton, un
  // essai qui appelle la boucle sans passer par l'ordonnanceur, porte la génération 0 : celle d'avant
  // le premier run, que l'ordonnanceur ne donne jamais (`ui/moteur/ordonnanceur-runs.ts`).
  const generation = p.jeton?.generation ?? 0;
  const { poserStatut, marquerMetaEnEchec } = creerPoseDesStatuts({
    expansions: plat.expansions, t,
    poser: (id, statut, progression, progressionDuNoeud = false) => {
      p.emettre({ genre: "statut", generation, id, statut, progression, progressionDuNoeud });
    },
    poserOmbre: (id, visible, statut) => { p.emettre({ genre: "statutOmbre", generation, id, visible, statut }); },
  });
  // CE QUE LE CHOIX DES VALEURS LIT : les tables que la boucle remplit, et le graphe de la passe.
  const tablesDuRendu: TablesDuRendu = {
    resultats, messages, affichageParNoeud, designeParNoeud, tousNoeudsG: plan.tousNoeudsG,
    aretesReelles: plan.aretesReelles, ordreFiltre, noeudsPlats: plat.noeuds, estMetaEnScope: plan.estMetaEnScope, trouverDef,
  };
  const retour: PretsDuRetour = {
    ...tables, aretes: aretesG, expansions: plat.expansions, noeudsEnErreur,
    ecrireCache: p.ecrireCache, empreinteBoucle: (id) => sauts.empreintePour(id), jeton: p.jeton, trouverDef,
    typeFlux: p.typeFlux, questions: p.questions, poserStatut, marquerMetaEnEchec,
  };

  for (let i = 0; i < ordreFiltre.length; i++) {
    // Run annulé (reset pendant l'exécution) : arrêter d'enchaîner les nœuds suivants. Le nœud
    // éventuellement en cours au moment de l'annulation est géré plus bas (il faut laisser sa
    // promesse se résoudre).
    if (signal.aborted) break;
    const nodeId = ordreFiltre[i];
    // Déjà en erreur, entrée en erreur, absent, copie sautée, cache, ou à exécuter : le verdict
    // vient dans cet ordre, et c'est ici qu'il s'applique, aux tables, aux statuts et aux temps.
    const decision = deciderDuNoeud(nodeId, {
      noeudsEnErreur, noeuds: nds, aretes: aretesG, resultats, traitesCeRun, lireCache: p.lireCache, sauts, trouverDef,
    });
    if (decision.genre === "dejaEnErreur" || decision.genre === "absent") continue;
    // ── Propagation d'erreur ── : une entrée vient d'un nœud en erreur, de validation OU
    // d'exécution, et ce nœud ne peut pas réussir en silence avec une entrée manquante.
    if (decision.genre === "entreeEnErreur") {
      noeudsEnErreur.add(nodeId);
      resultats.set(nodeId, [null]);
      poserStatut(nodeId, "erreur", t("execution.entreeEnErreur").replace("{source}", decision.source));
      marquerMetaEnEchec(nodeId);
      continue;
    }
    if (decision.genre === "copieSautee") { poserStatut(nodeId, "termine"); continue; }
    const node = decision.noeud;

    if (decision.genre === "cache") {
      const entreeCache = decision.entree;
      // La seconde écriture du cache, et elle ne change qu'une clé : voir `deciderDuNoeud`. Une passe
      // périmée ne l'écrit pas plus qu'elle n'écrit un résultat.
      if (decision.rajeunie && !p.jeton?.perime()) p.ecrireCache(nodeId, entreeCache);
      resultats.set(nodeId, entreeCache.valeurs);
      if (entreeCache.message) messages.set(nodeId, entreeCache.message);
      // LE CACHE PORTE AUSSI CE QUE LE NŒUD MONTRAIT, et il ne le portait pas. Un raccourci de
      // cache ne repassait donc rien dans les deux canaux déclarés, et le moteur posait
      // `undefined` : l'écran d'un nœud sauté se vidait. Cela ne se voyait pas, parce que le
      // report des champs autonomes remettait par-dessus la valeur de l'INSTANTANÉ, c'est-à-dire
      // celle d'un run antérieur. Deux fautes qui se masquaient l'une l'autre ; corriger l'une
      // sans l'autre aurait vidé l'écran à chaque cache.
      if (entreeCache.affichage) affichageParNoeud.set(nodeId, entreeCache.affichage);
      if (entreeCache.designe) designeParNoeud.set(nodeId, entreeCache.designe);
      poserStatut(nodeId, "termine");
      if (typeof entreeCache.tempsExecution === "number") {
        const visibleId = plat.expansions.get(nodeId) ?? nodeId;
        tempsParVisible.set(visibleId, (tempsParVisible.get(visibleId) ?? 0) + entreeCache.tempsExecution);
      }
      continue;
    }
    // UNE PASSE DE REPOSE N'EXÉCUTE RIEN : le nœud n'est ni marqué retraité ni statué.
    if (p.cacheSeulement) continue;

    // Le statut « en cours » n'est posé qu'après le test de cache : un nœud déjà en cache ne doit
    // pas flasher « en cours »/« terminé » — ce flash donnait l'impression que le modèle Qwen
    // redémarrait inutilement.
    poserStatut(nodeId, "en_cours", t("execution.etape").replace("{i}", String(i + 1)).replace("{total}", String(ordreFiltre.length)));

    // UNE IMAGE AVANT DE PARTIR. Les nœuds calculent dans le fil de l'interface : un nœud qui ne
    // rend jamais la main empêche toute image d'être affichée. Sans cette pause, le statut
    // « en cours » qu'on vient de poser n'apparaissait JAMAIS pendant le calcul du nœud, le
    // bouton « Arrêter » restait inatteignable, et l'on ne voyait pas qui travaillait — mesuré
    // sur cinq nœuds ordinaires : 1,4 seconde sans une seule image sur 1,6 seconde d'exécution.
    // Elle coûte un millième de seconde par nœud, et rend l'interface vivante ENTRE les nœuds.
    await respirer();
    if (signal.aborted) break;

    // C'EST ICI, AVANT L'EXÉCUTION, QUE LE NŒUD EST DÉCLARÉ RETRAITÉ : dès qu'il a TOURNÉ, et non
    // dès que sa sortie a CHANGÉ. Un composant `jamaisCache` qui rend deux fois la même chose
    // entraîne donc toute sa descendance, et ses seules descendantes : la propagation suit les
    // arêtes, et non l'ordre linéaire. Voir `core/cache-execution.ts`, qui tient la décision.
    traitesCeRun.add(nodeId);

    const fn = p.trouverPlugin(node.data.ficheId as string);
    if (!fn) { noeudsEnErreur.add(nodeId); resultats.set(nodeId, [null]); poserStatut(nodeId, "erreur"); marquerMetaEnEchec(nodeId, node.data.ficheId as string); continue; }

    const start = performance.now();
    // CE QUE LE NŒUD REÇOIT EST CONSTRUIT DANS `core/contexte-de-passe.ts` : ses entrées, ses
    // réglages lus comme le contrat le dit, la question des sorties, retenue pour la clé de cache,
    // et un `onProgress` qui lève après annulation.
    const { ctx: contexteDuNoeud, aConsulteSesSorties, valeursInconnues } = contexteDePasse<unknown, TRuntime>({
      noeud: node, aretes: aretesG, resultats, noeudsEnErreur, runtime: p.runtime, repertoireTravail: p.repertoireTravail,
      trouverDef, canoniser: p.canoniser, graineDuNoeud: p.graineDuNoeud, signal,
      poserProgression: (msg) => poserStatut(nodeId, "en_cours", msg, true),
      montrer: (donnees) => { p.emettre({ genre: "enDirect", generation, id: nodeId, donnees }); },
    });
    // Le `try` couvre l'exécuteur ET son retour : ce qui lève dans l'un ou l'autre est l'échec du nœud.
    const quiATourne = { id: nodeId, noeud: node, empreintes: decision.empreintes, aConsulteSesSorties, debut: start };
    try {
      // UNE VALEUR DE CHOIX INCONNUE SE DIT dans le message du nœud, défaut H du contrôle des gammes,
      // et ce que le domaine a noté pendant que le nœud tournait aussi (`ouvrirRecueil`).
      const res = annoterValeursInconnues(await executerEtRecueillir(() => fn(contexteDuNoeud), signal), valeursInconnues(), p.direValeursInconnues);
      // Le nœud a été réinitialisé pendant que sa promesse était en vol (il a fini pile au moment
      // de l'annulation) : ne pas écraser l'état déjà remis à « attente » par le reset avec un
      // résultat ou un statut périmé. Un nœud qui ignore `signal` n'arrive plus ici après un arrêt :
      // `executerEtRecueillir` lève l'annulation sans l'attendre.
      if (signal.aborted) break;
      await enregistrerLeRetour(quiATourne, res, retour);
    } catch (e) {
      // Même garde que côté succès : une exception levée après annulation (le plugin vérifie
      // `signal.aborted` et lève pour sortir vite, ou `executerEtRecueillir` lève à l'arrêt sans
      // attendre le nœud) ne doit pas non plus marquer le nœud « erreur ».
      if (signal.aborted) break;
      enregistrerLEchec(quiATourne, e, retour);
    }
    // CE NŒUD-CI A FINI, ET C'EST MAINTENANT QU'IL A QUELQUE CHOSE À MONTRER. En erreur comme en
    // succès : un message d'erreur est un résultat, et l'attendre jusqu'au bout de la boucle
    // laissait un nœud rouge sans sa raison.
    // CE QU'IL MONTRE EST CHOISI ICI, au cœur, et voyage avec lui : le récepteur ne lit pas les tables
    // de la passe. Le choix se fait au même instant que la pose d'un nœud regardé le faisait.
    const visible = p.noeudVisible(nodeId);
    const rendu = visible ? choisirLeRendu(visible, tablesDuRendu) : undefined;
    const pose = p.emettre({ genre: "noeudFini", generation, id: nodeId, ...(rendu ? { rendu } : {}) });
    if (pose) await pose;
  }
}
