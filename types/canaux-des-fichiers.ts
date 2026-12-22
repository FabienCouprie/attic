// types/canaux-des-fichiers.ts — Lire, écrire et désigner des fichiers : ce que la page demande au
// processus principal, et ce qu'il lui répond, canal par canal.
//
// UNE SEULE DÉCLARATION, VÉRIFIÉE DES DEUX CÔTÉS DU PONT. L'IPC ne porte aucun type : `ipcMain.handle`
// reçoit des `any` et `ipcRenderer.invoke` en rend un. `electron/pont-canaux.test.ts` tient les NOMS des
// canaux, et rien ne tenait leurs FORMES : un champ renommé dans la réponse ne se voyait qu'à
// l'exécution. Le principal (`ipc-fichiers.cjs`, `ipc-ecriture-au-fil.cjs`) et le préchargement
// (`preload.cjs`) passent maintenant par les types de `types/ipc-du-principal.ts`, qui lisent ceux-ci.
//
// `null` EST UNE RÉPONSE : un dialogue fermé, un fichier absent, une écriture refusée. L'appelant le dit.
//
// SANS RIEN D'ELECTRON NI DE NODE, pour que l'interface puisse lire ce fichier. Le principal répond par un
// `Buffer` ; la page reçoit un `Uint8Array`, que l'IPC recopie.
import type { AppelDe } from "./appel-du-pont";

/** Des octets, tels que la page les envoie. */
export type Octets = Uint8Array | ArrayBuffer;

/** Des octets, tels que la page les reçoit : recopiés par l'IPC, donc jamais dans une mémoire partagée. */
export type OctetsRecus = Uint8Array<ArrayBuffer>;

/** Un filtre de dialogue : un nom, et des extensions sans leur point. */
export interface FiltreDeFichiers {
  name: string;
  extensions: string[];
}

export interface OptionsDOuverture {
  defaultPath?: string;
  /** Tous les fichiers, sans lui. */
  filters?: FiltreDeFichiers[];
}

export interface OptionsDEnregistrement extends OptionsDOuverture {
  /** Le message, déjà traduit, quand le dialogue désigne un exemple livré. */
  messageExemple?: string;
  /** Le dossier où le dialogue se rouvre alors. */
  dossierTravail?: string;
}

/** Ce que `dossier:lire` filtre. Sans options : l'audio et le MIDI du dossier même. */
export interface OptionsDeListe {
  /** Avec leur point. */
  extensions?: string[];
  recursif?: boolean;
}

export interface FichierListe {
  nom: string;
  chemin: string;
  /** Le chemin sous le dossier de départ, séparé par `/` ; seulement en descente. */
  relatif?: string;
}

/** Chaque canal, sous la forme d'une fonction : ce que la page envoie, et la réponse attendue. */
export interface CanauxDesFichiers {
  "fichier:sauvegarder": (options: OptionsDEnregistrement & { data: string }) => string | null;
  "fichier:sauvegarder-binaire": (options: OptionsDEnregistrement & { buffer: Octets }) => string | null;
  "fichier:ouvrir": (options: OptionsDOuverture) => { chemin: string; contenu: string; nom: string } | null;
  "fichier:ouvrir-binaire": (options: OptionsDOuverture) => { chemin: string; donnees: OctetsRecus; nom: string } | null;
  "fichier:choisir": (options?: OptionsDOuverture & { title?: string }) => string | null;
  "dossier:choisir": () => string | null;
  "dossier:lire": (chemin: string, options?: OptionsDeListe) => FichierListe[] | null;
  "dossier:music-projet": () => string | null;
  "dossier:travail-defaut": () => string | null;
  "exemples:dossier": () => string | null;
  "exemples:protege": (chemin: string) => boolean;
  "fichier:lire-audio": (chemin: string) => { donnees: OctetsRecus; mime: string; nom: string } | null;
  "fichier:lire-binaire": (chemin: string) => { donnees: OctetsRecus; nom: string } | null;
  "fichier:lire-texte": (chemin: string) => string | null;
  "fichier:lire-plage": (demande: { chemin: string; debut: number; fin: number }) => OctetsRecus | null;
  "fichier:taille": (chemin: string) => number | null;
  "fichier:nature": (chemin: string) => "dossier" | "fichier" | "absent" | null;
  /**
   * `mime` EST LU DANS LES OCTETS DE L'IMAGE, l'un de ces quatre, et jamais dans l'étiquette du MP3, qui est
   * un texte libre (`electron/type-d-image.cjs`). `data` est l'image en base64.
   */
  "mp3:extraire-pochette": (chemin: string) =>
    { ok: true; mime: "image/jpeg" | "image/png" | "image/gif" | "image/webp"; data: string } | { ok: false };
  /** Rend le chemin écrit. */
  "fichier:ecrire": (demande: { chemin: string; buffer: Octets | string; sansCreerDossier: boolean }) => string | null;
  "fichier:ajouter": (demande: { chemin: string; buffer: Octets }) => string | null;
  "fichier:reecrire": (demande: { chemin: string; position: number; buffer: Octets }) => string | null;
  /** Rend la cible. */
  "fichier:copier": (demande: { source: string; cible: string }) => string | null;
  "fichier:ouvrir-chemin": (chemin: string) => { ok: boolean; erreur?: string };
  "fichier:supprimer": (chemin: string) => boolean;
}

