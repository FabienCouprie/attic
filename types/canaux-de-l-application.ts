// types/canaux-de-l-application.ts — L'application elle-même : ses fenêtres et leur fermeture, sa
// configuration, son journal, sa mémoire, ses mises à jour, et deux services, le lot en un fichier et
// l'impression en PDF. Ce que la page en demande au processus principal, et ce qu'il lui annonce.
//
// MÊME PRINCIPE QUE `canaux-des-fichiers.ts` : une seule déclaration, vérifiée des deux côtés du pont.
//
// QUATRE SORTES D'ÉCHANGE. Les canaux, que la page appelle et qui répondent ; les messages, qu'elle envoie
// sans attendre de réponse ; une demande synchrone, lue avant le premier rendu ; et les annonces du principal.
//
// SANS RIEN D'ELECTRON NI DE NODE, pour que l'interface puisse lire ce fichier.
import type { AbonnementA, AppelDe } from "./appel-du-pont";
import type { OctetsRecus } from "./canaux-des-fichiers";
import type { ThemeDAttic } from "./ponts-des-pages";

/** Ce que devient un lot clos : renommé sur sa cible, renommage refusé, arrêté en route, ou rien d'écrit. */
export type FinDeLot = "acheve" | "tenu" | "arrete" | "vide";

/** Un problème de `config.json` : son code, et ce qui le situe. */
export interface ProblemeDeLaConfiguration {
  code: string;
  cle?: string;
  section?: string;
  ligne?: number;
  detail?: string;
}

/** La configuration lue au démarrage, figée. */
export interface ConfigurationLue {
  chemin: string;
  /** `null` sur un système qu'Attic ne sert pas. */
  systeme: "windows" | "linux" | null;
  /** Ce qu'est devenu `config.json` ; sans lui, les défauts et l'environnement. */
  fichier: "absent" | "lu" | "illisible" | "refuse";
  valeurs: Readonly<Record<string, unknown>>;
  /** D'où vient chaque valeur. */
  sources: Readonly<Record<string, "defaut" | "fichier" | "environnement">>;
  problemes: readonly ProblemeDeLaConfiguration[];
}

/** Vide : rien n'a encore été demandé. `indisponible` : en développement, rien ne se met à jour. */
export type StatutDeMiseAJour =
  | "" | "verification" | "a-jour" | "disponible" | "telechargement" | "pret" | "erreur" | "indisponible";

/** L'état des mises à jour. Les trois derniers champs manquent quand la vérification n'a pas pu avoir lieu. */
export interface EtatDeMiseAJour {
  disponible: boolean;
  statut: StatutDeMiseAJour;
  version?: string;
  /** Les notes de version, ou le message de l'erreur. */
  notes?: string;
  /** En pour cent. */
  progression?: number;
}

/** Ce que la page confie au principal avant une mise à jour, et retrouve après : des textes déjà sérialisés. */
export interface SauvegardeDeMiseAJour {
  metas: string | null;
  encours: string | null;
  lang: string | null;
  nodesInstalles: string | null;
}

/** Tout le stockage de la page à une date : chaque clé et son texte. Voir `electron/copie-du-stockage.cjs`. */
export interface CopieDuStockage {
  date: string;
  entrees: Record<string, string>;
}

/** Chaque canal, sous la forme d'une fonction : ce que la page envoie, et la réponse attendue. */
export interface CanauxDeLApplication {
  // --- Un lot en un fichier, sous un nom de travail jusqu'à sa fin ---
  /** Rend le fichier de travail, que le principal choisit. */
  "lot:ouvrir": (demande: { cible: string; total: number }) => { id: string; travail: string } | null;
  /** Les passes faites. Faux pour un lot inconnu, ou qu'une autre fenêtre mène. */
  "lot:avancer": (demande: { id: string; passes: number }) => boolean;
  "lot:clore": (demande: { id: string; achever: boolean }) => { etat: FinDeLot } | null;
  // --- Le PDF ---
  /** `refus` nomme le champ de la demande qui ne va pas ; `echec` est ce que Chromium a levé. */
  "pdf:depuis-svg": (demande: { pages: string[]; titre: string; nom: string; format: string; orientation: string }) =>
    { pdf: OctetsRecus } | { refus: string } | { echec: string };
  // --- L'application et ses fenêtres ---
  "app:quitter": () => void;
  /** `reprise` rouvre une fenêtre de la séance précédente sur sa reprise. */
  "nouvelle-fenetre": (options?: { reprise: string }) => void;
  /** Vrai si une autre fenêtre tenait ce fichier : elle est au premier plan. */
  "fenetre:ramener-fichier": (chemin: string) => boolean;
  "doc:ouvrir": () => { ok: true; url: string } | { ok: false; erreur: string };
  "configuration:lire": () => ConfigurationLue;
  "capture:systeme-audio": () => { id: string; name: string }[];
  /** L'identifiant de capture de la fenêtre qui demande. */
  "capture:ma-fenetre": () => string | null;
  /** Un relevé par processus ; `workingSetSize` est en Kio. */
  "memoire:mesurer": () => { type: string; memory: { workingSetSize: number } }[];
  "principal:pouls": () => true;
  // --- Le journal ---
  "journal:ouvrir": () => true;
  /** La langue et le thème de la page, pour les dialogues du principal ; rend les erreurs non vues. */
  "journal:suivre": (langue: "fr" | "en", theme: ThemeDAttic) => { nonVues: number };
  // --- Les mises à jour ---
  "maj:verifier": () => EtatDeMiseAJour;
  "maj:info": () => EtatDeMiseAJour;
  "maj:installer-relancer": () => void;
  "maj:telecharger": () => void;
  "maj:sauvegarder-backup": (donnees: SauvegardeDeMiseAJour) => boolean;
  // --- La copie du stockage de la page ---
  /** Une `CopieDuStockage` déjà sérialisée. Vrai une fois la copie en place. */
  "stockage:copier": (texte: string) => boolean;
  /** `null` sans copie, ou quand elle ne se lit pas. */
  "stockage:reprendre": () => CopieDuStockage | null;
}

