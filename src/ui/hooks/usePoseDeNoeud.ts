// ui/hooks/usePoseDeNoeud.ts — Poser un composant sur le canevas : le nœud qu'on fabrique pour une
// fiche, et le seul chemin qui le verse.
//
// Sorti d'`App.tsx` le 2026-12-12, à l'identique sauf deux points, pour que la pose s'éprouve sans
// monter l'application entière.
//
// ═══ UNE POSE EST UNE ACTION ANNULABLE, et elle ne l'était pas ═══
//
// Décision D6 de Fabien, le 2026-12-12. Le dépôt d'un composant tiré de la palette ne prenait aucun
// instantané d'historique, alors que le dépôt d'un fichier en prenait un. VU DANS L'APPLICATION ce
// jour-là : trois nœuds, un supprimé par Suppr, un composant glissé, puis Ctrl+Z. Le nœud supprimé
// revenait, et le composant posé disparaissait avec lui : Ctrl+Z défaisait l'action d'AVANT la pose.
// Sur une pile vide, il ne faisait rien. Au clavier, Ctrl+Z est le premier réflexe après une Entrée
// de trop : la pose sans glisser l'aurait rendu fréquent.
//
// L'instantané est pris ICI, et non par chaque appelant, parce que c'est le chemin unique : le
// glisser, le double-clic, Entrée, et les deux boutons « ➕ » de la barre des méta-composants y
// passent tous. Une fiche inconnue ne pose rien et n'en prend aucun : un instantané vide effacerait
// ce que Ctrl+Y rétablissait encore.
//
// ═══ LA PLACE PEUT SE CALCULER SUR LE CANEVAS DU MOMENT ═══
//
// Le second point : `ajouterNoeud` reçoit une position, ou une fonction des nœuds présents. La pose
// au centre de la vue décale son nœud tant que la place est prise (`ui/pose-palette.ts`), et la
// question ne vaut que sur les nœuds de l'instant où il s'ajoute : c'est la mise à jour elle-même qui
// la pose, et non une référence lue avant elle.
import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";

import { defautCanoniqueChoix, defautParametre, type Langue } from "../../i18n";
import { idUnique } from "../ids";
import { trouverDef } from "../ports-canevas";
import { tailleDefaut } from "../tailles-noeuds";

export interface Place { x: number; y: number }

/** Une place donnée, ou calculée sur les nœuds du canevas au moment même où le nœud s'y ajoute. */
export type PlaceDePose = Place | ((noeuds: readonly { position: Place }[]) => Place);

export interface OptionsPoseDeNoeud {
  setNodes: Dispatch<SetStateAction<any[]>>;
  pushHistorique: () => void;
  lang: Langue;
}

export function usePoseDeNoeud({ setNodes, pushHistorique, lang }: OptionsPoseDeNoeud) {
  /**
   * Le nœud que le canevas pose pour cette fiche, à cette place — et il n'y a plus qu'une écriture.
   *
   * ELLE ÉTAIT ÉCRITE DEUX FOIS, et les deux calculaient la même chose dans le même ordre : ici
   * pour la palette et les boutons de frontière, et dans l'application d'une dictée, qui ne
   * l'appelait pas. Le commentaire ci-dessous n'existait que d'un côté ; si cette règle changeait,
   * un seul des deux chemins aurait suivi.
   */
  const fabriquerNoeud = useCallback((
    ficheId: string, position: Place, noeuds: readonly { id: string }[],
  ) => {
    const def = trouverDef(ficheId);
    if (!def) return null;
    const parametres: Record<string, number | string> = {};
    for (const p of def.parametres) {
      // Tout paramètre « choix » passe par la forme canonique (indépendante de la langue), y
      // compris SANS optionIds : la valeur stockée doit correspondre à l'`<option value>` du menu,
      // qui reste le terme français. Restreindre ce traitement aux seuls optionIds créait, en
      // anglais, des nœuds dont le paramètre valait par ex. "Center" — absent du menu (donc
      // affiché comme « Left ») et refusé par l'exécution.
      parametres[p.nom] = p.type === "choix" ? defautCanoniqueChoix(p) : defautParametre(p, lang);
    }
    const { width, height } = tailleDefaut(def);
    return {
      id: idUnique(noeuds as { id: string }[]), type: "atelier" as const, position, width, height,
      data: { ficheId, parametres },
    };
  }, [lang]);

  const ajouterNoeud = useCallback((ficheId: string, place?: PlaceDePose) => {
    if (!trouverDef(ficheId)) return;
    pushHistorique();
    setNodes((nds) => {
      const position = typeof place === "function"
        ? place(nds)
        : place ?? { x: 120 + Math.random() * 200, y: 80 + Math.random() * 240 };
      const noeud = fabriquerNoeud(ficheId, position, nds);
      return noeud ? [...nds, noeud] : nds;
    });
  }, [setNodes, pushHistorique, fabriquerNoeud]);

  return { fabriquerNoeud, ajouterNoeud };
}
