// ui/rouvrir-le-projet.ts — Rouvrir son propre fichier par-dessus des changements qu'il n'a pas demande d'abord (D53-A).
//
// ═══ CE QUI SE PASSAIT, MESURÉ LE 2026-12-14 DANS ELECTRON ═══
//
// Un projet sur une clé USB. Clé débranchée, un nœud supprimé : la sauvegarde automatique était refusée,
// l'en-cours gardait le geste. Fermer, relancer clé débranchée : la séance revenait avec le geste, et le
// rapport disait « Replacez chaque fichier à son chemin puis rouvrez ». Clé rebranchée, le projet rouvert
// comme il le conseillait, avant le battement suivant : le graphe redevenait celui du fichier resté sur la
// clé, le nœud supprimé de retour, et le geste perdu sans une question. L'ouverture ne demandait rien,
// sauf pendant une exécution.
//
// ═══ CE QUI EST FAIT, PAR DÉCISION DE FABIEN DU 2026-12-14 (D53-A) ═══
//
// Rouvrir le projet courant quand le graphe porte des changements que son fichier n'a pas demande d'abord.
// Ce que la sauvegarde automatique sait en dit assez (`hooks/usePersistance.ts`) : ou rien ne dit que ce
// fichier porte le graphe — la séance reprise que l'en-cours ne marque pas à jour, un graphe jamais écrit
// là —, ou ce qu'elle écrirait en diffère. La forme du texte sur le disque n'entre pas en compte : un
// fichier qu'Attic n'a pas écrit lui-même ne ressemble pas, octet pour octet, à ce qu'il écrirait.
//
// OUVRIR UN AUTRE PROJET N'EST PAS CONCERNÉ, ni « Recharger le fichier » d'un conflit (D20-A), qui
// abandonne exprès le graphe de la fenêtre.

/** Vrai si les deux chemins désignent le même fichier, sans casse sous Windows, comme `electron/fichiers-ouverts.cjs`. */
export function memeFichier(a: string | null | undefined, b: string | null | undefined, plateforme?: string): boolean {
  if (!a || !b) return false;
  if (plateforme !== "win32") return a === b;
  const forme = (c: string) => c.replace(/\//g, "\\").toLowerCase();
  return forme(a) === forme(b);
}

/** Ce qu'il faut pour savoir si rouvrir ce chemin perdrait des changements. */
export interface EtatDuFichierCourant {
  /** Le fichier courant de la fenêtre. */
  courant: string | null;
  /** Ce que ce fichier porte déjà, écrit en dernier ou ouvert ; `null` quand rien ne le dit. */
  dejaEcrit: string | null | undefined;
  /** Ce que la sauvegarde automatique écrirait maintenant, appelé seulement pour le fichier courant. */
  contenuActuel: () => string;
  plateforme?: string;
}

/** Vrai quand ouvrir ce chemin, celui du fichier courant, remplacerait des changements que ce fichier n'a pas. */
export function rouvrirPerdrait(chemin: string, e: EtatDuFichierCourant): boolean {
  if (!memeFichier(chemin, e.courant, e.plateforme)) return false;
  return !e.dejaEcrit || e.contenuActuel() !== e.dejaEcrit;
}
