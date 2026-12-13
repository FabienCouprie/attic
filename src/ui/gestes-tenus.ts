// ui/gestes-tenus.ts — Ce qu'un geste de l'inspecteur fait lever, rendu à la frontière de l'inspecteur.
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
// COMMENT. `useRelance` donne à un composant de quoi lever DANS SON PROPRE RENDU une erreur venue
// d'ailleurs : la frontière qui le tient la voit alors comme toute autre. `tenirGeste` et
// `tenirMiseAJour` lui rendent ce qui lève dans un gestionnaire ou dans une mise à jour.
//
// CE QUI NE PASSE PAS ICI : une promesse rejetée, ou un minuteur lancé par le geste. Les gestionnaires
// de l'inspecteur sont tous synchrones (vérifié le 2026-12-12).
import { useState, type Dispatch, type SetStateAction } from "react";

/** Ce qui rend une erreur au rendu du composant qui l'a demandé. */
export type Relance = (erreur: unknown) => void;

/**
 * De quoi relancer une erreur dans le rendu de ce composant, où sa frontière la voit. L'erreur est
 * gardée dans son état, enveloppée pour qu'une valeur levée qui n'est pas un objet compte aussi.
 */
export function useRelance(): Relance {
  const [chute, setChute] = useState<{ erreur: unknown } | null>(null);
  if (chute) throw chute.erreur;
  return (erreur) => setChute({ erreur });
}

/** Le même gestionnaire, dont ce qui lève est rendu à `relancer` au lieu de remonter au navigateur. */
export function tenirGeste<A extends unknown[]>(relancer: Relance, geste: (...args: A) => void): (...args: A) => void {
  return (...args) => {
    try {
      geste(...args);
    } catch (erreur) {
      relancer(erreur);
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