/** Ce que la page envoie sans attendre de réponse. */
export interface MessagesDeLApplication {
  /** La page a fini d'écrire : la fenêtre peut se fermer. */
  "fermeture:prete": () => void;
  /** Une question est posée : le délai du principal s'arrête. */
  "fermeture:retenir": () => void;
  /** On reste : la fermeture est abandonnée. */
  "fermeture:annulee": () => void;
  /** Le fichier que cette fenêtre tient, ou `null`. */
  "fenetre:fichier-courant": (chemin: string | null) => void;
}

/** Les demandes qui tiennent la page jusqu'à leur réponse. */
export interface DemandesSynchrones {
  "maj:restaurer-backup-sync": () => SauvegardeDeMiseAJour | null;
}

/** Ce que le principal annonce à la page. `void` : l'annonce ne porte rien. */
export interface AnnoncesDeLApplication {
  /** « fenetre » : elle part seule ; « seance » : Attic quitte, ou c'était la dernière. */
  "fermeture:sauvegarder": { motif: "fenetre" | "seance" };
  /** Les erreurs arrivées depuis la dernière ouverture du journal. */
  "journal:non-vues": number;
  "maj:info": EtatDeMiseAJour;
  /** Une mise à jour est prête : la page confie ses données. */
  "maj:backup-demande": void;
}

/** La part de `window.api` qui touche à l'application, telle que `electron/preload.cjs` l'expose. */
export interface PontDeLApplication {
  ouvrirLot: (cible: string, total: number) => Promise<{ id: string; travail: string } | null>;
  avancerLot: (id: string, passes: number) => Promise<boolean>;
  cloreLot: (id: string, achever: boolean) => Promise<{ etat: FinDeLot } | null>;
  svgVersPdf: AppelDe<CanauxDeLApplication["pdf:depuis-svg"]>;
  quitter: AppelDe<CanauxDeLApplication["app:quitter"]>;
  nouvelleFenetre: AppelDe<CanauxDeLApplication["nouvelle-fenetre"]>;
  noterFichierCourant: (chemin: string | null) => void;
  ramenerFenetreDuFichier: AppelDe<CanauxDeLApplication["fenetre:ramener-fichier"]>;
  ouvrirDoc: AppelDe<CanauxDeLApplication["doc:ouvrir"]>;
  configuration: AppelDe<CanauxDeLApplication["configuration:lire"]>;
  captureSources: AppelDe<CanauxDeLApplication["capture:systeme-audio"]>;
  captureMaFenetre: AppelDe<CanauxDeLApplication["capture:ma-fenetre"]>;
  mesurerMemoire: AppelDe<CanauxDeLApplication["memoire:mesurer"]>;
  pouls: AppelDe<CanauxDeLApplication["principal:pouls"]>;
  fermetureDemandeSauvegarde: AbonnementA<AnnoncesDeLApplication["fermeture:sauvegarder"]>;
  fermeturePrete: () => void;
  fermetureRetenue: () => void;
  fermetureAnnulee: () => void;
  journalOuvrir: AppelDe<CanauxDeLApplication["journal:ouvrir"]>;
  journalSuivre: AppelDe<CanauxDeLApplication["journal:suivre"]>;
  surJournalNonVues: AbonnementA<AnnoncesDeLApplication["journal:non-vues"]>;
  majVerifier: AppelDe<CanauxDeLApplication["maj:verifier"]>;
  majInfo: AppelDe<CanauxDeLApplication["maj:info"]>;
  majInstallerRelancer: AppelDe<CanauxDeLApplication["maj:installer-relancer"]>;
  majTelecharger: AppelDe<CanauxDeLApplication["maj:telecharger"]>;
  /** Ces deux écoutes ne rendent pas de quoi se désabonner, à la différence des autres. */
  majEvenement: (rappel: (etat: EtatDeMiseAJour) => void) => unknown;
  majBackupDemande: (rappel: () => void) => unknown;
  majSauvegarderBackup: AppelDe<CanauxDeLApplication["maj:sauvegarder-backup"]>;
  majRestaurerBackupSync: () => SauvegardeDeMiseAJour | null;
  stockageCopier: AppelDe<CanauxDeLApplication["stockage:copier"]>;
  stockageReprendre: AppelDe<CanauxDeLApplication["stockage:reprendre"]>;
}
