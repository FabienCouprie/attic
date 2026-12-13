// ui/champ-fichier.ts — Lire le fichier qu'un champ vient de recevoir, et vider le champ aussitôt.
//
// UN CHAMP DE FICHIER GARDE SA SÉLECTION, et ne signale un changement que si elle change. Rechoisir
// le même fichier ne déclenchait donc rien : ni chargement, ni message. Mesuré le 2026-12-12 dans
// l'application : après la réouverture d'un projet qui avait perdu ses fichiers, les reposer sur les
// vues des nœuds était sans effet, et seule une copie renommée passait. La barre d'outils et
// l'inspecteur vidaient déjà leurs champs ; les vues des nœuds, non. `ui/champ-fichier.test.ts` tient
// chaque champ de fichier de `src/` à cette règle.
import type { ChangeEvent } from "react";

/** Le premier fichier choisi, et le champ remis à vide pour que le même choix compte encore. */
export function fichierChoisi(e: ChangeEvent<HTMLInputElement>): File | undefined {
  const f = e.target.files?.[0];
  e.target.value = "";
  return f;
}
