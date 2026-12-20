// ui/hooks/useSauvegardeAutomatique.ts — Écrire le projet tout seul, et une dernière fois en partant.
//
// Extrait de `App.tsx` au découpage de l'atelier, sans qu'une ligne change. Le sujet se tient de
// lui-même : un minuteur, une écriture à la fermeture, et trois valeurs venues de l'appelant.
import { useEffect, useRef } from "react";
import { PERIODE_SAUVEGARDE_MS } from "../sauvegarde-auto";
import { arreterLesCaptures } from "../captures-en-cours";
import { demander } from "../boite-attic";
import { demarrage, partirSeule, stockage } from "../fenetre";
import type { Demander } from "../ouvrir-par-dessus";
import { preparerLeDepart } from "../prises-sans-fichier";
import { copierEnPartant } from "../copie-du-stockage";

/** Ce que la fermeture accorde aux prises en cours pour s'arrêter et s'écrire. */
export const BORNE_DES_CAPTURES_MS = 1500;

export interface OptionsSauvegardeAutomatique {
  /** Le fichier ouvert, ou `null` : sans fichier, rien ne s'écrit. */
  currentFilePath: string | null;
  /** La bascule de l'interface. */
  sauvegardeAutoActive: boolean;
  /** Ce qui écrit vraiment. Le paramètre a un défaut, comme dans `usePersistance` : la ref qui
   *  retient cette fonction est ensuite réaffectée à une variante sans argument. */
  sauvegarderAuto: (active?: boolean) => Promise<unknown>;
  /** Écrit l'en-cours que le journal de séance tient en attente : voir `hooks/useJournalDeSession.ts`. */
  viderLeJournal?: () => void;
  /**
   * D59-A, la fenêtre partant seule : écrit son graphe ou pose les questions ; vrai pour partir. Voir
   * `ui/reprise-des-fenetres.ts`.
   */
  laisserLaFenetre?: (demander: Demander) => Promise<boolean>;
}

