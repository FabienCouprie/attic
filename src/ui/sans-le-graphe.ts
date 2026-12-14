// ui/sans-le-graphe.ts — Rouvrir l'application sans le graphe en cours, quand une chute revient.
//
// ═══ UNE CHUTE DUE AU GRAPHE REVENAIT À CHAQUE « RÉESSAYER » (D3-C, décision de Fabien du 2026-12-13) ═══
//
// Mesuré le 2026-12-13 dans une page de l'arbre de travail : un nœud de l'en-cours qui fait lever le
// rendu d'`Atelier` fait tomber l'application dès son lancement. « Réessayer » recharge la page
// (D10-A), qui relit le même en-cours, et la chute revient, avec ce seul bouton. Rien ne permettait
// d'ouvrir l'application sans ce graphe, sauf à vider le stockage à la main.
//
// ═══ LA FRONTIÈRE GLOBALE RETIENT SA CHUTE, ET LA PAGE SUIVANTE LE SAIT ═══
//
// `noterLaChute` pose une marque dans `sessionStorage`, propre à la fenêtre et qui survit à son
// rechargement. La page suivante la relève et l'efface, une fois par chargement : si elle tombe à son
// tour, la frontière propose en plus « Ouvrir sans le graphe en cours ». Une page qui ne tombe pas
// n'écrit rien, et celle qui la suit ne propose rien.
//
// ═══ LE GRAPHE EST MIS DE CÔTÉ DANS UN FICHIER, JAMAIS EFFACÉ SANS LUI ═══
//
// Ce que le rechargement relirait (`relectureAuRechargement` de `ui/fenetre.ts`) part d'abord, tel
// quel, dans un fichier `.json` : par le dialogue d'enregistrement dans Electron, par un
// téléchargement en mode web. « Importer un projet » le relit. Un dialogue fermé n'efface rien. Le
// fichier courant est oublié avec l'en-cours : la sauvegarde automatique n'écrira pas un canevas vide
// dans le projet, qui reste sur le disque tel qu'il a été enregistré.
//
// ═══ LES PRISES QUI TOURNAIENT Y SONT, CHACUNE SUR SON NŒUD (D40-A, 2026-12-13) ═══
//
// Mesuré le même jour : une prise qui tournait sous la chute s'écrivait entière sous `prises/`, mais
// le fichier mis de côté portait la prise d'avant sur son nœud, et la nouvelle n'était plus rattachée
// à rien. La frontière arrête désormais les prises avant la mise de côté (`ErreurBoundary.tsx`), et
// le fichier les porte par leurs notes (`porterLesPrises` de `ui/prises-notees.ts`) ; ces notes
// partent une fois le fichier écrit, et restent si le dialogue est fermé.
import { telechargerContenu } from "./ecriture-projet";
import { demarrage, effacerEncoursDe, relectureAuRechargement, stockage, type Stockage } from "./fenetre";
import { oublierLaReprise } from "./reprise-des-fenetres";
import { oublierLaPrise, porterLesPrises } from "./prises-notees";

/** La marque d'une chute de la frontière globale, dans le `sessionStorage` de la fenêtre. */
export const CLE_CHUTE = "attic-chute-globale";

/** La frontière globale vient de tomber : la page suivante de cette fenêtre le saura. */
export function noterLaChute(propre: Stockage | undefined = stockage("sessionStorage")): void {
  try { propre?.setItem(CLE_CHUTE, new Date().toISOString()); } catch { /* stockage refusé : pas d'issue offerte */ }
}

/** Relève la marque et l'efface : vrai si la page d'avant, dans cette fenêtre, est tombée. */
export function releverLaChute(propre: Stockage | undefined): boolean {
  try {
    const marque = propre?.getItem(CLE_CHUTE) ?? null;
    propre?.removeItem(CLE_CHUTE);
    return marque !== null;
  } catch { return false; }
}

let releve: boolean | null = null;

