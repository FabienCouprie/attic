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

export interface TenueDuFichier {
  /** La fenêtre quitte son graphe ou son fichier. */
  quitter(): void;
  /** À prendre avant une attente : dit, après elle, si la fenêtre n'a rien quitté depuis. */
  prendre(): () => boolean;
  /** Un projet commence à remplacer le graphe à l'écran ; ce qui est rendu le dit fini, réussi ou non. */
  remplacer(): () => void;
  /** Vrai tant qu'un projet remplace le graphe à l'écran. */
  seRemplace(): boolean;
}

export function tenueDuFichier(): TenueDuFichier {
  let departs = 0;
  let remplacements = 0;
  return {
    quitter: () => { departs += 1; },
    prendre: () => {
      const alors = departs;
      return () => departs === alors;
    },
    remplacer: () => {
      departs += 1;
      remplacements += 1;
      let fini = false;
      return () => {
        if (fini) return;
        fini = true;
        remplacements -= 1;
      };
    },
    seRemplace: () => remplacements > 0,
  };
}
