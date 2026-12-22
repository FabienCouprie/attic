// types/canaux-des-scripts.ts — Le code venu d'ailleurs : les nœuds qu'on installe d'une archive, et les
// scripts Python et Julia. Ce que la page en demande au processus principal, et ce qu'il répond :
// `ipc-scripts.cjs`, `export-node-zip.cjs`, et les canaux `node:` de `main.cjs`.
//
// MÊME PRINCIPE QUE `canaux-des-fichiers.ts` : une seule déclaration, vérifiée des deux côtés du pont.
//
// SANS RIEN D'ELECTRON NI DE NODE, pour que l'interface puisse lire ce fichier.
import type { AppelDe } from "./appel-du-pont";

type EchecDit = { ok: false; erreur: string };

/**
 * Le `manifest.json` d'une archive reçue. LE PRINCIPAL N'EN VÉRIFIE QUE `id` ET `nom` ; le reste est ce que
 * l'archive déclare, et le registre de la page l'examine avant d'installer.
 */
export interface ManifesteRecu {
  id: string;
  nom: string;
  [declare: string]: unknown;
}

/** Un interprète et sa version ; `chemin` reste quand il a échoué, pour dire lequel. */
export type InfoDInterprete =
  | { disponible: true; chemin: string; version: string }
  | { disponible: false; chemin: string | null; version: null; erreur?: string };

/** L'interprète désigné dans la boîte native ; `null` quand elle a été fermée. */
export type InterpreteChoisi = { ok: true; chemin: string; version: string } | EchecDit | null;

export interface DemandeDeScript {
  code: string;
  /** Les fichiers d'entrée, passés au script comme arguments, dans l'ordre. */
  inputs?: { path: string }[];
  /** En millisecondes ; trente secondes sans lui. */
  timeout?: number;
  /** Les variables d'environnement du script, en plus de celles d'Attic. */
  env?: Record<string, string>;
  // Le principal ne lit pas ces trois-là : c'est par `env` que le script les reçoit.
  outputPath?: string;
  sampleRate?: number;
  channels?: number;
}

/** `erreur` porte la sortie d'erreur du script, ou la raison ; `python`, l'interprète lancé, Julia compris. */
export type ReponseDeScript =
  | { ok: true; refuse?: undefined; stdout: string; stderr: string }
  /** `refuse` : la personne a lu le script et ne l'a pas autorisé. */
  | { ok: false; refuse?: boolean; erreur: string; stdout?: string; stderr?: undefined; python?: string };

/** Chaque canal, sous la forme d'une fonction : ce que la page envoie, et la réponse attendue. */
export interface CanauxDesScripts {
  // --- Les nœuds installés ---
  /** Le dialogue d'enregistrement de l'archive : le chemin choisi. */
  "node:sauvegarder-zip": (options: { defaultPath?: string }) => string | null;
  "node:exporter-zip": (options: {
    manifest: unknown;
    executerCode: string;
    notice: { fr: string; en: string } | null;
    dependencies: string[];
    nodeId: string;
    outputPath: string;
  }) => { ok: true; path: string } | EchecDit;
  "node:selectionner-zip": () => string | null;
  /** Lit l'archive et la fait confirmer, sans rien écrire. `annule` : la personne a dit non. */
  "node:importer-zip": (zipPath: string) =>
    | {
      ok: true;
      annule?: undefined;
      manifest: ManifesteRecu;
      /** L'empreinte SHA-256 du code. */
      empreinte: string;
      executerCode: string;
      notice: { fr: string; en: string } | null;
      dependencies?: string[];
      /** Ce qui désigne l'archive confirmée à `node:deplier-zip`, et ne sert qu'une fois. */
      jeton: string;
    }
    | (EchecDit & { annule?: boolean });
  "node:deplier-zip": (jeton: string) => { ok: true; assetsDir: string | null } | EchecDit;
  /** Faux pour un jeton inconnu ou déjà servi. */
  "node:oublier-zip": (jeton: string) => { ok: boolean };
  "node:chemin-assets": (nodeId: string) => string | null;
  "node:supprimer": (nodeId: string) => boolean;
  // --- Python et Julia ---
  "python:info": () => InfoDInterprete;
  "python:choisir-executable": () => InterpreteChoisi;
  "python:executer": (options: DemandeDeScript) => ReponseDeScript;
  "julia:info": () => InfoDInterprete;
  "julia:choisir-executable": () => InterpreteChoisi;
  "julia:executer": (options: DemandeDeScript) => ReponseDeScript;
  /**
   * Un script écrit dans l'éditeur s'inscrit parmi les scripts autorisés, sous son empreinte.
   * `avant` est le texte qu'il remplace, `""` s'il n'en remplace aucun : la retouche d'un texte qui
   * n'était ni vide ni autorisé n'inscrit rien, et rend `ok: false`.
   */
  "scripts:ecrit-ici": (code: string, avant: string) => { ok: true; empreinte: string } | { ok: false };
}

/** La part de `window.api` qui touche aux nœuds installés et aux scripts, telle que le préchargement l'expose. */
export interface PontDesScripts {
  sauvegarderNodeZip: AppelDe<CanauxDesScripts["node:sauvegarder-zip"]>;
  exporterNodeZip: AppelDe<CanauxDesScripts["node:exporter-zip"]>;
  selectionnerNodeZip: AppelDe<CanauxDesScripts["node:selectionner-zip"]>;
  importerNodeZip: AppelDe<CanauxDesScripts["node:importer-zip"]>;
  deplierNodeZip: AppelDe<CanauxDesScripts["node:deplier-zip"]>;
  oublierNodeZip: AppelDe<CanauxDesScripts["node:oublier-zip"]>;
  cheminAssetsNode: AppelDe<CanauxDesScripts["node:chemin-assets"]>;
  supprimerNode: AppelDe<CanauxDesScripts["node:supprimer"]>;
  pythonInfo: AppelDe<CanauxDesScripts["python:info"]>;
  pythonChoisirExecutable: AppelDe<CanauxDesScripts["python:choisir-executable"]>;
  pythonExecuter: AppelDe<CanauxDesScripts["python:executer"]>;
  juliaInfo: AppelDe<CanauxDesScripts["julia:info"]>;
  juliaChoisirExecutable: AppelDe<CanauxDesScripts["julia:choisir-executable"]>;
  juliaExecuter: AppelDe<CanauxDesScripts["julia:executer"]>;
  scriptsEcritIci: AppelDe<CanauxDesScripts["scripts:ecrit-ici"]>;
}
