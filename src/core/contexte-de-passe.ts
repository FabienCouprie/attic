// core/contexte-de-passe.ts — Ce que le moteur donne à un exécuteur : ses entrées, ses réglages lus
// comme le contrat le dit, la question « cette sortie est-elle branchée ? », et un `onProgress`
// qui lève après annulation.
//
// Sorti d'`ui/hooks/useExecutionGraphe.ts` le 2026-11-02, à l'identique (sortie 4 du plan
// `work/plan-useExecutionGraphe-2026-11-01.md`). C'est le contrat `ContexteExecution` que
// `core/contexte-essai.ts` imite au banc ; les deux lecteurs de réglage n'ont plus qu'une écriture à
// imiter. Le cœur ne connaît ni le registre ni la langue : la fiche et la canonisation d'un choix
// lui sont prêtées.
import { ErreurAnnulation, estAnnulation, jusquALArret } from "./annulation";
import { resoudreEntree, valeursEntrantes } from "./graphe";
import type { AreteG } from "./meta";
import { servicesDomaine } from "./services-domaine";
import type { ContexteExecution, ParametreDef } from "./types";

/** Ce que le moteur sait d'une fiche, et dont les deux lecteurs de réglage ont besoin. */
export type FicheLue = { parametres: readonly ParametreDef[] } | undefined;

/** Une valeur de choix qu'aucune option du réglage ne reconnaît, et le défaut déclaré qui la remplace. */
export interface ValeurInconnue { parametre: ParametreDef; valeur: string; repli: string | number }

/**
 * Le retour d'un nœud, son message augmenté de ce que `dire` écrit des valeurs inconnues lues.
 *
 * LE MOTEUR LE DIT, ET NON CHAQUE NŒUD, décision de Fabien du 2026-11-21, défaut H du contrôle des
 * gammes : une gamme que la table ignore faisait jouer le majeur sans un mot, et la Gamme jouée
 * annonçait « Do dorienne-inconnue » en jouant do majeur. Le texte vient de qui monte la passe, le
 * cœur ne connaissant pas la langue de l'interface.
 */
export function annoterValeursInconnues<R>(
  res: R, inconnues: readonly ValeurInconnue[], dire: ((i: readonly ValeurInconnue[]) => string) | undefined,
): R {
  if (!inconnues.length || !dire) return res;
  return ajouterLigne(res, dire(inconnues));
}

/** Le retour d'un nœud, une ligne ajoutée à son message. Un retour qui n'est pas un objet reste tel. */
function ajouterLigne<R>(res: R, ligne: string): R {
  if (!res || typeof res !== "object") return res;
  const message = (res as { message?: unknown }).message;
  return { ...res, message: typeof message === "string" && message ? `${message}\n${ligne}` : ligne };
}

/**
 * Ce qu'une exception dit d'elle-même : dans les mots du domaine quand il la reconnaît, dans les siens
 * sinon. UNE BIBLIOTHÈQUE PEUT LEVER UN TEXTE, et non une erreur : il est alors la cause. Mesuré le
 * 2026-12-20, un fichier qui n'était pas du MIDI laissait un nœud rouge sans un mot.
 */
export function messageDeCeQuiALeve(e: unknown): string {
  const dit = servicesDomaine().messageDEchec(e)
    ?? (typeof e === "string" ? e : (e as { message?: unknown } | null | undefined)?.message);
  return dit ? String(dit) : "";
}

/** Le retour déclare-t-il lui-même son échec ? Le moteur, qui connaît la fiche, en sait davantage. */
const declareSonEchec = (res: unknown): boolean => (res as { erreur?: unknown } | null | undefined)?.erreur === true;

