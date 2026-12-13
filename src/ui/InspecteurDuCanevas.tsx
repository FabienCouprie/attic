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
import type { EnvoiDuCache } from "./moteur";
import type { Edge } from "@xyflow/react";

import { FrontiereLocale } from "./FrontiereLocale";
import { useGestes } from "./gestes-noeud";
import { tenirGeste, tenirMiseAJour, useRelance } from "./gestes-tenus";
import { Inspector } from "./Inspector";
import type { NoeudAtelier } from "./noeud-atelier";
import { PanneauInspecteur } from "./PanneauInspecteur";
import { trouverDef } from "./ports-canevas";

export interface PropsInspecteurDuCanevas {
  nodes: NoeudAtelier[];
  edges: Edge[];
  sel: NoeudAtelier | null;
  setSel: Dispatch<SetStateAction<NoeudAtelier | null>>;
  setNodes: Dispatch<SetStateAction<NoeudAtelier[]>>;
  envoyer: EnvoiDuCache;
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
  nodes, edges, sel, setSel: poserSel, setNodes: poserNodes, envoyer, changerReglage, pushHistorique, supprimerNoeud,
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
        setNodes((nds) => nds.map((n) => n.id === sel.id ? { ...n, data: { ...n.data, [key]: fichier, audioNom: fichier.name } } : n));
        // PUIS LE NŒUD ET SON AVAL REPARTENT EN ATTENTE, ce qui lâche aussi leur cache. Sans cela, le
        // nœud montrait le son de l'ancien échantillon jusqu'au Lancer suivant, et un échantillon
        // rechargé sous le même nom gardait son entrée de cache, l'empreinte ne retenant que le nom.
        // MESURÉ par `tests-e2e/inspecteur-echantillon-dans-application.spec.ts`. `chargerMedia` ne convient pas :
        // il poserait un réglage « Chemin » que le « Sampler MIDI » ne déclare pas.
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
      onEnregistrer={tenirGeste(relancer, (id, blob) => {
        // LA MÊME PRISE QUE DEPUIS LE NŒUD, par le geste qu'il porte : `changerEnregistrement` de
        // `hooks/useChargementMedias.ts`. L'inspecteur en tenait une seconde écriture, sans la purge
        // du cache ni la remise à zéro : MESURÉ, une prise refaite ici laissait le nœud « Terminé »,
        // sur le résultat de la précédente. Le geste vient du contexte, comme pour le nœud.
        gestes.onChangerEnregistrement(id, blob);
      })}
      onEnregistrerMidi={tenirGeste(relancer, (id, fichier) => {
        // Même contrat que onChargerMidi (AtelierNode) : vider le cache
        // AVANT de poser le nouveau fichier, sinon un ré-enregistrement
        // sans toucher aucun paramètre rejoue le résultat de la prise
        // précédente (empreinteParametres/empreinteEntrees ne voient pas
        // midiFichier, qui n'est pas dans `parametres`).
        envoyer({ genre: "oublier", ids: [id] });
        setNodes((nds) => nds.map((n) => n.id === id ? { ...n, data: { ...n.data, midiFichier: fichier, midiNom: fichier.name } } : n));
        // PUIS LE NŒUD ET SON AVAL REPARTENT EN ATTENTE, dans l'ordre de la prise au micro : sans
        // cela, ils montraient le résultat de la prise précédente jusqu'au Lancer suivant. MESURÉ par
        // `tests-e2e/prise-midi-dans-application.spec.ts`. Le geste du nœud, `chargerMedia`, ne
        // convient pas : il poserait un réglage « Chemin » que cette fiche ne déclare pas.
        reinitialiserNoeud(id);
      })}
    />
  );
}
