// ui/hooks/useRelanceApresReglage.ts — Changer un réglage, et il n'y a qu'une façon de le faire.
//
// Sorti d'`App.tsx` le 2026-11-01, à l'identique : mêmes trois gestes, même minuteur, même délai.
// Le garde de `cycle-de-vie-noeuds.test.ts`, qui exige un seul appelant pour « changer un réglage »,
// lit désormais ce fichier.
//
// UN RÉGLAGE PÉRIME LE RÉSULTAT, et le moteur l'efface : on relance quand on veut. C'est ce qu'il
// faut pour un calcul qui coûte des secondes. Mais un nœud dont le calcul propre est négligeable et
// dont l'amont est en cache se relance pour presque rien, tandis que son résultat effacé coûte très
// cher : la ligne de temps du Montage se règle EN ÉCOUTANT, et déplacer une piste faisait
// disparaître le son qu'on écoutait. La fiche le déclare par `relanceAutomatique`.
//
// LA TEMPORISATION N'EST PAS UN CONFORT. Le champ numérique de l'inspecteur écrit à CHAQUE FRAPPE :
// taper « 12,5 » appellerait trois fois, et un curseur qu'on traîne, cent fois. Le minuteur ne garde
// que la dernière valeur d'une rafale.
import { useCallback, useEffect, useRef } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { EnvoiDuCache } from "../moteur";

import { reglagesApresChangement } from "../../core/reglages-lies";
import { trouverDef } from "../ports-canevas";

/** Le temps qu'on laisse passer après le dernier réglage avant de relancer un nœud qui le demande.
 *  Assez long pour qu'une valeur tapée chiffre par chiffre ne lance qu'une fois, assez court pour
 *  qu'on entende le résultat du geste qu'on vient de faire. */
const DELAI_RELANCE_MS = 350;

/**
 * LE NOMBRE DE RELANCES EN ATTENTE, PUBLIÉ POUR QU'UN CAS DE BOUT EN BOUT SACHE S'IL EN VIENT UNE.
 *
 * UN RÉGLAGE NE DIT PAS À L'ÉCRAN QU'IL VA RELANCER : pendant le délai, le nœud est « en attente »
 * comme celui d'une fiche qui ne relance pas, et l'ordonnanceur ne compte encore aucune passe. Un
 * pilote qui attendrait la relance n'aurait qu'une horloge, qui est un seuil sur la charge de la
 * machine et non sur le code : trop courte, elle rend la main avant la relance ; nulle, elle ne voit
 * jamais qu'il en manque une. Ce compte passe à un dans le gestionnaire même du réglage, et revient à
 * zéro au départ du minuteur, APRÈS que la relance a été confiée à l'ordonnanceur, qui la compte
 * alors sous `__attic_runs_simultanes__` : les deux ne sont jamais nuls ensemble pendant qu'une
 * relance est due. Voir `reglerEtAttendre` dans `tests-e2e/pilote-graphe.ts`.
 */
const PORTEE = globalThis as unknown as { __attic_relances_en_attente__?: number };
const publierLesRelances = (minuteurs: ReadonlyMap<string, number>) => {
  PORTEE.__attic_relances_en_attente__ = minuteurs.size;
};

type Noeud = { id: string; data: { ficheId: string; parametres: Record<string, number | string>; [k: string]: unknown } };

export interface OptionsRelanceApresReglage {
  noeudsRef: MutableRefObject<readonly Noeud[]>;
  lancerRef: MutableRefObject<any>;
  envoyer: EnvoiDuCache;
  reinitialiserPourReglage: (nid: string) => void;
  setNodes: Dispatch<SetStateAction<any[]>>;
}

