// core/nodes-installes.ts — Registre des nodes installés dynamiquement (.zip).
// Persiste en localStorage (manifest + code) et sur disque (assets binaires via Electron).
// Au démarrage, recharge les nodes installés et les enregistre comme plugins.
//
// ═══ DEUX CHANGEMENTS DU 2026-10-27, ET CE QU'ILS FERMENT ═══
//
// Relevé par une revue critique : « un nœud .zip s'exécute toujours dès son import, par
// `new Function`, dans le contexte principal ». Vrai, et PIRE QUE CELA : `chargerNodesInstalles()`
// est appelé au chargement du module par `ui/App.tsx`, avant même que React ne rende. Le code d'un
// nœud installé tournait donc À CHAQUE LANCEMENT, sans aucune action de personne.
//
//   1. PLUS RIEN NE S'ÉVALUE AU DÉMARRAGE. Une fiche se déclare par son manifeste — nom, ports,
//      réglages —, et le CODE n'est nécessaire qu'à l'exécution. Il n'est donc évalué qu'au premier
//      run du nœud, une seule fois. Un nœud installé qu'on ne lance jamais ne tourne jamais.
//   2. ET IL FAUT UN CONSENTEMENT ÉCRIT. Un nœud reçu s'exécute avec les droits de celui qui
//      l'ouvre ; il ne peut pas le faire sans qu'on le lui ait accordé. L'autorisation se donne au
//      moment de l'import, par un réglage déclaré du Gestionnaire de composants, et voyage avec le
//      nœud. Les nœuds installés AVANT ce lot n'en ont pas : ils se déclarent, et refusent de
//      tourner tant qu'on ne les a pas réimportés.
//
// ═══ CE QUE CELA NE FAIT PAS, ET IL FAUT LE DIRE ═══
//
// AUCUNE ISOLATION N'EST AJOUTÉE. Une fois le consentement donné et le nœud lancé, son code tourne
// toujours dans la portée globale du rendu, avec `window`, `localStorage` et `window.api` à portée
// — `core/node-essai.test.ts` le MESURE, et continuera de le mesurer. Le `unsafe-eval` de la CSP
// existe pour ce `new Function` et ne tombera qu'avec lui.
//
// CE QUI RESTE À FAIRE est donc entier : évaluer ce code dans un Worker sans accès au pont, et
// donner des capacités à l'IPC. Ce lot ne le remplace pas ; il retire seulement l'exécution
// automatique, qui n'avait demandé l'avis de personne.

import type { InscriptionInjectee, Registre } from "./registre";
import { direLesChampsJetes, filtrerLeRetour } from "./retour-du-cadre";
import { servicesDomaine } from "./services-domaine";
import type { PluginDef, PortDef, ParametreDef } from "./types";

// DI : l'adaptateur configure le registre au démarrage.
let registre: Registre<unknown, unknown> | null = null;
export function configurerRegistreNodes(r: Registre<unknown, unknown>): void { registre = r; }

// UNE CLÉ PAR NŒUD, et non plus une liste : la même faute que la bibliothèque de métas, et le même
// remède (voir `ui/metasLocaux.ts`). Chaque fenêtre réécrivait la liste ENTIÈRE depuis sa mémoire :
// un nœud installé dans une fenêtre effaçait du stockage celui qu'une autre venait d'installer.
/** L'ancienne clé, qui tenait tous les nœuds en une liste. Lue une fois au démarrage, pour migrer. */
export const CLE_LISTE_NODES = "attic-nodes-installes";
/** La clé d'un nœud installé : ce préfixe, puis son identifiant. */
export const PREFIXE_NODE_INSTALLE = "attic-node-installe:";

