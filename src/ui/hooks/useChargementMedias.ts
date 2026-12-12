// ui/hooks/useChargementMedias.ts — Poser un fichier sur un nœud, et il n'y a qu'une façon de le faire.
//
// Sorti d'`App.tsx` le 2026-11-01. CINQ GESTIONNAIRES Y ÉCRIVAIENT LA MÊME CHOSE à un nom de champ
// près : audio, MIDI, image, SVG, PDF. Chacun purgeait le cache, relevait le chemin disque, posait
// le fichier et son nom, écrivait le paramètre « Chemin » et remettait le nœud à zéro. Seul l'audio
// ajoutait une URL écoutable. Les cinq copies étaient identiques, vérifié ligne à ligne avant de les
// réunir ; une règle qui aurait changé dans l'une n'aurait pas suivi dans les quatre autres. Les
// noms de champ sont ceux que `core/saisies.ts` déclare par genre.
//
// CHACUN SE TERMINE PAR `reinitialiserNoeud`, comme `onChangerParametre` : choisir un autre fichier
// est le changement d'entrée le plus lourd qui soit, et sans cette cascade l'aval gardait son
// résultat d'avant, marqué « Terminé ». Sur un sélecteur multi-zones, cela voulait dire dessiner
// des zones sur la forme d'onde de l'ancien fichier pour les appliquer au nouveau. L'incohérence
// tenait en une ligne : ces gestionnaires écrivent aussi le paramètre « Chemin », or le même
// changement passé par l'inspecteur réinitialisait, lui. Les zones et les fichiers chargés survivent
// à la cascade (CHAMPS_UTILISATEUR).
import { useCallback } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { EnvoiDuCache } from "../moteur";

import { creerUrlMedia } from "../urls-medias";
import { avecLeCheminDeLaPrise, garderLaPrise, messagePriseNonEcrite } from "../prises";

/** Les cinq matières qu'un nœud reçoit par son bouton « Charger », avec le paramètre « Chemin ». */
export type SorteDeMedia = "audio" | "midi" | "image" | "svg" | "pdf";

export interface OptionsChargementMedias {
  envoyer: EnvoiDuCache;
  setNodes: Dispatch<SetStateAction<any[]>>;
  reinitialiserNoeud: (nid: string) => void;
  /** Le dossier de travail réglé ; vide, le pont donne le sien. Une prise s'écrit sous lui. */
  repertoire?: string;
}

export function useChargementMedias({ envoyer, setNodes, reinitialiserNoeud, repertoire = "" }: OptionsChargementMedias) {
  const chargerMedia = useCallback((nid: string, sorte: SorteDeMedia, fichier: File) => {
    envoyer({ genre: "oublier", ids: [nid] });
    const api = (window as any).api;
    const chemin = api?.cheminFichier ? api.cheminFichier(fichier) : "";
    // L'URL se crée HORS du réducteur : React le rejoue deux fois en mode strict, et une des
    // deux URL n'était plus tenue par personne. ELLE SE CRÉE PAR LE REGISTRE, qui la révoquera
    // quand ni ce nœud, ni l'historique, ni le presse-papiers ne la tiendront : celle qu'elle
    // remplace part ainsi d'elle-même. Voir `ui/urls-medias.ts`.
    const media: Record<string, unknown> = { [`${sorte}Fichier`]: fichier, [`${sorte}Nom`]: fichier.name };
    if (sorte === "audio") media.audioUrl = creerUrlMedia(fichier);
    setNodes((nds2) => nds2.map((n) => n.id === nid
      ? { ...n, data: { ...n.data, ...media, parametres: { ...n.data.parametres, Chemin: chemin } } }
      : n));
    reinitialiserNoeud(nid);
  }, [envoyer, setNodes, reinitialiserNoeud]);

  /**
   * Une prise au micro : un blob et son URL écoutable, tout de suite ; puis son chemin, une fois écrite.
   *
   * ELLE S'ÉCRIT SUR LE DISQUE DÈS L'ARRÊT, et le nœud garde le chemin que le projet et la séance
   * reprise écrivent : voir `ui/prises.ts`. Le chemin de la prise remplacée part avec elle, sans quoi
   * l'ouverture relirait l'ancienne. Un refus se dit ici, au moment où la perte devient certaine.
   */
  const changerEnregistrement = useCallback((nid: string, blob: Blob) => {
    envoyer({ genre: "oublier", ids: [nid] });
    // Par le registre, comme le son chargé : la prise qu'elle remplace part d'elle-même.
    const url = creerUrlMedia(blob);
    setNodes((nds2) => nds2.map((n) => n.id === nid
      ? { ...n, data: { ...n.data, enregistrementBlob: blob, enregistrementUrl: url, enregistrementChemin: undefined } }
      : n));
    reinitialiserNoeud(nid);
    garderLaPrise((window as any).api, blob, repertoire, nid).then((issue) => {
      if ("chemin" in issue) setNodes((nds2) => avecLeCheminDeLaPrise(nds2, nid, blob, issue.chemin));
      else if ("refus" in issue && typeof alert !== "undefined") alert(messagePriseNonEcrite(issue));
    }, (e) => console.error("[attic] prise non écrite", e));
  }, [envoyer, setNodes, reinitialiserNoeud, repertoire]);

  /**
   * UN FICHIER QUE LE NŒUD GARDE SANS PARAMÈTRE « CHEMIN » : la réponse impulsionnelle d'une
   * réverbération, le patch d'un nœud Pure Data, le modèle d'un classifieur ou d'un séparateur.
   *
   * LES TROIS PASSENT PAR ICI, et deux ne le faisaient pas : les vues du patch et du modèle écrivaient
   * leur fichier sur `data` lui-même. Or, dès qu'un nœud a un résultat, `AtelierNode` passe à ses vues
   * une COPIE fusionnée de ses données : le fichier choisi après un run tombait sur cette copie, et le
   * canevas gardait l'ancien. Mesuré le 2026-12-12 dans l'application : un patch à 440 Hz exécuté, puis
   * un patch à 880 Hz choisi ; le run suivant rendait le même son à l'octet près, sous le nom de
   * l'ancien patch. Le modèle, lui, n'était ni purgé du cache ni remis à zéro.
   */
  const poserFichierLocal = useCallback((nid: string, champs: Record<string, unknown>, reglages?: Record<string, string>) => {
    envoyer({ genre: "oublier", ids: [nid] });
    setNodes((nds2) => nds2.map((n) => n.id !== nid ? n : {
      ...n, data: { ...n.data, ...champs, ...(reglages ? { parametres: { ...n.data.parametres, ...reglages } } : {}) },
    }));
    reinitialiserNoeud(nid);
  }, [envoyer, setNodes, reinitialiserNoeud]);

  const chargerIR = useCallback((nid: string, fichier: File) =>
    poserFichierLocal(nid, { irFichier: fichier, irNom: fichier.name }), [poserFichierLocal]);

  /** Le patch, et le réglage « Patch » qui le nomme : c'est lui qui change l'empreinte du cache. */
  const chargerPatchPd = useCallback((nid: string, fichier: File) =>
    poserFichierLocal(nid, { pureDataFichier: fichier, pureDataNom: fichier.name },
      { Patch: `${fichier.name}@${fichier.lastModified}` }), [poserFichierLocal]);

  const chargerModele = useCallback((nid: string, fichier: File) =>
    poserFichierLocal(nid, { modeleFichier: fichier }), [poserFichierLocal]);

  return { chargerMedia, changerEnregistrement, chargerIR, chargerPatchPd, chargerModele };
}
