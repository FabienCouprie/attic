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
import { useCallback, useEffect } from "react";
import { flushSync } from "react-dom";
import type { Dispatch, SetStateAction } from "react";
import type { EnvoiDuCache } from "../moteur";

import { creerUrlMedia } from "../urls-medias";
import { avecLeCheminDeLaPrise, garderLaPrise, messagePriseNonEcrite, PRISE_AU_MICRO, type ChampsDeLaPrise } from "../prises";
import { ouvrirPriseAuFil } from "../prise-au-fil";
import { brancherLaPose, direLaPriseSansFichier, oublierLaPriseSansFichier, suivreLEcriture } from "../prises-sans-fichier";
import { demarrage } from "../fenetre";
import type { SorteDeCapture } from "../captures-en-cours";
import { cheminAPoser } from "../fichiers-relus";
import { GENRES_DE_SAISIE } from "../../core/saisies";

/** Les cinq matières qu'un nœud reçoit par son bouton « Charger ». */
export type SorteDeMedia = "audio" | "midi" | "image" | "svg" | "pdf";

/** Le chemin d'un fichier choisi, que le pont d'Electron connaît ; vide sans lui, en mode web. */
export function cheminSurLeDisque(fichier: File): string {
  const api = window.api;
  return api?.cheminFichier ? String(api.cheminFichier(fichier) ?? "") : "";
}

/** La performance d'une Capture MIDI, écrite à l'arrêt comme une prise au micro. */
const PRISE_MIDI: ChampsDeLaPrise = { porte: "midiFichier", chemin: "midiChemin" };

/**
 * Le fichier, son nom et son chemin, sous les champs que le genre déclare ; sans fichier, les trois
 * effacés.
 *
 * LE NOM ET LE CHEMIN SONT GARDÉS DEPUIS LE 2026-12-13 (V1) : le projet n'écrivait rien de l'IR, du
 * patch ni du modèle, et la réverbération rouverte rendait en silence une IR générée.
 */
