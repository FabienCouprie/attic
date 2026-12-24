// ui/moteur/pilotes.ts — Les deux pilotes de passes : le lot, qui rejoue le graphe une fois par
// fichier, et la boucle sur une valeur, qui le rejoue une fois par morceau de ce qui circule.
//
// Sortis d'`useExecutionGraphe.ts` le 2026-11-01, à l'identique (sortie 1 du plan
// `work/plan-useExecutionGraphe-2026-11-01.md`), dans un crochet, `usePilotesDePasse`. La pièce P5a du
// plan de l'architecture par messages les a mis dans le dossier du moteur, sans React : deux fonctions
// créées ensemble, avec la passe qu'elles rejouent, par le moteur à chaque demande (`moteur.ts`, pièce
// P5b). Ils ne connaissent ni la topologie, ni les
// résultats, ni rien du moteur : ils rejouent `lancerUnePasse`, qui reste une exécution entière avec
// ses statuts, son cache, son annulation et son `AbortController`. C'est le seul endroit du shell qui
// importe `plugins/lotGlobal` et `plugins/boucleSequencesGlobal`, et c'est un choix écrit : les
// généraliser demanderait de réécrire les deux boucles imbriquées, qui portent l'oubli de cache par
// passe et l'ordre d'emboîtement du lot autour des boucles — deux corrections durement acquises,
// qu'aucun test n'éprouve aujourd'hui ensemble. Voir `ui/services-orchestration.ts`.
//
// LES TROIS RÉPÉTITIONS S'EMBOÎTENT DANS L'ORDRE OÙ ELLES SE LISENT : le lot dehors, les boucles par
// passes dedans, et l'exécution du graphe au fond. Le drapeau d'arrêt du lot reste au moteur, qui le
// lève dans `arreter` et quand le graphe est abandonné ; il est reçu ici par son emplacement.
//
// UNE PASSE COUPÉE N'EST PAS UNE PASSE FAITE (revue du 2026-12-24). Une remise à zéro arrête la passe et non
// le lot (P6), et les deux pilotes passaient à la suite : il manquait un fichier au lot, sans une ligne au
// journal, ou une voix à l'ensemble. Le lot rejoue désormais le fichier coupé ; une boucle, elle, s'arrête
// avec sa passe, parce qu'elle ne rend qu'un résultat, qui mêlerait deux réglages.
import type { CacheDuMoteur } from "./cache";

import { ancetres, aplatirGraphe, descendants, estSubstitution, type AreteG, type NoeudG } from "../../core";
import { metaDeLInstantane } from "../../core/instantane-de-graphe";
import type { InstantaneDeGraphe } from "../../core/protocole-moteur";
import type { Sequence } from "../../audio/sequence";
import { FICHES_LOT_FIN, planifierLot, publierLot, type LotCourant } from "../../plugins/lotGlobal";
// LES BORNES SONT DÉCLARÉES AVEC LE COMPTEUR, ET NON ICI. Recopiées des deux côtés, elles auraient
// dérivé à la première qu'on aurait changée, et le test ne garderait plus que la copie du module.
import { avancerBoucles, grainesDeLaBoucle, planifierBoucles, publierBoucles, PASSES_MAX_TOTAL } from "../../plugins/boucleSequencesGlobal";
import { GRAINES_PAR_TOUR, REGLAGE_GRAINES } from "../../core/boucle-graphe";
import { passesDesCorps, type BoucleAPasses, type GrainesDesPasses } from "../../core/graines-de-passe";
import type { JetonDeRun } from "./ordonnanceur-runs";
import { servicesOrchestration } from "../services-orchestration";
import type { Emplacement, FinDePasse, LancerUnePasse, PerimetreCible } from "./passe";