interface NodeInstalle {
  manifest: {
    id: string;
    nom: string;
    nomEn?: string;
    univers: string;
    famille: string;
    resume: string;
    resumeEn?: string;
    entrees: PortDef[];
    sorties: PortDef[];
    parametres: ParametreDef[];
    dependencies?: string[];
  };
  executerCode: string;
  /** `null` : l'archive n'en portait pas. */
  notice?: { fr: string; en: string } | null;
  noticeText?: string;
  noticeTextEn?: string;
  /**
   * La date à laquelle on a accordé à ce nœud de s'exécuter avec nos droits.
   *
   * ABSENTE, LE NŒUD NE TOURNE PAS. C'est la seule forme qui distingue un nœud installé avant ce
   * lot d'un nœud autorisé : un drapeau booléen par défaut faux aurait dit la même chose, une date
   * dit EN PLUS quand on l'a accordé, ce qu'on veut savoir en relisant un poste.
   */
  consenti?: string;
}

/** Le refus qu'un nœud sans consentement rend, dans les deux langues. */
const SANS_CONSENTEMENT = "Ce composant installé n'a pas reçu l'autorisation de s'exécuter. "
  + "Le réimporter en mettant « Exécution » sur « Autoriser ». — This installed component has not "
  + "been authorised to run. Re-import it with « Execution » set to « Authorise ».";

/** Le refus quand aucun bac n'est posé : on ne retombe PAS sur une évaluation sans barrière. */
const SANS_BAC = "Aucun cadre isolé n'est disponible pour exécuter ce composant installé. "
  + "— No isolated frame is available to run this installed component.";

/**
 * Le cadre isolé où le code d'un nœud installé s'exécute.
 *
 * ═══ IL EST INJECTÉ, ET SON ABSENCE REFUSE ═══
 *
 * Le cœur ne sait pas fabriquer un cadre : cela demande le DOM, qui est à l'interface. Elle le
 * pose au démarrage, comme elle pose le registre.
 *
 * ET SANS LUI, RIEN NE TOURNE. Retomber sur une évaluation dans la page serait défaire ce que ce
 * cadre existe pour faire : un repli silencieux vers l'absence de barrière est la forme la plus
 * commune des barrières qui ne protègent rien.
 */
export interface BacDExecution {
  executer(
    cleNoeud: string,
    code: string,
    contexte: Record<string, unknown>,
    surProgres: (m: string) => void,
    signal?: AbortSignal,
    transferables?: ArrayBuffer[],
  ): Promise<Record<string, unknown>>;
}

let bac: BacDExecution | null = null;
export function configurerBacDExecution(b: BacDExecution | null): void { bac = b; }

// Stockage en mémoire
const nodesInstalles = new Map<string, NodeInstalle>();

const estNodeInstalle = (n: unknown): n is NodeInstalle =>
  !!(n as NodeInstalle)?.manifest?.id && !!(n as NodeInstalle)?.executerCode;

// Sauvegarder UN nœud en localStorage, sous sa clé
function sauvegarder(id: string): void {
  try {
    const node = nodesInstalles.get(id);
    if (node) localStorage.setItem(PREFIXE_NODE_INSTALLE + id, JSON.stringify(node));
  } catch {}
}

/** Verse l'ancienne liste dans les clés par nœud ; un nœud qui a déjà sa clé la garde. */
function migrerLaListe(s: Storage): void {
  const brut = s.getItem(CLE_LISTE_NODES);
  if (brut === null) return;
  let liste: unknown;
  try { liste = JSON.parse(brut); } catch { return; }
  if (Array.isArray(liste)) {
    for (const n of liste) {
      if (estNodeInstalle(n) && s.getItem(PREFIXE_NODE_INSTALLE + n.manifest.id) === null) {
        s.setItem(PREFIXE_NODE_INSTALLE + n.manifest.id, JSON.stringify(n));
      }
    }
  }
  s.removeItem(CLE_LISTE_NODES);
}

/** Tous les nœuds installés en stockage. */
function nodesStockes(s: Storage): NodeInstalle[] {
  const tous: NodeInstalle[] = [];
  for (let i = 0; i < s.length; i++) {
    const cle = s.key(i);
    if (!cle?.startsWith(PREFIXE_NODE_INSTALLE)) continue;
    try { const n = JSON.parse(s.getItem(cle) ?? "null"); if (estNodeInstalle(n)) tous.push(n); } catch {}
  }
  return tous;
}

