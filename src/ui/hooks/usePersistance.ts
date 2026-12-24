// ui/hooks/usePersistance.ts — Export / import du workflow (JSON) + méta-composants.
// Extrait d'App.tsx à l'identique (comportement inchangé). Le hook reçoit l'état
// et les setters dont il a besoin et renvoie { exporter, importer }.
// Ce qu'un projet écrit, fichier et en-cours, se construit dans `ui/projet-a-ecrire.ts`, et où il
// s'écrit dans `ui/ecriture-projet.ts` ; le journal de session vit dans
// `hooks/useJournalDeSession.ts`, et l'import dans `hooks/useImportProjet.ts`.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction, MutableRefObject } from "react";
import type { EnvoiDuCache } from "../moteur";
import type { Edge, Viewport } from "@xyflow/react";
import { projetAEcrire } from "../projet-a-ecrire";
import { grapheMisDeCote } from "../graphe-mis-de-cote";
import { ecrireParLePont, telechargerProjet } from "../ecriture-projet";
import { useJournalDeSession } from "./useJournalDeSession";
import { useImportProjet } from "./useImportProjet";
import { memeFichier, rouvrirPerdrait } from "../rouvrir-le-projet";
import { fichiersQuittes, laisserLeGraphe, POUR_FERMER, type Demander, type GrapheQuitte } from "../ouvrir-par-dessus";
import { useI18n } from "../../i18n";
import { contenuEtRendu, decisionSauvegardeAuto, enCoursMarque, type DecisionSauvegarde, type DejaEcrit } from "../sauvegarde-auto";
import { demarrage, ecrireEncours, ecrireEncoursPropre } from "../fenetre";
import { changeSurLeDisque, empreinteDeLEnCours, empreinteTexte } from "../fichier-change-ailleurs";
import { repriseDuFichier } from "../fichier-coupe";
import { tenueDuFichier, type TenueDuFichier } from "../fichier-tenu";
import { messageDuRefus, SANS_CREER_DOSSIER } from "../dossier-du-projet";
import { exporterPaquet } from "../paquet/exporter-paquet";
import { metasEmployes, tousLesMetas, type NoeudG } from "../../core";
import { registreUI } from "../registre-actif";
import { alerter } from "../boite-attic";

// Typage volontairement souple (les nœuds portent un `data` à index-signature et
// le code d'import d'origine manipulait déjà tout en `any`) : le hook est extrait
// à l'identique, sans resserrer les types au passage.
type NoeudAtelier = any;
type GrapheRacine = { nodes: NoeudAtelier[]; edges: Edge[] } | null;

export interface OptionsPersistance {
  nodes: NoeudAtelier[];
  edges: Edge[];
  setNodes: Dispatch<SetStateAction<NoeudAtelier[]>>;
  setEdges: Dispatch<SetStateAction<NoeudAtelier[]>>;
  rfInstance: any;
  repertoire: string;
  sauvegarderContexteCourant: () => void;
  grapheRacineRef: MutableRefObject<GrapheRacine>;
  setPile: (p: { metaId: string; nom: string; nomEn?: string }[]) => void;
  /** Où l'import dépose la vue du fichier, pour le recadrage que sa remise à zéro de la pile déclenche. */
  vueAPoserRef: MutableRefObject<Viewport | null>;
  reinitialiserNoeud: (id: string) => void;
  supprimerNoeud: (ids: string | string[]) => void;
  lancerRef: MutableRefObject<any>;
  envoyer: EnvoiDuCache;
  currentFilePath: string | null;
  setCurrentFilePath: (path: string | null) => void;
  /**
   * Levé par qui vient de poser un graphe que son fichier porte déjà : l'import ici, et la séance
   * reprise dans `hooks/useEnCours.ts`. Le premier rendu qui porte ce graphe le note comme déjà écrit.
   */
  ouvertureANoterRef: MutableRefObject<boolean>;
  /** Vrai si une exécution tourne : l'import le lit avant d'abandonner le graphe ouvert. */
  runEnCours?: () => boolean;
  /** L'interrupteur de la sauvegarde automatique : coupée, l'ouverture n'écrit pas le fichier quitté (D56-A). */
  sauvegardeAutoActive?: boolean;
  /** Le pas d'historique d'une ouverture, avec le fichier quitté (D58-A) : voir `hooks/useHistorique.ts`. */
  retenirAvantOuverture?: (cheminFichier: string | null) => void;
  /** Où l'historique dit qu'une entrée rend un autre fichier (D58-A) ; rend le débranchement. */
  brancherFichierRendu?: (f: (chemin: string | null) => void) => () => void;
  /** Le graphe et le fichier que la fenêtre tient, partagés avec la reprise de la séance et l'historique : `ui/fichier-tenu.ts`. */
  tenue?: TenueDuFichier;
}