/** Ce que la page envoie au sujet des fichiers, sans attendre de réponse. */
export interface MessagesDesFichiers {
  /**
   * Le chemin d'un fichier réseau que la personne vient de charger ou de déposer. Le préchargement seul
   * l'envoie, et le tient du système : voir `electron/ipc-partages.cjs`.
   */
  "partage:fichier-choisi": (chemin: string) => void;
}

/** Ce que le principal annonce à la page au sujet des fichiers. */
export interface AnnoncesDesFichiers {
  /** Un dossier réseau qu'il n'a pas joint, n'ayant jamais été choisi ici : voir `electron/partages.cjs`. */
  "partage:refuse": { dossier: string };
}

/** Un canal vu de la page : la même demande, et la réponse promise. */
type Appel<C extends keyof CanauxDesFichiers> = AppelDe<CanauxDesFichiers[C]>;

/** La part de `window.api` qui touche aux fichiers, telle que `electron/preload.cjs` l'expose. */
export interface PontDesFichiers {
  /** Le chemin sur le disque d'un `File` choisi ou déposé ; vide s'il n'en a pas. */
  cheminFichier: (fichier: File) => string;
  /** Écoute les dossiers réseau refusés ; rend de quoi se désabonner. */
  surPartageRefuse: (rappel: (refus: AnnoncesDesFichiers["partage:refuse"]) => void) => () => void;
  sauvegarderFichier: Appel<"fichier:sauvegarder">;
  sauvegarderBinaire: Appel<"fichier:sauvegarder-binaire">;
  ouvrirFichier: Appel<"fichier:ouvrir">;
  ouvrirFichierBinaire: Appel<"fichier:ouvrir-binaire">;
  choisirFichier: Appel<"fichier:choisir">;
  choisirDossier: Appel<"dossier:choisir">;
  lireDossier: Appel<"dossier:lire">;
  obtenirRepertoireMusicProjet: Appel<"dossier:music-projet">;
  obtenirRepertoireTravail: Appel<"dossier:travail-defaut">;
  dossierExemples: Appel<"exemples:dossier">;
  exempleProtege: Appel<"exemples:protege">;
  /** `url` est l'adresse `data:` des octets, vide au-delà de ce que V8 sait écrire. */
  lireFichierAudio: (chemin: string) => Promise<{ url: string; donnees: OctetsRecus; nom: string } | null>;
  lireBinaire: Appel<"fichier:lire-binaire">;
  lireTexte: Appel<"fichier:lire-texte">;
  lirePlage: (chemin: string, debut: number, fin: number) => Promise<OctetsRecus | null>;
  tailleFichier: Appel<"fichier:taille">;
  natureDuChemin: Appel<"fichier:nature">;
  extrairePochetteMp3: Appel<"mp3:extraire-pochette">;
  ecrireFichier: (chemin: string, buffer: Octets | string, options?: { sansCreerDossier?: boolean }) => Promise<string | null>;
  ajouterAuFichier: (chemin: string, buffer: Octets) => Promise<string | null>;
  reecrireDansFichier: (chemin: string, position: number, buffer: Octets) => Promise<string | null>;
  copierFichier: (source: string, cible: string) => Promise<string | null>;
  ouvrirChemin: Appel<"fichier:ouvrir-chemin">;
  supprimerFichier: Appel<"fichier:supprimer">;
}
