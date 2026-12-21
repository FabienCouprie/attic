// plugins/formes-des-canaux.ts — Ce que chaque exécuteur montre et désigne, et que ses vues lisent.
//
// POURQUOI CE MODULE, et c'est la pièce 5b du plan `work/plan-donnees-noeud-2026-11-11.md`. Les deux
// canaux déclarés d'un exécuteur, `affichage` et `designe`, ont la forme qu'il choisit : un cercle,
// une séquence, les infos d'un film… Les vues les relisaient sous vingt-trois affirmations de type,
// dans dix fichiers, chacune écrite pour son compte : trois en `any`, dix en passant par `unknown`,
// deux qui lisaient des champs en `any`. Rien ne tenait la forme écrite à la forme lue : un
// exécuteur qui renommait un champ laissait sa vue lire `undefined`, sans un mot du compilateur.
//
// CHAQUE FORME EST DÉCLARÉE ICI UNE FOIS, à côté des exécuteurs, par famille. L'exécuteur la vérifie
// en l'écrivant (`satisfies`) ; la vue la lit par `affichageDe` ou `designeDe` de
// `vues-domaine/lire-canaux.ts`, la seule affirmation qui reste. Un champ renommé d'un côté fait
// désormais tomber `tsc` de l'autre.
//
// UN MODULE ET NON UN PAR EXÉCUTEUR : plusieurs formes ont plusieurs auteurs. Le film produit en a
// cinq, le profil de goût trois.
//
// DES ALIAS DE TYPE, ET NON DES INTERFACES. Le canal d'un exécuteur est un `Record<string, unknown>`
// (`core/types.ts`), et une interface n'y entre pas : elle n'a pas de signature d'index, un alias
// si. Écrites en interfaces, ces formes compilaient tant que chaque fiche se vérifiait à travers
// l'affirmation `as FicheAudio[]` de son tableau ; quand `plugins/fiche.ts` a fait vérifier chaque
// fiche seule, le 2026-11-12, dix exécuteurs sont tombés. C'est le piège que React Flow avait déjà
// tendu à `DonneesNoeud`.
import type { Accordage } from "../audio/accordage";
import type { ApercuDUneSortie } from "../audio/apercu-de-sorties";
import type { CompteDEtiquette } from "../audio/apprentissage/description";
import type { Etape } from "../audio/apprentissage/entrainement";
import type { Jeu } from "../audio/apprentissage/jeu";
import type { Fin } from "../audio/apprentissage/modele-valeur";
import type { BilanDEpreuve } from "../audio/apprentissage/usage";
import type { AnalyseEsthetique } from "../audio/esthetique";
import type { GrilleMesures } from "../audio/grille-mesures";
import type { Pochette } from "../audio/pochette";
import type { Sequence } from "../audio/sequence";
import type { InfosFilm } from "../vues-domaine/MontageVideo";
import type { ColonneVue } from "../vues-domaine/montage-video-geometrie";
import type { PisteMontage } from "../vues-domaine/ligne-temps-calcul";
import type { PisteVue } from "../vues-domaine/PistesMultiples";

// ── Ce qu'un exécuteur MONTRE, sous `affichage` ──

/** Le cercle que « Cercle de gamme » produit. La vue en vérifie la forme par `estCercle`. */
export type AffichageCercle = { cercle?: unknown };

/** La carte écrite sur le disque par « Carte sonore » et « Coordonnées sur carte ». */
export type AffichageCarte = { htmlPath?: string; carte?: unknown };

/** La galerie écrite sur le disque par « Galerie d'exposition », et ses pistes. */
export type AffichageGalerie = { htmlPath?: string; pistes?: { nom: string; url: string }[] };

/** Le profil de goût d'un son, que « Goût », « Parfum » et « Accord mets » produisent. */
export type AffichageProfilGout = { profilGout?: { gout: string; part: number }[] };

/** L'animation SVG que « Cercle pulsant », « Rebond sonore » et « Billard sonore » dessinent. */
export type AffichageAnimation = { animationSvg?: string };

/** L'analyse esthétique d'un son, ou la comparaison de deux. */
export type AffichageEsthetique = { analyse?: AnalyseEsthetique };
export type AffichageComparaisonEsthetique = { a?: AnalyseEsthetique; b?: AnalyseEsthetique };

/** Le MP3 que « Sortie conversion » écrit. */
export type AffichageMp3 = { mp3Url?: string };

/**
 * La pochette que « Sortie audio » a préparée, et que son fichier WAV porte. L'écriture de l'aperçu
 * la relit par `pochetteDe` d'`audio/pochette.ts`, la vue d'export pour le multicanal refait.
 */
export type AffichagePochette = { pochette?: Pochette };

/** Le film de la démonstration, et sa taille en octets. */
export type AffichageDemonstration = { videoUrl?: string; taille?: number };

/** Un film produit, à enregistrer : cinq exécuteurs vidéo le rendent. */
export type AffichageFilm = { url?: string; nom?: string; octets?: number };

/** Un fichier produit, à enregistrer par le bouton de sa vue. */
export type AffichageFichier = { url?: string; nom?: string; octets?: number };