/**
 * Exécute un nœud, le recueil du domaine ouvert, et ajoute à son message ce que le domaine y a noté.
 * Le recueil se ferme aussi quand le nœud lève. Voir `ouvrirRecueil` dans `services-domaine.ts`.
 *
 * CE QUI A LEVÉ GARDE SA CAUSE quand une ligne s'y ajoute : l'erreur neuve la porte dans `cause`, que la
 * console écrit. Une annulation n'est pas un échec, et passe telle quelle.
 *
 * L'ARRÊT N'ATTEND PAS LE NŒUD : la promesse lève une annulation dès que `signal` s'abat, que
 * l'exécuteur l'ait lu ou non, et le recueil se ferme alors. Voir `jusquALArret`, qui dit ce qui
 * arrivait sans cela.
 */
export async function executerEtRecueillir<R>(
  executer: () => R | Promise<R>, signal: AbortSignal | undefined, aEchoue: (res: R) => boolean = declareSonEchec,
): Promise<R> {
  const fermer = servicesDomaine().ouvrirRecueil();
  let res: R;
  try {
    res = await jusquALArret(executer, signal);
  } catch (e) {
    if (estAnnulation(e)) { fermer(); throw e; }
    const message = messageDeCeQuiALeve(e);
    const ligne = fermer({ message });
    throw ligne ? new Error(message ? `${message}\n${ligne}` : ligne, { cause: e }) : e;
  }
  const enEchec = res != null && aEchoue(res);
  const ligne = fermer(enEchec ? { message: String((res as { message?: unknown }).message ?? "") } : undefined);
  return ligne ? ajouterLigne(res, ligne) : res;
}

export interface OptionsContexteDePasse<TValeur, TRuntime> {
  noeud: { id: string; data: Record<string, unknown> };
  aretes: AreteG[];
  resultats: ReadonlyMap<string, TValeur[]>;
  /** Les nœuds en erreur de la passe, pour `entreeEnEchec`. Sans eux, aucune entrée n'est en échec. */
  noeudsEnErreur?: ReadonlySet<string>;
  runtime: TRuntime;
  repertoireTravail: string;
  trouverDef: (ficheId: string) => FicheLue;
  /** La forme canonique d'un « choix », indépendante de la langue : `valeurCanoniqueChoix` d'i18n. */
  canoniser: (p: ParametreDef, valeur: string | number) => string | number;
  /** La graine d'un réglage de graine, résolue au centre : voir `core/graines-de-passe.ts`. */
  graineDuNoeud: (nodeId: string, nom: string, brut: number) => number;
  signal: AbortSignal;
  /** Ce que le nœud dit de son avancement, posé sur son statut. */
  poserProgression: (msg: string) => void;
  /** Ce que le nœud montre en route, dit à l'interface. Sans lui, `ctx.montrer` n'existe pas. */
  montrer?: (donnees: Readonly<Record<string, unknown>>) => void;
}

