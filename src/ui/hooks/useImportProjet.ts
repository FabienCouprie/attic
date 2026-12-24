// ui/hooks/useImportProjet.ts — L'import d'un projet : du fichier lu au graphe posé, et au rapport de ce
// qui s'est perdu en chemin.
//
// SORTI DE `ui/hooks/usePersistance.ts` le 2026-11-09, troisième pièce de son découpage (lot 2 de la
// revue d'architecture du 2026-10-31). C'est le bloc d'`importer`, recopié ligne pour ligne, dans
// l'ordre exact de ses effets : les métas enregistrés avant les nœuds, le rechargement des fichiers
// avant les réglages du domaine, le graphe posé avant le rapport. Le crochet l'appelle à la place
// exacte du bloc : l'ordre des crochets de React ne change donc pas, et `importer` change d'identité
// à chaque rendu, comme avant. UN SEUL EFFET A CHANGÉ DE PLACE, le 2026-12-06 : le fichier courant,
// posé jusque-là avant l'analyse, l'est désormais avec le graphe.
//
// IL NE PARTAGE RIEN AVEC LA SAUVEGARDE, que l'objet des options et la traduction `t`, que le
// crochet lui prête au lieu d'en demander une seconde au contexte.
//
// ET IL OUVRE LES PAQUETS `.attic` depuis le 2026-11-16 : le fichier est reconnu à son contenu par
// `ui/paquet/ouvrir-paquet.ts`, et un paquet est validé ENTIER par `ui/paquet/lire-paquet.ts` avant
// la première ligne qui touche l'atelier. Refusé, il laisse le projet ouvert et son fichier courant
// tels qu'ils étaient. Accepté, il suit le chemin d'un `.json`, avec trois différences : ses médias
// sont posés sur les nœuds avant le rechargement depuis le disque, son cache est rendu au moteur
// après l'oubli des résultats d'avant, et une passe de repose les fait paraître sans rien exécuter.
// LE CORPS EST UNE FONCTION, `importerProjet`, que le crochet enveloppe : un test l'appelle avec des
// témoins, et vérifie qu'un paquet abîmé n'appelle aucun d'eux.
import { useCallback } from "react";
import type { Dispatch, SetStateAction, MutableRefObject } from "react";
import type { EnvoiDuCache } from "../moteur";
import type { Edge, Viewport } from "@xyflow/react";
import {
  enregistrerMeta,
  FORMAT_PROJET, versionDuProjet, perteAuChargementVide, rienDePerduAuChargement, rapportDuChargement,
  type MetaComposant, type PerteAuChargement,
} from "../../core";
import { servicesDomaine } from "../../core/services-domaine";
import { CHAMPS_DU_PROJET } from "../../core/saisies";
import { messageMetasRefuses, type RefusDuRegistre } from "../../refus-du-registre";
import { registreUI } from "../registre-actif";
import { pertesDesNoeuds, traduireNomsHerites } from "../pertes-chargement";
import { rechargerFichiersPersistes } from "../rechargerFichiers";
import { relireLesOutils } from "../outils-relus";
import { fichiersIntrouvables } from "../fichiers-relus";
import { filtrerAretesInvalides } from "../validerGraphe";
import { couleurArete } from "../ports-canevas";
import { idsDe, oublierNoeuds } from "../oubli-noeuds";
import { avecLesMedias, lireLeFichierAOuvrir } from "../paquet/ouvrir-paquet";
import { lirePaquet, type PaquetLu } from "../paquet/lire-paquet";
import { VERSION_APPLICATION } from "../paquet/format-paquet";
import { mioDeclares, mioDuPlafond, plafondDuPaquet } from "../paquet/plafond-du-paquet";
import { refuserPendantUnFilm } from "../graphe-mis-de-cote";
import { alerter, demander } from "../boite-attic";
import { RefusPaquet } from "../paquet/zip";
import { refuserPendantUnePrise } from "../ouvrir-pendant-une-prise";
import { coupeAvantSaFin } from "../fichier-coupe";
import { projetLu } from "../projet-lu";
import type { Remplacement } from "../fichier-tenu";

