// ui/navigation-palette.ts — L'arbre de la palette au clavier : les lignes qu'on voit, et où mène
// chaque touche.
//
// ═══ POURQUOI CE MODULE ═══
//
// Jusqu'au 2026-12-12, la palette ne se lisait qu'à la souris. Ses titres d'univers et de famille
// étaient des `div` sans focus, et elle s'ouvre repliée : au clavier, on ne pouvait même pas la
// déplier. Les composants, eux, n'avaient que le glisser. Sans souris ni micro, aucun composant ne
// se posait.
//
// Décision D3 de Fabien, le 2026-12-12 : la palette est un ARBRE au sens de l'ARIA, avec UN SEUL
// ARRÊT DE TAB, le reste se parcourant aux flèches. Avec un arrêt par élément, quarante Tab ne
// traverseraient pas une famille ouverte. Entrée seule pose : Espace garde son sens dans toute
// l'application, lancer et arrêter.
//
// CE MODULE NE TOUCHE NI AU DOM NI À REACT. Il dit quelles lignes sont visibles et ce que vaut une
// touche sur l'une d'elles ; `Palette.tsx` applique le geste rendu.

import type { GroupeUnivers } from "./ordre-palette";

export type SorteLigne = "univers" | "famille" | "composant";

/** Une ligne visible de l'arbre : un titre d'univers, un titre de famille, ou un composant. */
export interface LignePalette {
  /** Unique dans l'arbre : `u:` univers, `f:` univers/famille, `c:` identifiant de la fiche. */
  cle: string;
  sorte: SorteLigne;
  niveau: 1 | 2 | 3;
  /** La clé du titre qui la contient, ou `null` pour un univers. */
  parent: string | null;
  /** Pour un titre : la clé de repli qu'emploie la palette, et s'il est ouvert. */
  repli?: string;
  deplie?: boolean;
  /** Pour un composant : la fiche qu'il pose. */
  ficheId?: string;
}

/** Les clés des lignes, que la palette pose sur chaque élément et que les gestes désignent. */
export const cleUnivers = (univers: string) => `u:${univers}`;
export const cleFamille = (repli: string) => `f:${repli}`;
export const cleComposant = (ficheId: string) => `c:${ficheId}`;

/**
 * Les lignes que l'arbre montre, dans l'ordre de l'écran.
 *
 * `ouvert` est celui de la palette : il reçoit `univers` ou `univers/famille`, et une recherche en
 * cours y rend tout ouvert.
 */
export function lignesVisibles(groupes: readonly GroupeUnivers[], ouvert: (repli: string) => boolean): LignePalette[] {
  const lignes: LignePalette[] = [];
  for (const g of groupes) {
    const cleU = cleUnivers(g.univers);
    const deplieU = ouvert(g.univers);
    lignes.push({ cle: cleU, sorte: "univers", niveau: 1, parent: null, repli: g.univers, deplie: deplieU });
    if (!deplieU) continue;
    for (const fg of g.familles) {
      const repli = `${g.univers}/${fg.famille}`;
      const cleF = cleFamille(repli);
      const deplieF = ouvert(repli);
      lignes.push({ cle: cleF, sorte: "famille", niveau: 2, parent: cleU, repli, deplie: deplieF });
      if (!deplieF) continue;
      for (const def of fg.defs) {
        lignes.push({ cle: cleComposant(def.id), sorte: "composant", niveau: 3, parent: cleF, ficheId: def.id });
      }
    }
  }
  return lignes;
}

/** Ce qu'une touche demande : aller à une ligne, ouvrir ou fermer un titre, poser, ou rendre la main au champ. */
export type GestePalette =
  | { aller: string }
  | { basculer: string }
  | { poser: string }
  | { versLeChamp: true };

/**
 * Le geste d'une touche sur la ligne `cle`, ou `null` si la touche n'est pas pour l'arbre.
 *
 * LES TOUCHES SONT CELLES DU MOTIF « TREE » DE L'ARIA : ↓ et ↑ d'une ligne visible à l'autre ;
 * → ouvre un titre fermé, puis descend à son premier enfant ; ← ferme un titre ouvert, sinon remonte
 * au titre parent ; Début et Fin. ↑ sur la première ligne rend la main au champ de recherche, d'où ↓
 * était venu.
 *
 * ESPACE N'EST PAS PRISE, décision D3 : elle lance et arrête le graphe partout hors d'un champ, et la
 * prendre ici ferait d'une même touche deux gestes selon l'endroit où est le focus.
 */
export function gesteDeTouche(lignes: readonly LignePalette[], cle: string, touche: string): GestePalette | null {
  const i = lignes.findIndex((l) => l.cle === cle);
  if (i < 0) return null;
  const ligne = lignes[i];
  const titre = ligne.sorte !== "composant";
  switch (touche) {
    case "ArrowDown":
      return i + 1 < lignes.length ? { aller: lignes[i + 1].cle } : null;
    case "ArrowUp":
      return i > 0 ? { aller: lignes[i - 1].cle } : { versLeChamp: true };
    case "Home":
      return { aller: lignes[0].cle };
    case "End":
      return { aller: lignes[lignes.length - 1].cle };
    case "ArrowRight":
      if (!titre) return null;
      if (!ligne.deplie) return { basculer: ligne.repli! };
      return lignes[i + 1]?.parent === ligne.cle ? { aller: lignes[i + 1].cle } : null;
    case "ArrowLeft":
      if (titre && ligne.deplie) return { basculer: ligne.repli! };
      return ligne.parent ? { aller: ligne.parent } : null;
    case "Enter":
      return titre ? { basculer: ligne.repli! } : { poser: ligne.ficheId! };
    default:
      return null;
  }
}

/** La ligne où entre ↓ depuis le champ de recherche : le premier composant visible, sinon la première ligne. */
export function entreeDepuisLeChamp(lignes: readonly LignePalette[]): string | null {
  return (lignes.find((l) => l.sorte === "composant") ?? lignes[0])?.cle ?? null;
}