/**
 * Les refus qu'aucune version future du nœud ne lèvera : ils tiennent à son identifiant, non à son code.
 *
 * Un natif figé ne se remplace jamais, et un alias ouvre toujours sa fiche d'arrivée. Un manifeste
 * invalide peut redevenir valide, si le type de flux qui lui manque revient ou si une migration le
 * répare ; et un registre absent ne dit rien du nœud.
 */
const refusPourToujours = (r: InstallationDuNode) => !r.inscrite && (r.raison === "natif" || r.raison === "alias");

/**
 * Charge depuis localStorage, et rend le nombre de nœuds que le registre a inscrits.
 *
 * UN NŒUD REFUSÉ POUR SON IDENTIFIANT EST RETIRÉ DU STOCKAGE. Il a pu être gardé avant que
 * l'installation ne lise le refus, ou sous un identifiant devenu alias depuis, et il ne s'inscrira
 * plus jamais : sa clé ne servait qu'à redire le même refus à chaque démarrage. L'interface n'offre
 * aucun moyen de désinstaller un nœud (le pont porte `supprimerNode`, que rien n'appelle) : personne
 * d'autre ne l'aurait retirée. CE QUI EST
 * RETIRÉ EST LA COPIE DU STOCKAGE, ET ELLE SEULE : l'import l'avait dépliée dans `~/.attic/nodes/<id>/`
 * avant de l'y écrire, et ces fichiers restent.
 *
 * UN NŒUD REFUSÉ POUR SON MANIFESTE, ou faute de registre, garde sa clé : il peut redevenir valide.
 */
export function chargerNodesInstalles(): number {
  try {
    migrerLaListe(localStorage);
    let n = 0;
    for (const node of nodesStockes(localStorage)) {
      const installation = enregistrerNodeDynamique(node);
      if (installation.inscrite) {
        nodesInstalles.set(node.manifest.id, node);
        n++;
      } else if (refusPourToujours(installation)) {
        localStorage.removeItem(PREFIXE_NODE_INSTALLE + node.manifest.id);
        console.warn(`[attic] Node « ${node.manifest.id} » retiré du stockage : son identifiant est refusé `
          + `(${installation.raison}), et il ne s'inscrira jamais. Ses fichiers restent dans ~/.attic/nodes/.`);
      }
    }
    return n;
  } catch { return 0; }
}

/** Tous les nœuds en une liste, pour la sauvegarde d'avant mise à jour : la forme d'autrefois. */
export function listeDesNodesInstallesStockes(): string | null {
  try {
    const tous = nodesStockes(localStorage);
    return tous.length ? JSON.stringify(tous) : null;
  } catch { return null; }
}

/**
 * Verse ici ce qu'une autre fenêtre a écrit sous une clé de nœud installé.
 *
 * Rend vrai si le catalogue a changé. Rien n'est réécrit : la valeur est déjà en stockage.
 */
export function appliquerNodeInstalleDistant(cle: string | null, valeur: string | null): boolean {
  if (!cle?.startsWith(PREFIXE_NODE_INSTALLE)) return false;
  const id = cle.slice(PREFIXE_NODE_INSTALLE.length);
  if (valeur === null) {
    if (!nodesInstalles.delete(id)) return false;
    registre?.desenregistrer(id);
    return true;
  }
  let node: unknown;
  try { node = JSON.parse(valeur); } catch { return false; }
  if (!estNodeInstalle(node) || node.manifest.id !== id) return false;
  // REFUSÉ, LE CATALOGUE D'ICI N'A PAS CHANGÉ : la fiche d'avant, s'il y en avait une, est restée.
  if (!enregistrerNodeDynamique(node).inscrite) return false;
  nodesInstalles.set(id, node);
  return true;
}


