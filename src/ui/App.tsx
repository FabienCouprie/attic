// ui/App.tsx — Application principale
import { useRealisateurDemo } from "./demo/useRealisateurDemo";
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import {
  ReactFlow, ReactFlowProvider, Background, Controls, MiniMap,
  useNodesState, useEdgesState,
  type Node, type Edge, type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { trouverMeta, estFrontiere, type AreteG, type NoeudG } from "../core";

const tousLesPlugins = () => registreUI().tousLesPlugins();
import { useI18n } from "../i18n";

import { usePoseGrapheEngendre } from "./hooks/usePoseGrapheEngendre";
import { usePoseDeNoeud } from "./hooks/usePoseDeNoeud";
import { trouverDef } from "./ports-canevas";
import { useEnCours } from "./hooks/useEnCours";
import { useRelanceApresReglage } from "./hooks/useRelanceApresReglage";
import { useChargementMedias } from "./hooks/useChargementMedias";
import { useNotesEtCadres } from "./hooks/useNotesEtCadres";
import { useHistorique } from "./hooks/useHistorique";
import { useDicteeCanevas } from "./hooks/useDicteeCanevas";
import { usePreferencesAtelier } from "./hooks/usePreferencesAtelier";
import { useSoundFont } from "./hooks/useSoundFont";
import { useConnexions } from "./hooks/useConnexions";
import { useCommandesBarre } from "./hooks/useCommandesBarre";
import { refuserPendantUnePrise } from "./ouvrir-pendant-une-prise";
import { BarreMeta } from "./BarreMeta";
import { InspecteurDuCanevas } from "./InspecteurDuCanevas";
import { abandonnerLesCapturesParties, type GrapheAffiche } from "./captures-en-cours";
import { oublierLesPrisesParties } from "./prises-sans-fichier";
import type { NoeudAtelier } from "./noeud-atelier";
import { usePersistance } from "./hooks/usePersistance";
import { refuserPendantUnFilm } from "./graphe-mis-de-cote";
import { useMetaComposants } from "./hooks/useMetaComposants";
import { useExecutionGraphe, useMoteur } from "./hooks/useExecutionGraphe";
import { useRemiseAZero } from "./hooks/useRemiseAZero";
import { useCopierColler } from "./hooks/useCopierColler";
import { definirPrioritaire } from "./priorite";
import { FournisseurDeGestes, useGestesStables } from "./gestes-noeud";
import { FrontiereLocale } from "./FrontiereLocale";
import { RelaisDeChute, useMiseAJourTenue, useRelais } from "./gestes-tenus";
import { AvisFichierChangeAilleurs } from "./AvisFichierChangeAilleurs";
import { AvisPrincipalOccupe } from "./AvisPrincipalOccupe";
import { categorieNoeud, COULEURS_CATEGORIE } from "./AtelierNode";
import { BarreOutils } from "./BarreOutils";
import { Palette } from "./Palette";
import { MenuContextuel } from "./MenuContextuel";
import { useMenuContextuel } from "./hooks/useMenuContextuel";
import { useDepot } from "./hooks/useDepot";
import { useSauvegardeAutomatique } from "./hooks/useSauvegardeAutomatique";
import { useFiletGlissement } from "./hooks/useFiletGlissement";
import { useBulles } from "./hooks/useBulles";
import { useRepliBulles } from "./hooks/useRepliBulles";
import { signatureBulles, synchroniserFichesBulles } from "./fichesBulles";
import { EXEMPLES, fichierDExemple } from "./exemples";
import { nodeTypes as nodeTypesImport, edgeTypes as edgeTypesImport } from "./reactflowTypes";
import "./atelier.css";
import "./theme-violet.css";
import "./theme-plan.css";
import "./avis-change-ailleurs.css";
import "./clavier.css";

import { messagesDesMetasNonRestaures } from "./metasLocaux";
import { useFenetresPartagees } from "./hooks/useFenetresPartagees";
// LE BAC SE POSE EN S'IMPORTANT : sans lui, un nœud installé refuse de s'exécuter, et c'est voulu.
import "./bac-a-sable-noeud";
import { registreUI } from "./registre-actif";
import { demarrage, noterFichierPropre, ouvrirNouvelleFenetre } from "./fenetre";
import { tenueDuFichier } from "./fichier-tenu";
// LE DÉMARRAGE ATTEND LE CATALOGUE, et ne se fait donc plus au chargement de ce module : voir
// `demarrage-atelier.ts`, que `main.tsx` appelle avant de peindre.
import { demarrageAtelier } from "./demarrage-atelier";
import { messageDeLaCopie } from "./copie-du-stockage";
import { alerter } from "./boite-attic";

// Le type d'un nœud du canevas vit dans `ui/noeud-atelier.ts` ; nodeTypes/edgeTypes dans
// `reactflowTypes.ts` (hors du cycle HMR d'App.tsx) pour éviter l'avertissement React Flow #002.

// LA TOUCHE DE SUPPRESSION EST UN TABLEAU CONSTANT, et non `["Delete"]` écrit dans le rendu. React
// Flow suit les touches enfoncées par des écouteurs qu'il repose quand ce tableau change : neuf à
// chaque rendu, il les retirait et les reposait à chaque rendu. MESURÉ le 2026-11-10 : un Ctrl+Z
// après un tournage de la démonstration fait quatre rendus entre l'appui de Z et son relâchement,
// le relâchement tombait entre un retrait et une pose, Z restait « enfoncé », et le Suppr suivant
// ne correspondait plus à la touche seule : il était perdu, le second prenait.
const TOUCHES_SUPPRESSION = ["Delete"];

// ── Application ──

export default function App() {
  return (
    <ReactFlowProvider>
      <Atelier />
    </ReactFlowProvider>
  );
}

function Atelier() {
  const { t, lang } = useI18n();
  const { metasNonRestaures, nbPlugins, copieDu } = demarrageAtelier();
  // Références stables pour React Flow : évite l'avertissement #002 lors des
  // re-rendus / hot-reload, même si le module importé est ré-évalué.
  const nodeTypes = useMemo(() => nodeTypesImport, []);
  const edgeTypes = useMemo(() => edgeTypesImport, []);
  const [nodes, poserNodes, onNodesChange] = useNodesState<NoeudAtelier>([]);
  const [edges, poserEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const rfRef = useRef<HTMLDivElement>(null);
  const pointerDownRef = useRef(false);
  const [sel, poserSel] = useState<NoeudAtelier | null>(null);
  // CE QUE LÈVE UNE MISE À JOUR DU GRAPHE OU DE LA SÉLECTION SE DIT À LA PLACE DU CANEVAS (décision
  // D5-B du 2026-12-13) : elle s'exécute ici, dans le rendu d'`Atelier`, sous aucune frontière locale,
  // et remplaçait l'écran entier. Elle laisse l'état d'avant elle. Voir `ui/gestes-tenus.ts`.
  const relaisCanevas = useRelais("frontiere.canevas");
  const setNodes = useMiseAJourTenue(poserNodes, relaisCanevas.relancer);
  const setEdges = useMiseAJourTenue(poserEdges, relaisCanevas.relancer);
  const setSel = useMiseAJourTenue(poserSel, relaisCanevas.relancer);
  // Navigation dans les méta-composants : pile de contextes (fil d'Ariane).
  // Vide = graphe racine. Chaque niveau = { metaId, nom } du méta ouvert.
  const [pile, setPile] = useState<{ metaId: string; nom: string; nomEn?: string }[]>([]);
  const pileRef = useRef(pile);
  pileRef.current = pile;
  /** La vue d'un projet qu'on vient d'ouvrir, que le recadrage du bas pose au lieu de cadrer. */
  const vueAPoserRef = useRef<Viewport | null>(null);
  const grapheRacineRef = useRef<{ nodes: NoeudAtelier[]; edges: Edge[] } | null>(null);
  const [enExecution, setEnExecution] = useState(false);
  const enExecRef = useRef(false);
  /** Lu par l'import et le vidage du canevas, qui demandent confirmation pendant un run. Stable. */
  const runEnCours = useCallback(() => enExecRef.current, []);
  // ── Les réglages retenus d'une session à l'autre, dans hooks/usePreferencesAtelier.ts ──
  const {
    paletteOuverte, togglePalette, sauvegardeAutoActive, basculerSauvegardeAuto,
    economieMemoire, basculerEconomieMemoire, economieMemoireRef, theme, setTheme, repertoire, changerRepertoire,
  } = usePreferencesAtelier();
  const noeudsRef = useRef(nodes);
  const aretesRef = useRef(edges);
  useEffect(() => {
    noeudsRef.current = nodes;
    aretesRef.current = edges;
    enExecRef.current = enExecution;
  }, [nodes, edges, enExecution]);
  const [rfInstance, setRfInstance] = useState<any>(null);
  const rfInstanceRef = useRef(rfInstance);
  rfInstanceRef.current = rfInstance;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const resumeAudio = useCallback(async () => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume();
    }
  }, []);
  const lancerRef = useRef<any>(null);
  // LE MOTEUR EST CONSTRUIT UNE FOIS PAR LE PONT, avec ses questions et son récepteur, et l'interface ne
  // lui parle que par commandes : `envoyer`. Voir `ui/hooks/useExecutionGraphe.ts` et `ui/moteur/`.
  const pont = useMoteur({
    noeudsRef, aretesRef, enExecRef, setEnExecution, audioCtxRef, economieMemoireRef, pileMetaRef: pileRef, grapheRacineRef, setNodes,
  });
  const envoyer = pont.envoyer;
  const callbacksNoeudRef = useRef<(() => Record<string, (...args: any[]) => any>) | null>(null);

  // LE FICHIER EST À LA FENÊTRE : une fenêtre neuve n'en a pas. Voir `ui/fenetre.ts`.
  const [currentFilePath, setCurrentFilePath] = useState<string | null>(() => demarrage().fichier);
  // CE QUE LA FENÊTRE TIENT, que la reprise de la séance, les ouvertures, les écritures et l'historique se disent.
  const [tenue] = useState(tenueDuFichier);

  // Met à jour le titre de la fenêtre et sa copie quand le fichier courant change. L'en-cours
  // partagé ne le reçoit qu'avec le graphe qui va avec, dans `usePersistance`.
  useEffect(() => {
    noterFichierPropre(currentFilePath);
    document.title = currentFilePath ? `[Attic] ${currentFilePath.split(/[\\/]/).pop() || currentFilePath}` : "Attic";
  }, [currentFilePath]);

  // Avertit (une fois, après le premier rendu) si des méta-composants n'ont pas
  // pu être réinjectés dans le catalogue — sinon leur disparition silencieuse
  // (cf. metasNonRestaures, relevé par `demarrerAtelier`) passe pour une
  // perte de données côté sauvegarde alors que la cause est un plugin renommé
  // ou supprimé depuis. Toujours en stockage (metasLocaux.ts) : rien n'est perdu.
  // Un méta que le registre refuse est dit de même, dans un second message : `ui/metasLocaux.ts`.
  // Avant eux, la copie remise dans un stockage revenu vide (D79-A) : `ui/copie-du-stockage.ts`.
  useEffect(() => {
    for (const message of [...messageDeLaCopie(copieDu), ...messagesDesMetasNonRestaures(metasNonRestaures)]) void alerter(message);
  }, []);

  // ── Le SoundFont global, dans hooks/useSoundFont.ts ──
  const { sf2Nom: sf2NomState, chargerSF2 } = useSoundFont({ repertoire, envoyer, enExecution });
  // ── Remises à zéro et geste des zones, dans hooks/useRemiseAZero.ts ──
  // Les règles de ce qui s'efface vivent dans core/cycle-de-vie.ts ; ce fichier n'en écrit aucune.
  // Avant l'historique, qui remet à zéro ce que Ctrl+Z et Ctrl+Y changent.
  const { reinitialiserNoeud, reinitialiserPourReglage, reinitialiserTout, changerZones, reinitialiserApresHistorique } =
    useRemiseAZero({ noeudsRef, aretesRef, envoyer, setNodes });
  // ── Historique, Ctrl+Z et Ctrl+Y, vidage du canevas et fichier détaché, dans hooks/useHistorique.ts ;
  // et le balayage des URL de médias qu'il tient avec le canevas, dans hooks/useUrlsMedias.ts ──
  const { pushHistorique, undo, redo, fermerOnglet, detacherFichier, retenirAvantOuverture, brancherFichierRendu } = useHistorique({
    noeudsRef, aretesRef, grapheRacineRef, envoyer, remettreAZero: reinitialiserApresHistorique,
    setNodes, setEdges, setPile, setSel, setCurrentFilePath, pile, currentFilePath, nodes,
    runEnCours, tenue,
  });

  // LA PRIORITÉ N'EST PLUS RECOPIÉE DANS LES NŒUDS : elle vit dans `ui/priorite.ts`, et seul le bouton
  // des deux nœuds concernés se redessine. Un effet réécrivait ici le `data` de tous les nœuds, deux
  // fois par ▶.

  // Recadre la vue à chaque navigation dans/hors d'un méta-composant.
  //
  // SAUF QUAND UN PROJET VIENT D'ÊTRE OUVERT AVEC SA VUE. L'import remet la pile à zéro, ce qui
  // déclenche cet effet, et le recadrage écrasait la vue que le fichier porte : elle n'avait jamais
  // été rendue, depuis la première version. Relevé le 2026-11-08 par
  // `tests-e2e/persistance-aller-retour.spec.ts` : une vue `{ x: 40, y: 80, zoom: 0.75 }` ouverte
  // revenait `{ x: -4, y: 300.75, zoom: 0.5 }`. L'import dépose donc la vue lue dans `vueAPoserRef`
  // avant de remettre la pile à zéro, et ce recadrage-ci la pose. Un fichier sans vue est cadré.
  useEffect(() => {
    const t = setTimeout(() => {
      const vue = vueAPoserRef.current;
      vueAPoserRef.current = null;
      if (vue) rfInstance?.setViewport?.(vue); else rfInstance?.fitView?.({ duration: 200, padding: 0.2 });
    }, 60);
    return () => clearTimeout(t);
  }, [pile, rfInstance]);

  const [pluginsVersion, setPluginsVersion] = useState(0);
  const plugins = useMemo(() => tousLesPlugins(), [pluginsVersion]);

  // ── Chargement automatique de l'en-cours sauvegardé, dans hooks/useEnCours.ts ──
  // Le drapeau dit à `usePersistance` qu'un graphe vient d'être posé et que son fichier le porte déjà.
  const ouvertureANoterRef = useRef(false);
  useEnCours({ pluginsVersion, rfInstance, setNodes, setEdges, ouvertureANoterRef, tenue, detacherLeFichier: () => setCurrentFilePath(null) });

  // ── Exécution du graphe, dans hooks/useExecutionGraphe.ts : lancer et arrêter ──
  const poserGrapheEngendre = usePoseGrapheEngendre({ noeudsRef, aretesRef, setNodes, setEdges, pushHistorique, lang });
  const { lancer, arreter } = useExecutionGraphe({
    pont, repertoire,
    // La pose d'un graphe demandé par un composant, dans hooks/usePoseGrapheEngendre.ts.
    onGrapheGenere: poserGrapheEngendre,
    onNodeInstalle: () => {
      setPluginsVersion((v) => v + 1);
    },
  });
  lancerRef.current = lancer;

  // ── Relance après un réglage, dans hooks/useRelanceApresReglage.ts ──
  const { perimerEtRelancer, changerReglage } = useRelanceApresReglage({
    noeudsRef, lancerRef, envoyer, reinitialiserPourReglage, setNodes,
  });

  // La démonstration filmée : le scénario joué dans la vraie interface (cf. ui/demo/).
  const { calque: calqueDemo } = useRealisateurDemo({
    noeudsRef, aretesRef, setNodes, setEdges, rfInstanceRef, setSel, lancerRef, audioCtxRef, resumeAudio,
  });

  // ── Suppression d'un nœud : sa remise à zéro et celle de son aval, puis son retrait du graphe ──
  const supprimerNoeud = useCallback((ids: string | string[], opts: { filterNodes?: boolean } = {}) => {
    const idArr = Array.isArray(ids) ? ids : [ids];
    if (idArr.length === 0) return;
    // LA REMISE À ZÉRO RÉVOQUE LES URL DES RÉSULTATS, par la seule règle du cœur (`urlsARevoquer` de
    // `core/cycle-de-vie.ts`), premier niveau et canaux compris. Ce fichier en avait une seconde, qui
    // ne voyait que le premier niveau. Mesuré le 2026-11-19 avant de la retirer, par la touche Suppr,
    // le chemin où React Flow retire lui-même le nœud : l'URL du MP3, posée dans le canal
    // `affichage`, était déjà révoquée, ce que cette boucle ne pouvait pas faire. Les fichiers
    // d'entrée ne sont pas des résultats et restent intacts, ce qui garde l'annulation utilisable.
    for (const id of idArr) {
      reinitialiserNoeud(id);
    }
    // Retirer les nœuds et les arêtes du graphe (sauf si React Flow l'a déjà fait,
    // par exemple via la touche Delete).
    if (opts.filterNodes !== false) {
      setNodes((nds) => nds.filter((n) => !idArr.includes(n.id)));
    }
    setEdges((eds) => eds.filter((e) => !idArr.includes(e.source) && !idArr.includes(e.target)));
    setSel((prev) => prev && idArr.includes(prev.id) ? null : prev);
  }, [reinitialiserNoeud, setNodes, setEdges]);

  // Ce que les fenêtres ouvertes se partagent : métas et nœuds installés, et le refus de supprimer
  // un méta qu'une autre emploie. Voir `hooks/useFenetresPartagees.ts`.
  const { supprimerMetaDuCatalogue } = useFenetresPartagees({
    noeudsRef, grapheRacineRef, pileRef, setNodes, setPluginsVersion, pushHistorique, supprimerNoeud, t, lang });

  const { chargerMedia, changerEnregistrement, changerCaptureMidi, ouvrirUnePrise, chargerIR, chargerPatchPd, chargerModele, retirerFichier, poserFichierLocal } =
    useChargementMedias({ envoyer, setNodes, reinitialiserNoeud, repertoire });
  // UNE PRISE DONT LE NŒUD A QUITTÉ LE GRAPHE EST ABANDONNÉE : rien ne la montrerait plus, et le micro
  // resterait ouvert. Changer de niveau de méta n'en abandonne aucune. Voir `captures-en-cours.ts`.
  const grapheAfficheRef = useRef<GrapheAffiche | null>(null);
  useEffect(() => {
    const apres = { ids: new Set(nodes.map((n) => n.id)), niveau: pile.map((p) => p.metaId).join("/") };
    abandonnerLesCapturesParties(grapheAfficheRef.current, apres);
    // Et la prise qu'aucun fichier ne garde : le départ ne la proposera plus (D50-A).
    oublierLesPrisesParties(grapheAfficheRef.current, apres);
    grapheAfficheRef.current = apres;
  }, [nodes, pile]);

  // LES GESTES OFFERTS À CHAQUE NŒUD, par le contexte de `ui/gestes-noeud.ts` et par lui seul : ils
  // étaient recopiés dans le `data` de chaque nœud en quatorze endroits, et ne le sont plus nulle part.
  const callbacksNoeud = useCallback(() => ({
    onSupprimerNoeud: (nid: string) => {
      pushHistorique();
      supprimerNoeud(nid);
    },
    onReinitialiser: (nid: string) => reinitialiserNoeud(nid),
    onDefinirPrioritaire: (nid: string) => { definirPrioritaire(nid); lancerRef.current(nid); },
    // ── Chargement d'un média sur un nœud, dans hooks/useChargementMedias.ts ──
    onChargerAudio: (nid: string, fichier: File) => chargerMedia(nid, "audio", fichier),
    onChargerMidi: (nid: string, fichier: File) => chargerMedia(nid, "midi", fichier),
    onChargerImage: (nid: string, fichier: File) => chargerMedia(nid, "image", fichier),
    onChargerSvg: (nid: string, fichier: File) => chargerMedia(nid, "svg", fichier),
    onChargerPdf: (nid: string, fichier: File) => chargerMedia(nid, "pdf", fichier),
    onChangerEnregistrement: changerEnregistrement,
    onChangerParametre: (nid: string, nom: string, val: number | string) => {
      changerReglage(nid, nom, val);
    },
    // Cascade sur l'AVAL SEUL : voir `changerZones` dans hooks/useRemiseAZero.ts.
    onChangerZones: (nid: string, zones: { debut: number; duree: number }[]) => changerZones(nid, zones),
    // UN GESTE SUR UNE LIGNE DE TEMPS PASSE PAR LA MÊME PORTE QU'UN RÉGLAGE, et c'est la correction
    // du 2026-10-26. La vue écrivait son découpage par un `setNodes` nu : rien ne purgeait le cache,
    // rien ne périmait l'aval, rien ne relançait. Le morceau déplacé n'était donc entendu qu'au
    // PROCHAIN run déclenché par autre chose — et comme un réglage de cette piste est éteint par le
    // morceau qu'on vient d'y poser, tirer une barre puis tirer la glissière donnait l'impression
    // que RIEN ne fonctionnait. Relevé par Fabien, trois fois dans cette famille.
    onChangerDecoupe: (nid: string, decoupe: Record<string, unknown>) => { setNodes((nds2) => nds2.map((n) => n.id === nid ? { ...n, data: { ...n.data, ...decoupe } } : n)); perimerEtRelancer(nid); },
    // LE NOM D'EXPORT S'ÉCRIT SUR LE GRAPHE, et non plus sur le `data` de la vue, qui est une copie
    // après un run : mesuré le 2026-12-13, un nom tapé après un run était perdu à la reprise (H1).
    onChangerNomFichier: (nid: string, nom: string) => setNodes((nds2) => nds2.map((n) => n.id === nid ? { ...n, data: { ...n.data, nomFichier: nom } } : n)),
    onChargerIR: chargerIR,
    onChargerPatchPd: chargerPatchPd,
    onChargerModele: chargerModele, onRetirerFichier: retirerFichier, onPoserFichierLocal: poserFichierLocal, onChangerCaptureMidi: changerCaptureMidi,
    onOuvrirPrise: ouvrirUnePrise,
  }), [setNodes, setEdges, reinitialiserNoeud, changerZones, supprimerNoeud, pushHistorique, lancerRef, perimerEtRelancer,
    chargerMedia, changerEnregistrement, chargerIR, chargerPatchPd, chargerModele, retirerFichier, poserFichierLocal, changerCaptureMidi, ouvrirUnePrise]);
  callbacksNoeudRef.current = callbacksNoeud;
  // LES MÊMES GESTES, FOURNIS PAR UN CONTEXTE dont la valeur ne change jamais : chaque appel lit la
  // version courante de `callbacksNoeud`. Le nœud et ses vues les lisent là. Voir `ui/gestes-noeud.ts`.
  const gestes = useGestesStables(callbacksNoeudRef);

  // ── Ajouter / Supprimer ──
  // Le nœud d'une fiche, et le seul chemin qui le pose, instantané d'historique compris : dans
  // hooks/usePoseDeNoeud.ts. La palette, ses deux gestes sans glisser, la barre des métas et la
  // dictée y passent tous.
  const { fabriquerNoeud, ajouterNoeud } = usePoseDeNoeud({ setNodes, pushHistorique, lang });

  // ── Notes et cadres, dans hooks/useNotesEtCadres.ts ──
  const { pendingAdd, ajouterCommentaire, ajouterCadre, onPaneClick } = useNotesEtCadres({
    noeudsRef, rfInstanceRef, setNodes, setSel, pushHistorique,
  });

  // ── Copier / Couper / Coller (Ctrl+C / Ctrl+X / Ctrl+V), Ctrl+Z et Ctrl+Y, dans hooks/useCopierColler.ts ──
  useCopierColler({ noeudsRef, setNodes, setSel, pushHistorique, supprimerNoeud, undo, redo, t });

  // ── Méta-composants (§3.8) : grouper / dégrouper + navigation ──
  // Dans hooks/useMetaComposants.ts ; la logique pure vit dans core/meta.ts.
  const { grouper, degrouper, renommer, sauvegarderContexteCourant, ouvrirMeta, remonterA } = useMetaComposants({
    noeudsRef, aretesRef, pileRef, grapheRacineRef, envoyer,
    setNodes, setEdges, setPile, setSel, pushHistorique,
  });

  // ── Bulles : clarifier / développer / ouvrir ──
  // Rien de commun avec « grouper » : une bulle replie le schéma pour le lire, elle ne range aucun
  // outil au catalogue. La logique pure vit dans core/bulles.ts.
  const { clarifier, developper, basculerRepli, retirerBullesVides, developperAvantMeta } = useBulles({
    noeudsRef, aretesRef, setNodes, setEdges, setSel, pushHistorique,
  });

  /**
   * GROUPER DÉVELOPPE D'ABORD LES BULLES DE LA SÉLECTION, et le dit.
   *
   * Un méta-composant part au catalogue et voyage entre projets ; une bulle reste dans le sien. Un méta
   * bâti sur une sélection contenant une bulle serait irrécupérable ailleurs, et la cause ne serait pas
   * lisible. Un seul instantané d'historique pour l'opération entière : Ctrl+Z ne doit pas laisser le
   * canevas à moitié développé, sans méta.
   */
  const grouperAvecBulles = useCallback(() => {
    pushHistorique();
    const { bulles, membres } = developperAvantMeta();
    if (bulles > 0) {
      void alerter(t("bulle.developpeeAvantMeta")
        .replace("{bulles}", String(bulles)).replace("{membres}", String(membres)));
    }
    grouper();
  }, [developperAvantMeta, grouper, pushHistorique, t]);

  // Le repli appliqué en un seul endroit, quel que soit le geste qui l'a provoqué.
  const nomDeNoeud = useCallback((n: NoeudG): string => {
    const propre = typeof n.data.nom === "string" && n.data.nom.trim() ? n.data.nom.trim() : "";
    if (propre) return propre;
    const def = trouverDef(n.data.ficheId);
    return (lang === "en" && def?.nomEn ? def.nomEn : def?.nom) ?? n.data.ficheId;
  }, [lang]);
  useRepliBulles({ nodes, edges, setNodes, setEdges, getDef: trouverDef });

  // La fiche d'une bulle est DÉRIVÉE de ses membres, donc refaite dès qu'ils changent — et retirée du
  // registre quand la bulle disparaît. Rien n'est stocké : le projet ne porte que le nœud et
  // l'appartenance de ses membres. Son statut aussi en dérive, et le récepteur le repose ici.
  const signatureDesBulles = signatureBulles(
    nodes as unknown as NoeudG[], edges as unknown as AreteG[],
  );
  useEffect(() => {
    const { inscrites, retirees } = synchroniserFichesBulles(
      noeudsRef.current as unknown as NoeudG[], aretesRef.current as unknown as AreteG[],
      registreUI(),
    );
    if (inscrites.length || retirees.length) setPluginsVersion((v) => v + 1);
    pont.reposerStatutsDesBulles();
  }, [signatureDesBulles, nomDeNoeud, pont]);

  // Une bulle vidée de son dernier membre se supprime d'elle-même.
  useEffect(() => { retirerBullesVides(); }, [nodes, retirerBullesVides]);

  // ── Clic droit, dans hooks/useMenuContextuel.ts ; glisser-déposer, dans hooks/useDepot.ts ──
  const { menu, fermerMenu, surPointerDown, surClicDroit, surClicDroitSelection, surClicDroitFond } = useMenuContextuel({
    noeudsRef, basculerRepli, developper, clarifier,
  });
  const { onDrop, poserAuCentre } = useDepot({ rfInstance, ajouterNoeud, setNodes, pushHistorique, lang, vueRef: rfRef });

  // ── Poser une arête à la souris, dans hooks/useConnexions.ts ──
  const { isValidConnection, onConnect, avantDeSupprimer } = useConnexions({ noeudsRef, aretesRef, setEdges, pushHistorique, lang });

  const nodeColor = useCallback((node: any) => {
    const cat = categorieNoeud(node.data?.ficheId, registreUI().trouverDef(node.data?.ficheId));
    return COULEURS_CATEGORIE[cat] ?? "var(--text-muted)";
  }, []);

  // ── Ce qu'une dictée fait au canevas, dans hooks/useDicteeCanevas.ts ──
  const dictee = useDicteeCanevas({
    noeudsRef, aretesRef, sel, fabriquerNoeud, pushHistorique, setNodes, setEdges, undo, lancer, arreter, rfInstance, lang,
  });

  // Export / import du workflow, dans hooks/usePersistance.ts.
  const {
    sauvegarder, sauvegarderAuto, exporter, exporterAvecDonnees, importer, memoriserEncours,
    conflit, ecraserLeFichier, rechargerLeFichier, viderLeJournal, laisserLaFenetre,
  } = usePersistance({
    nodes, edges, setNodes, setEdges, rfInstance, repertoire,
    sauvegarderContexteCourant, grapheRacineRef, setPile, vueAPoserRef,
    reinitialiserNoeud, supprimerNoeud, lancerRef, envoyer,
    currentFilePath, setCurrentFilePath, ouvertureANoterRef, runEnCours, tenue,
    sauvegardeAutoActive, retenirAvantOuverture, brancherFichierRendu, // D56-A, D58-A : voir `ui/ouvrir-par-dessus.ts`
  });

  /**
   * Ouvre un exemple livré avec l'application.
   *
   * SOUS ELECTRON, IL GARDE SON FICHIER, ET LE PONT REFUSE DE L'ÉCRASER, décidé par Fabien le
   * 2026-12-01 (`electron/exemples-proteges.cjs`). Le chemin courant était remis à rien, ce qui ne
   * protégeait que l'exemple ouvert par ce bouton : ouvert par « Importer un projet » ou par dépôt,
   * il gardait son chemin, et la sauvegarde automatique le réécrivait. Le refus tient désormais du
   * côté qui écrit, quel que soit le chemin d'ouverture. L'édition reste libre ; « Sauvegarder
   * l'en-cours » dit pourquoi l'exemple ne s'écrase pas et ouvre « Enregistrer sous » vers le dossier
   * de travail, sous le même nom ; la sauvegarde automatique s'en abstient.
   *
   * LE CHEMIN EST POSÉ ICI, EXPRÈS : l'import reçoit un fichier construit, sans chemin, et le remet à
   * rien. Ouvrir un exemple alors qu'un projet est ouvert ne laisse donc pas l'ancien chemin en
   * place. HORS D'ELECTRON, la liste compilée sert de repli, et un exemple n'y a pas de fichier.
   */
  const ouvrirExemple = useCallback(async (id?: string) => {
    // Pendant un film, le refus vient avant le dialogue des exemples (D37-A).
    if (refuserPendantUnFilm(t)) return;
    // PENDANT UNE PRISE, LE CLASSEUR NE S'OUVRE PAS (D35-B) : voir `ui/ouvrir-pendant-une-prise.ts`.
    if (refuserPendantUnePrise("ouvrir")) return;
    const api = window.api;
    // LE CLASSEUR PLUTÔT QU'UNE LISTE, demandé par Fabien : une liste déroulante devient illisible
    // dès que les exemples se multiplient, et un dossier se range en sous-dossiers. Le dialogue
    // s'ouvre sur le dossier livré ; hors d'Electron, il n'y a pas de dialogue et la liste compilée
    // sert de repli.
    if (!id && api?.dossierExemples && api?.ouvrirFichier) {
      const dossier: string | null = await api.dossierExemples();
      const choisi = await api.ouvrirFichier({
        defaultPath: dossier || undefined,
        filters: [{ name: "Workflow Attic", extensions: ["json"] }],
      });
      if (!choisi) return;
      // CE N'EST UN EXEMPLE QUE SI C'EN EST UN. Le dialogue s'ouvre sur le dossier des exemples,
      // mais rien n'empêche d'en sortir et de prendre son propre projet : celui-là garde son
      // fichier courant, et le Ctrl+S suivant doit l'écrire là où il est. ET SA VUE : seul un
      // exemple est cadré, la question se pose donc avant de l'ouvrir.
      const normaliser = (c: string) => c.replace(/\\/g, "/").toLowerCase();
      const estExemple = !!dossier && normaliser(choisi.chemin).startsWith(normaliser(dossier) + "/");
      // ET RIEN N'EST POSÉ SI L'OUVERTURE N'A PAS EU LIEU : renoncer pendant un run laissait sinon le
      // projet d'avant à l'écran sous le chemin de l'exemple.
      const ouvert = await importer(new File([choisi.contenu], choisi.nom, { type: "application/json" }), { cadrer: estExemple });
      if (ouvert && estExemple) setCurrentFilePath(choisi.chemin);
      return;
    }
    const ex = EXEMPLES.find((e) => e.id === id);
    if (!ex) return;
    if (await importer(fichierDExemple(ex), { cadrer: true })) setCurrentFilePath(null);
  }, [importer, setCurrentFilePath, t]);

  // ── Trois commandes de la barre qui ont besoin de l'atelier, dans hooks/useCommandesBarre.ts ──
  const { choisirDossier, lancerEtRecadrer, recharger } = useCommandesBarre({
    changerRepertoire, lancer, rfInstance, enExecution, memoriserEncours,
  });

  // ── Sauvegarde automatique, et filet anti-curseur collé ──
  //
  // Les deux sujets vivent dans leurs crochets : le minuteur qui écrit le projet et l'écriture
  // de dernière minute à la fermeture d'un côté, le décrochage d'un nœud resté collé au curseur
  // de l'autre. Aucun ne dépend de l'atelier au-delà de ce qui leur est passé ici.
  useSauvegardeAutomatique({ currentFilePath, sauvegardeAutoActive, sauvegarderAuto, viderLeJournal, laisserLaFenetre });
  useFiletGlissement({ pointerDownRef, rfRef });

  // CHAQUE PANNEAU EST DERRIÈRE SA FRONTIÈRE D'ERREUR (`ui/FrontiereLocale.tsx`) : celui dont le rendu
  // lève dit son erreur à sa place, et les autres restent montés, avec le graphe et son état, qui
  // vivent ici, au-dessus d'eux. L'inspecteur pose les siennes lui-même, dès la racine de son rendu.
  // `ui/frontieres-posees.test.ts` refuse qu'un composant entre dans cet arbre sans en avoir une.
  const atelier = (
    <div className="attic-app" style={{ gridTemplateColumns: paletteOuverte ? "260px 1fr 280px" : "40px 1fr 280px" }}>
      <FrontiereLocale lieu="frontiere.barreOutils" forme="panneau" style={{ gridColumn: "1 / -1" }}><BarreOutils
        theme={theme} setTheme={setTheme}
        enExecution={enExecution}
        repertoire={repertoire}
        onChoisirDossier={choisirDossier}
        onLancer={lancerEtRecadrer}
        onArreter={arreter}
        onReinitialiser={reinitialiserTout}
        onRecharger={recharger}
        onResumeAudio={resumeAudio}
        nbPlugins={nbPlugins}
        sf2Nom={sf2NomState}
        currentFilePath={currentFilePath}
        onChargerSF2={chargerSF2}
        onDetacher={ouvrirNouvelleFenetre}
        onExporter={exporter}
        onExporterAvecDonnees={exporterAvecDonnees}
        onAjouterCommentaire={ajouterCommentaire}
        onAjouterCadre={ajouterCadre}
        dictee={dictee}
        onSauvegarder={sauvegarder}
        onDetacherFichier={detacherFichier}
        sauvegardeAuto={sauvegardeAutoActive}
        onBasculerSauvegardeAuto={basculerSauvegardeAuto}
        economieMemoire={economieMemoire}
        onBasculerEconomieMemoire={basculerEconomieMemoire}
        onImporter={importer}
        onOuvrirExemple={ouvrirExemple}
      /></FrontiereLocale>
      <FrontiereLocale lieu="frontiere.palette" forme="panneau"><Palette
        ouverte={paletteOuverte}
        onToggle={togglePalette}
        plugins={plugins.filter((p) => !estFrontiere(p.id))}
        onSupprimerMeta={supprimerMetaDuCatalogue}
        onPoser={poserAuCentre}
      /></FrontiereLocale>
      <div className={`attic-canevas ${pendingAdd ? "attic-canevas-pending" : ""}`} ref={wrapperRef} onDrop={onDrop} onDragOver={(e) => e.preventDefault()} onPointerDownCapture={surPointerDown} onContextMenu={surClicDroitFond}>
        <FrontiereLocale lieu="frontiere.avisChangeAilleurs" forme="panneau"><AvisFichierChangeAilleurs
          chemin={conflit} onRecharger={rechargerLeFichier} onEcraser={ecraserLeFichier} onEnregistrerSous={exporter}
        /></FrontiereLocale>
        <FrontiereLocale lieu="frontiere.avisPrincipalOccupe" forme="panneau"><AvisPrincipalOccupe /></FrontiereLocale>
        <FrontiereLocale lieu="frontiere.barreMeta" forme="panneau"><BarreMeta
          pile={pile} ajouterNoeud={ajouterNoeud} grouperAvecBulles={grouperAvecBulles}
          degrouper={degrouper} renommer={renommer} remonterA={remonterA} fermerOnglet={fermerOnglet}
        /></FrontiereLocale>
        <FrontiereLocale lieu="frontiere.canevas" forme="panneau" style={{ flex: 1 }}><RelaisDeChute relais={relaisCanevas} /><ReactFlow<NoeudAtelier>
          ref={rfRef}
          nodes={nodes} edges={edges}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          isValidConnection={isValidConnection}
          nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          onNodeClick={(_, n) => setSel(n)}
          onNodeDoubleClick={(_, n) => { if (trouverMeta(n.data.ficheId as string)) ouvrirMeta(n.data.ficheId as string); }}
          onPaneClick={onPaneClick}
          onNodeContextMenu={(e, n) => surClicDroit(e, n as Node)}
          onSelectionContextMenu={(e, sel) => surClicDroitSelection(e, sel as Node[])}
          onInit={setRfInstance}
          fitView deleteKeyCode={TOUCHES_SUPPRESSION}
          panOnDrag={[2]}
          selectionOnDrag={true}
          selectNodesOnDrag={false}
          onBeforeDelete={avantDeSupprimer}
          onNodesDelete={(deletedNodes) => {
            supprimerNoeud(deletedNodes.map((n) => n.id), { filterNodes: false });
          }}
        >
          <Background />
          <Controls />
          <MiniMap pannable zoomable nodeColor={nodeColor} />
        </ReactFlow></FrontiereLocale>
        <FrontiereLocale lieu="frontiere.menu" forme="vue" reprise={menu} fermer={fermerMenu}><MenuContextuel etat={menu} onFermer={fermerMenu} /></FrontiereLocale>
      </div>
      <InspecteurDuCanevas
        nodes={nodes} edges={edges} sel={sel} setSel={setSel} setNodes={setNodes}
        changerReglage={changerReglage} pushHistorique={pushHistorique}
        supprimerNoeud={supprimerNoeud} reinitialiserNoeud={reinitialiserNoeud}
      />
      <FrontiereLocale lieu="frontiere.demonstration" forme="vue" style={{ gridColumn: "1 / -1" }}>{calqueDemo}</FrontiereLocale>
    </div>
  );
  return <FournisseurDeGestes value={gestes}>{atelier}</FournisseurDeGestes>;
}