export function contexteDePasse<TValeur, TRuntime>({
  noeud, aretes, resultats, noeudsEnErreur, runtime, repertoireTravail, trouverDef, canoniser, graineDuNoeud, signal, poserProgression, montrer,
}: OptionsContexteDePasse<TValeur, TRuntime>): {
  ctx: ContexteExecution<TValeur, TRuntime>; aConsulteSesSorties: () => boolean; valeursInconnues: () => readonly ValeurInconnue[];
} {
  const nodeId = noeud.id;
  const inconnues: ValeurInconnue[] = [];
  // CE NŒUD A-T-IL DEMANDÉ SI SES SORTIES ÉTAIENT BRANCHÉES ? La réponse se constate pendant son
  // run, et décide si son câblage aval entre dans sa clé de cache. Déclaré par contexte : c'est une
  // propriété de CE nœud, et la porter au-delà les mélangerait.
  let aConsulteSesSorties = false;
  const ctx: ContexteExecution<TValeur, TRuntime> = {
    noeud,
    runtime,
    repertoireTravail,
    entree: (idx: number) => resoudreEntree<TValeur>(nodeId, idx, aretes, resultats as Map<string, TValeur[]>) as TValeur,
    entrees: () => valeursEntrantes<TValeur>(nodeId, aretes, resultats as Map<string, TValeur[]>),
    // L'arête de l'entrée se trouve comme le fait `resoudreEntree` ; voir `recoitLesEchecs`.
    entreeEnEchec: (idx: number) => {
      const arc = aretes.find((a) => a.target === nodeId && parseInt((a.targetHandle ?? "in:-1").split(":")[1]) === idx);
      return arc !== undefined && (noeudsEnErreur?.has(arc.source) ?? false);
    },
    // Les arêtes sont ici, et elles disent si un câble part de cette sortie. Un nœud peut
    // alors ne calculer une sortie chère que lorsqu'elle sert.
    //
    // ET POSER LA QUESTION EST RETENU. C'est ce fait — non une liste de composants — qui
    // décide si le câblage aval entre dans la clé de cache de ce nœud. Voir
    // `core/cache-execution.ts` : un nœud qui ne demande jamais si ses sorties sont branchées
    // ne peut pas en dépendre, et un câble ajouté derrière lui ne doit pas le faire rejouer.
    //
    // UNE SORTIE SANS POIGNÉE EST LA SORTIE 0, comme pour `resoudreEntree`, qui y lit la valeur. Elle
    // se comparait à la lettre jusqu'au 2026-12-20 : un câble sans `sourceHandle` recevait la
    // sortie 0, que la source, ne la croyant pas branchée, pouvait ne pas calculer. Aligné sur la
    // décision de Fabien, avec `empreinteSorties` de `core/graphe.ts`.
    sortieBranchee: (idx: number) => {
      aConsulteSesSorties = true;
      return aretes.some((a) => a.source === nodeId && (a.sourceHandle ?? "out:0") === `out:${idx}`);
    },
    paramNombre: (nom: string, defaut: number) => {
      const p = (noeud.data.parametres as Record<string, number | string>)?.[nom];
      const def = trouverDef(noeud.data.ficheId as string);
      const pDef = def?.parametres.find((p) => p.nom === nom);
      // LE REPLI EST LE DÉFAUT DÉCLARÉ, et c'est la racine d'une famille entière de défauts.
      //
      // CE QU'IL Y AVAIT ICI ÉTAIT UNE BRANCHE MORTE. Le repli consultait `defautEn`, qui est
      // le champ du défaut TEXTUEL traduit, typé sur une chaîne : relevé sur le registre,
      // AUCUN des 1983 réglages numériques du catalogue n'en déclare un qui soit un nombre.
      // La condition était donc toujours fausse, et le repli retombait toujours sur le
      // littéral de l'appel.
      //
      // CE QUE CELA COÛTAIT. Un nœud CRÉÉ reçoit chaque réglage déclaré ; un graphe
      // ENREGISTRÉ AVANT qu'un réglage existe ne le porte pas, ni le chargeur ni la
      // sérialisation ne complétant les manquants. Le littéral décidait donc seul du sort de
      // ces nœuds, et il pouvait différer du défaut que l'inspecteur affiche : seize appels
      // de bornes de modulation lisaient ainsi zéro et cent à la place de leur course, et le
      // kit de batterie d'un projet ancien sortait sur un preset mélodique.
      //
      // MESURÉ AVANT DE CHANGER : sur 1402 appels portant un littéral, 1399 donnaient déjà la
      // valeur déclarée. Des trois qui divergeaient, deux étaient des littéraux périmés,
      // corrigés avec ce changement ; le troisième lit un réglage que sa fiche ne déclare
      // plus, une lecture de migration que `pDef` indéfini laisse passer au littéral.
      const brut = typeof p === "number" ? p
        : typeof pDef?.defaut === "number" ? pDef.defaut
        : defaut;
      // UNE GRAINE EST RÉSOLUE ICI, ET NON DANS CHACUN DES SOIXANTE-CINQ COMPOSANTS QUI EN
      // PORTENT UNE. C'est la correction de la décentralisation relevée par Fabien : la
      // convention du projet — zéro ou moins veut dire « tire au sort » — n'était appliquée
      // que par treize d'entre eux, et ailleurs une graine à zéro était une graine FIXE
      // valant zéro. Le rôle est DÉCLARÉ sur le réglage, jamais cherché dans son libellé.
      return pDef?.graine ? graineDuNoeud(nodeId, nom, brut) : brut;
    },
    paramTexte: (nom: string, defaut: string) => {
      const p = (noeud.data.parametres as Record<string, number | string>)?.[nom];
      const def = trouverDef(noeud.data.ficheId as string);
      const pDef = def?.parametres.find((p) => p.nom === nom);
      if (typeof p === "string" && pDef) {
        const c = canoniser(pDef, p);
        // UNE VALEUR QU'AUCUNE OPTION NE RECONNAÎT DEVIENT LE DÉFAUT DÉCLARÉ, ET LE NŒUD LE DIT, décision
        // de Fabien du 2026-11-21 : elle passait telle quelle, et chaque composant retombait en
        // silence sur son propre repli, le majeur ici, la chromatique là. Le défaut est celui que
        // l'inspecteur montre ; le message se compose à la fin du nœud (`annoterValeursInconnues`).
        // Connue sous l'une de ses trois formes : l'identifiant, le libellé français, l'anglais. La
        // canonisation rend l'une d'elles, et laisse une valeur inconnue telle quelle.
        // UNE VALEUR DE LA MACHINE, QUI PORTE LE PRÉFIXE DÉCLARÉ, EST CONNUE : la liste fixe ne peut
        // pas la nommer, et c'est le nœud qui dit si la machine la porte (`prefixeMachine`).
        const connues = pDef.type === "choix" ? [...(pDef.optionIds ?? []), ...(pDef.options ?? []), ...(pDef.optionsEn ?? [])] : [];
        const deLaMachine = !!pDef.prefixeMachine && String(c).startsWith(pDef.prefixeMachine);
        if (connues.length && !deLaMachine && !connues.map(String).includes(String(c))) {
          const repli = canoniser(pDef, pDef.defaut as string | number);
          if (!inconnues.some((x) => x.parametre.nom === nom)) inconnues.push({ parametre: pDef, valeur: p, repli });
          return String(repli);
        }
        return String(c);
      }
      // Repli sur le défaut DÉCLARÉ PAR LA FICHE (`defaut`, français),
      // jamais `defautEn` : la forme canonique d'un « choix » est celle
      // de la liste `options`, et un plugin compare la valeur reçue à ses
      // propres termes français (ex. profilCouleur("Bleu")). Préférer
      // `defautEn` renvoyait "Blue" quand le paramètre était absent de
      // `parametres` (ancien workflow, JSON écrit à la main) et faisait
      // échouer le nœud sur « Couleur 1 inconnue : Blue » — alors que
      // l'inspecteur, lui, affichait bien « Bleu ». Cf. defautCanoniqueChoix.
      return pDef ? String(canoniser(pDef, pDef.defaut as string | number)) : defaut;
    },
    // UN onProgress APRÈS ANNULATION LÈVE, et c'est ce qui rend 74 exécuteurs
    // interruptibles d'un seul geste : deux seulement lisaient `signal.aborted`.
    // Il ignorait auparavant l'appel, ce qui réglait le symptôme — un « en cours »
    // réaffiché par dessus l'« attente » que le reset venait de poser — sans arrêter
    // le travail. Le `catch` de la boucle du moteur reconnaît déjà le cas : il sort sans
    // marquer le nœud en erreur. Voir `core/annulation.ts`.
    onProgress: (msg: string) => { if (signal.aborted) throw new ErreurAnnulation(); poserProgression(msg); },
    ...(montrer ? { montrer: (donnees: Readonly<Record<string, unknown>>) => { if (!signal.aborted) montrer(donnees); } } : {}),
    signal,
  };
  return { ctx, aConsulteSesSorties: () => aConsulteSesSorties, valeursInconnues: () => inconnues };
}