export function useRelanceApresReglage({
  noeudsRef, lancerRef, envoyer, reinitialiserPourReglage, setNodes,
}: OptionsRelanceApresReglage) {
  const minuteursRelance = useRef(new Map<string, number>());
  const relancerApresReglage = useCallback((nid: string) => {
    const fiche = trouverDef(String(noeudsRef.current.find((n) => n.id === nid)?.data.ficheId ?? ""));
    if (!(fiche as { relanceAutomatique?: boolean } | undefined)?.relanceAutomatique) return;
    const enCours = minuteursRelance.current.get(nid);
    if (enCours !== undefined) window.clearTimeout(enCours);
    minuteursRelance.current.set(nid, window.setTimeout(() => {
      minuteursRelance.current.delete(nid);
      // ET LA RELANCE VA VERS L'AVAL, à la différence d'un run ciblé que la personne demande.
      //
      // Relevé par Fabien sur le gain du montage : le nœud se recalculait bien, mais le moteur
      // venait d'EFFACER les résultats de son aval, et un run ciblé n'embrasse que l'amont. Tout ce
      // qui suivait restait donc à « En attente », et depuis l'aval — où l'on écoute et où l'on
      // exporte — le réglage paraissait mort. Voir `PerimetreCible`.
      lancerRef.current?.(nid, { versLAval: true });
      publierLesRelances(minuteursRelance.current);
    }, DELAI_RELANCE_MS));
    publierLesRelances(minuteursRelance.current);
  }, [noeudsRef, lancerRef]);

  /**
   * CE QU'IL FAUT FAIRE QUAND CE QUE LE NŒUD DOIT CALCULER A CHANGÉ. Une seule écriture, et deux
   * appelants : un réglage changé, et un découpage posé sur une ligne de temps.
   *
   * LES TROIS GESTES SONT INDISSOCIABLES, et c'est leur séparation qui a fait tous les défauts de
   * cette famille. Purger l'entrée de cache, sans quoi le moteur resservirait le résultat d'avant.
   * Périmer l'aval EN GARDANT ce que le nœud a désigné de ses entrées, sans quoi le graphe vivant du
   * Montage n'a plus rien à jouer. Et relancer vers l'aval, sans quoi le changement n'est entendu
   * qu'au prochain run déclenché par autre chose — c'est-à-dire jamais, du point de vue de qui
   * vient de tirer une barre.
   *
   * LE CONTRAT DE CYCLE DE VIE L'EXIGE, et il m'a reprise : un premier jet recopiait ces trois lignes
   * dans le geste du découpage, et `cycle-de-vie-noeuds.test.ts` est tombé en disant « un seul
   * appelant pour changer un réglage ». Deux implémentations d'une transition finissent toujours par
   * se séparer — c'est écrit juste au-dessus, et je venais de le refaire.
   */
  const perimerEtRelancer = useCallback((nid: string) => {
    envoyer({ genre: "regler", id: nid });
    reinitialiserPourReglage(nid);
    relancerApresReglage(nid);
  }, [envoyer, reinitialiserPourReglage, relancerApresReglage]);

  /**
   * CHANGER UN RÉGLAGE, ET IL N'Y A QU'UNE FAÇON DE LE FAIRE.
   *
   * POURQUOI CETTE FONCTION EXISTE, relevé par Fabien : « toucher le gain du montage pendant la
   * lecture oblige DE NOUVEAU à redémarrer le nœud ». Le même geste avait DEUX points d'appel, l'un
   * sur le nœud et l'autre dans l'inspecteur, et ils avaient divergé : le premier gardait ce que le
   * nœud avait désigné de ses entrées et relançait, le second faisait une remise à zéro complète et
   * ne relançait pas. Régler depuis le nœud marchait donc, et régler depuis l'inspecteur arrêtait
   * l'écoute. Un commentaire disait déjà « il y en a deux dans ce fichier » : le dire ne suffit pas,
   * deux copies d'une règle finissent toujours par se séparer.
   *
   * Rend les réglages obtenus, dont l'inspecteur a besoin pour se mettre à jour lui-même.
   *
   * DEUX RÉGLAGES CHANGÉS DANS LE MÊME GESTE TIENNENT TOUS LES DEUX (revue du 2026-12-24). Le calcul se faisait sur le nœud
   * du dernier rendu, et ses réglages étaient tous remplacés : le second appel effaçait ce que le premier venait de poser.
   * « Nouveau tour » du quiz, qui change la graine puis vide les réponses, reposait les mêmes questions ; une portée
   * redimensionnée gardait son ancienne largeur. Il se fait donc sur les réglages que le nœud porte au moment de les
   * poser, et la référence suit tout de suite, pour l'appel d'après.
   */
  const changerReglage = useCallback((nid: string, nom: string, val: number | string) => {
    const noeud = noeudsRef.current.find((n) => n.id === nid);
    if (!noeud) return null;
    // LA LIAISON SE LIT SUR LA FICHE : un réglage peut déclarer que son défaut dépend d'un autre.
    const fiche = trouverDef(String(noeud.data.ficheId));
    const poser = <N extends Noeud>(nds: readonly N[]): N[] => nds.map((n) => (n.id === nid
      ? { ...n, data: { ...n.data, parametres: reglagesApresChangement(fiche, n.data.parametres, nom, val) } } : n));
    setNodes(poser);
    noeudsRef.current = poser(noeudsRef.current);
    perimerEtRelancer(nid);
    return reglagesApresChangement(fiche, noeud.data.parametres, nom, val);
  }, [noeudsRef, setNodes, perimerEtRelancer]);

  // Les minuteurs en vol meurent avec la fenêtre : sans cela, une relance pourrait partir après le
  // démontage, sur un graphe qui n'existe plus. LE COMPTE EST PUBLIÉ DÈS LE MONTAGE, nul : un réglage
  // d'une fiche qui ne relance pas ne le touche pas, et le pilote doit pouvoir le lire quand même.
  useEffect(() => {
    publierLesRelances(minuteursRelance.current);
    return () => {
      for (const id of minuteursRelance.current.values()) window.clearTimeout(id);
      minuteursRelance.current.clear();
      publierLesRelances(minuteursRelance.current);
    };
  }, []);

  return { perimerEtRelancer, changerReglage };
}