/**
 * Ce que contient chaque sortie d'un exécuteur à plusieurs sorties audio, AU RANG DE SA SORTIE, et `null`
 * pour celle que le calcul ne remplit pas. Dessiné en face des ports par `vues-domaine/ApercuDeSortie.tsx`.
 */
export type AffichageDesSorties = { apercus: (ApercuDUneSortie | null)[] };

/** « Décrire un corpus ». Les noms des étiquettes sont ceux de la langue du corpus. */
export type AffichageDuCorpus = { etiquettes: CompteDEtiquette[]; pieces: number; rare: number };

/** « Partager un corpus » : chaque valeur, et ce que chaque part en contient, dans l'ordre de `PARTS`. */
export type AffichageDuPartage = {
  nombres: number[];
  etiquettes: { cle: string; valeurs: { valeur: string; n: number[] }[] }[];
  alliances: string[];
};

/** « Apprentissage », pendant le calcul puis à la fin ; « Modèle appris » rend les mêmes courbes. */
export type AffichageDeLApprentissage = {
  /** Ce que le nœud fait, ou pourquoi il s'est arrêté. */
  etat: Etape | "boucle" | Fin;
  /** Les deux courbes : la perte sur l'apprentissage, et celle sur la validation. */
  courbe: { passe: number; apprentissage: number; validation: number; jeu?: Jeu; /** Ce que l'idée d'une pièce en dit, en bits. */ idee?: number }[];
  /** Le rang du point gardé : la plus basse validation. */
  meilleur: number;
  /** Les passes demandées, au bout de l'axe. */
  passes: number;
  /** Les secondes qui restent, pendant le calcul. */
  restantes?: number;
};

/** « Éprouver un modèle » : le bilan, les noms des étiquettes dans la langue du modèle. */
export type AffichageDuBilan = Pick<BilanDEpreuve, "demandes" | "entieres" | "lignes" | "perte" | "perteDeValidation" | "fuites">;

/**
 * « Composer avec un modèle » : le jeu de chaque note, par instrument. `t` est en secondes, le retard en
 * millisecondes ; les lois, une moyenne et un écart chacune, viennent d'un transformeur probabiliste.
 */
export type AffichageDuJeu = {
  /** Les nombres de l'idée, pour un transformeur variationnel. */
  idee?: number[];
  voix: { nom: string; notes: { t: number; force: number; retard: number; lois?: { force: [number, number]; retard: [number, number] } }[] }[];
};

// ── Ce qu'un exécuteur DÉSIGNE de ses entrées, sous `designe` ──

/** Le cercle reçu par « Retouche de cercle ». */
export type DesigneCercle = { cercle?: unknown };

/** L'accordage reçu par le clavier isomorphe. */
export type DesigneAccordage = { accordage?: Accordage };

/** La séquence reçue par le rouleau. */
export type DesigneSequence = { sequence?: Sequence };

/** Le MIDI reçu par le sélecteur multi-zones MIDI : ses notes en secondes, et ses mesures. */
export type DesigneSelecteurMidi = { sequence?: Sequence; grille?: GrilleMesures };

/** Le texte reçu par « Modifier le texte ». */
export type DesigneTexte = { texteRecu?: string };

/** Les pistes branchées sur le visualiseur multipiste. */
export type DesignePistesMultiples = { pistes?: PisteVue[] };

/** Les pistes d'un montage ou les boîtes d'une maquette : durées, tampons et notes. */
export type DesigneMontage = {
  /** Les durées réelles des pistes ou des boîtes, que seule l'exécution connaît. */
  durees?: PisteMontage[];
  /** Les tampons des pistes du Montage : l'onde s'y lit, et l'écoute vivante y joue. */
  sons?: Record<number, AudioBuffer>;
  /** Les notes des boîtes de la Maquette, en fractions de leur durée propre. */
  notes?: Record<number, { debut: number; duree: number; note: number }[]>;
};

/**
 * Les trois couches du « Mélange SoundFont » et leurs réglages de rendu.
 *
 * Les couches restent dans `designe` pour survivre au déplacement du point rouge : un changement de
 * `Position` périme le mélange rendu mais pas les trois sons déjà rendus, ce qui permet de les
 * écouter en direct pendant qu'on règle le mélange.
 */
export type DesigneMelangeSoundFont = {
  /** Une couche par son, dans l'ordre de Son 1, Son 2 et Son 3. */
  couches?: AudioBuffer[];
  /** Empreinte du MIDI, du SoundFont, des trois sons et du volume. */
  signature?: string;
  /** Ce qui a produit les couches, pour reconnaître des couches périmées après un changement de réglage. */
  reglages?: { sons: number[]; volume: number };
};

/** Le film reçu par « Extrait vidéo ». */
export type DesigneExtraitVideo = { infos?: InfosFilm };

/** Le film reçu par « Montage vidéo », et les sons posés dessous. */
export type DesigneMontageVideo = {
  infos?: InfosFilm;
  pistes?: { piste: number; dureeSec: number; crete: number; colonnes: ColonneVue[] }[];
  sons?: Record<string, AudioBuffer>;
};