export function fichierDuGenre(genre: string, fichier: File | undefined): Record<string, unknown> {
  const g = GENRES_DE_SAISIE[genre];
  return {
    [g.fichier!]: fichier,
    ...(g.nom ? { [g.nom]: fichier?.name } : {}),
    ...(g.chemin ? { [g.chemin]: (fichier && cheminSurLeDisque(fichier)) || undefined } : {}),
  };
}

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
    const chemin = cheminSurLeDisque(fichier);
    // L'URL se crée HORS du réducteur : React le rejoue deux fois en mode strict, et une des
    // deux URL n'était plus tenue par personne. ELLE SE CRÉE PAR LE REGISTRE, qui la révoquera
    // quand ni ce nœud, ni l'historique, ni le presse-papiers ne la tiendront : celle qu'elle
    // remplace part ainsi d'elle-même. Voir `ui/urls-medias.ts`.
    const media: Record<string, unknown> = { [`${sorte}Fichier`]: fichier, [`${sorte}Nom`]: fichier.name };
    if (sorte === "audio") media.audioUrl = creerUrlMedia(fichier);
    // LE CHEMIN VA LÀ OÙ LA FICHE LE GARDE : son réglage « Chemin », ou le champ de chemin du genre.
    // Il allait dans un réglage « Chemin » sur tout nœud, et le Sampler personnalisé, qui n'en
    // déclare pas, le voyait dit « réglage perdu » à l'ouverture. Voir `ui/fichiers-relus.ts`.
    setNodes((nds2) => nds2.map((n) => n.id === nid
      ? { ...n, data: { ...n.data, ...media, ...cheminAPoser(n.data, sorte, chemin) } }
      : n));
    reinitialiserNoeud(nid);
  }, [envoyer, setNodes, reinitialiserNoeud]);

  /**
   * Une prise au micro : un blob et son URL écoutable, tout de suite ; puis son chemin, une fois écrite.
   *
   * ELLE S'ÉCRIT SUR LE DISQUE DÈS L'ARRÊT, et le nœud garde le chemin que le projet et la séance
   * reprise écrivent : voir `ui/prises.ts`. Le chemin de la prise remplacée part avec elle, sans quoi
   * l'ouverture relirait l'ancienne. Un refus se dit ici, au moment où la perte devient certaine, et
   * offre d'enregistrer la prise ailleurs (D49-A, `ui/prises-sans-fichier.ts`).
   */
  const poserUnePrise = useCallback((nid: string, blob: Blob, champs: Record<string, unknown>, prise = PRISE_AU_MICRO, ecrite?: string | null) => {
    envoyer({ genre: "oublier", ids: [nid] });
    oublierLaPriseSansFichier(nid);
    // UNE PRISE ÉCRITE AU FIL EST DÉJÀ TOUT ENTIÈRE SUR LE DISQUE (D21-C) : le nœud reçoit son chemin
    // avec elle, et rien ne s'écrit de plus. Une écriture au fil refusée en route revient ici sans
    // chemin, et la prise s'écrit d'un bloc, comme avant.
    setNodes((nds2) => nds2.map((n) => n.id === nid
      ? { ...n, data: { ...n.data, ...champs, ...(ecrite ? { [prise.chemin]: ecrite } : {}) } }
      : n));
    reinitialiserNoeud(nid);
    if (ecrite) return;
    const api = window.api;
    suivreLEcriture(garderLaPrise(api, blob, repertoire, nid)).then((issue) => {
      if ("chemin" in issue) setNodes((nds2) => avecLeCheminDeLaPrise(nds2, nid, blob, issue.chemin, prise));
      else if ("refus" in issue) void direLaPriseSansFichier(api, { id: nid, blob, champs: prise }, messagePriseNonEcrite(issue));
    }, (e) => console.error("[attic] prise non écrite", e));
  }, [envoyer, setNodes, reinitialiserNoeud, repertoire]);

  // LE CHEMIN QU'UN DIALOGUE A DONNÉ À UNE PRISE SANS FICHIER (D49-A, D50-A), POSÉ TOUT DE SUITE : à la
  // fermeture, le projet et l'en-cours s'écrivent juste après, et doivent déjà le porter.
  useEffect(() => brancherLaPose((p, chemin) => flushSync(() =>
    setNodes((nds2) => avecLeCheminDeLaPrise(nds2, p.id, p.blob, chemin, p.champs)))), [setNodes]);

  // Par le registre, comme le son chargé : la prise qu'elle remplace part d'elle-même.
  const changerEnregistrement = useCallback((nid: string, blob: Blob, ecrite?: string | null) =>
    poserUnePrise(nid, blob, { enregistrementBlob: blob, enregistrementUrl: creerUrlMedia(blob), enregistrementChemin: undefined },
      PRISE_AU_MICRO, ecrite),
  [poserUnePrise]);

  /**
   * LA PERFORMANCE D'UNE CAPTURE MIDI, ÉCRITE À L'ARRÊT COMME UNE PRISE AU MICRO, décidé par Fabien le
   * 2026-12-12 (V2). Elle ne vivait qu'en mémoire : le `.json` et la séance reprise la perdaient.
   */
  const changerCaptureMidi = useCallback((nid: string, fichier: File, ecrite?: string | null) =>
    poserUnePrise(nid, fichier, { midiFichier: fichier, midiNom: fichier.name, midiChemin: undefined }, PRISE_MIDI, ecrite),
  [poserUnePrise]);

  /**
   * L'ÉCRITURE AU FIL D'UNE PRISE QUI COMMENCE, décidée par Fabien le 2026-12-13 (D21-C) : sous le
   * même dossier qu'une prise écrite à l'arrêt, notée au nom de cette fenêtre pour que la séance
   * reprise la retrouve après une mort. Voir `ui/prise-au-fil.ts` et `ui/prises-notees.ts`.
   */
  const ouvrirUnePrise = useCallback((nid: string, sorte: SorteDeCapture, avant: string | null) => {
    const prise = sorte === "midi" ? PRISE_MIDI : PRISE_AU_MICRO;
    return ouvrirPriseAuFil({
      api: window.api, dossier: repertoire, type: sorte === "midi" ? "audio/midi" : "audio/webm",
      note: { id: nid, fenetre: demarrage().id, porte: prise.porte, cle: prise.chemin, avant },
    });
  }, [repertoire]);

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
    poserFichierLocal(nid, fichierDuGenre("reponseImpulsionnelle", fichier)), [poserFichierLocal]);

  /** Le patch, et le réglage « Patch » qui le nomme : c'est lui qui change l'empreinte du cache. */
  const chargerPatchPd = useCallback((nid: string, fichier: File) =>
    poserFichierLocal(nid, fichierDuGenre("pureData", fichier),
      { Patch: `${fichier.name}@${fichier.lastModified}` }), [poserFichierLocal]);

  const chargerModele = useCallback((nid: string, fichier: File) =>
    poserFichierLocal(nid, fichierDuGenre("modele", fichier)), [poserFichierLocal]);

  /**
   * « RETIRER » : le nœud oublie son fichier, son nom et son chemin, et revient à ce qu'il fait sans
   * lui, l'IR générée ou le modèle intégré. C'est la sortie de l'erreur qu'un fichier introuvable
   * lève désormais, au lieu du repli muet d'avant (V4).
   */
  const retirerFichier = useCallback((nid: string, genre: string) =>
    poserFichierLocal(nid, fichierDuGenre(genre, undefined)), [poserFichierLocal]);

  return {
    chargerMedia, changerEnregistrement, changerCaptureMidi, ouvrirUnePrise,
    chargerIR, chargerPatchPd, chargerModele, retirerFichier, poserFichierLocal,
  };
}
