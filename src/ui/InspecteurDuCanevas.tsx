// ui/InspecteurDuCanevas.tsx — L'inspecteur relié au canevas : le nœud sélectionné, ses ports
// branchés, et ce que ses boutons font au graphe.
//
// Sorti d'`App.tsx` le 2026-11-01, à l'identique : mêmes calculs, mêmes gestionnaires. L'inspecteur
// lui-même (`Inspector.tsx`) reste générique ; ce qui demande de connaître le domaine ou le graphe
// est calculé ici.
//
// L'INSPECTEUR ENTIER EST DERRIÈRE SES FRONTIÈRES, et ce composant ne calcule rien hors d'elles. Il
// posait la sienne autour d'`Inspector`, mais les attributs d'un élément s'évaluent dans le rendu de
// celui qui l'écrit, et non sous la frontière qui l'entoure dans le texte : `trouverDef`, les ports
// branchés, `useGestes` et le cadre `PanneauInspecteur` levaient hors de toute frontière locale,
// jusqu'à celle de `main.tsx`, qui remplace l'écran entier. MESURÉ dans l'application le 2026-12-12 :
// une levée plantée dans le calcul de `parametresModules`, puis une autre dans `PanneauInspecteur`,
// ont chacune remplacé tout l'écran. Ces calculs vivent donc dans `InspecteurRelie`, posé sous la
// frontière ; `ui/frontieres-posees.test.ts` refuse qu'un calcul revienne ici.
//
// DEUX FRONTIÈRES, POUR GARDER LE PANNEAU DANS LE PLUS DE CAS. L'intérieure tient l'inspecteur et
// tout ce qui se calcule pour lui : quand il lève, le panneau et sa poignée restent, et l'erreur s'y
// dit. L'extérieure tient le cadre lui-même, qui lit le stockage et mesure la fenêtre : s'il lève,
// rien du panneau ne peut rester, et l'erreur prend sa colonne. Une frontière extérieure seule aurait
// emporté le panneau et sa poignée à chaque levée de l'inspecteur. Toutes deux se relèvent quand on
// sélectionne un autre nœud.
//
// CE QUE LÈVENT SES GESTES SE DIT AUSSI DANS LE PANNEAU (décisions D1-A et D2-A du 2026-12-12). Un
// gestionnaire qui levait n'allait qu'à la console, et une mise à jour passée à `setNodes` ou à
// `setSel`, exécutée dans le rendu d'`Atelier`, remplaçait l'écran entier : MESURÉ dans l'application
// le même jour. Chaque gestionnaire passe donc par `tenirGeste`, chaque mise à jour par
// `tenirMiseAJour` (`ui/gestes-tenus.ts`), qui rendent l'erreur au rendu d'`InspecteurRelie`, sous la
// frontière intérieure ; une mise à jour qui lève laisse l'état d'avant elle.
import type { Dispatch, SetStateAction } from "react";
import type { Edge } from "@xyflow/react";

import { FrontiereLocale } from "./FrontiereLocale";
import { useGestes } from "./gestes-noeud";
import { tenirGeste, tenirMiseAJour, useRelance } from "./gestes-tenus";
import { Inspector } from "./Inspector";
import type { NoeudAtelier } from "./noeud-atelier";
import { PanneauInspecteur } from "./PanneauInspecteur";
import { trouverDef } from "./ports-canevas";
import { cheminAPoser } from "./fichiers-relus";
import { cheminSurLeDisque } from "./hooks/useChargementMedias";

export interface PropsInspecteurDuCanevas {
  nodes: NoeudAtelier[];
  edges: Edge[];
  sel: NoeudAtelier | null;
  setSel: Dispatch<SetStateAction<NoeudAtelier | null>>;
  setNodes: Dispatch<SetStateAction<NoeudAtelier[]>>;
  changerReglage: (nid: string, nom: string, val: number | string) => Record<string, number | string> | null;
  pushHistorique: () => void;
  supprimerNoeud: (id: string) => void;
  reinitialiserNoeud: (id: string) => void;
}

export function InspecteurDuCanevas(props: PropsInspecteurDuCanevas) {
  return (
    <FrontiereLocale lieu="frontiere.inspecteur" forme="panneau" reprise={props.sel?.id}>
      <PanneauInspecteur>
        <FrontiereLocale lieu="frontiere.inspecteur" forme="panneau" reprise={props.sel?.id}>
          <InspecteurRelie {...props} />
        </FrontiereLocale>
      </PanneauInspecteur>
    </FrontiereLocale>
  );
}

