// ui/graphe-mis-de-cote.ts — Le graphe qu'on écrit pendant que le canevas en montre un autre.
//
// LE FILM DE L'APPLICATION JOUE SUR LE VRAI CANEVAS (`ui/demo/useRealisateurDemo.tsx`) : il cache les
// nœuds, retire le sien, efface les résultats et déplace la vue, puis rend le graphe à la fin. Ce
// décor était pris pour le projet. MESURÉ dans Electron le 2026-12-13, sur un film qui se déroulait
// sans encombre : la sauvegarde automatique passée 33 s après le départ écrivait le fichier sans le
// nœud du film, l'en-cours de même, et fermer l'application pendant le tournage aussi ; à la relance,
// le nœud était perdu.
//
// TANT QU'UN GRAPHE EST MIS DE CÔTÉ ICI, C'EST LUI QU'ON ÉCRIT (décision D33-B de Fabien, du
// 2026-12-13) : le contexte courant (`sauvegarderContexteCourant` de `hooks/useMetaComposants.ts`)
// et le projet (`buildExportData` de `hooks/usePersistance.ts`) le lisent à la place du canevas, vue
// comprise. Tout ce qui écrit le projet ou l'en-cours passe par eux : Ctrl+S, la sauvegarde
// automatique, la fermeture, le journal de séance et l'export.
//
// ET AUCUN PROJET NE S'OUVRE TANT QU'IL Y EST (décision D37-A de Fabien, du 2026-12-13) : le film
// reposait à sa fin le graphe de son départ sous le nom du projet ouvert entre-temps, et la
// sauvegarde automatique l'écrivait dans le fichier de celui-ci. Voir `refuserPendantUnFilm`, plus
// bas. Le film le met donc de côté dès qu'il le copie, avant d'ouvrir sa capture, et le reprend
// quand le canevas l'a retrouvé.
//
// Un seul film tourne à la fois dans une fenêtre, et chaque fenêtre a sa page : une seule place suffit.
import type { Edge } from "@xyflow/react";

import type { NoeudAtelier } from "./rechargerFichiers";
import { alerter } from "./boite-attic";

export interface GrapheMisDeCote {
  nodes: NoeudAtelier[];
  edges: Edge[];
  /** La vue de React Flow au moment où le graphe a été mis de côté. */
  vue: unknown;
}

let deCote: GrapheMisDeCote | null = null;

/** Le graphe à écrire tant que le canevas montre autre chose. */
export function mettreDeCote(graphe: GrapheMisDeCote): void {
  deCote = graphe;
}

/** Le graphe mis de côté, ou `null` quand le canevas montre le graphe lui-même. */
export function grapheMisDeCote(): GrapheMisDeCote | null {
  return deCote;
}

/** Le canevas a repris son graphe : c'est de nouveau lui qu'on écrit. */
export function reprendreLeGraphe(): void {
  deCote = null;
}

// UN PROJET NE S'OUVRE PAS PENDANT UN FILM DE L'APPLICATION (décision D37-A de Fabien, du
// 2026-12-13). MESURÉ dans Electron : un projet ouvert pendant le tournage s'ouvrait sans un mot ; à
// la fin, le film reposait le graphe de son départ, mêlé au projet ouvert par les identifiants
// communs, sous le nom de celui-ci, et la sauvegarde automatique l'écrivait dans son fichier dans les
// 30 s, sans un geste. Toute ouverture passe par `importerProjet` de `hooks/useImportProjet.ts`,
// qui refuse ; le bouton Importer hors d'Electron, Ctrl+O (`ui/BarreOutils.tsx`) et les exemples
// (`ui/App.tsx`) refusent déjà avant leur dialogue. Le refus se dit.
/** Vrai, et dit, si un film tient le canevas : l'ouverture demandée n'a pas lieu. */
export function refuserPendantUnFilm(t: (cle: string) => string): boolean {
  if (!deCote) return false;
  void alerter(t("persistance.ouvrirPendantFilm"));
  return true;
}