/**
 * L'exécuteur d'un nœud installé : il demande le consentement, puis évalue UNE FOIS.
 *
 * LE REFUS EST UN RÉSULTAT, PAS UNE EXCEPTION. Un nœud sans consentement n'est pas en panne : il
 * attend une décision, et le dire dans son message est la seule façon que la personne l'apprenne.
 */
/** Ce que l'exécuteur reçoit du moteur, réduit à ce que la frontière sait transporter. */
interface ContexteMoteur {
  noeud?: { id?: string; data?: Record<string, unknown> };
  repertoireTravail?: string;
  entrees?: () => unknown[];
  sortieBranchee?: (i: number) => boolean;
  onProgress?: (m: string) => void;
  signal?: AbortSignal;
}

/**
 * Met le contexte du moteur en forme pour la frontière du cadre.
 *
 * CE QUI NE TRAVERSE PAS SE DIT, et c'est le domaine qui en juge : une entrée qu'il refuse rend un
 * message nommant son type, au lieu de laisser le cadre échouer sur un clonage sans raison.
 */
function versLeBac(node: NodeInstalle, ctx: ContexteMoteur):
  | { ok: true; contexte: Record<string, unknown>; transferables: ArrayBuffer[] }
  | { ok: false; message: string } {
  const d = servicesDomaine();
  const entrees: unknown[] = [];
  // UN ENSEMBLE ET NON UNE LISTE : `postMessage` refuse une mémoire nommée deux fois.
  const transferables = new Set<ArrayBuffer>();
  for (const [i, v] of (ctx.entrees?.() ?? []).entries()) {
    const t = d.versTransport(v);
    if (!t.ok) {
      return { ok: false, message: `L'entrée ${i + 1} est un « ${t.pourquoi} », qui ne peut pas traverser la frontière du cadre isolé.` };
    }
    entrees.push(t.valeur);
    for (const m of t.transferables ?? []) transferables.add(m);
  }
  return {
    ok: true,
    transferables: [...transferables],
    contexte: {
      noeud: { id: ctx.noeud?.id ?? node.manifest.id, data: ctx.noeud?.data ?? {} },
      repertoireTravail: ctx.repertoireTravail ?? "",
      parametres: (ctx.noeud?.data?.parametres as Record<string, unknown>) ?? {},
      entrees,
      sortiesBranchees: node.manifest.sorties.map((_, i) => ctx.sortieBranchee?.(i) ?? true),
      reglagesDeProjet: d.reglagesDeProjet(),
    },
  };
}

/**
 * L'exécuteur d'un nœud installé : consentement, puis exécution DANS LE CADRE.
 *
 * LE REFUS EST UN RÉSULTAT, PAS UNE EXCEPTION. Un nœud sans consentement n'est pas en panne : il
 * attend une décision, et le dire dans son message est la seule façon que la personne l'apprenne.
 */
function executeurParesseux(node: NodeInstalle): (ctx: unknown) => unknown {
  return async (brut: unknown) => {
    if (!node.consenti) return { valeurs: [], erreur: true, message: SANS_CONSENTEMENT };
    if (!bac) return { valeurs: [], erreur: true, message: SANS_BAC };

    const ctx = (brut ?? {}) as ContexteMoteur;
    const mise = versLeBac(node, ctx);
    if (!mise.ok) return { valeurs: [], erreur: true, message: mise.message };

    try {
      const rendu = await bac.executer(
        node.manifest.id, node.executerCode, mise.contexte,
        (m) => ctx.onProgress?.(m), ctx.signal, mise.transferables,
      );
      // LE RETOUR EST FILTRÉ À LA FRONTIÈRE (D15-A) : un nœud tiers ne parle pas au moteur. Voir
      // `core/retour-du-cadre.ts`.
      const { retour, jetes } = filtrerLeRetour(rendu);
      direLesChampsJetes(node.manifest.id, jetes);
      const d = servicesDomaine();
      return { ...retour, valeurs: retour.valeurs.map((v) => d.depuisTransport(v)) };
    } catch (e) {
      return { valeurs: [], erreur: true, message: String((e as Error)?.message ?? e) };
    }
  };
}

