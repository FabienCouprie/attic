// ui/sauvegarde-avant-maj.ts — Ce que la fenêtre confie au processus principal avant une mise à jour, et
// ce qu'elle en reprend au lancement suivant.
//
// LA FORME EST CELLE D'AUTREFOIS, une liste par catalogue, et c'est voulu : la restauration la remet sous
// les anciennes clés, que les chargeurs migrent vers une clé par élément. Une sauvegarde prise par une
// version précédente se restaure donc de même.
//
// ═══ ELLE NE SERT QU'À UN STOCKAGE QUI A TOUT PERDU ═══
//
// ELLE EST PRISE AU TÉLÉCHARGEMENT de la mise à jour, qui s'installe quand on quitte : des heures de travail
// peuvent passer entre les deux. Elle recouvrait pourtant l'en-cours et la langue à chaque relance. MESURÉ
// DANS ELECTRON LE 2026-12-19, un stockage laissé par la 5.1.3, sans reprise par fenêtre (D60-A) : un graphe
// de trois nœuds, fait après le téléchargement, n'était plus dans aucune clé ; la relance rendait celui
// d'avant, sous le nom du fichier du suivant. Le stockage, lui, traverse une mise à jour.
import { listeDesNodesInstallesStockes } from "../core";
import { CLE_LISTE_NODES, PREFIXE_NODE_INSTALLE } from "../core/nodes-installes";
import type { SauvegardeDeMiseAJour } from "../../types/canaux-de-l-application";
import { CLE_ENCOURS } from "./fenetre";
import { CLE_LISTE_METAS, listeDesMetasStockes, PREFIXE_META } from "./metasLocaux";
import { CLE_REPRISE } from "./reprise-des-fenetres";

const CLE_LANGUE = "attic-lang";
/** Écrite à chaque lancement par `ui/copie-du-stockage.ts` : sa présence dit que le stockage n'a pas été perdu. */
export const CLE_TEMOIN = "attic-stockage-vivant";

export function instantaneAvantMiseAJour(): SauvegardeDeMiseAJour {
  return {
    metas: listeDesMetasStockes(),
    encours: localStorage.getItem(CLE_ENCOURS),
    lang: localStorage.getItem(CLE_LANGUE),
    nodesInstalles: listeDesNodesInstallesStockes(),
  };
}

/**
 * Le stockage porte-t-il encore une des choses que la sauvegarde garde ? Une seule suffit : il est plus récent
 * qu'elle. LE TÉMOIN EN EST (D79-A) : un stockage vivant peut n'avoir rien d'autre, quand son seul graphe a été
 * fermé sans l'enregistrer. MESURÉ DANS ELECTRON LE 2026-12-20 : après un premier lancement, aucune clé.
 */
export function aSurvecu(s: Storage): boolean {
  for (let i = 0; i < s.length; i++) {
    const cle = s.key(i) ?? "";
    if ([CLE_TEMOIN, CLE_ENCOURS, CLE_LANGUE, CLE_LISTE_METAS, CLE_LISTE_NODES].includes(cle)) return true;
    if ([CLE_REPRISE, PREFIXE_META, PREFIXE_NODE_INSTALLE].some((p) => cle.startsWith(p))) return true;
  }
  return false;
}

/** Rend la sauvegarde au stockage, s'il a tout perdu. Dit si elle a servi. */
export function rendreLaSauvegarde(sauvegarde: SauvegardeDeMiseAJour, s: Storage = localStorage): boolean {
  if (aSurvecu(s)) return false;
  if (sauvegarde.metas) s.setItem(CLE_LISTE_METAS, sauvegarde.metas);
  if (sauvegarde.encours) s.setItem(CLE_ENCOURS, sauvegarde.encours);
  if (sauvegarde.lang) s.setItem(CLE_LANGUE, sauvegarde.lang);
  if (sauvegarde.nodesInstalles) s.setItem(CLE_LISTE_NODES, sauvegarde.nodesInstalles);
  return true;
}
