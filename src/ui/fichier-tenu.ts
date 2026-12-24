// ui/fichier-tenu.ts — La fenêtre tient-elle encore le graphe d'où une écriture est partie ?
//
// ═══ POURQUOI (revue du 2026-12-24) ═══
//
// Écrire un projet se demande au principal, et la réponse se fait attendre : un disque lent, une clé, un
// dossier réseau. Pendant ce temps la fenêtre peut avoir ouvert un autre projet, détaché son fichier, ou
// repris l'ancien par Ctrl+Z. L'écriture posait à son retour ce qu'elle savait de SON fichier sur celui que
// la fenêtre tenait alors :
//   - la sauvegarde automatique y laissait l'empreinte du disque de l'ancien, et le projet ouvert se disait
//     changé ailleurs au battement suivant ;
//   - Ctrl+S reposait l'ancien fichier comme fichier courant, et le battement y écrivait le projet ouvert.
//
// COMPARER LES CHEMINS NE SUFFIT PAS : la référence du fichier courant suit au rendu d'après, et un fichier
// rouvert garde le sien quand son graphe a changé. On compte donc les départs, et une écriture demande après
// chaque attente s'il y en a eu un.
//
// ET PENDANT QU'UN PROJET EN REMPLACE UN AUTRE, RIEN NE S'ÉCRIT DU GRAPHE À L'ÉCRAN. L'ouverture remet la
// navigation à l'atelier et inscrit les outils du projet ouvert AVANT de relire ses fichiers, qui prennent
// leur temps ; le canevas, lui, montre encore l'ancien graphe, ou l'intérieur d'un de ses outils. Une
// sauvegarde passée dans cet intervalle écrivait cet intérieur dans le projet quitté, à la place de son
// atelier. Rien ne se perd à attendre : le fichier quitté vient de recevoir ce qu'il n'avait pas, ou la
// personne a choisi de s'en passer (D56-A, D57-A, `ui/ouvrir-par-dessus.ts`).
//
// LA SÉANCE QUI SE RELIT AU LANCEMENT EN EST UN AUSSI, et c'est là que la perte était la plus grande (seconde revue du
// 2026-12-24) : le fichier courant est déjà le sien, et le canevas est encore vide. Fermer Attic pendant qu'elle relisait ses
// sons, un par un, écrivait ce canevas vide dans le projet. L'ORDRE DES DEMANDES DÉCIDE, et non celui des lectures : un
// graphe relu après qu'un autre a été demandé ne se pose plus. Et un pas d'historique pris dans l'intervalle ne dirait pas
// de quel fichier il vient : `hooks/useHistorique.ts` n'en prend aucun.

/** Un graphe en train d'en remplacer un autre à l'écran. */
export interface Remplacement {
  /** Il est à l'écran, ou ne s'y posera pas. */
  finir(): void;
  /** Vrai tant qu'aucun autre n'a été demandé après lui : sinon il ne se pose plus. */
  estLeDernier(): boolean;
}

export interface TenueDuFichier {
  /** La fenêtre quitte son graphe ou son fichier. */
  quitter(): void;
  /** À prendre avant une attente : dit, après elle, si la fenêtre n'a rien quitté depuis. */
  prendre(): () => boolean;
  /** Un graphe commence à remplacer celui de l'écran ; `aPerdre`, quand il porte ce qu'aucun fichier n'a : une séance. */
  remplacer(aPerdre?: boolean): Remplacement;
  /** Vrai tant qu'un graphe remplace celui de l'écran. */
  seRemplace(): boolean;
  /** Vrai tant que le dernier demandé, encore en route, porte ce qu'aucun fichier n'a. */
  perdraitEnRoute(): boolean;
}

export function tenueDuFichier(): TenueDuFichier {
  let departs = 0;
  // LE DERNIER DEMANDÉ, ET LUI SEUL : un graphe dépassé ne se posera plus, et sa relecture, si longue soit-elle, n'empêche pas
  // d'enregistrer celui qui l'a remplacé.
  let dernier: { readonly aPerdre: boolean; enRoute: boolean } | null = null;
  return {
    quitter: () => { departs += 1; },
    prendre: () => {
      const alors = departs;
      return () => departs === alors;
    },
    remplacer: (aPerdre = false) => {
      departs += 1;
      const celuiCi = { aPerdre, enRoute: true };
      dernier = celuiCi;
      return { finir: () => { celuiCi.enRoute = false; }, estLeDernier: () => dernier === celuiCi };
    },
    seRemplace: () => dernier?.enRoute === true,
    perdraitEnRoute: () => dernier?.enRoute === true && dernier.aPerdre,
  };
}
