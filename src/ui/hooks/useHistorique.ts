// ui/hooks/useHistorique.ts — Ce que Ctrl+Z rend : l'instantané avant une action annulable, ce que
// Ctrl+Y rend : celui que l'annulation a quitté, et les trois gestes qui en prennent un avec leur
// contexte, vider le canevas, détacher le fichier et ouvrir un autre projet (D58-A).
//
// Sorti d'`App.tsx` le 2026-11-01, à l'identique : même pile, même plafond, mêmes instantanés. Les
// piles elles-mêmes et la copie d'un graphe vivent dans `ui/historique.ts` ; ce crochet ne fait que
// les relier à l'état de React. Le presse-papiers de nœuds est celui du système, voir
// `hooks/useCopierColler.ts`.
//
// LE RÉTABLISSEMENT, demandé par Fabien le 2026-11-10 : la seconde pile. Annuler et rétablir posent
// une entrée de la même façon, gestionnaires rattachés, navigation et fichier rendus, ce qu'elle change
// remis à zéro, résultats des nœuds abandonnés oubliés ; ils ne diffèrent que par la pile qu'ils vident.
//
// UNE ACTION SE DÉFAIT LÀ OÙ ELLE A ÉTÉ FAITE, dans l'atelier ou dans un outil : voir `rejoindre`.
import { useCallback, useRef } from "react";
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { EnvoiDuCache } from "../moteur";
import type { Edge } from "@xyflow/react";

import { enregistrerMeta, trouverMeta, type MetaComposant } from "../../core";
import { useI18n } from "../../i18n";
import {
  annuler, ceQueChangeLaPose, instantane, noterAction, pilesVides, retablir,
  type ContexteHistorique, type EntreeHistorique, type PilesHistorique,
} from "../historique";
import { grapheMisDeCote } from "../graphe-mis-de-cote";
import { grapheDuNiveau, memeNiveau, rangerLeNiveau, type GrapheDeNiveau, type NiveauDeMeta } from "../niveaux-de-meta";
import { idsDe, oublierNoeuds } from "../oubli-noeuds";
import { urlsDUnFige } from "../urls-medias";
import { budgetCourant } from "../budget-memoire";
import { demander } from "../boite-attic";
import type { TenueDuFichier } from "../fichier-tenu";
import { useBalayageDesUrls, useRacineDesUrls } from "./useUrlsMedias";

/** Ce que le canevas montre, et à quel niveau : ce qu'un pas de l'historique remplace. */
interface Affiche extends GrapheDeNiveau { niveau: NiveauDeMeta[] }