export function usePersistance(o: OptionsPersistance) {
  const { t } = useI18n();
  // Référence stable vers le fichier courant pour éviter les stale closures
  // dans les raccourcis clavier / callbacks de la barre d'outils.
  const currentFilePathRef = useRef(o.currentFilePath);
  // Ce que le fichier courant porte déjà, écrit en dernier ou ouvert : la sauvegarde automatique
  // s'abstient quand rien n'a bougé, pour ne pas réécrire le même fichier toutes les trente secondes.
  const dejaEcritRef = useRef<DejaEcrit | null>(null);
  /** Le fichier dont la sauvegarde automatique a déjà signalé un refus : on ne le redit pas. */
  const echecSignaleRef = useRef<string | null>(null);
  // ═══ CE QUE LE DISQUE PORTAIT QUAND CETTE FENÊTRE L'A LU OU ÉCRIT EN DERNIER (D20-A) ═══
  //
  // Son empreinte, et non le contenu de `dejaEcritRef` : celui-ci est le graphe tel qu'Attic le
  // réécrirait, et un fichier qu'Attic n'a pas écrit lui-même n'y ressemble pas octet pour octet.
  // Avant d'écrire le fichier courant, on le relit : s'il ne porte plus cela, quelqu'un d'autre l'a
  // écrit, et rien ne s'écrit. Voir `ui/fichier-change-ailleurs.ts`. LA SÉANCE REPRISE la retrouve
  // dans l'en-cours, où chaque écriture de l'en-cours la range.
  const empreinteDisqueRef = useRef<string | null>(null);
  const empreinteRepriseRef = useRef(false);
  if (!empreinteRepriseRef.current) {
    empreinteRepriseRef.current = true;
    const d = demarrage();
    empreinteDisqueRef.current = empreinteDeLEnCours(d.encours, d.fichier);
  }
  // LE FICHIER QUE LA SÉANCE REPREND, RELU UNE FOIS AU PREMIER BATTEMENT (D66-A) : illisible, il se
  // réécrit depuis elle. Voir `ui/fichier-coupe.ts`.
  const [reprise] = useState(() => repriseDuFichier(demarrage().fichier));
  const direReecrit = (chemin: string | null) => {
    if (reprise.reecrit(chemin)) void alerter(t("persistance.fichierCoupe.reecrit").replace("{chemin}", String(chemin)));
  };
  /** Le fichier qui a changé ailleurs, et que cette fenêtre n'écrit plus tant qu'on n'a pas choisi. */
  const [conflit, setConflit] = useState<string | null>(null);
  const conflitRef = useRef<string | null>(null);
  const poserConflit = useCallback((chemin: string | null) => { conflitRef.current = chemin; setConflit(chemin); }, []);
  /** L'en-cours emporte l'empreinte du fichier qu'il nomme. */
  const avecEmpreinte = useCallback(<T extends object>(encours: T): T =>
    (currentFilePathRef.current && empreinteDisqueRef.current ? { ...encours, empreinteDisque: empreinteDisqueRef.current } : encours), []);
  // UNE ÉCRITURE NE PARLE QUE DU GRAPHE D'OÙ ELLE EST PARTIE : après chaque attente, elle demande si la
  // fenêtre le tient encore. Voir `ui/fichier-tenu.ts`.
  const [propre] = useState(tenueDuFichier), tenue = o.tenue ?? propre;
  /** Ce qui dira l'ouverture finie, au rendu qui la montre. Voir `remplacer`, plus bas. */
  const ouvertureARendreRef = useRef<(() => void) | null>(null);
  // CE QUE LA SAUVEGARDE SAIT DES FICHIERS QUITTÉS, pour Ctrl+Z qui les rend : voir `ui/ouvrir-par-dessus.ts`.
  const quittesRef = useRef(fichiersQuittes());
  /** Une écriture finie après que la fenêtre a quitté ce fichier : ce que le disque porte se garde avec lui. */
  const noterApresCoup = useCallback((chemin: string, json: string) => {
    if (chemin === currentFilePathRef.current && !tenue.seRemplace()) return;
    quittesRef.current.retenir(chemin, { empreinte: empreinteTexte(json), deja: contenuEtRendu(json) });
  }, [tenue]);
  useEffect(() => {
    if (currentFilePathRef.current !== o.currentFilePath) tenue.quitter();
    currentFilePathRef.current = o.currentFilePath;
    // UN AUTRE FICHIER N'EST PAS EN CONFLIT : détaché, ou remplacé par « Enregistrer sous ».
    if (conflitRef.current && conflitRef.current !== o.currentFilePath) poserConflit(null);
    // ET LE PRINCIPAL SAIT QUEL FICHIER CETTE FENÊTRE TIENT, pour ne pas le rouvrir dans une autre
    // (D20-B). Voir `electron/fichiers-ouverts.cjs`.
    window.api?.noterFichierCourant?.(o.currentFilePath);
  }, [o.currentFilePath, poserConflit, tenue]);

  const buildExportData = useCallback(() => {
    o.sauvegarderContexteCourant();
    // PENDANT UN FILM, ON ÉCRIT LE GRAPHE QU'IL A MIS DE CÔTÉ, ET SA VUE, et non le décor du canevas
    // (D33-B) : voir `ui/graphe-mis-de-cote.ts`.
    const deCote = grapheMisDeCote();
    const racine = o.grapheRacineRef.current ?? deCote ?? { nodes: o.nodes, edges: o.edges };
    return projetAEcrire(racine, () => (deCote ? deCote.vue : o.rfInstance?.getViewport()));
  }, [o]);

  /** Sauvegarde "classique" : écrit dans le fichier courant si connu, sinon demande. */
  const sauvegarder = useCallback(async (forceDialog = false) => {
    if (tenue.seRemplace()) return;
    const tientEncore = tenue.prendre();
    const currentFilePath = currentFilePathRef.current;
    console.log("[persistance] sauvegarder called forceDialog=", forceDialog, "currentFilePath=", currentFilePath);
    const { json, encours } = buildExportData();
    const defaultName = currentFilePath ? undefined : `attic-${new Date().toISOString().slice(0, 10)}.json`;
    /** Le fichier que le pont vient d'écrire ; `null` pour un dialogue fermé ou un téléchargement. */
    let ecritDans: string | null = null;

    if (window.api?.sauvegarderFichier) {
      const api = window.api;
      // CTRL+S N'ÉCRASE PAS UN FICHIER CHANGÉ AILLEURS (D20-A) : il montre l'avis qui demande quoi
      // faire. « Enregistrer sous » choisit un fichier par le dialogue, qui demande lui-même avant
      // d'en remplacer un.
      if (currentFilePath && !forceDialog
        && (conflitRef.current === currentFilePath || await changeSurLeDisque(api, currentFilePath, empreinteDisqueRef.current))) {
        console.warn(`[attic] ${currentFilePath} a changé hors de cette fenêtre : il n'est pas écrasé`);
        if (tientEncore()) poserConflit(currentFilePath);
        return;
      }
      // LA CASCADE QUI CHOISIT OÙ ÉCRIRE vit dans `ui/ecriture-projet.ts` : le dialogue, l'écriture
      // directe, le dialogue prérempli d'un refus, l'alerte d'un refus annulé et le repli. Un refus
      // annulé sort ici, avant l'en-cours et le dernier contenu écrit, comme avant.
      const issue = await ecrireParLePont(api, { json, currentFilePath, forceDialog, defaultName, repertoire: o.repertoire, t });
      if (issue.abandon) return;
      const filePath = issue.chemin;
      // LA FENÊTRE A OUVERT AUTRE CHOSE PENDANT L'ÉCRITURE : ce fichier n'est plus le sien, et le reposer
      // ferait écrire dedans, au battement suivant, le projet qu'elle montre.
      if (!tientEncore()) {
        if (filePath) { noterApresCoup(filePath, json); direReecrit(filePath); }
        return;
      }
      if (filePath) {
        if (filePath !== currentFilePath) tenue.quitter();
        o.setCurrentFilePath(filePath);
        // Tout de suite, et non à l'effet du prochain rendu : l'en-cours écrit ci-dessous emporte
        // son fichier, et ce doit être celui qu'on vient de choisir.
        currentFilePathRef.current = filePath;
        ecritDans = filePath;
        console.log(`[attic] Sauvegardé : ${filePath}`);
      }
    } else {
      // Mode web : téléchargement (aucun vrai "fichier courant" possible).
      telechargerProjet(json, defaultName);
    }

    // CE QUI EST TENU POUR ÉCRIT EST CE QUE LE PONT VIENT D'ÉCRIRE. Un dialogue d'enregistrement fermé
    // n'a rien écrit, et son contenu était pourtant tenu pour écrit : la sauvegarde automatique
    // n'écrivait plus ce qui attendait, jusqu'à la modification suivante. Relevé le 2026-12-06, parce
    // que la marque de l'en-cours aurait porté ce faux jusqu'au lancement suivant.
    const ecrit = ecritDans ? contenuEtRendu(json) : null;
    if (ecrit) {
      dejaEcritRef.current = ecrit;
      empreinteDisqueRef.current = empreinteTexte(json);
      poserConflit(null);
      direReecrit(ecritDans);
    }
    // Toujours mettre à jour l'en-cours, avec le fichier de cette fenêtre : voir `ui/fenetre.ts`. Et
    // il dit que ce fichier le porte déjà, pour la séance reprise : voir `enCoursMarque`.
    try {
      ecrireEncours(avecEmpreinte(ecrit ? enCoursMarque(encours, ecrit.contenu, ecritDans, ecrit) : encours), currentFilePathRef.current);
    } catch {}
  }, [o, buildExportData, poserConflit, avecEmpreinte, noterApresCoup, tenue]);

  // CE QU'ON VIENT D'OUVRIR EST DÉJÀ SUR LE DISQUE, ET N'EST DONC PAS À ÉCRIRE. Relevé par la revue
  // du 2026-12-06 : l'import ne disait rien à la sauvegarde automatique, qui comparait le graphe
  // ouvert à ce qu'elle avait écrit AVANT lui. Trente secondes après l'ouverture, ou à la fermeture,
  // elle réécrivait le fichier tel que cette version le comprend, sans que personne y ait touché :
  // un projet d'un format plus récent y perdait ce qu'Attic ne lit pas.
  //
  // LE CONTENU SE RELÈVE AU PREMIER RENDU QUI PORTE LE GRAPHE OUVERT, par le chemin même du
  // battement : ce qu'il écrirait à cet instant est ce que le fichier porte, à sa forme près. CE QUE
  // L'AFFICHAGE POSE, la vue et la taille des nœuds, reste inconnu : il se pose après ce rendu. Voir
  // `contenuEtRendu` et `decisionSauvegardeAuto`.
  //
  // LA SÉANCE REPRISE AU LANCEMENT SUIVANT PASSE PAR LE MÊME DRAPEAU, levé par `hooks/useEnCours.ts`
  // quand l'en-cours dit que son fichier le porte déjà : voir `enCoursMarque`.
  //
  // LE DRAPEAU SE LIT PENDANT LE RENDU, ET NON DANS L'EFFET (N18-A, 2026-12-21). React passe les effets
  // d'un rendu dans une tâche suivante, et une ouverture qui reprenait entre les deux levait le drapeau
  // devant les effets du rendu d'AVANT : ils notaient l'ancien canevas, et le battement réécrivait le
  // fichier ouvert. Un rendu commencé avant l'ouverture l'a lu baissé, et le laisse au suivant.
  const porteLeGrapheOuvert = o.ouvertureANoterRef.current;
  useEffect(() => {
    if (!porteLeGrapheOuvert) return;
    o.ouvertureANoterRef.current = false;
    ouvertureARendreRef.current?.();
    ouvertureARendreRef.current = null;
    dejaEcritRef.current = { contenu: contenuEtRendu(buildExportData().json).contenu };
  });

  /**
   * Sauvegarde automatique : écrit le fichier courant, sans dialogue et sans rien
   * afficher, et seulement s'il y a du nouveau.
   *
   * Elle est séparée de `sauvegarder` parce qu'elle n'a pas le droit d'ouvrir quoi que ce
   * soit : sans fichier courant ou sans écriture directe, `sauvegarder` ouvre un dialogue
   * — en mode web, il déclenche même un téléchargement —, ce qu'un minuteur ne doit
   * jamais provoquer dans le dos de l'utilisateur. Renvoie ce qu'elle a décidé, ce qui
   * rend le comportement observable.
   */
  const sauvegarderAuto = useCallback(async (active = true): Promise<DecisionSauvegarde> => {
    const api = window.api;
    // UN FICHIER REPRIS ILLISIBLE N'EST PAS CHANGÉ AILLEURS (D66-A) : ce que le disque porte devient ce que
    // la fenêtre en connaît, et le battement l'écrit. La bascule coupée, l'avis dit tout de suite que
    // Ctrl+S le réécrit.
    const memeFenetre = tenue.prendre();
    const illisible = await reprise.relire(api, currentFilePathRef.current);
    if (illisible !== null && memeFenetre()) {
      console.warn(`[attic] ${currentFilePathRef.current} est illisible sur le disque : la séance le réécrit`);
      empreinteDisqueRef.current = empreinteTexte(illisible);
      if (!active && reprise.reecrit(currentFilePathRef.current)) {
        void alerter(t("persistance.fichierCoupe.aEnregistrer").replace("{chemin}", String(currentFilePathRef.current)));
      }
    }
    // Coupée : on ne construit même pas l'export, qui parcourt tout le graphe.
    if (!active) return "desactivee";
    if (tenue.seRemplace()) return "fichier-quitte";
    const tientEncore = tenue.prendre();
    const { json, encours } = buildExportData();
    const courant = contenuEtRendu(json);
    const chemin = currentFilePathRef.current;
    // UN EXEMPLE LIVRÉ NE S'ÉCRIT PAS : le pont le dit, et le refuserait de toute façon. Le demander
    // évite l'alerte d'un refus qui n'est pas une panne. Voir `ui/sauvegarde-auto.ts`.
    const exempleLivre = !!chemin && !!(await api?.exempleProtege?.(chemin));
    if (!tientEncore()) return "fichier-quitte";
    const decision = decisionSauvegardeAuto({
      active,
      cheminFichier: chemin,
      ecritureDirecte: !!api?.ecrireFichier,
      json: courant.contenu,
      dernierJson: reprise.aReecrire(chemin) ? undefined : dejaEcritRef.current?.contenu,
      rendu: courant.rendu,
      dernierRendu: dejaEcritRef.current?.rendu,
      exempleLivre,
    });
    // CE QUE L'AFFICHAGE POSE SUR UN FICHIER OUVERT SE RELÈVE ICI, au premier battement qui trouve son
    // contenu intact : la vue et les tailles sont posées depuis longtemps, et une vue déplacée ou une
    // note agrandie s'écriront à partir d'elles.
    if (decision === "inchange" && dejaEcritRef.current) dejaEcritRef.current.rendu = courant.rendu;
    if (decision !== "a-ecrire") return decision;
    // UN FICHIER CHANGÉ AILLEURS NE S'ÉCRASE PAS (D20-A), ni au battement ni à la fermeture : rien ne
    // s'écrit, et l'avis le dit, sans dialogue, jusqu'à ce que la personne choisisse. Voir
    // `ui/fichier-change-ailleurs.ts`.
    const change = conflitRef.current === chemin || await changeSurLeDisque(api, chemin, empreinteDisqueRef.current);
    if (!tientEncore()) return "fichier-quitte";
    if (change) {
      if (conflitRef.current !== chemin) {
        console.warn(`[attic] ${chemin} a changé hors de cette fenêtre : la sauvegarde automatique ne l'écrase pas`);
        poserConflit(chemin);
      }
      // LE GRAPHE DE CETTE FENÊTRE VA DANS L'EN-COURS, faute d'aller dans le fichier. Mesuré dans
      // l'application le 2026-12-13 : sans cela, le dernier geste avant la fermeture était perdu. À la
      // fin de sa poignée de main, le principal détruit la fenêtre, ce qui ne déclenche pas `pagehide`
      // (lu dans la documentation d'Electron, non mesuré), et le journal de session ne vide rien.
      // SANS LA MARQUE D'UN FICHIER À JOUR : la séance reprise voudra l'écrire, et l'empreinte qu'il
      // emporte, celle d'avant le conflit, lui fera retrouver l'avis.
      try { ecrireEncours(avecEmpreinte(encours), chemin); } catch {}
      return "change-ailleurs";
    }
    // SANS RECRÉER SON DOSSIER (D26-A) : un dossier déplacé ou supprimé refuse l'écriture, et le
    // battement suivant réessaie, jusqu'à son retour. Voir `ui/dossier-du-projet.ts`.
    // « a-ecrire » dit le pont présent et le chemin connu : `decisionSauvegardeAuto` a lu les deux.
    const ecrit = await api!.ecrireFichier(chemin!, json, SANS_CREER_DOSSIER);
    // LA FENÊTRE A QUITTÉ CE FICHIER PENDANT L'ÉCRITURE : rien de ce qui suit ne vaut pour celui qu'elle
    // tient. Un refus ne se dit pas non plus : quitter un graphe que son fichier n'a pas a déjà demandé.
    if (!tientEncore()) {
      if (ecrit) { noterApresCoup(chemin!, json); direReecrit(chemin); }
      return "fichier-quitte";
    }
    // UN REFUS N'EST PAS UNE ÉCRITURE : le contenu reste « à écrire », et le battement suivant
    // réessaie. La personne l'apprend une fois par fichier — une alerte toutes les trente
    // secondes rendrait l'application inutilisable, et le silence lui ferait perdre son travail.
    if (!ecrit) {
      // LE GRAPHE VA DANS L'EN-COURS, faute d'aller dans le fichier, comme pour un fichier changé
      // ailleurs, et pour la même raison : à la fermeture, rien d'autre ne garde le dernier geste.
      // AVANT L'ALERTE, que la page ne verra peut-être pas fermer avant celle de la fenêtre. Sans la
      // marque d'un fichier à jour : la séance reprise voudra l'écrire.
      try { ecrireEncours(avecEmpreinte(encours), chemin); } catch {}
      if (echecSignaleRef.current !== chemin) {
        echecSignaleRef.current = chemin;
        // LA VRAIE CAUSE quand c'est le dossier (D27-A), les trois causes générales sinon.
        const cles = { general: "persistance.sauvegardeAutoRefusee", sansDossier: "persistance.sauvegardeAutoSansDossier" };
        void alerter(await messageDuRefus(api, String(chemin), cles, t));
      }
      return "echec";
    }
    echecSignaleRef.current = null;
    dejaEcritRef.current = courant;
    empreinteDisqueRef.current = empreinteTexte(json);
    direReecrit(chemin);
    // L'en-cours suit, avec son fichier : c'est lui qui est relu au démarrage. Et il dit que ce
    // fichier le porte déjà : voir `enCoursMarque`.
    try {
      ecrireEncours(avecEmpreinte(enCoursMarque(encours, courant.contenu, chemin, courant)), chemin);
    } catch {}
    return decision;
  }, [buildExportData, poserConflit, avecEmpreinte, noterApresCoup, tenue]);

  /**
   * Mémorise le graphe tel qu'il est, dans l'en-cours relu au démarrage — sans fichier ni dialogue.
   *
   * C'EST LA CONDITION D'UN RECHARGEMENT SANS PERTE. L'en-cours n'était écrit qu'à l'enregistrement
   * manuel, ou par la sauvegarde automatique quand un fichier est ouvert : recharger la fenêtre
   * aurait donc rendu le graphe du dernier enregistrement, et perdu en silence tout ce qui a été
   * modifié depuis. Rien n'est écrit sur le disque ici, et aucun fichier courant n'est touché.
   */
  const memoriserEncours = useCallback((partage = true): boolean => {
    // Un projet s'ouvre : l'en-cours garde le graphe d'avant, et le journal écrit le suivant dès qu'il est posé.
    if (tenue.seRemplace()) return false;
    try {
      const { json, encours } = buildExportData();
      // L'EN-COURS DIT SI SON FICHIER LE PORTE DÉJÀ, pour que la séance reprise ne le réécrive pas :
      // voir `enCoursMarque`. Le contenu ne se calcule que s'il y a de quoi le comparer.
      const fichier = currentFilePathRef.current;
      const deja = dejaEcritRef.current;
      const marque = avecEmpreinte(enCoursMarque(encours, fichier && deja ? contenuEtRendu(json).contenu : "", fichier, deja));
      // `partage` faux : seule la copie de la fenêtre, l'en-cours partagé étant à une autre.
      (partage ? ecrireEncours : ecrireEncoursPropre)(marque, fichier);
      return true;
    } catch {
      return false;
    }
  }, [buildExportData, avecEmpreinte, tenue]);

  // LE JOURNAL DE SESSION, qui fait survivre le travail en cours à une fermeture, vit dans
  // `hooks/useJournalDeSession.ts`. Il est appelé ici, à la place exacte de son ancien bloc :
  // l'ordre des crochets ne change pas.
  const viderLeJournal = useJournalDeSession(memoriserEncours, o);

  const exporter = useCallback(() => sauvegarder(true), [sauvegarder]);

  /**
   * L'export AVEC LES DONNÉES DU CACHE, en paquet `.attic`, demandé par Fabien le 2026-11-16. Le
   * projet est celui qu'« Exporter » écrirait ; ce qui s'y ajoute et ce qui en est écarté est dit
   * dans `ui/paquet/`. Le fichier courant ne change pas.
   */
  const exporterAvecDonnees = useCallback(async () => {
    if (tenue.seRemplace()) return;
    const { json } = buildExportData();
    const racine = o.grapheRacineRef.current ?? { nodes: o.nodes, edges: o.edges };
    const fiches = new Map(racine.nodes.map((n: NoeudAtelier) => [n.id, String(n.data?.ficheId ?? "")]));
    await exporterPaquet(window.api, {
      // LES OUTILS QUE LE PROJET EMPORTE, ceux-là mêmes que `projetAEcrire` écrit : leurs fichiers partent aussi (H5).
      json, noeuds: racine.nodes, outils: metasEmployes(racine.nodes as unknown as NoeudG[], tousLesMetas()),
      cache: new Map(o.envoyer({ genre: "exporterCache" })), currentFilePath: currentFilePathRef.current,
      jamaisCache: (id) => registreUI().trouverDef(fiches.get(id) ?? "")?.jamaisCache === true,
      repertoire: o.repertoire, t,
    });
  }, [o, buildExportData, t, tenue]);

  // ═══ OUVRIR UN AUTRE PROJET NE PERD PLUS LE GRAPHE À L'ÉCRAN (D56-A, D57-A, D58-A) ═══
  // La règle vit dans `ui/ouvrir-par-dessus.ts`. Ce qu'elle lit d'ici : le fichier courant, ce qu'il porte,
  // et la sauvegarde automatique elle-même, qui écrit le fichier quitté avec toutes ses gardes. CE QUE LA
  // SAUVEGARDE SAIT DU FICHIER QUITTÉ se garde (`quittesRef`), et Ctrl+Z qui le rend le lui rend.
  const etatDuFichier = () => ({ empreinte: empreinteDisqueRef.current, deja: dejaEcritRef.current });
  const brancherFichierRendu = o.brancherFichierRendu;
  useEffect(() => brancherFichierRendu?.((chemin) => {
    tenue.quitter();
    quittesRef.current.retenir(currentFilePathRef.current, etatDuFichier());
    const rendu = quittesRef.current.rendre(chemin);
    currentFilePathRef.current = chemin;
    if (rendu) { empreinteDisqueRef.current = rendu.empreinte; dejaEcritRef.current = rendu.deja; }
  }), [brancherFichierRendu, tenue]);
  const aPerdre = () => {
    const deja = dejaEcritRef.current?.contenu;
    return !deja || contenuEtRendu(buildExportData().json).contenu !== deja;
  };
  /** Le graphe à l'écran, tel qu'une ouverture (D56-A, D57-A) ou une fermeture (D59-A) le laisse. */
  const grapheQuitte = (): GrapheQuitte => ({
    courant: currentFilePathRef.current, aPerdre,
    // UN GRAPHE QU'UN AUTRE REMPLACE DÉJÀ N'EST PLUS À QUITTER, une séance qui se relit n'est pas encore là.
    seRelit: tenue.perdraitEnRoute,
    vide: () => tenue.seRemplace() || (o.grapheRacineRef.current?.nodes ?? o.nodes).length === 0,
    ecrire: () => sauvegarderAuto(o.sauvegardeAutoActive ?? true),
    enregistrerSous: async () => { await sauvegarder(); return !aPerdre(); },
  });
  /** D59-A : la fenêtre part seule ; vrai si son graphe peut partir. Voir `ui/reprise-des-fenetres.ts`. */
  const laisserLaFenetre = (demander: Demander) => laisserLeGraphe(grapheQuitte(), t, demander, POUR_FERMER);

  // L'IMPORT D'UN PROJET, du fichier lu au graphe posé et au rapport de ce qui s'est perdu, vit dans
  // `hooks/useImportProjet.ts`. Il est appelé ici, à la place exacte de son ancien bloc : l'ordre des
  // crochets ne change pas. Il prévient quand il pose son graphe : voir `ouvertureANoterRef`. ET IL
  // DIT CE QUE LE DISQUE PORTAIT, dont l'empreinte devient celle que les écritures suivantes attendent.
  const importer = useImportProjet({
    ...o,
    noterOuverture: (texte?: string) => {
      o.ouvertureANoterRef.current = true;
      empreinteDisqueRef.current = texte === undefined ? null : empreinteTexte(texte);
      poserConflit(null);
    },
    // ROUVRIR SON PROPRE FICHIER PAR-DESSUS DES CHANGEMENTS QU'IL N'A PAS DEMANDE D'ABORD (D53-A) : voir
    // `ui/rouvrir-le-projet.ts`. Ce que ce fichier porte est ce que la sauvegarde automatique compare.
    // Une séance qui se relit n'est pas à l'écran : c'est elle qui dit ce qu'elle porte de plus.
    rouvrirPerdrait: (chemin: string) => (tenue.seRemplace()
      ? tenue.perdraitEnRoute() && memeFichier(chemin, currentFilePathRef.current, window.api?.platform)
      : rouvrirPerdrait(chemin, {
        courant: currentFilePathRef.current, dejaEcrit: dejaEcritRef.current?.contenu,
        contenuActuel: () => contenuEtRendu(buildExportData().json).contenu, plateforme: window.api?.platform,
      })),
    // UN AUTRE PROJET : le fichier courant reçoit d'abord ce qu'il n'a pas, ou l'on demande (D56-A, D57-A).
    // Son propre fichier relève de la question de D53-A, juste au-dessus dans l'import.
    laisserLeGraphe: (chemin: string | null) => (chemin && memeFichier(chemin, currentFilePathRef.current, window.api?.platform)
      ? Promise.resolve(true)
      : laisserLeGraphe(grapheQuitte(), t)),
    avantDeRemplacer: (cheminOuvert: string | null) => {
      quittesRef.current.retenir(currentFilePathRef.current, etatDuFichier());
      quittesRef.current.oublier(cheminOuvert);
      o.retenirAvantOuverture?.(currentFilePathRef.current);
    },
    // LE PROJET EST POSÉ QUAND LE CANEVAS LE MONTRE, et non quand l'import rend la main : entre les deux, le
    // canevas et le fichier courant sont encore ceux d'avant. Une ouverture qui a levé, elle, est finie.
    remplacer: () => {
      const { finir, estLeDernier } = tenue.remplacer();
      return {
        estLeDernier,
        finir: () => {
          // Dépassée par une autre, une ouverture ne finit pas à sa place.
          if (!estLeDernier() || !o.ouvertureANoterRef.current) { finir(); return; }
          ouvertureARendreRef.current?.();
          ouvertureARendreRef.current = finir;
        },
      };
    },
  }, t);

  // ═══ CE QUE L'AVIS D'UN FICHIER CHANGÉ AILLEURS OFFRE (D20-A) ═══
  // Le troisième choix, « Enregistrer sous », est `exporter` : le fichier choisi devient le courant.

  /** Garde le graphe de cette fenêtre : il remplace ce que le disque porte. */
  const ecraserLeFichier = useCallback(async () => {
    const api = window.api;
    const chemin = currentFilePathRef.current;
    if (!chemin || !api?.ecrireFichier || tenue.seRemplace()) return;
    const tientEncore = tenue.prendre();
    const { json, encours } = buildExportData();
    const ecrit = await api.ecrireFichier(chemin, json, SANS_CREER_DOSSIER);
    if (!tientEncore()) {
      if (ecrit) noterApresCoup(chemin, json);
      return;
    }
    // UN REFUS SE DIT, comme pour Ctrl+S : le conflit reste, et rien n'est tenu pour écrit. Le dossier
    // n'est pas recréé (D26-A), et son absence se dit (D27-A) : voir `ui/dossier-du-projet.ts`.
    if (!ecrit) {
      const cles = { general: "persistance.changeAilleurs.refuse", sansDossier: "persistance.changeAilleurs.sansDossier" };
      void alerter(await messageDuRefus(api, chemin, cles, t));
      return;
    }
    const courant = contenuEtRendu(json);
    dejaEcritRef.current = courant;
    empreinteDisqueRef.current = empreinteTexte(json);
    poserConflit(null);
    try { ecrireEncours(avecEmpreinte(enCoursMarque(encours, courant.contenu, chemin, courant)), chemin); } catch {}
  }, [buildExportData, poserConflit, avecEmpreinte, noterApresCoup, t, tenue]);

  /** Abandonne le graphe de cette fenêtre, et rouvre ce que le disque porte. */
  const rechargerLeFichier = useCallback(async () => {
    const api = window.api;
    const chemin = currentFilePathRef.current;
    if (!chemin) return;
    const tientEncore = tenue.prendre();
    const texte = await api?.lireTexte?.(chemin);
    // Un autre projet s'est ouvert pendant la lecture : c'est lui qu'on remplacerait, sans une question.
    if (!tientEncore()) return;
    if (typeof texte !== "string") {
      void alerter(t("persistance.changeAilleurs.illisible").replace("{chemin}", chemin));
      return;
    }
    await importer(undefined, { lu: { chemin, texte } });
  }, [importer, t, tenue]);

  return {
    sauvegarder, sauvegarderAuto, exporter, exporterAvecDonnees, importer, memoriserEncours,
    conflit, ecraserLeFichier, rechargerLeFichier, viderLeJournal, laisserLaFenetre,
  };
}