export interface OptionsPilotesDePasse {
  lancerUnePasse: LancerUnePasse;
  /**
   * Le graphe, copié à l'instant de la question : les pilotes la posent là où ils lisaient le
   * tableau vivant, et chaque passe pose la sienne en partant. Voir `core/instantane-de-graphe.ts`.
   */
  graphe: () => InstantaneDeGraphe;
  cache: CacheDuMoteur;
  /** Levé par « Arrêter », ou quand le graphe est abandonné : le lot s'arrête au fichier en cours, et non à la seule passe. */
  arretDuLot: Emplacement<boolean>;
  /** Attend que les remises à zéro se taisent, ou l'arrêt du lot, avant de rejouer le fichier qu'une d'elles a coupé. */
  attendreLeCalme: () => Promise<void>;
}

/** Ce que les pilotes rendent : le lot, qui mène les boucles par passes, qui mènent la passe. */
export interface PilotesDePasse {
  lancerLeLot: (noeudPrioritaireId?: string, perimetre?: PerimetreCible, jeton?: JetonDeRun) => Promise<void>;
}

/** La passe du lot que `lancerLeLot` transmet au pilote des boucles : le fichier en cours, et des bases pour tout le lot. */
interface PasseDuLot {
  debutId: string;
  passe: number;
  mode: BoucleAPasses["mode"];
  basesDeGraine: Map<string, number>;
  /** Le lot compte des pièces au lieu de lire un dossier : voir `corpsDuLot`. */
  parNombre: boolean;
}

/** Le graphe tel qu'il va tourner : métas ouverts, arêtes de substitution écartées. */
function aplatir(instantane: InstantaneDeGraphe) {
  const aretesReelles = (instantane.aretes as AreteG[]).filter((a) => !estSubstitution(a));
  return aplatirGraphe(instantane.noeuds as NoeudG[], aretesReelles, metaDeLInstantane(instantane));
}

/**
 * Ce qu'un lot rejoue à chaque passe, dans un graphe aplati : l'aval de son début, et, quand il fabrique
 * ses pièces, tout ce qui alimente ses fins.
 *
 * UN LOT SUR UN DOSSIER N'A QUE SON AVAL À REJOUER : ce qui n'en dépend pas est le même pour tous les
 * fichiers, et se calcule une fois. Un lot par nombre n'apporte rien à la chaîne : le générateur sans
 * entrée qui fait la pièce ne descend pas de lui, et le cache le resservirait, huit fois la même pièce.
 * C'est la règle du corpus fabriqué.
 */
function corpsDuLot(debutId: string, parNombre: boolean, noeuds: readonly NoeudG[], aretes: AreteG[]): Set<string> {
  const corps = new Set([debutId, ...descendants(debutId, aretes)]);
  if (!parNombre) return corps;
  for (const n of noeuds) {
    if (!FICHES_LOT_FIN.includes(String(n.data.ficheId))) continue;
    corps.add(n.id);
    for (const id of ancetres(n.id, aretes)) corps.add(id);
  }
  return corps;
}