// Le même typage souple que `usePersistance`, d'où ce code vient : il manipulait déjà tout en `any`.
type NoeudAtelier = any;
type GrapheRacine = { nodes: NoeudAtelier[]; edges: Edge[] } | null;

/** Ce que l'import lit et écrit de l'atelier : les dix options de `usePersistance` qu'il emploie. */
export interface OptionsImportProjet {
  setNodes: Dispatch<SetStateAction<NoeudAtelier[]>>;
  setEdges: Dispatch<SetStateAction<NoeudAtelier[]>>;
  rfInstance: any;
  repertoire: string;
  grapheRacineRef: MutableRefObject<GrapheRacine>;
  setPile: (p: { metaId: string; nom: string; nomEn?: string }[]) => void;
  /** Où l'import dépose la vue du fichier, pour le recadrage que sa remise à zéro de la pile déclenche. */
  vueAPoserRef: MutableRefObject<Viewport | null>;
  envoyer: EnvoiDuCache;
  setCurrentFilePath: (path: string | null) => void;
  /** Le lancement du moteur, pour la passe qui repose le cache d'un paquet. */
  lancerRef?: MutableRefObject<any>;
  /**
   * Appelé quand le graphe ouvert vient d'être posé : la sauvegarde automatique le tient pour déjà écrit.
   * Il reçoit le texte que le disque portait, sauf pour un paquet, qui ne devient pas le fichier courant.
   */
  noterOuverture?: (texte?: string) => void;
  /** Vrai si une exécution tourne : l'ouverture l'abandonnerait, et demande donc confirmation. */
  runEnCours?: () => boolean;
  /**
   * Vrai quand ouvrir ce chemin, celui du fichier courant, remplacerait des changements que ce fichier n'a
   * pas : l'ouverture demande d'abord (D53-A). Voir `ui/rouvrir-le-projet.ts`.
   */
  rouvrirPerdrait?: (chemin: string) => boolean;
  /**
   * Ce qu'on fait du graphe à l'écran avant qu'un autre projet le remplace (D56-A, D57-A) : il s'écrit
   * dans son fichier, ou l'on demande. Faux, on renonce. Reçoit le chemin ouvert, rien pour un paquet.
   * Voir `ui/ouvrir-par-dessus.ts`.
   */
  laisserLeGraphe?: (chemin: string | null) => Promise<boolean>;
  /** Juste avant que le graphe ouvert ne remplace l'autre : l'ouverture devient un pas de l'historique (D58-A). */
  avantDeRemplacer?: (chemin: string | null) => void;
  /**
   * Le graphe à l'écran commence à partir : plus rien ne s'écrit de lui. Ce qui est rendu dit que l'import a
   * rendu la main, qu'il ait réussi ou levé, et si un autre projet a été demandé après lui. Voir `ui/fichier-tenu.ts`.
   */
  remplacer?: () => Remplacement;
}

/**
 * Ce qu'on dit d'un paquet refusé : la raison traduite, son détail allant à la console.
 *
 * UN PAQUET D'UN ATTIC PLUS RÉCENT DIT LES DEUX VERSIONS : la sienne, qui est le détail du refus, et
 * celle qui le lit. C'est ce qui dit à quelle version se mettre à jour.
 *
 * UN PAQUET TROP GROS DIT CE QU'IL DÉCLARE ET LE PLAFOND EN VIGUEUR, en Mio : le plafond se règle
 * (`plafondPaquetMio`, pièce C1), et le message dit de combien il faudrait le monter.
 */
function raisonDuRefus(e: unknown, t: (cle: string) => string): string {
  if (!(e instanceof RefusPaquet)) return t("paquet.refus.inattendu");
  const raison = t(`paquet.refus.${e.code}`);
  if (e.code === "application") return raison.replace("{v}", e.detail).replace("{n}", VERSION_APPLICATION);
  if (e.code === "plafond" && e.chiffres) {
    return raison.replace("{declare}", mioDeclares(e.chiffres.declare)).replace("{plafond}", mioDuPlafond(e.chiffres.plafond));
  }
  return raison;
}

