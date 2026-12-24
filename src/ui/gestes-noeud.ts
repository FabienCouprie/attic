// ui/gestes-noeud.ts — Les gestes qu'App.tsx offre à chaque nœud, lus par le nœud et ses vues.
//
// POURQUOI UN CONTEXTE, et c'est la pièce 4 du plan `work/plan-donnees-noeud-2026-11-11.md`. Les
// treize gestes étaient posés dans le `data` de chaque nœud, recopiés en quatorze endroits : à la
// création, à l'import, au collage, à la reprise de séance, à l'annulation… Un nœud gardait donc les
// fermetures du moment où il avait été posé, et un chemin qui oubliait de les recopier donnait un nœud
// sourd. Ici, ils sont fournis une fois par `App.tsx`, et le nœud comme ses vues les lisent par
// `useGestes()`.
//
// LA VALEUR DU CONTEXTE NE CHANGE JAMAIS, et c'est voulu. Si elle suivait chaque nouvelle fermeture
// d'`App.tsx`, chaque changement redessinerait tous les nœuds. Chaque geste lit donc, au moment où on
// l'appelle, la version courante des gestes d'`App.tsx` : aucune fermeture n'est jamais périmée, et
// aucun nœud n'est redessiné pour cela. Chaque geste garde aussi la même identité d'un rendu à
// l'autre, de sorte qu'un effet qui en dépend ne repart pas.
//
// EN DEUX TEMPS. Les lecteurs sont passés au contexte d'abord ; les recopies dans `data` sont tombées
// ensuite, et avec elles le passage de `callbacksNoeud` dans dix crochets. Un nœud ne porte plus de
// geste, et aucun chemin qui pose un nœud n'a plus à s'en souvenir.
import { createContext, useContext, useMemo, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { useReactFlow, type Node } from "@xyflow/react";
import type { Zone } from "./noeud-atelier";
import type { SorteDeCapture } from "./captures-en-cours";
import type { EcrivainDePrise } from "./prise-au-fil";
import { tenirGeste, useMiseAJourTenue, useRelance, type Relance } from "./gestes-tenus";

/**
 * Les gestes qu'`App.tsx` offre à chaque nœud par `callbacksNoeud`, ni plus ni moins.
 *
 * Deux d'entre eux, l'enregistrement et la découpe, étaient posés sur les nœuds sans être déclarés :
 * les vues qui les lisaient les affirmaient elles-mêmes.
 */
export interface GestesNoeud {
  onDefinirPrioritaire: (id: string) => void;
  onReinitialiser: (id: string) => void;
  onSupprimerNoeud: (id: string) => void;
  onChargerAudio: (id: string, fichier: File) => void;
  onChargerMidi: (id: string, fichier: File) => void;
  onChargerImage: (id: string, fichier: File) => void;
  onChargerSvg: (id: string, fichier: File) => void;
  onChargerPdf: (id: string, fichier: File) => void;
  onChargerIR: (id: string, fichier: File) => void;
  onChargerPatchPd: (id: string, fichier: File) => void;
  onChargerModele: (id: string, fichier: File) => void;
  /**
   * Un fichier qu'une vue a choisi elle-même, champs compris : le cache du nœud est purgé, et son aval repart en
   * attente. Une vue qui les écrivait par `setNodes` ne changeait rien au run suivant : voir `poserFichierLocal`.
   */
  onPoserFichierLocal: (id: string, champs: Record<string, unknown>) => void;
  /** Le nœud oublie son fichier de ce genre, son nom et son chemin : voir `retirerFichier`. */
  onRetirerFichier: (id: string, genre: string) => void;
  /** Une prise rendue ; `ecrite`, le chemin où elle est déjà tout entière, écrite au fil. */
  onChangerEnregistrement: (id: string, blob: Blob, ecrite?: string | null) => void;
  /** La performance d'une Capture MIDI, écrite au fil comme une prise au micro. */
  onChangerCaptureMidi: (id: string, fichier: File, ecrite?: string | null) => void;
  /** L'écriture au fil d'une prise qui commence (D21-C) : voir `ouvrirUnePrise`. */
  onOuvrirPrise: (id: string, sorte: SorteDeCapture, avant: string | null) => EcrivainDePrise;
  onChangerParametre: (id: string, nom: string, valeur: string | number) => void;
  /**
   * Le nom sous lequel la vue d'export propose d'enregistrer, que le projet garde. Aucun calcul ne le
   * lit : le nœud n'est ni remis à zéro ni relancé.
   */
  onChangerNomFichier: (id: string, nom: string) => void;
  onChangerZones: (id: string, zones: Zone[]) => void;
  onChangerDecoupe: (id: string, decoupe: Record<string, unknown>) => void;
}

/**
 * Des gestes qui délèguent, à chaque appel, à la version courante de ce que `lire` rend.
 *
 * AUCUNE LISTE DE NOMS ICI : un geste se crée à la première lecture de son nom, puis se garde. La
 * liste est celle de ce qu'`App.tsx` fournit, et `ui/gestes-noeud.test.ts` la tient au type.
 */
export function gestesDelegues(lire: () => Partial<GestesNoeud> | null | undefined): GestesNoeud {
  const crees = new Map<string, (...args: unknown[]) => unknown>();
  return new Proxy({} as GestesNoeud, {
    get: (_cible, nom) => {
      if (typeof nom !== "string") return undefined;
      let geste = crees.get(nom);
      if (!geste) {
        geste = (...args: unknown[]) => (lire()?.[nom as keyof GestesNoeud] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
        crees.set(nom, geste);
      }
      return geste;
    },
  });
}

/**
 * HORS D'UN ATELIER, UN GESTE NE FAIT RIEN : c'est ce que rendait un nœud dont le `data` ne portait
 * pas de gestes, et c'est le cas d'une vue montée seule dans un test.
 */
const SANS_ATELIER = gestesDelegues(() => null);

const ContexteGestes = createContext<GestesNoeud>(SANS_ATELIER);

/** Le fournisseur des gestes, posé une fois par `App.tsx` autour du canevas et de l'inspecteur. */
export const FournisseurDeGestes = ContexteGestes.Provider;

/**
 * Des gestes dont ce qui lève est rendu à `relancer` (`tenirGeste`), créés à la première lecture de
 * leur nom et gardés, comme ceux de `gestesDelegues`.
 */
export function gestesTenus(source: GestesNoeud, relancer: Relance): GestesNoeud {
  const crees = new Map<string, (...args: unknown[]) => unknown>();
  return new Proxy({} as GestesNoeud, {
    get: (_cible, nom) => {
      if (typeof nom !== "string") return undefined;
      let geste = crees.get(nom);
      if (!geste) {
        geste = tenirGeste(relancer, (...args: unknown[]) => (source[nom as keyof GestesNoeud] as (...a: unknown[]) => unknown)(...args));
        crees.set(nom, geste);
      }
      return geste;
    },
  });
}

/**
 * Les gestes d'un nœud, pour le nœud lui-même et ses vues.
 *
 * CE QUE LÈVE UN GESTE SE DIT DANS LE COMPOSANT QUI L'A APPELÉ (décision D5-B du 2026-12-13), sous
 * sa frontière : le nœud, ou la vue, ou l'inspecteur. Il n'allait qu'à la console, en « Uncaught ».
 * Chaque geste garde sa même identité d'un rendu à l'autre, la relance étant stable. Une mise à jour
 * qui lève, elle, s'exécute dans le rendu d'`Atelier` : elle se dit à la place du canevas
 * (`ui/gestes-tenus.ts`).
 */
export function useGestes(): GestesNoeud {
  const source = useContext(ContexteGestes);
  const relancer = useRelance();
  return useMemo(() => gestesTenus(source, relancer), [source, relancer]);
}

/**
 * LE `setNodes` DE REACT FLOW, TENU (décision D24-A du 2026-12-13), pour le nœud et les vues qui
 * écrivent le graphe par lui : le texte d'une note, le repli, la taille, une séquence jouée.
 *
 * React Flow ne l'exécute pas sur place : il range la mise à jour dans une file, vidée dans un effet de
 * son `BatchProvider`, que le `ReactFlowProvider` d'`App.tsx` pose au-dessus d'`Atelier` et de toute
 * frontière locale. Une mise à jour qui y levait faisait tomber la frontière globale, MESURÉ le
 * 2026-12-13 sur le repli d'un nœud : l'écran entier, et après « Réessayer » le même geste offrait
 * d'ouvrir sans le graphe. Tenue ici, elle laisse le graphe tel qu'avant elle, et se dit dans le
 * composant qui l'a demandée, sous sa frontière. Le même d'un rendu à l'autre : il entre dans les
 * dépendances des effets. `ui/gestes-des-noeuds-tenus.test.ts` refuse qu'un composant reprenne le
 * `setNodes` nu de `useReactFlow()`.
 */
export function useSetNodesTenu(): Dispatch<SetStateAction<Node[]>> {
  const { setNodes } = useReactFlow();
  const relancer = useRelance();
  return useMiseAJourTenue(setNodes, relancer);
}

/**
 * La valeur à fournir : des gestes stables, qui lisent à chaque appel ce que `source` désigne alors.
 *
 * `source` est la référence qu'`App.tsx` tient déjà à jour sur sa fonction `callbacksNoeud`.
 */
export function useGestesStables(source: MutableRefObject<(() => Partial<GestesNoeud>) | null>): GestesNoeud {
  return useMemo(() => gestesDelegues(() => source.current?.()), [source]);
}