export interface OptionsHistorique {
  noeudsRef: MutableRefObject<any[]>;
  aretesRef: MutableRefObject<Edge[]>;
  grapheRacineRef: MutableRefObject<GrapheDeNiveau | null>;
  envoyer: EnvoiDuCache;
  /** La remise à zéro de ce qu'une entrée posée change : `reinitialiserApresHistorique` de `useRemiseAZero`. */
  remettreAZero: (ids: ReadonlySet<string>) => void;
  setNodes: Dispatch<SetStateAction<any[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setPile: Dispatch<SetStateAction<NiveauDeMeta[]>>;
  setSel: (n: null) => void;
  setCurrentFilePath: Dispatch<SetStateAction<string | null>>;
  pile: NiveauDeMeta[];
  currentFilePath: string | null;
  /** Les nœuds de l'état : leur changement déclenche le balayage des URL de médias. */
  nodes: readonly unknown[];
  /** Vrai si une exécution tourne : vider le canevas l'abandonnerait, et demande donc confirmation. */
  runEnCours?: () => boolean;
  /** Un graphe remplace-t-il celui de l'écran ? Aucun pas ne se prend ni ne se défait alors : voir `ui/fichier-tenu.ts`. */
  tenue?: Pick<TenueDuFichier, "seRemplace">;
}

export function useHistorique({
  noeudsRef, aretesRef, grapheRacineRef, envoyer, remettreAZero,
  setNodes, setEdges, setPile, setSel, setCurrentFilePath, pile, currentFilePath, nodes, runEnCours, tenue,
}: OptionsHistorique) {
  const { t } = useI18n();
  const pilesRef = useRef<PilesHistorique<any, any>>(pilesVides());
  // LES DEUX PILES TIENNENT LES URL DE MÉDIAS DE LEURS INSTANTANÉS : Ctrl+Z et Ctrl+Y doivent rendre
  // des lecteurs qui jouent. Une entrée sortie au-delà du plafond, ou effacée par une action neuve,
  // lâche les siennes. Un instantané ne change plus après sa prise : ses adresses se relèvent une
  // fois, à sa première lecture. Voir `ui/urls-medias.ts`.
  useRacineDesUrls("historique", () =>
    [...pilesRef.current.annulation, ...pilesRef.current.retablissement].map(urlsDUnFige));
  // LA NAVIGATION ET LE FICHIER DE L'INSTANT, que Ctrl+Z photographie pour Ctrl+Y. Ils arrivent
  // en valeurs, et les gestes ci-dessous ne changent pas d'identité à chaque rendu.
  const pileRef = useRef(pile);
  pileRef.current = pile;
  const cheminRef = useRef(currentFilePath);
  cheminRef.current = currentFilePath;
  // LE BALAYAGE VIT ICI, avec ce qu'il lit d'autre : le canevas, le graphe racine et la navigation,
  // que ce crochet photographie déjà. Appelé depuis `App.tsx`, avec son import, il le portait à 401
  // lignes de code, une de plus que la norme.
  useBalayageDesUrls(nodes, grapheRacineRef, pileRef);
  // QUI DOIT SAVOIR QU'UNE ENTRÉE REND UN AUTRE FICHIER : la sauvegarde automatique, qui en reprend ce
  // qu'elle savait (D58-A). Voir `fichiersQuittes` de `ui/ouvrir-par-dessus.ts`.
  const fichierRenduRef = useRef<((chemin: string | null) => void) | null>(null);

  // Instantané avant une action annulable. `contexte` n'est passé que par les actions qui
  // changent aussi la navigation dans les méta-composants ou le fichier ouvert — vider le
  // canevas. La copie garde les fichiers chargés par référence (voir ui/historique.ts).
  // LA PROFONDEUR SUIT LE BUDGET MÉMOIRE (pièce C2) : 50 sur une machine courante, chaque état tenant
  // les adresses de ses médias. Lue à chaque action, elle vaut dès que la configuration est reçue.
  // CHAQUE INSTANTANÉ DIT SON NIVEAU, et `metas` les outils que l'action retire du catalogue.
  const pushHistorique = useCallback((contexte?: ContexteHistorique<any, any>, metas?: readonly MetaComposant[]) => {
    // PENDANT QU'UN GRAPHE EN REMPLACE UN AUTRE, aucun pas : il ne dirait pas de quel fichier il vient, et Ctrl+Z rendrait
    // l'ancien graphe sous le fichier ouvert, où le battement l'écrirait. L'ouverture a déjà pris le sien.
    if (tenue?.seRemplace()) return;
    const suite = { niveau: pileRef.current, ...(metas ? { metas } : {}) };
    noterAction(pilesRef.current, instantane(noeudsRef.current, aretesRef.current, contexte, suite), budgetCourant().profondeurHistorique);
  }, []);

  /**
   * Va au niveau de méta d'où vient cette entrée, et rend ce que le canevas y montre ; `null` si l'on ne
   * peut plus s'y rendre, un outil ayant quitté le catalogue depuis.
   *
   * L'ENTRÉE NE SE POSE JAMAIS SUR LE GRAPHE D'UN AUTRE NIVEAU. On a pu ouvrir un outil, ou en sortir, depuis
   * l'action : le canevas montre alors un autre graphe, que l'entrée remplacerait sous la navigation en
   * place. Relevé par la revue du 2026-12-24 : l'atelier s'écrivait ainsi dans l'outil, au battement suivant
   * ou en en sortant, et son contenu était perdu. Ce que le canevas montre se range donc d'abord, comme par
   * le double-clic et le fil d'Ariane, puis le graphe du niveau de l'entrée est repris ; c'est lui que le
   * pas compare, photographie pour l'autre pile, et remplace.
   *
   * UNE ENTRÉE QUI PORTE SON CONTEXTE S'Y REND D'ELLE-MÊME, avec l'atelier et le fichier qu'elle rend.
   */
  const rejoindre = useCallback((entree: EntreeHistorique<any, any>): Affiche | null => {
    const ici = { nodes: noeudsRef.current, edges: aretesRef.current, niveau: pileRef.current };
    const niveau = [...(entree.contexte?.pile ?? entree.niveau ?? ici.niveau)];
    if (memeNiveau(niveau, ici.niveau)) return ici;
    rangerLeNiveau(ici.niveau, ici, grapheRacineRef);
    if (entree.contexte) return ici;
    const la = grapheDuNiveau(niveau, grapheRacineRef);
    if (!la) return null;
    // LES RÉFÉRENCES SUIVENT TOUT DE SUITE : la remise à zéro qui vient lit le graphe par elles.
    noeudsRef.current = la.nodes;
    aretesRef.current = la.edges;
    pileRef.current = niveau;
    setPile(niveau);
    envoyer({ genre: "oublier", ids: "tout" });
    return { ...la, niveau };
  }, [setPile, envoyer]);

  /** Pose une entrée de l'une ou l'autre pile à la place de ce que le canevas montre. */
  const poser = useCallback((prev: EntreeHistorique<any, any>, ici: Affiche) => {
    // CE QUE L'ENTRÉE CHANGE SE LIT AVANT DE LA POSER, sur le graphe qu'elle remplace : voir
    // `ceQueChangeLaPose`. Une entrée dont le contexte change de niveau de méta ne se compare pas au
    // canevas, qui montre un autre graphe : elle seule abandonne encore le graphe entier.
    const niveau = prev.contexte?.pile ?? ici.niveau;
    const touches = memeNiveau(niveau, ici.niveau) ? ceQueChangeLaPose(ici, prev) : null;
    // LES OUTILS QUE L'ACTION AVAIT RETIRÉS DU CATALOGUE Y REVIENNENT AVANT LEURS NŒUDS, sans quoi ceux-ci
    // reparaîtraient sous un identifiant brut, sans un port.
    for (const m of prev.metas ?? []) if (!trouverMeta(m.id)) enregistrerMeta(m);
    setNodes(prev.nodes.map((n: any) => ({ ...n, data: { ...n.data } })));
    setEdges(prev.edges);
    if (prev.contexte) {
      grapheRacineRef.current = prev.contexte.racine
        ? { nodes: prev.contexte.racine.nodes.map((n: any) => ({ ...n, data: { ...n.data } })), edges: prev.contexte.racine.edges }
        : null;
      setPile(prev.contexte.pile);
      if (prev.contexte.cheminFichier !== cheminRef.current) fichierRenduRef.current?.(prev.contexte.cheminFichier);
      setCurrentFilePath(prev.contexte.cheminFichier);
    }
    setSel(null);
    // CE QUI CHANGE EST REMIS À ZÉRO, AVAL COMPRIS, ET RIEN D'AUTRE. La passe qui exécute l'un de ces
    // nœuds est coupée, et celui qu'elle calculait dit « Arrêté avant la fin », s'il n'est pas lui-même
    // remis à zéro ; celle qui n'en exécute aucun continue, et ce qu'elle rend s'affiche et reste au
    // cache. Le graphe entier était déclaré abandonné. Mesuré dans l'application le 2026-12-12, sur un
    // PGHI d'une trentaine de secondes : un commentaire supprimé puis rendu par Ctrl+Z laissait le
    // calcul tourner encore 34,9 s, puis le PGHI revenait « En attente », sans résultat ni message.
    if (!touches) envoyer({ genre: "oublier", ids: "tout", grapheAbandonne: true });
    else if (touches.size > 0) remettreAZero(touches);
    // CE QUE L'ANNULATION ABANDONNE S'OUBLIE AUSSI. Les résultats et les statuts vivent hors du
    // tableau des nœuds, et remettre un graphe d'avant les laissait en place : un nœud du graphe
    // annulé gardait son entrée, qu'un nœud neuf portant le même identifiant retrouvait ensuite.
    // Voir `ui/oubli-noeuds.ts`. DANS UN OUTIL, L'ATELIER MIS DE CÔTÉ GARDE LES SIENS : seule une entrée
    // qui portait son contexte le comptait, et tout autre Ctrl+Z les effaçait.
    oublierNoeuds([...idsDe(prev.nodes), ...(niveau.length > 0 ? idsDe(grapheRacineRef.current?.nodes) : [])]);
  }, [setNodes, setEdges, setPile, remettreAZero]);

  /**
   * Un pas dans l'historique : `pile` est celle dont l'entrée sort, `prendre` ce qui l'en sort.
   *
   * PENDANT UN FILM DE L'APPLICATION, RIEN NE SE DÉFAIT : le canevas est son décor, et il repose à la fin
   * le graphe de son départ. Le pas serait perdu, et un changement de niveau lui ferait reposer l'atelier
   * dans un outil. Voir `ui/graphe-mis-de-cote.ts`.
   */
  const faireUnPas = useCallback((pile: "annulation" | "retablissement", prendre: typeof annuler) => {
    if (grapheMisDeCote() || tenue?.seRemplace()) return;
    const entrees = pilesRef.current[pile];
    let ici: Affiche | null = null;
    // UNE ENTRÉE DONT LE NIVEAU N'EXISTE PLUS SE JETTE, et la suivante répond à sa place.
    while (entrees.length > 0 && !(ici = rejoindre(entrees[entrees.length - 1]))) entrees.pop();
    if (!ici) return;
    const { nodes: noeuds, edges: aretes, niveau } = ici;
    const entree = prendre<any, any>(pilesRef.current, (avecContexte) => instantane(noeuds, aretes,
      avecContexte ? { pile: niveau, racine: grapheRacineRef.current, cheminFichier: cheminRef.current } : undefined, { niveau }));
    if (entree) poser(entree, ici);
  }, [rejoindre, poser]);

  // LES GESTES NE SE RÉ-ATTACHENT PLUS. Un instantané perdait ceux que les nœuds portaient, et l'on
  // les recopiait sur chaque nœud rendu, faute de quoi ses boutons restaient sans effet ; Ctrl+Z
  // attendait donc qu'ils existent pour poser quoi que ce soit. Ils viennent désormais du contexte de
  // `ui/gestes-noeud.ts`, et un nœud rendu les a d'office.
  const undo = useCallback(() => faireUnPas("annulation", annuler), [faireUnPas]);
  const redo = useCallback(() => faireUnPas("retablissement", retablir), [faireUnPas]);

  // Un seul onglet wf-1. Le bouton × vide le canevas — et Ctrl+Z le rend.
  //
  // Il vidait sans confirmation et sans passer par l'historique : un clic à côté de
  // « Sauvegarder » perdait le graphe entier, sans recours. L'instantané emporte aussi la
  // navigation dans les méta-composants et le fichier ouvert, que le ✕ remet à zéro :
  // vidé depuis l'intérieur d'un méta, le canevas revient au même endroit, avec son
  // graphe racine. Un canevas déjà vide n'ajoute rien à l'historique.
  //
  // CE QUE CTRL+Z REND, ET CE QU'IL NE REND PAS. Les nœuds, les arêtes, la navigation et le
  // fichier, et les médias posés sur les nœuds : leurs URL sont tenues par l'entrée
  // d'historique, et le registre de `ui/urls-medias.ts` ne les révoque pas tant qu'elle vit.
  // Les RÉSULTATS, eux, ne sont pas dans l'historique : ils sont oubliés plus bas, leurs URL
  // révoquées, et le run suivant les refait. Ce commentaire disait le contraire, d'avant le
  // magasin des résultats.
  //
  // ET PENDANT UN RUN, IL DEMANDE : vider le canevas abandonne l'exécution en cours, et Ctrl+Z ne
  // rend pas ses résultats. Demandé par Fabien le 2026-12-13, une alerte qui conseille de
  // sauvegarder d'abord ; renoncer ne touche à rien.
  //
  // LA QUESTION N'ARRÊTE PLUS LA PAGE (D41-A) : le vidage qui la suit est le dernier rendu, lu par
  // `viderRef`, et non celui du clic. Sans run, rien n'est demandé, et le vidage reste immédiat.
  const fermerOnglet = useCallback(async (id: string) => {
    void id;
    if (noeudsRef.current.length === 0 && pile.length === 0) return;
    if (runEnCours?.() && !(await demander(t("workflow.viderPendantRun")))) return;
    viderRef.current();
  }, [pile, runEnCours, t]);
  const vider = useCallback(() => {
    pushHistorique({ pile, racine: grapheRacineRef.current, cheminFichier: currentFilePath });
    setNodes([]);
    setEdges([]);
    envoyer({ genre: "oublier", ids: "tout", grapheAbandonne: true });
    setSel(null);
    setPile([]);
    grapheRacineRef.current = null;
    setCurrentFilePath(null);
    // LE GRAPHE EST ABANDONNÉ, DONC SES RÉSULTATS AUSSI. Sans cette ligne, un composant posé
    // ensuite sur le canevas vide reprenait l'identifiant « noeud-1 » et, avec lui, le lecteur, le
    // niveau et le message du workflow effacé, marqué « terminé » sans avoir tourné. Relevé par
    // Fabien, reproduit, et explique dans `ui/oubli-noeuds.ts`.
    oublierNoeuds([]);
  }, [setNodes, setEdges, pushHistorique, pile, currentFilePath]);
  const viderRef = useRef(vider);
  viderRef.current = vider;

  // Détacher le projet de son fichier SANS toucher au canevas : l'équivalent d'un
  // « nouveau projet » qui garde le graphe. Le nom disparaît de la barre d'outils,
  // l'auto-save toutes les 30 s s'arrête — c'est le but : plus rien n'est écrit dans
  // l'ancien fichier — et le prochain Ctrl+S redemande où enregistrer. Annulable, comme
  // le vidage : l'instantané ne garde que le chemin, les nœuds ne bougeant pas.
  const detacherFichier = useCallback(() => {
    if (!currentFilePath) return;
    pushHistorique({ pile, racine: grapheRacineRef.current, cheminFichier: currentFilePath });
    setCurrentFilePath(null);
  }, [currentFilePath, pushHistorique, pile]);

  // L'OUVERTURE D'UN AUTRE PROJET EST UN PAS DE L'HISTORIQUE, QUI PORTE LE FICHIER (D58-A, décidé par Fabien
  // le 2026-12-14), comme vider et détacher. Mesuré : Ctrl+Z rendait le graphe d'avant sous le fichier ouvert,
  // et le battement suivant l'écrivait dedans. Le fichier est celui que la persistance tient à l'instant :
  // un « Enregistrer sous » qui vient de précéder l'ouverture n'a pas encore été rendu.
  const retenirAvantOuverture = useCallback((cheminFichier: string | null) =>
    pushHistorique({ pile: pileRef.current, racine: grapheRacineRef.current, cheminFichier }), [pushHistorique]);
  const brancherFichierRendu = useCallback((f: (chemin: string | null) => void) => {
    fichierRenduRef.current = f;
    return () => { if (fichierRenduRef.current === f) fichierRenduRef.current = null; };
  }, []);

  return { pushHistorique, undo, redo, fermerOnglet, detacherFichier, retenirAvantOuverture, brancherFichierRendu };
}