/** Ce que le rapport de chargement dit d'un paquet, en plus des pertes d'un projet. */
function lignesDuPaquet(p: PaquetLu | null, t: (cle: string) => string): string[] {
  if (!p) return [];
  const lignes: string[] = [];
  if (p.illisibles.cache > 0) lignes.push(t("paquet.cacheIllisible").replace("{nb}", String(p.illisibles.cache)));
  if (p.illisibles.medias > 0) lignes.push(t("paquet.mediasIllisibles").replace("{nb}", String(p.illisibles.medias)));
  return lignes;
}

// `cadrer` : la vue que le fichier porte est ignorée, et le projet ouvert est cadré. C'est ce que
// demande l'ouverture d'un exemple livré, décidé par Fabien le 2026-11-09 : un exemple s'ouvre sur
// n'importe quelle fenêtre, et seize des vingt portaient une vue que personne n'avait jamais vue,
// sous laquelle sept s'ouvraient sur un canevas presque vide.
// `lu` : le fichier déjà lu, que « Recharger le fichier » de l'avis d'un fichier changé ailleurs donne
// au lieu d'ouvrir le dialogue. Voir `hooks/usePersistance.ts`.
//
// REND VRAI SI LE GRAPHE A ÉTÉ POSÉ, faux s'il ne l'a pas été : fichier refusé, illisible, déjà ouvert
// dans une autre fenêtre, ou ouverture à laquelle on renonce. L'ouverture d'un exemple ne pose son
// fichier courant qu'après un vrai : sans cela, renoncer laissait le projet d'avant à l'écran sous le
// chemin de l'exemple.
export async function importerProjet(
  o: OptionsImportProjet, t: (cle: string) => string, f?: File,
  ouverture: { cadrer?: boolean; lu?: { chemin: string; texte: string } } = {},
): Promise<boolean> {
  // PENDANT UN FILM DE L'APPLICATION, AUCUN PROJET NE S'OUVRE (D37-A), et le refus vient avant tout dialogue.
  if (refuserPendantUnFilm(t)) return false;
  // RIEN NE S'OUVRE PENDANT UNE PRISE (D35-B), et le refus vient avant le dialogue : voir
  // `ui/ouvrir-pendant-une-prise.ts`. Le projet ouvert et la prise restent tels quels.
  if (refuserPendantUnePrise(ouverture.lu ? "recharger" : "ouvrir")) return false;
  const api = typeof window !== "undefined" ? window.api : undefined;
  const lu = ouverture.lu ?? await lireLeFichierAOuvrir(f, o.repertoire, api);
  if (!lu) return false;
  // UN PROJET DÉJÀ OUVERT DANS UNE AUTRE FENÊTRE NE S'OUVRE PAS UNE SECONDE FOIS (D20-B) : le principal
  // ramène cette fenêtre-là. Mesuré le 2026-12-13 : deux fenêtres sur un même fichier s'effaçaient
  // l'une l'autre à chaque sauvegarde automatique. Un paquet n'est le fichier courant de personne. UN
  // PRINCIPAL QUI NE RÉPOND PAS n'empêche pas d'ouvrir : le fichier s'ouvre ici, comme avant. ET
  // « RECHARGER LE FICHIER » RELIT CELUI DE CETTE FENÊTRE : il n'en ramène aucune autre.
  if (!ouverture.lu && lu.chemin && !("octets" in lu)
    && await Promise.resolve(api?.ramenerFenetreDuFichier?.(lu.chemin)).catch(() => false)) {
    console.info(`[attic] ${lu.chemin} est déjà ouvert dans une autre fenêtre : elle est ramenée`);
    return false;
  }
  let paquet: PaquetLu | null = null;
  if ("octets" in lu) {
    try {
      paquet = await lirePaquet(lu.octets, { application: VERSION_APPLICATION, plafond: await plafondDuPaquet() });
    } catch (e) {
      console.error("[attic] Import : paquet refusé, le projet ouvert est gardé", e);
      void alerter(t("persistance.paquetRefuse").replace("{raison}", raisonDuRefus(e, t)));
      return false;
    }
    if (paquet.ignorees.length) console.warn(`[attic] Import : ${paquet.ignorees.length} entrée(s) du paquet ignorée(s)`, paquet.ignorees);
  }
  const texte = paquet ? paquet.projet : (lu as { texte: string }).texte;
  const chemin = lu.chemin;
  console.log("[persistance] importer chemin=", chemin);
  let json: any;
  try {
    json = JSON.parse(texte);
  } catch (e) {
    console.error("[attic] Import : JSON invalide", e);
    // UN FICHIER COUPÉ SE DIT COUPÉ, ET OÙ (D67-A) : il disait « ce n'est pas un workflow Attic ». Voir
    // `ui/fichier-coupe.ts`.
    const coupure = coupeAvantSaFin(texte);
    void alerter(coupure
      ? t("persistance.importCoupe").replace("{ligne}", String(coupure.ligne)).replace("{caracteres}", String(coupure.caracteres))
      : t("persistance.importInvalide"));
    return false;
  }
  // UN JSON QUI N'EST PAS UN PROJET D'ATTIC NE S'OUVRE PAS, et le refus vient avant toute question et avant
  // la première ligne qui touche l'atelier. MESURÉ LE 2026-12-20 : un `package.json` choisi par erreur
  // devenait le fichier courant d'un canevas vide, sans un mot, et la sauvegarde automatique le réécrivait
  // 24 s après le premier nœud posé. Un nœud ou un câble abîmé, lui, ne fait plus refuser le projet : il
  // est écarté ou réparé, et le rapport le nomme. Voir `ui/projet-lu.ts`.
  const lus = projetLu(json);
  if (!lus) {
    console.error(`[attic] Import : ${chemin ?? "ce fichier"} n'est pas un projet d'Attic`);
    void alerter(t("persistance.importEtranger"));
    return false;
  }
  json = { ...json, nodes: lus.nodes, edges: lus.edges, metas: lus.metas, viewport: lus.viewport };
  // UNE EXÉCUTION EN COURS SERAIT ABANDONNÉE, et le projet ouvert remplacé avec ses résultats : on
  // conseille de sauvegarder d'abord, et l'on peut renoncer. Demandé par Fabien le 2026-12-13 ; rien
  // ne le disait. LA QUESTION VIENT ICI, une fois le fichier choisi et lu, et avant la première
  // ligne qui touche l'atelier : un dialogue de fichier fermé, un fichier refusé ou un projet déjà
  // ouvert dans une autre fenêtre ne demande rien, et renoncer laisse tout tel quel, registre des métas
  // compris. « RECHARGER LE FICHIER » DEMANDE AUSSI, par sa propre question : il ne remplace pas le
  // projet par un autre, mais par ce que le disque porte de lui.
  // ROUVRIR SON PROPRE FICHIER PAR-DESSUS DES CHANGEMENTS QU'IL N'A PAS DEMANDE D'ABORD (D53-A, décidé par
  // Fabien le 2026-12-14) : mesuré, un geste fait clé débranchée se perdait ainsi sans une question. Au même
  // endroit que la question de l'exécution, et pour la même raison ; renoncer laisse tout tel quel. Ni un
  // paquet, ni « Recharger le fichier » d'un conflit, qui abandonne exprès le graphe : voir
  // `ui/rouvrir-le-projet.ts`.
  if (!ouverture.lu && !paquet && chemin && o.rouvrirPerdrait?.(chemin)
    && !(await demander(t("persistance.rouvrirPerdrait").replace("{chemin}", chemin)))) return false;
  // UN AUTRE PROJET NE REMPLACE PLUS UN GRAPHE QUE RIEN NE PORTE (D56-A, D57-A, décidé par Fabien le
  // 2026-12-14) : mesuré, un graphe sans fichier, ou le dernier geste d'un projet enregistré, se perdait
  // ainsi sans une question. Au même endroit que la question de D53-A, et pour la même raison ; « Recharger
  // le fichier » d'un conflit abandonne exprès le graphe, et ne passe pas ici. Voir `ui/ouvrir-par-dessus.ts`.
  if (!ouverture.lu && o.laisserLeGraphe && !(await o.laisserLeGraphe(paquet ? null : chemin ?? null))) return false;
  const question = ouverture.lu ? "persistance.rechargerPendantRun" : "persistance.importPendantRun";
  // La boîte d'Attic ne bloque pas la page (D41-A) : l'import attend la réponse, et ce qui suit lit
  // l'état d'après la question, un film parti pendant qu'elle était posée compris.
  if (o.runEnCours?.() && !(await demander(t(question)))) return false;
  // UN FILM PARTI PENDANT QUE LE FICHIER SE LISAIT est refusé ici aussi, avant la première ligne qui
  // touche l'atelier : voir `refuserPendantUnFilm` de `ui/graphe-mis-de-cote.ts`.
  if (refuserPendantUnFilm(t)) return false;
  // L'OUVERTURE EST UN PAS DE L'HISTORIQUE, QUI PORTE LE FICHIER (D58-A) : Ctrl+Z rend le graphe d'avant avec
  // son fichier. Mesuré, il le rendait sous le fichier ouvert, et le battement l'y écrivait. Avant la première
  // ligne qui touche l'atelier. « Recharger le fichier » reste hors de l'historique, comme avant.
  if (!ouverture.lu) o.avantDeRemplacer?.(paquet ? null : chemin ?? null);
  const remplacement = o.remplacer?.();
  try {
    return await remplacerLeGraphe(o, t, { json, lus, paquet, chemin, texte, cadrer: ouverture.cadrer === true, remplacement });
  } finally {
    remplacement?.finir();
  }
}