/** L'inspecteur et ce qui se calcule pour lui, rendu sous la frontière intérieure. */
function InspecteurRelie({
  nodes, edges, sel, setSel: poserSel, setNodes: poserNodes, changerReglage, pushHistorique, supprimerNoeud,
  reinitialiserNoeud,
}: PropsInspecteurDuCanevas) {
  const gestes = useGestes();
  const relancer = useRelance();
  const setSel = tenirMiseAJour(poserSel, relancer);
  const setNodes = tenirMiseAJour(poserNodes, relancer);
  return (
    <Inspector
      noeud={nodes.find((n) => n.id === sel?.id) ?? null}
      def={sel ? trouverDef(sel.data.ficheId) : undefined}
      // Calculé ici et non dans l'inspecteur : retrouver quels ports sont de type courbe demande
      // de connaître le domaine, et l'inspecteur doit rester générique. Chaque port de modulation
      // nomme sa cible ; on ne garde que celles dont le port est effectivement branché — un
      // réglage n'est « piloté » que quand une courbe y arrive vraiment.
      parametresModules={(() => {
        if (!sel) return [];
        const d = trouverDef(sel.data.ficheId);
        if (!d) return [];
        return d.entrees.flatMap((port, rang) =>
          port.module
          && edges.some((a) => a.target === sel.id && (a.targetHandle ?? `in:${rang}`) === `in:${rang}`)
            ? [port.module] : []);
      })()}
      portsBranches={sel ? edges.filter((a) => a.target === sel.id)
        .map((a) => parseInt(String(a.targetHandle ?? "in:0").split(":")[1], 10)).filter(Number.isFinite) : []}
      onChangerParametre={tenirGeste(relancer, (nom, val) => {
        if (!sel) return;
        // LE MÊME CHEMIN QUE DEPUIS LE NŒUD, et c'est tout ce qui reste ici : l'inspecteur n'a
        // plus à refaire la règle, seulement à se remettre à jour sur ce qu'elle a produit.
        const suite = changerReglage(sel.id, nom, val);
        if (suite) setSel((prev) => (prev ? { ...prev, data: { ...prev.data, parametres: suite } } : null));
      })}
      onChargerFichier={tenirGeste(relancer, (key, fichier) => {
        if (!sel) return;
        // ET SON CHEMIN EST GARDÉ, là où la fiche le garde : le Sampler MIDI ne gardait rien de son
        // échantillon, que le projet rouvert perdait sans un mot. Voir `ui/fichiers-relus.ts`.
        const chemin = cheminSurLeDisque(fichier);
        setNodes((nds) => nds.map((n) => n.id === sel.id
          ? { ...n, data: { ...n.data, [key]: fichier, audioNom: fichier.name, ...cheminAPoser(n.data, "audio", chemin) } } : n));
        // PUIS LE NŒUD ET SON AVAL REPARTENT EN ATTENTE, ce qui lâche aussi leur cache. Sans cela, le
        // nœud montrait le son de l'ancien échantillon jusqu'au Lancer suivant, et un échantillon
        // rechargé sous le même nom gardait son entrée de cache, l'empreinte ne retenant que le nom.
        // MESURÉ par `tests-e2e/inspecteur-echantillon-dans-application.spec.ts`.
        reinitialiserNoeud(sel.id);
      })}
      onSupprimer={tenirGeste(relancer, () => {
        if (sel) {
          pushHistorique();
          supprimerNoeud(sel.id);
        }
      })}
      onReinitialiser={tenirGeste(relancer, () => {
        if (sel) reinitialiserNoeud(sel.id);
      })}
      onEnregistrer={tenirGeste(relancer, (id, blob, ecrite) => {
        // LA MÊME PRISE QUE DEPUIS LE NŒUD, par le geste qu'il porte : `changerEnregistrement` de
        // `hooks/useChargementMedias.ts`. L'inspecteur en tenait une seconde écriture, sans la purge
        // du cache ni la remise à zéro : MESURÉ, une prise refaite ici laissait le nœud « Terminé »,
        // sur le résultat de la précédente. Le geste vient du contexte, comme pour le nœud.
        gestes.onChangerEnregistrement(id, blob, ecrite);
      })}
      onEnregistrerMidi={tenirGeste(relancer, (id, fichier, ecrite) => {
        // LE GESTE DE LA PRISE AU MICRO, `changerCaptureMidi` de `hooks/useChargementMedias.ts` : le
        // cache est vidé AVANT de poser le fichier, sans quoi un ré-enregistrement rejouait le
        // résultat de la prise précédente ; le nœud et son aval repartent en attente, MESURÉ par
        // `tests-e2e/prise-midi-dans-application.spec.ts` ; et depuis le 2026-12-13 (V2), la
        // performance est écrite sur le disque, d'où le projet rouvert la relit.
        gestes.onChangerCaptureMidi(id, fichier, ecrite);
      })}
      // L'ÉCRITURE AU FIL D'UNE PRISE (D21-C) rend son écrivain. Elle ne lève pas, `ouvrirPriseAuFil`
      // ne faisant que le préparer ; si elle levait, `useGestes` le dirait ici et ne rendrait rien,
      // et la prise se ferait sans écriture au fil (`SANS_ECRITURE`, `ui/InspecteurCaptures.tsx`).
      onOuvrirPrise={gestes.onOuvrirPrise}
    />
  );
}
