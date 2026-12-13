// ui/gestes-tenus.ts — Ce qu'un geste fait lever, rendu à une frontière locale au lieu de l'écran entier.
//
// POURQUOI CE MODULE. Une frontière d'erreur de React ne voit que ce qui lève pendant un rendu. Deux
// erreurs de l'inspecteur lui échappaient donc, MESURÉ dans l'application le 2026-12-12 :
//   — CE QUE LÈVE UN GESTIONNAIRE (« Réinitialiser », un réglage changé, une prise) n'allait qu'à la
//     console, en « Uncaught » : le panneau n'en disait rien, et le geste semblait n'avoir rien fait ;
//   — CE QUE LÈVE UNE MISE À JOUR passée à `setNodes` ou à `setSel` s'exécute dans le rendu du
//     composant qui tient l'état, `Atelier`, et non dans celui de l'inspecteur : elle tombait jusqu'à
//     la frontière globale de `main.tsx`, qui remplace l'écran entier.
// Décisions D1-A et D2-A de Fabien du même jour : l'erreur se dit dans le panneau de l'inspecteur, et
// une mise à jour qui lève laisse l'état tel qu'avant elle.
//
// LES GESTES DES NŒUDS AVAIENT LES MÊMES DEUX TROUS, MESURÉ le 2026-12-13 : ↺ qui lève n'allait qu'à
// la console ; × dont la mise à jour lève remplaçait l'écran entier, et le même geste refait après
// « Réessayer » proposait d'ouvrir sans le graphe, qui n'y était pour rien. Décision D5-B : le
// gestionnaire se dit dans le nœud ou la vue qui l'a appelé (`useGestes`, `ui/gestes-noeud.ts`), et
// une mise à jour du graphe ou de la sélection à la place du canevas (`useRelais` et `RelaisDeChute`,
// posés par `App.tsx`), qui laisse la palette, la barre, l'inspecteur et le graphe.
//
// COMMENT. `useRelance` donne à un composant de quoi lever DANS SON PROPRE RENDU une erreur venue
// d'ailleurs : la frontière qui le tient la voit alors comme toute autre. `tenirGeste` et
// `tenirMiseAJour` lui rendent ce qui lève dans un gestionnaire ou dans une mise à jour.
//
// CE QUI NE PASSE PAS ICI : une promesse rejetée, ou un minuteur lancé par le geste. Les gestionnaires
// de l'inspecteur sont tous synchrones (vérifié le 2026-12-12), et ceux des nœuds aussi (2026-12-13) :
// seul ce qui lève après le premier `await` d'une promesse qu'ils lancent échappe.
import {
  useCallback, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction,
} from "react";
import { traduire } from "../i18n";
import { MARQUE_FRONTIERE } from "./marque-frontiere";

/** Ce qui rend une erreur au rendu du composant qui l'a demandé. */
export type Relance = (erreur: unknown) => void;

/**
 * De quoi relancer une erreur dans le rendu de ce composant, où sa frontière la voit. L'erreur est
 * gardée dans son état, enveloppée pour qu'une valeur levée qui n'est pas un objet compte aussi.
 * LA MÊME FONCTION D'UN RENDU À L'AUTRE : les gestes tenus de `useGestes` en gardent leur identité.
 */
export function useRelance(): Relance {
  const [chute, setChute] = useState<{ erreur: unknown } | null>(null);
  const relancer = useCallback((erreur: unknown) => setChute({ erreur }), []);
  if (chute) throw chute.erreur;
  return relancer;
}

/**
 * Le même gestionnaire, dont ce qui lève est rendu à `relancer` au lieu de remonter au navigateur. Il
 * rend ce que le geste rend, et rien quand il a levé : l'écriture au fil d'une prise rend son écrivain.
 */
export function tenirGeste<A extends unknown[], R>(relancer: Relance, geste: (...args: A) => R): (...args: A) => R | undefined {
  return (...args) => {
    try {
      return geste(...args);
    } catch (erreur) {
      relancer(erreur);
      return undefined;
    }
  };
}

/**
 * Le même `setState`, dont une mise à jour qui lève rend l'état d'avant elle, et son erreur à
 * `relancer`, une seule fois. React peut appeler une mise à jour plusieurs fois : une fois d'avance
 * dans le gestionnaire, puis dans le rendu, et deux fois en mode strict. Et elle s'exécute dans le
 * rendu d'un autre composant, où changer l'état de celui-ci est refusé : l'erreur part donc à la
 * microtâche suivante, une fois ce rendu fini.
 */
export function tenirMiseAJour<T>(poser: Dispatch<SetStateAction<T>>, relancer: Relance): Dispatch<SetStateAction<T>> {
  return (action) => {
    if (typeof action !== "function") {
      poser(action);
      return;
    }
    const calculer = action as (avant: T) => T;
    let dite = false;
    poser((avant) => {
      try {
        return calculer(avant);
      } catch (erreur) {
        if (!dite) {
          dite = true;
          queueMicrotask(() => relancer(erreur));
        }
        return avant;
      }
    });
  };
}

/** Le même `setState` tenu, et le même d'un rendu à l'autre : il entre dans les dépendances des crochets. */
export function useMiseAJourTenue<T>(poser: Dispatch<SetStateAction<T>>, relancer: Relance): Dispatch<SetStateAction<T>> {
  return useMemo(() => tenirMiseAJour(poser, relancer), [poser, relancer]);
}

/**
 * De quoi relancer une erreur sous une frontière que le composant qui la demande n'a pas au-dessus de
 * lui : `Atelier` tient le graphe, et le canevas est posé PLUS BAS. Le relais y est porté par
 * `RelaisDeChute`, posé sous cette frontière. Celle-ci déjà tombée, il n'y a plus de poste : l'erreur
 * est dite dans la console, sous la marque du journal et le lieu de la frontière, et rien ne tombe.
 */
export interface Relais {
  relancer: Relance;
  poste: MutableRefObject<Relance | null>;
}

export function useRelais(lieu: string): Relais {
  const poste = useRef<Relance | null>(null);
  return useMemo(() => ({
    poste,
    relancer: (erreur: unknown) => {
      if (poste.current) poste.current(erreur);
      else console.error(`${MARQUE_FRONTIERE} ${traduire(lieu)}`, erreur);
    },
  }), [lieu]);
}

/** Le poste d'un relais : posé sous la frontière où ce qu'on lui confie doit se dire. Ne dessine rien. */
export function RelaisDeChute({ relais }: { relais: Relais }): null {
  const relancer = useRelance();
  useLayoutEffect(() => {
    relais.poste.current = relancer;
    return () => { relais.poste.current = null; };
  }, [relais, relancer]);
  return null;
}
