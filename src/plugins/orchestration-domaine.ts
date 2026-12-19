// plugins/orchestration-domaine.ts — Ce que le domaine audio pose et répond autour d'un run.
//
// POURQUOI CE FICHIER. Le moteur d'exécution importait `plugins/grapheGlobal` et nommait
// `boucle-collection-debut` en dur pour savoir quels dossiers lire. Poser un état ambiant et dire
// quels dossiers un graphe demande sont des questions de domaine, pas de moteur.
//
// Les réponses sont ici, et la racine de composition les dépose dans `ui/services-orchestration.ts`.

import { dossierDuDebut, EXTENSIONS_AUDIO, EXTENSIONS_SEQUENCE, fichiersDExtension } from "./lotGlobal";
import { lacherExecutionCourante, lacherGrapheCourant, publierGrapheCourant, publierExecutionCourante } from "./grapheGlobal";
import { deplierInstruments } from "../audio/instrument-depliage";
import type { DepliageDuDomaine } from "../core/preparation-passe";
import type { ServicesOrchestration } from "../ui/services-orchestration";

/**
 * L'INSTRUMENT REJOUÉ TOUCHE PAR TOUCHE : la chaîne entre « Note d'instrument » et « Fin
 * d'instrument », recopiée une fois par note du clavier. Le libellé est celui sous lequel la console
 * écrivait ses problèmes quand le cœur le dépliait lui-même. Voir `audio/instrument-depliage.ts`.
 */
const DEPLIAGES_AUDIO: readonly DepliageDuDomaine[] = [
  { libelle: "Instrument de graphe", deplier: deplierInstruments },
];

/** Les dossiers que demandent les débuts de lot d'un graphe, un par début qui en porte un. */
const demandes = (noeuds: readonly unknown[]) =>
  (noeuds as Parameters<typeof dossierDuDebut>[0][]).flatMap((n) => dossierDuDebut(n) ?? []);

export const ORCHESTRATION_AUDIO: ServicesOrchestration = {
  depliages: () => DEPLIAGES_AUDIO,

  publierGraphe: (graphe) => { publierGrapheCourant(graphe as never); },
  lacherGraphe: () => { lacherGrapheCourant(); },
  publierExecution: (execution) => { publierExecutionCourante(execution as never); },
  lacherExecution: () => { lacherExecutionCourante(); },

  // LES DÉBUTS DE BOUCLE COLLECTION DISENT LEUR DOSSIER, et c'est tout ce que le moteur a besoin de
  // savoir : une liste de chemins à faire lire. Quel composant les porte, et sous quel paramètre,
  // ne le concerne pas — il en tenait l'identifiant en dur.
  dossiersALire: (noeuds) => [...new Set(demandes(noeuds).map((d) => d.dossier))],

  // LES EXTENSIONS SE DEMANDENT TOUJOURS, celles de tous les débuts qui lisent ce dossier. Sans elles,
  // le pont rend une liste à lui, où `.wave`, `.aif` et `.aiff` ne figurent pas : jusqu'au 2026-12-19,
  // un dossier de sons se lisait ainsi, et le début audio ne voyait jamais trois des neuf
  // extensions qu'il annonce.
  extensionsALire: (noeuds, dossier) =>
    [...new Set(demandes(noeuds).filter((d) => d.dossier === dossier).flatMap((d) => d.extensions))],

  // Ce qu'un dossier lu donne d'utile : ce qu'un début de lot sait lire, quel que soit son type.
  // `planifierLot` n'en garde que le type du début qui commande.
  fichiersUtiles: (contenu) => fichiersDExtension(contenu as never, [...EXTENSIONS_AUDIO, ...EXTENSIONS_SEQUENCE]),
};
