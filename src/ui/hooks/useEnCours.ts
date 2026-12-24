// ui/hooks/useEnCours.ts — Le graphe de la séance précédente, remis sur le canevas au démarrage.
//
// Sorti d'`App.tsx` le 2026-11-01 : même effet, mêmes dépendances, même garde contre un second
// passage, et QUATRE CHAMPS DE PLUS, les noms de fichier, que la sortie a révélés manquants (voir
// le commentaire sur place). C'est la pièce d'`App.tsx` que le plus de cas d'application exercent,
// chacun posant son graphe sous `attic-encours` avant d'ouvrir la page ; c'est pourquoi elle sort
// la première.
//
// L'EFFET NE DÉPEND QUE DE LA VERSION DES PLUGINS, et c'est voulu : il attend que le catalogue soit
// là pour retrouver chaque fiche. Les gestes des nœuds n'y passent plus : ils viennent du contexte
// de `ui/gestes-noeud.ts`, et un nœud restauré n'en porte aucun.
import { useEffect, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { Edge } from "@xyflow/react";

import { servicesDomaine } from "../../core/services-domaine";
import { demarrage } from "../fenetre";
import { couleurArete } from "../ports-canevas";
import { noeudsRelus } from "../en-cours-a-relire";
import { rechargerFichiersPersistes, type NoeudAtelier } from "../rechargerFichiers";
import { relireLesOutils } from "../outils-relus";
import { noterLesSautes } from "../fichiers-revenus";
import { ouvrirSousGarde, rapportDeSecours, sousNoeudsDesOutils } from "../ouverture-gardee";
import { rapportDeLaSeance } from "../fichiers-relus";
import { reprendreLesPrises } from "../prises-notees";
import { rouvrirLesAutres } from "../reprise-des-fenetres";
import { rapportDesPrisesCoupees } from "../prise-au-fil";
import { fichierDejaAJour } from "../sauvegarde-auto";
import { filtrerAretesInvalides } from "../validerGraphe";
import { alerter } from "../boite-attic";
import { projetLu } from "../projet-lu";
import { direLaRepriseRatee } from "../reprise-ratee";
import type { Remplacement, TenueDuFichier } from "../fichier-tenu";

export interface OptionsEnCours {
  /** Monte quand le catalogue change ; l'en-cours attend qu'il soit là. */
  pluginsVersion: number;
  rfInstance: any;
  setNodes: Dispatch<SetStateAction<any[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  /** Levé quand la séance reprise est posée et que son fichier la porte déjà : voir `usePersistance`. */
  ouvertureANoterRef: { current: boolean };
  /** Détache le canevas du fichier courant, quand la reprise échoue : voir `ui/reprise-ratee.ts`. */
  detacherLeFichier?: () => void;
  /** Le graphe et le fichier que la fenêtre tient : voir `ui/fichier-tenu.ts`. */
  tenue?: TenueDuFichier;
}

export function useEnCours({ pluginsVersion, rfInstance, setNodes, setEdges, ouvertureANoterRef, detacherLeFichier, tenue }: OptionsEnCours) {
  const enCoursCharge = useRef(false);
  // LA SÉANCE EST REPRISE QUAND LE CANEVAS LA MONTRE, et non quand elle est relue : entre les deux, il est encore vide.
  const aMontrerRef = useRef<Remplacement | null>(null);
  useEffect(() => { aMontrerRef.current?.finir(); aMontrerRef.current = null; });
  useEffect(() => {
    if (enCoursCharge.current) return;
    enCoursCharge.current = true;
    (async () => {
      let pose = false;
      let remplacement: Remplacement | undefined;
      try {
        const { encours: brut, origine, id: fenetre, autres = [] } = demarrage();
        const lancement = origine === "lancement";
        // LES AUTRES FENÊTRES DE LA SÉANCE PRÉCÉDENTE SE ROUVRENT, chacune sur sa reprise (D60-A), et
        // leurs prises leur restent : voir `ui/reprise-des-fenetres.ts`.
        rouvrirLesAutres(autres);
        if (!brut) { reprendreLesPrises([], null, lancement, fenetre, undefined, autres); return; }
        const data = JSON.parse(brut);
        // LA SÉANCE SE LIT COMME UN FICHIER (2026-12-20) : un seul câble sans port, ou un nœud abîmé,
        // vidait le canevas. Voir `ui/projet-lu.ts`.
        const lus = projetLu(data);
        if (!lus) throw new Error("l'en-cours n'est pas un projet d'Attic");
        // Les nœuds remis en forme par `ui/en-cours-a-relire.ts`, qu'un cas éprouve sans ce crochet.
        const nodesRestaures = noeudsRelus(lus.nodes);
        // LES PRISES QUE CETTE SÉANCE ÉCRIVAIT AU FIL quand elle s'est arrêtée reviennent à leurs
        // nœuds, par leur chemin, que la relecture suit (D21-C) : voir `ui/prises-notees.ts`. Leurs
        // notes restent, à cette fenêtre, jusqu'à ce que son en-cours les porte (D34-A).
        const { noeuds: avecLesPrises, reprises } = reprendreLesPrises(
          nodesRestaures, typeof data.fenetre === "string" ? data.fenetre : null, lancement, fenetre, undefined, autres);
        const edgesRestaures = lus.edges.map((e: any) => ({
          ...e, type: "arete-personnalisee",
          style: { stroke: couleurArete(nodesRestaures, e.source, e.sourceHandle), strokeWidth: 2.5 },
        }));
        const edgesValides = filtrerAretesInvalides(nodesRestaures, edgesRestaures);
        const aJour = fichierDejaAJour(data) && reprises.length === 0;
        // DÈS ICI, RIEN NE S'ÉCRIT DU CANEVAS ENCORE VIDE (seconde revue du 2026-12-24) : le fichier courant est déjà celui
        // de la séance, et fermer Attic pendant qu'elle relisait ses sons y écrivait ce vide. Voir `ui/fichier-tenu.ts`.
        remplacement = tenue?.remplacer(!aJour);
        // Les nœuds rechargés sont rendus, et non écrits en place : voir `ui/rechargerFichiers.ts`.
        // LA RELECTURE EST GARDÉE (D23-B) : après deux morts de la page pendant elle, la séance se
        // rouvre sans relire ses fichiers, ni ceux de ses outils. Voir `ui/ouverture-gardee.ts`.
        const garde = ouvrirSousGarde();
        let relus: NoeudAtelier[];
        try {
          relus = await rechargerFichiersPersistes(avecLesPrises, { relire: !garde.secours });
          // ET CEUX DES SOUS-NŒUDS DE SES OUTILS, avant que le graphe ne paraisse : voir `ui/outils-relus.ts`.
          if (!garde.secours) await relireLesOutils(relus);
        } finally {
          garde.finir();
        }
        // UN AUTRE PROJET A ÉTÉ OUVERT PENDANT LA RELECTURE : il reste, et la séance ne se pose pas par-dessus. Ce qu'elle
        // portait de plus que son fichier s'est demandé avant lui : voir `ui/ouvrir-par-dessus.ts`.
        if (remplacement && !remplacement.estLeDernier()) return;
        // CE QUE LE SECOURS A SAUTÉ, AUCUNE PASSE NE LE RELIT (D52-A) : sa lecture a tué la page. Voir
        // `ui/fichiers-revenus.ts`.
        if (garde.secours) noterLesSautes(relus);
        setNodes(relus);
        setEdges(edgesValides);
        pose = true;
        // UN FICHIER QUE LE DISQUE N'A PAS RENDU SE DIT, comme à l'ouverture d'un fichier : la séance
        // ne le garde que par son chemin. Voir `ui/fichiers-relus.ts`. Une prise coupée se dit aussi.
        // Rouverte sans ses fichiers, la séance dit pourquoi, au lieu de les dire introuvables.
        const manques = garde.secours
          ? [rapportDeSecours([...relus, ...sousNoeudsDesOutils(relus)], garde.morts), rapportDeLaSeance([], lus.ecartes)].filter(Boolean).join("\n\n")
          : rapportDeLaSeance(relus, lus.ecartes);
        const rapport = [manques, rapportDesPrisesCoupees(relus, reprises)].filter(Boolean).join("\n\n");
        if (rapport) void alerter(rapport);
        // LA SÉANCE REPRISE N'EST PAS À ÉCRIRE QUAND SON FICHIER LA PORTE DÉJÀ. Mesuré le 2026-12-06 :
        // la sauvegarde automatique écrivait le fichier repris trente secondes après chaque
        // lancement, et un projet d'un format plus récent, ouvert la veille sans y toucher, y perdait
        // ce que cette version ne lit pas. L'en-cours le dit lui-même (`enCoursMarque` de
        // `ui/sauvegarde-auto.ts`), et le drapeau se lève avec le graphe, dans le même rendu.
        // Une prise rendue n'est pas dans le fichier : la séance diffère de lui, et doit s'y écrire.
        if (aJour) ouvertureANoterRef.current = true;
        // Les réglages de domaine de l'en-cours, comme le cadrage : une séance reprise rend ce
        // qu'elle rendait. Côté audio, sa fréquence de travail ; un en-cours sans elle vaut 44 100.
        servicesDomaine().appliquerReglagesDeProjet(data);
        if (lus.viewport && rfInstance) queueMicrotask(() => rfInstance.setViewport(lus.viewport));
      } catch (e) {
        console.warn("[attic] Restauration de l'en-cours échouée", e);
        // LE CANEVAS VIDE NE RESTE PAS RATTACHÉ AU PROJET : mesuré, le premier nœud posé y remplaçait les
        // huit du fichier. Un graphe déjà posé, lui, est à l'écran : il garde son fichier.
        // Un projet ouvert entre-temps garde le sien.
        if (!pose && (remplacement?.estLeDernier() ?? true)) {
          await direLaRepriseRatee(e, { fichier: demarrage().fichier, detacher: detacherLeFichier });
        }
      } finally {
        if (pose) aMontrerRef.current = remplacement ?? null; else remplacement?.finir();
      }
    })();
  }, [pluginsVersion]); // après chargement des plugins
}