export function useSauvegardeAutomatique(o: OptionsSauvegardeAutomatique) {
  const { currentFilePath, sauvegardeAutoActive, sauvegarderAuto } = o;

  // Toutes les 30 secondes, en silence, tant qu'un fichier de projet est ouvert — et
  // seulement si le graphe a changé depuis la dernière écriture.
  //
  // Le minuteur est monté UNE FOIS par fichier. Il dépendait auparavant de `sauvegarder`,
  // dont l'identité change à chaque rendu : chaque modification du graphe démontait
  // l'effet et relançait le compte à zéro, si bien que la sauvegarde n'avait lieu qu'au
  // repos. Mesuré dans l'application avant correction : dix changements de paramètre
  // espacés de dix secondes, cent une secondes de travail, aucune écriture. Elle
  // sauvegardait quand on ne faisait rien, et pas quand on travaillait.
  //
  // La fonction appelée est lue dans une ref, pour que le minuteur garde le graphe à
  // jour sans avoir à se remonter.
  //
  // La bascule est lue dans une ref elle aussi : le minuteur n'a pas à se remonter quand
  // on la change, et `sauvegarderAuto` s'abstient d'écrire si elle est coupée.
  const sauvegardeAutoActiveRef = useRef(sauvegardeAutoActive);
  sauvegardeAutoActiveRef.current = sauvegardeAutoActive;
  const sauvegarderAutoRef = useRef(sauvegarderAuto);
  sauvegarderAutoRef.current = () => sauvegarderAuto(sauvegardeAutoActiveRef.current);
  const viderLeJournalRef = useRef(o.viderLeJournal);
  viderLeJournalRef.current = o.viderLeJournal;
  const laisserLaFenetreRef = useRef(o.laisserLaFenetre);
  laisserLaFenetreRef.current = o.laisserLaFenetre;
  useEffect(() => {
    if (!currentFilePath) return;
    const id = setInterval(() => {
      sauvegarderAutoRef.current().catch((err) => console.error("[attic] Sauvegarde automatique échouée", err));
    }, PERIODE_SAUVEGARDE_MS);
    return () => clearInterval(id);
  }, [currentFilePath]);

  // Et une dernière fois à la fermeture : entre deux battements, jusqu'à trente secondes
  // de travail ne tiennent qu'en mémoire. Le processus principal interrompt la fermeture,
  // envoie cette demande et attend la réponse — puis ferme, quoi qu'il arrive : une
  // fenêtre qui refuserait de se fermer serait pire que la perte qu'on évite. La réponse
  // part donc dans tous les cas, y compris si la sauvegarde échoue ou n'a pas lieu d'être.
  //
  // UNE PRISE EN COURS S'ARRÊTE D'ABORD, ET S'ÉCRIT (décision D21-C du 2026-12-13) : MESURÉ, fermer ou
  // quitter pendant une prise ne demandait rien et n'en gardait pas un octet. L'arrêt attend la
  // dernière seconde écrite, une seconde et demie au plus sur les trois que le processus principal
  // accorde ; ce qui n'aurait pas fini d'écrire, la séance reprise le rend (`ui/prises-notees.ts`).
  //
  // L'ÉCOUTE PART AVEC L'ATELIER (D4-B, décision de Fabien du 2026-12-13). Elle ne se retirait pas :
  // l'atelier tombé dans la frontière globale, elle appelait encore la sauvegarde du dernier rendu qui
  // avait atteint ce crochet, celui d'avant la reprise de séance, au graphe vide. Mesuré dans
  // l'application : un projet de 7 nœuds réécrit avec 0 à la fermeture, l'en-cours avec lui. Après une
  // chute, c'est la frontière qui répond, sans écrire le projet : voir `ui/ErreurBoundary.tsx`.
  //
  // UNE PRISE QU'AUCUN FICHIER NE GARDE S'OFFRE À L'ENREGISTREMENT AVANT (D50-A, décision de Fabien du
  // 2026-12-13) : MESURÉ, fermer la perdait sans un mot. Le processus principal cesse de compter son
  // délai pendant la question (`fermetureRetenue`), et qui choisit de rester garde sa fenêtre
  // (`fermetureAnnulee`). Voir `ui/prises-sans-fichier.ts`.
  //
  // UNE FENÊTRE QUI PART SEULE, D'AUTRES RESTANT OUVERTES, POSE LES QUESTIONS DE L'OUVERTURE D'UN AUTRE
  // PROJET (D59-A, décision de Fabien du 2026-12-14) : MESURÉ, son graphe sans fichier partait sans un
  // mot, et rien ne le rendait. Elle oublie ensuite sa reprise, que la relance ne rouvre pas (D60-A), et
  // l'en-cours partagé qu'elle signe, que la relance aurait repris faute d'autre reprise (D64-A). Quand
  // la séance finit, rien n'est demandé : la reprise rendra la fenêtre. Le motif vient du processus
  // principal ; voir `ui/reprise-des-fenetres.ts`.
  useEffect(() => {
    const api = window.api;
    if (!api?.fermetureDemandeSauvegarde) return;
    const retirer = api.fermetureDemandeSauvegarde(async (info?: { motif?: string }) => {
      const seule = info?.motif === "fenetre";
      const retenir = () => api.fermetureRetenue?.();
      let partir = true;
      try {
        partir = await preparerLeDepart(api, { arreter: () => arreterLesCaptures(BORNE_DES_CAPTURES_MS), retenir });
        const laisser = laisserLaFenetreRef.current;
        if (partir && seule && laisser) partir = await laisser((message) => { retenir(); return demander(message); });
        else if (partir) await sauvegarderAutoRef.current();
      } catch (err) {
        console.error("[attic] Sauvegarde à la fermeture échouée", err);
      } finally {
        if (partir) {
          // L'EN-COURS QUE LE JOURNAL TIENT EN ATTENTE S'ÉCRIT ICI, sauvegarde réussie ou non (décision
          // D38-A de Fabien, du 2026-12-13). La sauvegarde n'écrit l'en-cours qu'avec le fichier : rien
          // quand le graphe n'a pas de fichier, quand la bascule est coupée, ou quand rien n'a changé
          // depuis l'ouverture. Et `pagehide` ne part pas, la fenêtre étant détruite. MESURÉ dans
          // Electron : un nœud déplacé 0,4 s avant de fermer un graphe sans fichier était perdu à la
          // relance ; un projet ouvert 0,5 s avant, la relance rendait le précédent. Voir
          // `hooks/useJournalDeSession.ts`.
          try { viderLeJournalRef.current?.(); } catch (err) { console.error("[attic] En-cours non écrit à la fermeture", err); }
          // Après le journal, qui vient d'écrire l'en-cours partagé à son nom.
          if (seule) partirSeule(stockage("localStorage"), demarrage().id);
          // Et la copie du stockage prend ce dernier état (D79-A), une seconde au plus : voir `ui/copie-du-stockage.ts`.
          await copierEnPartant();
          api.fermeturePrete?.();
        } else api.fermetureAnnulee?.();
      }
    });
    return typeof retirer === "function" ? retirer : undefined;
  }, []);
}