/** Ce que les questions et les refus de `importerProjet` ont laissé passer : le projet lu, prêt à être posé. */
interface ProjetAPoser {
  json: any;
  lus: NonNullable<ReturnType<typeof projetLu>>;
  paquet: PaquetLu | null;
  chemin: string | null;
  texte: string;
  cadrer: boolean;
  remplacement?: Remplacement;
}

/** Pose le projet lu à la place du graphe à l'écran : ses outils, ses fichiers relus, puis son graphe. */
async function remplacerLeGraphe(
  o: OptionsImportProjet, t: (cle: string) => string, { json, lus, paquet, chemin, texte, cadrer, remplacement }: ProjetAPoser,
): Promise<boolean> {
  // Fichier sans nœud de canevas mais avec des métas : le canevas sera vide (les
  // métas ne sont que des définitions de catalogue). Prévenir pour qu'un canevas
  // vide ne soit pas pris pour un échec d'import (cf. workflow aux nœuds perdus).
  const nbNoeuds = Array.isArray(json.nodes) ? json.nodes.length : 0;
  const nbMetas = Array.isArray(json.metas) ? json.metas.length : 0;
  if (nbNoeuds === 0 && nbMetas > 0) void alerter(t("persistance.importSansNoeuds").replace("{nb}", String(nbMetas)));
  // Ré-enregistrer les méta-composants AVANT de reconstruire les nœuds. Un méta
  // défaillant ne doit pas interrompre tout l'import (les autres + les nœuds passent).
  // UN MÉTA QUE LE REGISTRE REFUSE SE DIT : il n'est pas chargé, et le catalogue ne le montrera pas.
  const metasRefuses: { id: string; refus: RefusDuRegistre }[] = [];
  for (const m of (json.metas || [])) {
    try {
      const inscription = enregistrerMeta(m as MetaComposant);
      if (!inscription.inscrite) metasRefuses.push({ id: String((m as any)?.id), refus: inscription });
    } catch (e) { console.error(`[attic] Import : méta « ${(m as any)?.id} » non enregistré`, e); }
  }
  const refusDits = messageMetasRefuses(metasRefuses);
  if (refusDits) void alerter(refusDits);
  // On repart à la racine (fin d'une éventuelle navigation dans un méta).
  // LA VUE DU FICHIER EST DÉPOSÉE AVANT : cette remise à zéro déclenche le recadrage d'`App.tsx`,
  // qui écrasait la vue posée plus bas. Il la pose désormais au lieu de cadrer ; sans vue, ou pour
  // un exemple, il cadre.
  o.vueAPoserRef.current = cadrer ? null : json.viewport ?? null;
  o.setPile([]);
  o.grapheRacineRef.current = null;
  const nodesLus = (json.nodes || []).map((n: any) => ({
    ...n,
    // AUCUN GESTE N'EST POSÉ ICI : le nœud importé les reçoit du contexte de `ui/gestes-noeud.ts`,
    // les mêmes que tout autre nœud, et aucune correction ne peut plus s'appliquer qu'à moitié.
    //
    // ET UN FICHIER NE POSE SUR UN NŒUD QUE CE QU'UN PROJET ÉCRIT, `CHAMPS_DU_PROJET` : ses saisies
    // conservées et sa structure. `data` était recopié tel quel, quand l'écrivain et la reprise de
    // séance ne gardent que ces champs-là : un fichier fabriqué posait donc sur un nœud ce que seule
    // une exécution dépose, un message, un dessin, une adresse de son, et la vue le montrait sans
    // Lancer. Relevé par la revue du 2026-12-06. L'ordre des champs est celui du fichier. Un fichier
    // écrit par Attic ne porte rien d'autre, à trois champs anciens près : `sf2InstrumentIdx` et
    // `pistesVidees`, que plus rien ne lit, et `replie`, qu'un seul commit a écrit et que la table
    // déclare non enregistré.
    data: Object.fromEntries(Object.entries(n.data ?? {}).filter(([c]) => CHAMPS_DU_PROJET.has(c))),
  }));

  // Recharger les fichiers persistés (Electron) : le File n'est pas sérialisable, mais le chemin
  // est sauvé dans « Chemin », ou dans le champ de chemin de son genre (`ui/fichiers-relus.ts`).
  // Les nœuds rechargés sont rendus : voir `ui/rechargerFichiers.ts`. Ils le sont AVANT le relevé
  // des réglages perdus, qui ne voit donc plus le « Chemin » qu'un Sampler personnalisé recevait.
  // LES MÉDIAS D'UN PAQUET PASSENT AVANT : un nœud qui porte déjà son fichier n'est pas relu du
  // disque, et le paquet dit ce qui a été calculé, pas ce que le disque porte aujourd'hui.
  const importedNodes = await rechargerFichiersPersistes(paquet ? avecLesMedias(nodesLus, paquet.medias) : nodesLus);
  // LES SOUS-NŒUDS DES OUTILS RELISENT LEURS FICHIERS AUSSI, dans la définition de l'outil, avant le
  // relevé de ce qui manque : voir `ui/outils-relus.ts` (H4). Ceux qu'un paquet porte passent avant (H5).
  await relireLesOutils(importedNodes, paquet?.outils);
  // LE DERNIER PROJET DEMANDÉ L'EMPORTE, et non le dernier lu : un autre a été ouvert pendant cette relecture, et reste.
  if (remplacement && !remplacement.estLeDernier()) return false;

  // ═══ CE QUE LE CHARGEMENT A PERDU SE DIT, au lieu de n'être qu'un `console.warn` ═══
  //
  // RELEVÉ PAR UNE REVUE DU DÉPÔT : « Toutes les pertes au chargement ne laissent qu'un
  // console.warn : fiche inconnue, arête rejetée, fichier introuvable sur une autre machine. »
  // Vérifié, et vrai — et une ligne de console n'est lue par personne, d'autant moins sous
  // Windows où celle du processus principal d'Electron n'apparaît pas.
  const perte: PerteAuChargement = perteAuChargementVide();
  perte.noeuds.push(...lus.ecartes.noeuds);
  perte.aretes.push(...lus.ecartes.aretes);
  const versionLue = versionDuProjet(json);
  if (versionLue > FORMAT_PROJET) perte.formatFutur = versionLue;
  // LES RÉGLAGES DE DOMAINE DU FICHIER DEVIENNENT CEUX DE LA SÉANCE. Côté audio, sa fréquence de
  // travail : un fichier qui n'en déclare pas vaut 44 100 Hz — ce que ses générateurs écrivaient
  // en dur —, et c'est pourquoi ouvrir un ancien projet ne change rien à ce qu'il rend.
  servicesDomaine().appliquerReglagesDeProjet(json as Record<string, unknown>);
  // LE CALCUL VIT DANS `ui/pertes-chargement.ts`, où il s'éprouve : c'est lui qui peut se tromper,
  // cinq exemptions valant cinq occasions de déclarer perdu ce qui ne l'est pas. Un méta du
  // fichier, une note, un cadre et une bulle repliée n'ont pas de fiche au registre ; un réglage
  // retiré de sa fiche peut être encore lu par l'exécuteur.
  // ET LA TRADUCTION PASSE AVANT LE RAPPORT : un réglage renommé que la fiche sait retrouver
  // n'est plus une perte, et l'annoncer comme telle enverrait chercher ce qui vient de revenir.
  traduireNomsHerites(importedNodes, (ficheId) => registreUI().trouverDef(ficheId));
  const { fiches, reglages } = pertesDesNoeuds(
    importedNodes,
    (ficheId) => registreUI().trouverDef(ficheId),
    new Set((json.metas || []).map((m: any) => String(m?.id ?? ""))),
  );
  perte.fiches.push(...fiches);
  perte.reglages.push(...reglages);
  // UN FICHIER QUE LE DISQUE N'A PAS RENDU SE DIT : le projet ne le garde que par son chemin, et un
  // fichier déplacé ou effacé laissait le nœud vide. La prise au micro le disait seule depuis la PR
  // #632 ; tout fichier d'un nœud le dit depuis le 2026-12-13 (V3). Voir `ui/fichiers-relus.ts`. Celui
  // que le projet ne connaît que par son nom se dit à part (R2) : il n'a pas de chemin où le replacer.
  const introuvables = fichiersIntrouvables(importedNodes);
  perte.medias.push(...introuvables.medias);
  perte.nomsSeuls.push(...introuvables.nomsSeuls);
  // UNE ARÊTE SANS TYPE REÇOIT CELUI DU CANEVAS ET LA COULEUR DE SON PORT, comme à la reprise de séance
  // (`useEnCours`). C'est la forme de l'en-cours, qu'« Ouvrir sans le graphe en cours » met de côté dans
  // un fichier (D3-C, 2026-12-13) : réimporté sans cela, il rendait les arêtes nues de React Flow, sans
  // couleur, mesuré. Une arête qui porte son type, celle de tout projet qu'Attic écrit, reste telle quelle.
  const aretesValides = filtrerAretesInvalides(importedNodes, json.edges || [], perte.aretes)
    .map((e) => e.type ? e : {
      ...e, type: "arete-personnalisee",
      style: { stroke: couleurArete(importedNodes, e.source, e.sourceHandle!), strokeWidth: 2.5 },
    });
  // LE FICHIER COURANT CHANGE AVEC LE GRAPHE, DANS LE MÊME RENDU, ET JAMAIS AVANT. Il était posé
  // avant l'analyse : un fichier illisible devenait le fichier courant alors que le projet d'avant
  // restait à l'écran, et la sauvegarde automatique écrivait ce projet dedans, au battement suivant
  // ou à la fermeture. Relevé par la revue du 2026-12-06, mesuré dans l'application : le fichier
  // refusé recevait les 8 nœuds du projet ouvert.
  // UN PAQUET N'EST PAS UN FICHIER COURANT : la sauvegarde automatique y écrirait du JSON, et
  // effacerait les données qu'il porte. Le projet ouvert est donc sans fichier, comme un exemple.
  o.setCurrentFilePath(paquet ? null : chemin);
  o.setNodes(importedNodes);
  o.setEdges(aretesValides);
  // ET CE QUI VIENT D'ÊTRE OUVERT N'EST PAS À ÉCRIRE : voir `ouvertureANoterRef` de `usePersistance`.
  o.noterOuverture?.(paquet ? undefined : texte);
  // LE GRAPHE D'AVANT EST ABANDONNÉ AVEC SA PASSE, s'il en tourne une : ce qu'elle dira encore est
  // écarté, et rien ne s'écrit sur le graphe importé. Voir `perimes`.
  o.envoyer({ genre: "oublier", ids: "tout", grapheAbandonne: true });
  // LE GRAPHE D'AVANT EST ABANDONNÉ, DONC SES RÉSULTATS AUSSI. Les résultats et les statuts
  // vivent hors du tableau des nœuds ; les laisser en place donnerait au graphe importé, dont
  // les identifiants repartent de « noeud-1 », ce que le précédent avait produit. Voir
  // `ui/oubli-noeuds.ts`.
  // TOUS, ET NON CEUX DONT L'IDENTIFIANT MANQUE AU GRAPHE IMPORTÉ, comme on le faisait : un projet
  // rouvert porte les identifiants de celui qu'on avait à l'écran, et chacun de ses nœuds gardait
  // ainsi le lecteur et le « Terminé » du run d'avant, sur des fichiers que l'ouverture venait de
  // perdre. Mesuré le 2026-12-12 dans la même fenêtre : les huit nœuds rouverts gardaient leurs
  // « Terminé » et leurs lecteurs, alors que six d'entre eux avaient perdu leur fichier. Ce que le
  // projet ouvert a vraiment produit revient par le cache de son paquet, juste en dessous.
  oublierNoeuds([]);
  // LE CACHE DU PAQUET ARRIVE APRÈS L'OUBLI, sous les identifiants qu'il portait à l'export : ceux
  // du fichier, que l'import garde. Le moteur le lit comme celui d'un run précédent.
  if (paquet) o.envoyer({ genre: "importerCache", entrees: [...paquet.cache] });
  if (json.viewport && o.rfInstance && !cadrer) o.rfInstance.setViewport(json.viewport);

  // LE RAPPORT PARAÎT APRÈS QUE LE GRAPHE EST POSÉ, et non avant : ce qui s'est ouvert est à
  // l'écran derrière le message, et l'on peut donc rapprocher les deux.
  const duPaquet = lignesDuPaquet(paquet, t);
  let detail = "";
  if (!rienDePerduAuChargement(perte)) {
    detail = rapportDuChargement(perte, {
      format: (v) => t("chargement.formatFutur").replace("{v}", String(v)).replace("{n}", String(FORMAT_PROJET)),
      fiches: (n) => t("chargement.fichesInconnues").replace("{nb}", String(n)),
      reglages: (n) => t("chargement.reglagesPerdus").replace("{nb}", String(n)),
      aretes: (n) => t("chargement.aretesRejetees").replace("{nb}", String(n)),
      medias: (n) => t("chargement.fichiersIntrouvables").replace("{nb}", String(n)),
      nomsSeuls: (n) => t("chargement.fichiersNomSeul").replace("{nb}", String(n)),
      noeuds: (n) => t("chargement.noeudsAbimes").replace("{nb}", String(n)),
    });
    console.warn(`[attic] chargement : pertes\n${detail}`);
  }
  if (detail || duPaquet.length) void alerter(`${t("chargement.titre")}\n\n${[detail, ...duPaquet].filter(Boolean).join("\n\n")}`);
  // ET LES RÉSULTATS DU PAQUET PARAISSENT SANS RIEN EXÉCUTER : une passe qui ne fait que reposer ce
  // que le cache tient. Un nœud qu'il ne couvre pas reste en attente. Voir `PerimetreCible`.
  if (paquet && paquet.cache.size > 0) o.lancerRef?.current?.(undefined, { cacheSeulement: true, attendre: idsDe(importedNodes) });
  return true;
}

export function useImportProjet(o: OptionsImportProjet, t: (cle: string) => string) {
  // `importer` CHANGE D'IDENTITÉ À CHAQUE RENDU, comme avant : il dépend de `o`, recréé à chaque fois.
  return useCallback((f?: File, ouverture: { cadrer?: boolean; lu?: { chemin: string; texte: string } } = {}) =>
    importerProjet(o, t, f, ouverture), [o]);
}
