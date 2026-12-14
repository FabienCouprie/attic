// ui/hooks/useCommandesBarre.ts — Trois commandes de la barre d'outils qui ont besoin de l'atelier :
// choisir le dossier de travail, lancer puis recadrer, recharger la page.
//
// Sorties d'`App.tsx` le 2026-11-01, où elles étaient écrites en ligne dans le JSX. À l'identique,
// à ceci près qu'elles sont mémoïsées : la barre ne reçoit plus trois fonctions neuves à chaque
// rendu de l'atelier. Le rechargement arrête et écrit les prises depuis le 2026-12-13 (D36-A), et sa
// question passe par la boîte d'Attic (D41-A).
import { useCallback, useRef } from "react";

import { useI18n } from "../../i18n";
import { demander } from "../boite-attic";
import { arreterLesCaptures } from "../captures-en-cours";
import { preparerLeDepart, type Demander } from "../prises-sans-fichier";
import type { PontBinaire } from "../enregistrer-par-le-dialogue";
import { BORNE_DES_CAPTURES_MS } from "./useSauvegardeAutomatique";

export interface OptionsCommandesBarre {
  changerRepertoire: (r: string) => void;
  lancer: () => Promise<unknown>;
  rfInstance: any;
  enExecution: boolean;
  memoriserEncours: () => void;
}

/**
 * Recharger la fenêtre : chaque prise arrêtée et écrite, l'en-cours écrit, puis la page rechargée.
 *
 * UNE PRISE EN COURS S'ARRÊTE D'ABORD, ET S'ÉCRIT, comme à la fermeture (décision D36-A de Fabien du
 * 2026-12-13). MESURÉ le même jour : recharger pendant une prise la coupait, et la page rechargée la
 * rendait jusqu'à sa dernière seconde écrite en la disant « coupée par l'arrêt d'Attic ». L'arrêt
 * attend l'écriture une seconde et demie au plus. L'en-cours peut partir avant que React ait posé le
 * chemin de la prise sur son nœud : la note de la prise, complète, l'y rend au rechargement sans rien
 * dire (`ui/prises-notees.ts`). Hors du crochet pour qu'un cas l'éprouve sans recharger sa page.
 *
 * UNE PRISE QU'AUCUN FICHIER NE GARDE S'OFFRE À L'ENREGISTREMENT AVANT (D50-A, 2026-12-13) : le
 * rechargement la perdait sans un mot. Qui choisit de rester ne recharge pas. Voir `ui/prises-sans-fichier.ts`.
 */
export async function rechargerLaFenetre(
  memoriser: () => unknown, recharger = () => window.location.reload(), demander?: Demander,
): Promise<void> {
  const api = (globalThis as { api?: PontBinaire }).api;
  const partir = await preparerLeDepart(api, { arreter: () => arreterLesCaptures(BORNE_DES_CAPTURES_MS), demander });
  if (!partir) return;
  memoriser();
  recharger();
}

export function useCommandesBarre({ changerRepertoire, lancer, rfInstance, enExecution, memoriserEncours }: OptionsCommandesBarre) {
  const { t } = useI18n();

  const choisirDossier = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.webkitdirectory = true;
    input.onchange = (e: any) => {
      const files = e.target.files;
      if (files?.length) changerRepertoire(files[0].webkitRelativePath.split("/")[0]);
    };
    input.click();
  }, [changerRepertoire]);

  const lancerEtRecadrer = useCallback(async () => {
    await lancer();
    rfInstance?.fitView?.({ duration: 200, padding: 0.2 });
  }, [lancer, rfInstance]);

  // LE DERNIER `memoriserEncours` RENDU, et non celui du clic : la question n'arrête plus la page
  // (D41-A), l'arrêt d'une prise attend son écriture avant d'écrire l'en-cours (D36-A), et l'atelier a
  // pu se redessiner entre-temps.
  const memoriserRef = useRef(memoriserEncours);
  memoriserRef.current = memoriserEncours;

  const recharger = useCallback(async () => {
    // Le graphe d'abord, le rechargement ensuite : l'en-cours n'est autrement écrit qu'à
    // l'enregistrement, et recharger rendrait le graphe du dernier enregistrement.
    //
    // PAS DÉSACTIVÉ PENDANT UNE EXÉCUTION, contrairement à la réinitialisation. Recharger
    // est justement le recours quand une exécution ne rend plus la main, ou quand
    // l'application s'est mise dans un état qu'aucun autre bouton ne répare ; le griser à
    // ce moment-là le rendrait inutilisable précisément quand on en a besoin. On demande
    // seulement confirmation, puisque le calcul en cours sera perdu.
    if (enExecution && !(await demander(t("barre.recharger.confirmer")))) return;
    // UNE PRISE EN COURS S'ARRÊTE D'ABORD, ET S'ÉCRIT (D36-A) : voir `rechargerLaFenetre`.
    await rechargerLaFenetre(() => memoriserRef.current());
  }, [enExecution, t]);

  return { choisirDossier, lancerEtRecadrer, recharger };
}