/**
 * La page d'avant est-elle tombée ? Relevé une fois par chargement de page, et non à chaque appel :
 * sous `StrictMode`, React construit deux fois la frontière, et le second relevé ne trouverait plus
 * la marque que le premier a effacée.
 */
export function chuteAvantCeChargement(): boolean {
  if (releve === null) releve = releverLaChute(stockage("sessionStorage"));
  return releve;
}

export type IssueMiseDeCote =
  | { issue: "mis-de-cote"; ou: string | null }
  | { issue: "abandon" }
  | { issue: "rien" };

interface Pont {
  sauvegarderFichier?: (o: { defaultPath: string; filters: { name: string; extensions: string[] }[]; data: string }) => Promise<string | null>;
}

/** Ce que la mise de côté emploie ; les défauts sont ceux de la page. */
export interface Moyens {
  partage?: Stockage;
  propre?: Stockage;
  id?: string;
  /** Le pont d'Electron ; `undefined`, donné exprès, fait le mode web. */
  pont?: Pont;
  telecharger?: (contenu: string, nom: string) => void;
  maintenant?: Date;
}

/**
 * L'en-cours, chaque nœud portant la prise de la fenêtre `id` (D40-A), par la règle de la reprise ;
 * tel quel, au caractère près, s'il n'en porte aucune.
 */
function avecLesPrises(encours: string, id: string, notes: Stockage | undefined): { texte: string; chemins: string[] } {
  try {
    const g = JSON.parse(encours) as { nodes?: unknown };
    if (!Array.isArray(g.nodes)) return { texte: encours, chemins: [] };
    const porte = porterLesPrises(g.nodes as { id: string; data: Record<string, unknown> }[], id, notes);
    return porte.chemins.length ? { texte: JSON.stringify({ ...g, nodes: porte.noeuds }), chemins: porte.chemins } : { texte: encours, chemins: [] };
  } catch { return { texte: encours, chemins: [] }; }
}

/**
 * Met de côté, dans un fichier, le graphe que relirait un rechargement, puis l'efface avec son fichier
 * courant. Rend « abandon » si le dialogue est fermé, sans rien effacer, et « rien » s'il n'y a pas
 * d'en-cours. LÈVE si le stockage refuse l'effacement.
 */
export async function mettreDeCoteLeGrapheEnCours(m: Moyens = {}): Promise<IssueMiseDeCote> {
  const partage = m.partage ?? stockage("localStorage");
  const propre = m.propre ?? stockage("sessionStorage");
  const relu = relectureAuRechargement(partage, propre, m.id ?? demarrage().id);
  if (relu.encours === null) return { issue: "rien" };
  const nom = `attic-mis-de-cote-${(m.maintenant ?? new Date()).toISOString().slice(0, 10)}.json`;
  const pont = "pont" in m ? m.pont : (globalThis as { api?: Pont }).api;
  const { texte, chemins } = avecLesPrises(relu.encours, m.id ?? demarrage().id, partage);
  let ou: string | null = null;
  if (pont?.sauvegarderFichier) {
    ou = await pont.sauvegarderFichier({
      defaultPath: nom, filters: [{ name: "Workflow Attic", extensions: ["json"] }], data: texte,
    });
    if (!ou) return { issue: "abandon" };
  } else {
    (m.telecharger ?? ((contenu, n) => telechargerContenu(contenu, n, "application/json")))(texte, nom);
  }
  // LE FICHIER PORTE DÉSORMAIS CES PRISES : leurs notes partent, la page rechargée n'a plus à les rendre.
  for (const chemin of chemins) oublierLaPrise(chemin, partage);
  // L'EN-COURS PARTAGÉ N'EST EFFACÉ QUE S'IL ÉTAIT RELU : signé d'une autre fenêtre, il est le sien.
  if (relu.depuis === "partage") effacerEncoursDe(partage);
  effacerEncoursDe(propre);
  // ET SA REPRISE (D60-A) : la relance rouvrirait la fenêtre sur le graphe mis de côté.
  oublierLaReprise(partage, m.id ?? demarrage().id);
  return { issue: "mis-de-cote", ou };
}
