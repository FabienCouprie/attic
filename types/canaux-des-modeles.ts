// types/canaux-des-modeles.ts — Les modèles téléchargés à la demande : ce que la page en demande au processus
// principal, et ce qu'il en annonce. `ipc-modeles.cjs` y répond ; les moteurs qui prennent eux-mêmes leur
// paquet à la première utilisation annoncent leur avancement par le même canal.
//
// MÊME PRINCIPE QUE `canaux-des-fichiers.ts` : une seule déclaration, vérifiée des deux côtés du pont.
//
// SANS RIEN D'ELECTRON NI DE NODE, pour que l'interface puisse lire ce fichier.
import type { AbonnementA, AppelDe } from "./appel-du-pont";
import type { OctetsRecus } from "./canaux-des-fichiers";

/** Un modèle du manifeste, et ce qui en est là. */
export interface ModeleInventorie {
  id: string;
  nom: string;
  nomEn?: string;
  /** Les identifiants des nœuds qui l'emploient. */
  noeuds: string[];
  octets: number;
  complet: boolean;
  /** Présent à moitié : il se reprend en entier. */
  partiel: boolean;
  octetsManquants: number;
  /** Faux pour un modèle sans adresse publiée. */
  telechargeable: boolean;
}

export interface InventaireDesModeles {
  modeles: ModeleInventorie[];
  complets: number;
  total: number;
  octetsAPrendre: number;
  /** Les identifiants de ceux qui manquent et qui ont une adresse. */
  manquants: string[];
  sansAdresse: string[];
}

/** Des modèles qui ne sont pas dans le dossier choisi, et que « Déplacer » y amène. */
export interface AncienDossier {
  dossier: string;
  vers: string;
  octets: number;
  /** En fichiers. */
  nombre: number;
  /** Vrai quand l'ancien sert encore, faute d'avoir pu changer de disque au lancement. */
  sert: boolean;
}

/** En octets. */
export interface PlaceManquante { besoin: number; libre: number }

export type ReponseDuDeplacement =
  | { ok: true; nombre: number; octets: number }
  | { ok: false; annule?: boolean; erreur?: string; place?: PlaceManquante };

/** Où en est une file de téléchargements, toutes ses parts comptées. */
export interface AvancementDeLaFile {
  octets: number;
  total: number;
  /** De 0 à 1. */
  fraction: number;
  /** Les modèles finis, sur `nombre`. */
  fait: number;
  nombre: number;
}

export type ProgressionDesModeles =
  | ({ phase: "telechargement"; modele: string; nom: string } & AvancementDeLaFile)
  /** `extraction` dit le dépliage de l'archive, après chaque fichier posé ; il manque à la première annonce. */
  | ({ phase: "extraction"; modele: string; nom: string; extraction?: { fait: number; nombre: number; fraction: number } } & AvancementDeLaFile)
  /** Des modèles amenés d'un dossier à un autre : ils se comptent en fichiers, et `nom` est celui en cours. */
  | ({ phase: "deplacement"; nom: string } & AvancementDeLaFile)
  | { phase: "annule" }
  | { phase: "erreur"; erreur: string; modele?: string; deplacement?: { place?: PlaceManquante } }
  | ({ phase: "fini" } & AvancementDeLaFile);

/**
 * Ce que rend une file de téléchargements. `faits` porte les identifiants des modèles posés, et sur un échec
 * leurs entrées du manifeste : la page ne lit ni l'un ni l'autre.
 */
export type ReponseDeLaFile =
  | { ok: true; faits: string[] }
  | { ok: false; annule?: boolean; erreur?: string; modele?: string; faits?: { id: string }[] };

/** Chaque canal, sous la forme d'une fonction : ce que la page envoie, et la réponse attendue. */
export interface CanauxDesModeles {
  "modeles:etat": () => InventaireDesModeles & { dossier: string; ancien: AncienDossier | null };
  /** Amène dans le dossier choisi ce que l'ancien garde. Lui seul sait lequel : la page ne nomme aucun dossier. */
  "modeles:deplacer": () => ReponseDuDeplacement;
  /** Sans identifiants, tout ce qui manque. `rien` quand aucun des modèles voulus n'a d'adresse. */
  "modeles:telecharger": (ids?: string[]) => ReponseDeLaFile & { rien?: boolean; etat?: InventaireDesModeles };
  "modeles:annuler": () => { ok: true };
  /** Le contenu d'un point de contrôle publié, ou la raison du refus. Un statut d'erreur HTTP est une réponse. */
  "telecharger:url": (adresse: string) =>
    | { erreur?: undefined; donnees: OctetsRecus; statut?: number }
    | { erreur: string; donnees?: undefined; statut?: undefined };
}

/** Ce que le principal annonce à la page. */
export interface AnnoncesDesModeles {
  "modeles:progression": ProgressionDesModeles;
}

/** La part de `window.api` qui touche aux modèles, telle que `electron/preload.cjs` l'expose. */
export interface PontDesModeles {
  modelesEtat: AppelDe<CanauxDesModeles["modeles:etat"]>;
  modelesTelecharger: AppelDe<CanauxDesModeles["modeles:telecharger"]>;
  modelesDeplacer: AppelDe<CanauxDesModeles["modeles:deplacer"]>;
  modelesAnnuler: AppelDe<CanauxDesModeles["modeles:annuler"]>;
  modelesProgression: AbonnementA<ProgressionDesModeles>;
  telechargerUrl: AppelDe<CanauxDesModeles["telecharger:url"]>;
}
