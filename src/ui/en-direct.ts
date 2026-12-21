// ui/en-direct.ts — Ce qu'un nœud montre PENDANT qu'il calcule : les courbes d'un apprentissage.
//
// POURQUOI UN MAGASIN DE PLUS. Le statut d'un nœud est une phrase, et `affichage` n'arrive qu'avec le
// résultat : un calcul de plusieurs minutes n'avait rien pour montrer ce qu'il voit en chemin. Le nœud le
// dit par `ctx.montrer`, le moteur en fait un événement `enDirect`, et la vue du nœud s'y abonne ici.
//
// COMME LES STATUTS (`ui/statuts.ts`), et pour la même raison : passer par `node.data` ferait redessiner
// tout le graphe à chaque point d'une courbe.
//
// CE QUI EST EN DIRECT CÈDE LA PLACE AU RÉSULTAT : le récepteur l'efface quand le nœud a fini, et quand on
// le remet à zéro. Après « Arrêter », il reste : c'est ce que le nœud avait vu.

import { useCallback, useSyncExternalStore } from "react";

type Donnees = Readonly<Record<string, unknown>>;
const montrees = new Map<string, Donnees>();
const abonnes = new Map<string, Set<() => void>>();

const prevenir = (id: string) => { for (const f of [...(abonnes.get(id) ?? [])]) f(); };

export const enDirectDe = (id: string): Donnees | undefined => montrees.get(id);

export function poserEnDirect(id: string, donnees: Donnees): void {
  montrees.set(id, donnees);
  prevenir(id);
}

/** Efface ce que ces nœuds montraient, ou tous. */
export function effacerEnDirect(ids: readonly string[] | "tout"): void {
  for (const id of ids === "tout" ? [...montrees.keys()] : ids) if (montrees.delete(id)) prevenir(id);
}

function surEnDirect(id: string, rappel: () => void): () => void {
  const liste = abonnes.get(id) ?? new Set();
  abonnes.set(id, liste.add(rappel));
  return () => { liste.delete(rappel); if (liste.size === 0) abonnes.delete(id); };
}

/** Ce que ce nœud montre en ce moment, sous la forme que sa vue connaît. */
export function useEnDirect<Forme extends object>(id: string): Forme | undefined {
  const abonner = useCallback((f: () => void) => surEnDirect(id, f), [id]);
  return useSyncExternalStore(abonner, () => enDirectDe(id)) as Forme | undefined;
}