export function creerPilotesDePasse({ lancerUnePasse, graphe, cache, arretDuLot, attendreLeCalme }: OptionsPilotesDePasse): PilotesDePasse {
  /**
   * La boucle sur une VALEUR : le graphe entier, rejoué une fois par morceau de ce qui circule.
   *
   * CE QU'ELLE AJOUTE AUX TROIS AUTRES RÉPÉTITIONS, ET LE POINT DUR. Les trois connaissent leur
   * compte AVANT d'exécuter quoi que ce soit : un paramètre pour la boucle de graphe et
   * l'instrument, un dossier lu pour le lot. Une liste qui arrive par un câble, elle, ne se connaît
   * qu'une fois l'amont exécuté. D'où la PREMIÈRE PASSE DE DÉCOUVERTE : on lance une passe sans
   * savoir combien il en faudra, le nœud de début publie ce qu'il a trouvé, et l'on poursuit. Elle
   * ne coûte rien, étant la première passe utile et non une passe de plus.
   *
   * ELLE NE TOUCHE PAS AU MOTEUR, et c'est la condition de sa sûreté. Comme le lot, elle rejoue
   * `lancerUnePasse`, qui reste une exécution entière avec ses statuts, son cache, son annulation
   * et son `AbortController`. L'acyclicité du graphe n'est pas entamée : ce que `boucle-graphe.ts`
   * désigne comme ce qu'il ne fallait pas casser reste intact.
   *
   * SANS NŒUD DE BOUCLE, RIEN NE CHANGE : une seule passe, comme avant. Le plan coûte désormais un
   * aplatissement, c'est-à-dire un parcours du graphe qui n'exécute rien ; c'est le prix pour que le
   * contenu d'un méta-composant soit vu, et il se paie une fois par exécution, non une fois par
   * passe.
   *
   * ELLE REND COMMENT SA DERNIÈRE PASSE A FINI, et s'arrête à la première qu'on coupe. Continuer rendait un
   * ensemble auquel la passe coupée manquait, les autres sous deux réglages différents. Seule, elle finit
   * comme une passe simple qu'un réglage coupe : on relance quand on veut. Dans un lot, son fichier reprend
   * à la première de ses passes.
   */
  const lancerBoucleValeur = async (noeudPrioritaireId?: string, perimetre?: PerimetreCible, jeton?: JetonDeRun, lot?: PasseDuLot): Promise<FinDePasse> => {
    // LE PLAN SE FAIT SUR LE GRAPHE APLATI, ET NON SUR CELUI QU'ON VOIT — relevé par Fabien, qui
    // demandait si les changements faits sur les boucles valaient aussi pour les autres.
    //
    // CE QUI CLOCHAIT. Un nœud de boucle par passes s'apparie à sa boucle PAR SON IDENTIFIANT, et
    // c'est celui de son exécution qu'il donne (`ctx.noeud.id`). Dans un méta-composant, cet
    // identifiant est PRÉFIXÉ par celui du méta — `outil1::cd` —, quand le plan, lui, était fait sur
    // les nœuds visibles, où le méta n'est qu'UN nœud. La boucle n'était donc jamais planifiée : la
    // découverte n'avait pas lieu, le graphe tournait une passe, et rien ne prévenait. MESURÉ sur
    // une boucle à quatre créneaux suivie d'un rendu : quatre notes sur quatorze secondes posée sur
    // le canevas, UNE note sur deux secondes une fois les deux mêmes nœuds groupés en outil.
    //
    // ET `oublierLeCorps` SUIT, faute de quoi la moitié du travail serait faite : il efface du cache
    // ce qui doit rejouer, or le cache est rangé sous l'identifiant EXÉCUTÉ. Effacer `outil1` n'y
    // touchait rien, et le début de boucle, servi par le cache, n'aurait pas redécouvert.
    //
    // SANS MÉTA, RIEN NE CHANGE : l'aplatissement rend alors les mêmes nœuds sous les mêmes
    // identifiants. Les arêtes de substitution sont écartées comme le fait l'exécution, de sorte que
    // le plan porte sur le graphe qui va tourner et non sur celui qu'une bulle repliée donne à voir.
    const aplati = aplatir(graphe());
    const aretesG = () => aplati.aretes;
    const plan = planifierBoucles(
      aplati.noeuds,
      (id) => [...descendants(id, aretesG())],
      (id) => [...ancetres(id, aretesG())],
    );
    // LES GRAINES DES PASSES, des bases pour le run ENTIER, et pour tout le lot quand il y en a un.
    // Sans ces bases, chaque passe créait sa table, une graine à zéro se tirait à neuf à chaque
    // passe, et le message ne rendait que celle de la dernière : rien ne se rejouait. Le lot est la
    // boucle la plus extérieure ; son corps est l'aval de son début, ce que le lot oublie du cache.
    const basesDeGraine = lot?.basesDeGraine ?? new Map<string, number>();
    const dehors: BoucleAPasses[] = lot
      ? [{ corps: corpsDuLot(lot.debutId, lot.parNombre, aplati.noeuds, aretesG()), passe: lot.passe, mode: lot.mode }]
      : [];
    const graines = (boucles: readonly BoucleAPasses[]): GrainesDesPasses | undefined => {
      const passes = passesDesCorps([...dehors, ...boucles]);
      return passes.size > 0 ? { passes, basesDeGraine } : undefined;
    };
    if (!plan) { publierBoucles([]); return lancerUnePasse(noeudPrioritaireId, perimetre, jeton, graines([])); }
    if (plan.independantes) {
      console.warn("[attic] Deux boucles qui ne s'emboîtent pas : elles seront menées l'une dans l'autre.");
    }

    const etats = plan.boucles.map((b) => ({
      debutId: b.debutId, finsIds: b.finsIds, index: 0,
      morceaux: [] as Sequence[], recoltes: new Map<string, unknown[]>(), derniere: false,
      // CE QUI DÉPEND DE LA BOUCLE, pour qu'une fin de lot placée après elle attende sa dernière passe
      // avant d'écrire : voir `boucleInacheveePour`.
      aval: new Set([b.debutId, ...b.finsIds].flatMap((id) => [...descendants(id, aretesG())])),
    }));

    /** Le corps d'une boucle, désigné par ses deux bouts : ce qui doit rejouer à chaque passe. */
    const corpsDe = (k: number): Set<string> => {
      const corps = new Set<string>([etats[k].debutId]);
      for (const id of descendants(etats[k].debutId, aretesG())) corps.add(id);
      for (const finId of etats[k].finsIds) {
        corps.add(finId);
        for (const id of ancetres(finId, aretesG())) corps.add(id);
      }
      return corps;
    };
    const oublierLeCorps = (depuis: number) => {
      const aRejouer = new Set<string>();
      for (let k = depuis; k < etats.length; k++) for (const id of corpsDe(k)) aRejouer.add(id);
      cache.oublier(aRejouer);
    };

    // Les boucles sont dans `etats` de l'extérieure à l'intérieure, et chaque passe garde celle des
    // boucles qui l'enferment (`passesDesCorps`). Voir `grainesDeLaBoucle` pour ce que chacune demande.
    const modes = etats.map((e) => grainesDeLaBoucle(aplati.noeuds.find((n) => n.id === e.debutId), REGLAGE_GRAINES, GRAINES_PAR_TOUR));
    const grainesDesPasses = (): GrainesDesPasses | undefined =>
      graines(etats.map((e, k) => ({ corps: corpsDe(k), passe: e.index, mode: modes[k] })));

    try {
      publierBoucles(etats);
      // LE CORPS EST OUBLIÉ AVANT LA DÉCOUVERTE, ET NON SEULEMENT ENTRE LES PASSES. Sans cela, un
      // second lancement du même graphe ne bouclait plus : le nœud de début, dont les réglages et
      // les entrées n'avaient pas changé, était servi par le cache, `decouvrirPour` n'était jamais
      // appelé, la boucle restait à zéro morceau, et la fin annonçait « toutes les passes sont
      // revenues vides ». Le premier lancement marchait, les suivants non, ce qui est le pire des
      // défauts à trouver. Relevé sur une boucle par créneau relancée deux fois de suite.
      oublierLeCorps(0);
      // La passe de découverte : chaque début y remplit ses morceaux.
      let raison = await lancerUnePasse(noeudPrioritaireId, perimetre, jeton, grainesDesPasses());

      // LE COMPTEUR EST DANS `boucleSequencesGlobal.ts`, AVEC SES BORNES ET SES TESTS. Une mécanique
      // dont toute la valeur est de s'arrêter ne peut pas vivre dans un composant, où aucun test de
      // ce dépôt ne l'atteint.
      let faites = 1;
      while (raison !== "arret" && raison !== "vide" && avancerBoucles(etats)) {
        if (arretDuLot.current || faites >= PASSES_MAX_TOTAL) break;
        // LA DERNIÈRE QUE LA BORNE ACCORDE SE DIT : il n'y en aura pas d'autre où écrire un résultat.
        if (faites + 1 >= PASSES_MAX_TOTAL) for (const e of etats) e.derniere = true;
        oublierLeCorps(0);
        raison = await lancerUnePasse(noeudPrioritaireId, perimetre, jeton, grainesDesPasses());
        faites++;
      }
      return raison;
    } finally {
      publierBoucles([]);
    }
  };

  /**
   * Le traitement par lot : le graphe entier, rejoué une fois par fichier.
   *
   * POURQUOI DES PASSES ET NON UN DÉPLIAGE. Les deux autres répétitions du projet — la boucle de
   * graphe et l'instrument — recopient la chaîne AVANT l'exécution, si bien que tous les tours
   * vivent ensemble. C'est sans conséquence sur une note de deux secondes ; c'en est une sur un
   * lot, où les fichiers font des minutes. Un morceau de trois minutes en stéréo pèse 63 Mo par
   * nœud : quatre nœuds sur trente fichiers demanderaient 7,5 Go. Ici chaque passe rend sa mémoire
   * avant la suivante — `setNodes` remplace les tampons —, et le nombre de fichiers n'a plus de
   * plafond.
   *
   * CE QUI RESTE DANS `lancerUnePasse`, ET C'EST VOLONTAIRE. Une passe est une exécution entière,
   * avec ses statuts, son cache, son annulation et son `AbortController`. L'enveloppe ne fait que
   * la rejouer : elle ne connaît ni la topologie, ni les résultats, ni rien du moteur. C'est la
   * raison pour laquelle cette mécanique-ci tient en trente lignes là où apprendre au moteur à
   * revenir en arrière aurait demandé de casser le cache, les statuts et l'annulation — ce que
   * `core/boucle-graphe.ts` disait déjà, et qui reste vrai.
   */
  const lancerLeLot = async (noeudPrioritaireId?: string, perimetre?: PerimetreCible, jeton?: JetonDeRun): Promise<void> => {
    arretDuLot.current = false;
    // La lecture du dossier est asynchrone, la planification ne l'est pas : on lit d'abord, puis
    // `planifierLot` — pure et testée — décide de tout le reste.
    // QUELS DOSSIERS LIRE EST UNE QUESTION DE DOMAINE, et le moteur ne la tranche plus : il tenait
    // ici l'identifiant du composant qui les porte et le nom de son paramètre.
    const api = window.api;
    const orch = servicesOrchestration();
    const dossiers = new Map<string, readonly unknown[]>();
    // LE GRAPHE APLATI, ICI AUSSI, et pour la raison que donne `lancerBoucleValeur` : un début s'apparie
    // au lot par l'identifiant de son exécution, `outil1::d` dans un méta. Lu sur le canevas, où un outil
    // n'est qu'un nœud, un début rangé dedans ne menait aucun lot, et son dossier n'était pas lu.
    // DEUX QUESTIONS, ET NON UNE : le lot lisait le graphe avant de lire ses dossiers, puis de nouveau
    // après, et un nœud ajouté pendant la lecture comptait pour le plan. Chaque instant garde la sienne.
    const avant = aplatir(graphe()).noeuds;
    for (const d of orch.dossiersALire(avant)) {
      if (dossiers.has(d)) continue;
      const extensions = orch.extensionsALire(avant, d);
      dossiers.set(d, api?.lireDossier ? orch.fichiersUtiles(await api.lireDossier(d, extensions && { extensions: [...extensions] })) : []);
    }
    // LE GRAPHE A PU ÊTRE ABANDONNÉ, OU LE LOT ARRÊTÉ, PENDANT CETTE LECTURE, qu'un dossier réseau fait durer.
    if (arretDuLot.current) return;
    const { noeuds } = aplatir(graphe());
    const plan = planifierLot(noeuds, (d) => (dossiers.get(d) ?? []) as never);

    // Le cas courant est celui-ci, et il ne coûte qu'un parcours du graphe : pas de lot, une passe, rien de plus.
    if (!plan) {
      publierLot(null);
      await lancerBoucleValeur(noeudPrioritaireId, perimetre, jeton);
      return;
    }
    if (plan.plusieursDebuts) {
      console.warn("[attic] Deux débuts de boucle collection : chacun voudrait commander le nombre de passes.");
    }

    const nomsEcrits: LotCourant["nomsEcrits"] = new Map();
    // Ce que chaque fin garde d'une passe à l'autre, pour ce lot seulement : `lotGlobal.ts` dit pourquoi.
    const etatsDesFins = new Map<string, unknown>();
    // Ce que chaque fin clôt à la sortie du lot, et si le lot est allé au bout : `lotGlobal.ts` encore.
    const aLaFin = new Map<string, (auBout: boolean) => Promise<unknown>>();
    let auBout = false;
    // LES GRAINES DU LOT : son réglage « Graines », et des bases pour tous les fichiers, qu'une graine
    // à zéro tirée une fois rejoue en entier.
    const modeDuLot = grainesDeLaBoucle(noeuds.find((n) => n.id === plan.debutId), REGLAGE_GRAINES, GRAINES_PAR_TOUR);
    const basesDuLot = new Map<string, number>();
    try {
      let index = 0;
      while (index < plan.passes && !arretDuLot.current) {
        const aplati = aplatir(graphe());
        // LE DÉBUT A QUITTÉ LE GRAPHE : on l'a supprimé, ou son outil. Le lot n'a plus rien à mener, et chaque
        // passe restante exécutait ce qui n'en dépend pas.
        if (!aplati.noeuds.some((n) => n.id === plan.debutId)) break;
        publierLot({ debutId: plan.debutId, index, fichiers: plan.fichiers, nomsEcrits, etatsDesFins, aLaFin });
        // Le début de boucle et tout son aval doivent rejouer : leur empreinte n'a pas bougé d'une
        // passe à l'autre — le nœud n'a ni entrée ni paramètre qui change —, et le cache les
        // sauterait donc tous, le lot rendant trente fois le premier fichier.
        const corps = corpsDuLot(plan.debutId, plan.parNombre, aplati.noeuds, aplati.aretes);
        cache.oublier(corps);
        // CE QUI ALIMENTE LES FINS D'UN LOT PAR NOMBRE AUSSI, par le nœud visible, qui emporte ses
        // internes et ses copies de boucle.
        if (plan.parNombre) cache.oublierAvecMetas(new Set([...corps].map((id) => id.split("::")[0])));
        // CHAQUE FICHIER PASSE PAR LE PILOTE DES BOUCLES, ET NON PAR UNE PASSE NUE — relevé par
        // Fabien. Cette ligne appelait `lancerUnePasse` directement, si bien qu'une boucle par voix,
        // par créneau ou par cercle posée dans un graphe mené par lot n'était jamais PLANIFIÉE : le
        // pilote qui la mène est celui-là même qu'on sautait. Chaque fichier menait donc une seule
        // passe, la boucle ne bouclait pas, et rien ne le disait. Les trois répétitions s'emboîtent
        // maintenant dans l'ordre où elles se lisent : le lot dehors, les boucles par passes dedans,
        // et l'exécution du graphe au fond.
        const raison = await lancerBoucleValeur(noeudPrioritaireId, perimetre, jeton,
          { debutId: plan.debutId, passe: index, mode: modeDuLot, basesDeGraine: basesDuLot, parNombre: plan.parNombre });
        // UNE REMISE À ZÉRO ARRÊTE LA PASSE ET NON LE LOT (P6) : son fichier se rejoue, une fois les gestes finis,
        // sous ce que la personne vient de régler. Les fins savent qu'une passe peut revenir : voir
        // `lot-fichier-par-passe.ts` et `lot-rassemblement.ts`.
        if (raison === "arret" && !arretDuLot.current) await attendreLeCalme();
        else index++;
      }
      // « Arrêter » pendant la dernière passe la laisse finir ici sans qu'elle soit allée au bout.
      auBout = index >= plan.passes && !arretDuLot.current;
    } finally {
      publierLot(null);
      // CE QUE LES FINS ONT À CLORE, quelle que soit la sortie : voir `aLaFin` dans `lotGlobal.ts`.
      for (const clore of aLaFin.values()) await clore(auBout).catch(() => {});
    }
  };

  return { lancerLeLot };
}