/** Ce que rend l'installation : ce que le registre a dit de la fiche, ou l'absence de registre. */
export type InstallationDuNode = InscriptionInjectee;

/** La fiche d'un node installé, telle que le registre l'examine et l'inscrit. */
function ficheDuNode(node: NodeInstalle): PluginDef<unknown, unknown> {
  const m = node.manifest;
  return {
    id: m.id,
    nom: m.nom,
    nomEn: m.nomEn,
    univers: m.univers,
    famille: m.famille,
    resume: m.resume,
    resumeEn: m.resumeEn,
    notice: node.noticeText,
    noticeEn: node.noticeTextEn,
    entrees: m.entrees,
    sorties: m.sorties,
    parametres: m.parametres,
    // L'EXÉCUTEUR EST PARESSEUX : la fiche se déclare sans que le code soit lu.
    executer: executeurParesseux(node) as PluginDef<unknown, unknown>["executer"],
  };
}

// Enregistrer un node installé comme plugin dynamique, et rendre ce que le registre en a dit.
function enregistrerNodeDynamique(node: NodeInstalle): InstallationDuNode {
  console.log(`[attic] Déclaration du node « ${node.manifest.id} »…`);
  if (!registre) {
    console.error("[attic] nodes-installes : registre non configuré");
    return { inscrite: false, raison: "sans-registre" };
  }
  // LE « ✓ » NE S'ÉCRIT QUE SUR CE QUE LE REGISTRE A INSCRIT. Il s'écrivait après tout appel, et
  // annonçait donc inscrit un nœud que la ligne d'avant, dans la console, disait refusé.
  const inscription = registre.enregistrer(ficheDuNode(node));
  if (inscription.inscrite) console.log(`[attic] Node « ${node.manifest.id} » enregistré dans le registre ✓`);
  return inscription;
}

/**
 * Ce que le registre ferait de ce node, sans rien inscrire ni rien garder.
 *
 * L'IMPORT D'UN `.zip` L'APPELLE AVANT DE DÉPLIER L'ARCHIVE : un nœud refusé ne doit rien laisser sur
 * le disque, et un manifeste invalide ne doit pas écraser les fichiers du même nœud qui tourne.
 */
export function examinerNode(node: NodeInstalle): InstallationDuNode {
  if (!registre) return { inscrite: false, raison: "sans-registre" };
  return registre.examiner(ficheDuNode(node));
}

/**
 * Installe un nouveau node, et rend ce que le registre en a dit.
 *
 * LE REGISTRE DÉCIDE D'ABORD, ET RIEN N'EST GARDÉ AVANT. Le nœud entrait dans la mémoire et dans le
 * stockage quoi que le registre ait répondu : refusé sous un identifiant natif ou un alias, il était
 * gardé sous sa clé, et le refus revenait à chaque démarrage. Refusé parce que son manifeste est
 * invalide, il écrasait en stockage la version du même nœud qui tournait, le registre ayant gardé
 * celle-ci. L'appelant lit le refus dans le rendu et le dit à la personne.
 */
export function installerNode(node: NodeInstalle): InstallationDuNode {
  // Vérifier les dépendances (informationnel — ne bloque pas)
  if (node.manifest.dependencies) {
    for (const dep of node.manifest.dependencies) {
      try {
        if (typeof require !== "undefined" && require.resolve) require.resolve(dep);
        else console.warn(`[attic] Node « ${node.manifest.id} » : dépendance "${dep}" — vérification ignorée (mode navigateur).`);
      } catch { console.warn(`[attic] Node « ${node.manifest.id} » : dépendance manquante "${dep}" — le node peut ne pas fonctionner.`); }
    }
  }
  const installation = enregistrerNodeDynamique(node);
  if (!installation.inscrite) return installation;
  nodesInstalles.set(node.manifest.id, node);
  sauvegarder(node.manifest.id);
  return installation;
}
