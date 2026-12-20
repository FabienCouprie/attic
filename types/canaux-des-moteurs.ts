// types/canaux-des-moteurs.ts — Séparer, transcrire, générer, faire dire ou chanter : ce que la page demande
// aux moteurs du principal, et ce qu'ils lui répondent, canal par canal. Les sept moteurs ONNX calculent chacun dans
// son processus (`electron/moteurs-a-part.cjs`), et les exécutables dans le leur : le principal ne fait que demander.
//
// MÊME PRINCIPE QUE `canaux-des-fichiers.ts` : une seule déclaration, vérifiée dans le principal
// (`ipc-moteurs.cjs` et les modules des moteurs), dans le préchargement et dans l'interface.
//
// UN ÉCHEC EST UNE RÉPONSE, ET IL SE DIT DE DEUX FAÇONS : `erreur`, une phrase, pour les moteurs
// ONNX et pour ce que le principal refuse ; `journal`, ce que l'exécutable a écrit, pour ceux qu'il lance.
//
// `calcul` ET `peripherique` PORTENT LE RÉGLAGE « CALCUL » DU NŒUD, « Automatique » compris, que
// `calcul-automatique.cjs` traduit pour la machine. Les champs facultatifs qu'aucun nœud n'envoie sont
// ceux que le moteur sait lire.
//
// SANS RIEN D'ELECTRON NI DE NODE, pour que l'interface puisse lire ce fichier.
import type { AbonnementA, AppelDe } from "./appel-du-pont";
import type { Octets, OctetsRecus } from "./canaux-des-fichiers";

type EchecDit = { ok: false; erreur: string };
type EchecDuMoteur = { ok: false; journal: string };

/** Ce qu'`audio.cpp` mesure de lui-même, lu dans son journal ; `null` pour ce qu'il n'a pas écrit. */
export interface RelevesDuMoteur {
  murMs: number | null;
  /** Le facteur de temps réel : le temps de calcul rapporté à la durée du son. */
  rtf: number | null;
  residentMo: number | null;
}

/** Un refus de mémoire de la carte : ce qu'elle n'a pas pu donner, quand le moteur le chiffre. */
export interface MemoireRefusee {
  peripherique: string | null;
  octets: number | null;
}

/** Un mot et ses instants, en secondes. */
export interface MotDate {
  mot: string;
  debut: number;
  fin: number;
}

/** Un tour de parole, en secondes. */
export interface TourDeParole {
  debut: number;
  fin: number;
  locuteur: string;
  texte: string;
}

export interface CarteDeCalcul {
  /** Ce que le réglage « Calcul » enregistre : `carte:` et le nom. */
  valeur: string;
  nom: string;
  deviceId: number;
  hautePerformance: boolean;
}

/** Ce qu'OpenUtau dit de son rendu. */
export interface RapportDeChant {
  singerName?: string;
  dureeSourceSec?: number;
  sampleRate?: number;
  canaux?: number;
  /** Les notes venues après la dernière syllabe, chantées sur la voyelle du dernier mot. */
  sansParole?: number;
  notes: { lyric: string; tone: number; toneName: string; ms: number; endMs: number }[];
  phonemes: { phoneme: string; ms: number; endMs: number; note: number }[];
}

/** Les réglages communs aux deux moteurs d'image de stable-diffusion.cpp. */
interface DemandeDImage {
  prompt: string;
  graine: number;
  etapes: number;
  guidage: number;
  largeur: number;
  hauteur: number;
  calcul?: string;
}

type ReponseDImage = { ok: true; png: OctetsRecus; journal: string } | (EchecDuMoteur & { modeleAbsent?: boolean });

/** Chaque canal, sous la forme d'une fonction : ce que la page envoie, et la réponse attendue. */
export interface CanauxDesMoteurs {
  // --- Les moteurs ONNX, calculés dans le principal ---
  "demucs:separer": (options: {
    canaux: (Float32Array | number[])[];
    /** Le canal ne le lit pas : le modèle est toujours celui du paquet, sans chemin venu de la page. */
    utiliserModeleEmbarque?: boolean;
    /** Six pistes au lieu de quatre. */
    modele6s?: boolean;
    /** En échantillons. */
    chevauchement?: number;
  }) => { ok: true; stems: Record<string, [Float32Array, Float32Array] | null> } | EchecDit;
  "stable-audio-3:generer": (options: {
    prompt: string;
    seconds: number;
    steps: number;
    seed: number;
    /** `sfx` pour le bruitage ; le paquet musical sans lui. */
    paquet?: string;
    calcul?: string;
  }) => {
    ok: true;
    left: Float32Array<ArrayBuffer>;
    right: Float32Array<ArrayBuffer>;
    sampleRate: number;
    duration: number;
    /** Le dossier du paquet qui a servi. */
    paquet: string;
    /** Les derniers mots lus quand le texte dépasse ce que le modèle lit ; `null` s'il l'a lu en entier. */
    texteLuJusqua: string | null;
  } | EchecDit;
  "esthetique:noter-tranche": (options: { signal: Float32Array; utiles: number }) =>
    { ok: true; scores: number[] } | (EchecDit & { modeleAbsent?: boolean });
  /** `modelPath` : le réglage « Chemin modèle », pris dans les seuls dossiers de modèles (`chemin-de-modele.cjs`). */
  "sdxs-image:generer": (options: { prompt: string; seed: number; modelPath?: string; calcul?: string }) =>
    {
      ok: true; rgba: OctetsRecus; width: number; height: number; seed: number;
      /** Les derniers mots lus quand le texte dépasse ce que le modèle lit ; `null` s'il l'a lu en entier. */
      texteLuJusqua: string | null;
    } | EchecDit;
  "directml:cartes": () => CarteDeCalcul[];

  // --- « Composer un MIDI », midi-model et midigenai : les graphes ici, la boucle dans la page ---
  "text2midi:ouvrir": (options: { precision: string; calcul: string }) =>
    { ok: true; jetons: string[]; spiece: OctetsRecus; fournisseur: string; paquet: string; dossier: string } | EchecDit;
  "text2midi:encoder": (options: { precision: string; calcul: string; ids: number[] }) => { ok: true; numero: number } | EchecDit;
  "text2midi:pas": (options: { numero: number; jetons: readonly number[] }) => { ok: true; logits: Float32Array } | EchecDit;
  "text2midi:liberer": (options: { numero: number }) => { ok: true };
  "skytnt:ouvrir": (options?: Record<string, never>) => { ok: true; fournisseur: string; paquet: string; dossier: string } | EchecDit;
  "skytnt:demarrer": () => { ok: true; numero: number } | EchecDit;
  "skytnt:base": (options: { numero: number; x: number[][] }) => { ok: true; hidden: Float32Array } | EchecDit;
  "skytnt:token": (options: { numero: number; hidden?: Float32Array; jeton?: number }) => { ok: true; logits: Float32Array } | EchecDit;
  "skytnt:liberer": (options: { numero: number }) => { ok: true };
  "midigenai:ouvrir": (options?: Record<string, never>) =>
    { ok: true; tokenizer: string; fournisseur: string; paquet: string; dossier: string } | EchecDit;
  "midigenai:demarrer": () => { ok: true; numero: number } | EchecDit;
  "midigenai:pas": (options: { numero: number; ids: number[] }) => { ok: true; logits: Float32Array } | EchecDit;
  "midigenai:liberer": (options: { numero: number }) => { ok: true };

  // --- Ollama ---
  "ollama:generer": (options: {
    model: string;
    prompt: string;
    /** Rend le raisonnement du modèle au lieu de sa réponse. */
    thinking?: boolean;
    options?: Record<string, unknown>;
    /** En millisecondes. */
    timeout?: number;
    /** `json`, ou un schéma JSON que le décodeur d'Ollama impose. */
    format?: "json" | Record<string, unknown>;
    /** En secondes ; zéro décharge le modèle aussitôt la réponse rendue. */
    keepAlive?: number;
  }) => { reponse?: string; erreur?: string };
  "ollama:modeles": () => { modeles?: string[]; erreur?: string };

  // --- Les exécutables que le principal lance ---
  "songsee:generer": (demande: {
    cheminEntree: string;
    options: {
      /** Une visualisation, ou `all`. */
      viz?: string;
      palette?: string;
      width?: number;
      height?: number;
      format?: string;
      /** En secondes, comme `duration`. */
      start?: number;
      duration?: number;
    };
  }) => { ok: true; donnees: OctetsRecus; mime: string; format: string; width: number; height: number; viz: string } | EchecDit;
  "acestep:planifier": (options: {
    description?: string;
    paroles?: string;
    dureeSec?: number;
    /** En battements par minute ; à zéro, le planificateur choisit. */
    tempo?: number;
    langue?: string;
    /** Négative, le moteur tire la sienne. */
    graine?: number;
    /** `generate`, `inspire` ou `format`. */
    mode?: string;
    peripherique?: string;
  }) => { ok: true; plan: string; journal: string } | EchecDuMoteur;
  "acestep:rendre": (options: {
    plan: string;
    paroles?: string;
    /** Une des tâches de `acestep-plan.cjs` ; un rendu du plan seul sans elle. */
    tache?: string;
    /** `rapide`, `base` ou `sft` ; sans lui, celui que la tâche réclame. */
    modele?: string;
    pas?: number;
    shift?: number;
    guidage?: number;
    dcw?: boolean;
    dosage?: number;
    bruit?: number;
    debut?: number;
    fin?: number;
    prolongement?: { cote: string; ajout: number };
    /** En secondes, pour placer un prolongement. */
    dureeSource?: number;
    piste?: string;
    peripherique?: string;
    tuile?: number;
    recouvrement?: number;
    audioSource?: Octets;
    audioTimbre?: Octets;
  }) => { ok: true; donnees: OctetsRecus; nom: string; journal: string } | EchecDuMoteur;
  "openutau:rendre": (options: {
    /** `paroles` : un mot ou une syllabe par entrée, que le moteur répartit sur les notes. */
    partition?: { notes?: unknown; paroles?: unknown };
    /** Le moteur ne la lit pas : la partition la porte déjà, par son phonémiseur. */
    langue?: unknown;
    chargerHauteur?: boolean;
    pas?: unknown;
    pasVariance?: unknown;
    pasHauteur?: unknown;
    graine?: unknown;
  }) => { ok: true; donnees: OctetsRecus; nom: string; journal: string; rapport: RapportDeChant } | EchecDuMoteur;
  "muscriptor:transcrire": (options: {
    audio: Octets;
    /** `petit` ou `moyen`. */
    modele?: string;
    /** Des groupes d'instruments séparés par des virgules ; vide, le moteur les cherche tous. */
    instruments?: string;
    maxJetons?: number;
    calcul?: string;
  }) => { ok: true; midi: OctetsRecus; evenements: string; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "sdcpp:moss": (options: DemandeDImage & {
    negatif?: string;
    /** L'image de départ, et la part redessinée, entre 0 et 1. */
    depart?: Uint8Array;
    force?: number;
  }) => ReponseDImage;
  "sdcpp:klein": (options: DemandeDImage & { reference?: Uint8Array }) => ReponseDImage;
  "chatterbox:cloner": (options: {
    voix: Octets;
    texte: string;
    /** Vide, le moteur décide. */
    langue?: string;
    transcription?: string;
    calcul?: string;
  }) => { ok: true; donnees: OctetsRecus; releves: RelevesDuMoteur; journal: string }
    | (EchecDuMoteur & { memoire?: MemoireRefusee | null });
  "chatterbox:convertir": (options: { source: Octets; cible: Octets; graine?: number; calcul?: string }) =>
    { ok: true; donnees: OctetsRecus; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "qwen3asr:transcrire": (options: { audio: Uint8Array; calcul?: string }) =>
    { ok: true; texte: string; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "parakeet:transcrire": (options: { audio: Uint8Array; calcul?: string }) =>
    { ok: true; texte: string; mots: MotDate[]; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "apollo:restaurer": (options: {
    audio: Octets;
    /** En secondes, comme `recouvrement`. */
    tranche?: number;
    recouvrement?: number;
    calcul?: string;
  }) => { ok: true; audio: OctetsRecus; releves: RelevesDuMoteur; journal: string; tranche: number }
    | (EchecDuMoteur & { tranche?: number; memoire?: MemoireRefusee | null });
  "parole:diariser": (options: { audio: Octets; maxJetons?: number; consigne?: string; calcul?: string }) =>
    { ok: true; tours: TourDeParole[]; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "parole:aligner": (options: { audio: Octets; texte: string; langue?: string; calcul?: string }) =>
    { ok: true; mots: MotDate[]; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "ced:etiqueter": (options: { audio: Octets; nombre?: number; calcul?: string }) =>
    { ok: true; etiquettes: { etiquette: string; score: number }[]; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;
  "roformer:separer": (options: { audio: Octets; calcul?: string }) =>
    { ok: true; pistes: Record<"vocals" | "instrumental", OctetsRecus>; releves: RelevesDuMoteur; journal: string } | EchecDuMoteur;

  /** Arrête les travaux de la fenêtre qui le demande : combien tournaient, et combien ont été tués. */
  "travail:annuler": () => { ok: true; tues: number; avant: number };
}

/** Une ligne du journal d'un moteur, à mesure qu'il travaille. */
export type LigneDeMoteur = { ligne: string };

/** Ce que le principal annonce à la page pendant qu'un moteur travaille, canal par canal. */
export interface AnnoncesDesMoteurs {
  "acestep:progression": LigneDeMoteur & { phase: string };
  "muscriptor:progression": LigneDeMoteur;
  "sdcpp:progression": LigneDeMoteur;
  "sdcpp:klein:progression": LigneDeMoteur;
  "chatterbox:progression": LigneDeMoteur;
  "chatterbox:conversion-progression": LigneDeMoteur;
  "qwen3asr:progression": LigneDeMoteur;
  "parakeet:progression": LigneDeMoteur;
  "apollo:progression": LigneDeMoteur;
  "parole:diarisation-progression": LigneDeMoteur;
  "parole:alignement-progression": LigneDeMoteur;
  "ced:progression": LigneDeMoteur;
  "roformer:progression": LigneDeMoteur;
}

/** Ce qu'un canal prend, et ce qu'il répond. */
export type DemandeA<C extends keyof CanauxDesMoteurs> = NonNullable<Parameters<CanauxDesMoteurs[C]>[0]>;
export type ReponseDe<C extends keyof CanauxDesMoteurs> = ReturnType<CanauxDesMoteurs[C]>;
export type EchecDe<C extends keyof CanauxDesMoteurs> = Extract<ReponseDe<C>, { ok: false }>;

type Appel<C extends keyof CanauxDesMoteurs> = AppelDe<CanauxDesMoteurs[C]>;

/** S'abonner à l'avancement d'un moteur ; la fonction rendue en désabonne. */
export type Abonnement<A extends LigneDeMoteur = LigneDeMoteur> = AbonnementA<A>;

/** La part de `window.api` qui touche aux moteurs, telle que `electron/preload.cjs` l'expose. */
export interface PontDesMoteurs {
  separerDemucs: Appel<"demucs:separer">;
  genererStableAudio3: Appel<"stable-audio-3:generer">;
  noterTrancheEsthetique: Appel<"esthetique:noter-tranche">;
  genererImageSdxs: Appel<"sdxs-image:generer">;
  cartesDirectML: Appel<"directml:cartes">;
  text2midiOuvrir: Appel<"text2midi:ouvrir">;
  text2midiEncoder: Appel<"text2midi:encoder">;
  text2midiPas: Appel<"text2midi:pas">;
  text2midiLiberer: Appel<"text2midi:liberer">;
  skytntOuvrir: Appel<"skytnt:ouvrir">;
  skytntDemarrer: Appel<"skytnt:demarrer">;
  skytntBasePas: Appel<"skytnt:base">;
  skytntTokenPas: Appel<"skytnt:token">;
  skytntLiberer: Appel<"skytnt:liberer">;
  midigenaiOuvrir: Appel<"midigenai:ouvrir">;
  midigenaiDemarrer: Appel<"midigenai:demarrer">;
  midigenaiPas: Appel<"midigenai:pas">;
  midigenaiLiberer: Appel<"midigenai:liberer">;
  ollamaGenerer: Appel<"ollama:generer">;
  ollamaModeles: Appel<"ollama:modeles">;
  genererSongsee: Appel<"songsee:generer">;
  acestepPlanifier: Appel<"acestep:planifier">;
  acestepRendre: Appel<"acestep:rendre">;
  acestepProgression: Abonnement<AnnoncesDesMoteurs["acestep:progression"]>;
  openutauRendre: Appel<"openutau:rendre">;
  muscriptorTranscrire: Appel<"muscriptor:transcrire">;
  muscriptorProgression: Abonnement;
  sdcppMoss: Appel<"sdcpp:moss">;
  sdcppProgression: Abonnement;
  sdcppKlein: Appel<"sdcpp:klein">;
  sdcppKleinProgression: Abonnement;
  chatterboxCloner: Appel<"chatterbox:cloner">;
  chatterboxProgression: Abonnement;
  chatterboxConvertir: Appel<"chatterbox:convertir">;
  chatterboxConversionProgression: Abonnement;
  qwen3AsrTranscrire: Appel<"qwen3asr:transcrire">;
  qwen3AsrProgression: Abonnement;
  parakeetTranscrire: Appel<"parakeet:transcrire">;
  parakeetProgression: Abonnement;
  apolloRestaurer: Appel<"apollo:restaurer">;
  apolloProgression: Abonnement;
  paroleDiariser: Appel<"parole:diariser">;
  paroleDiarisationProgression: Abonnement;
  paroleAligner: Appel<"parole:aligner">;
  paroleAlignementProgression: Abonnement;
  cedEtiqueter: Appel<"ced:etiqueter">;
  cedProgression: Abonnement;
  roformerSeparer: Appel<"roformer:separer">;
  roformerProgression: Abonnement;
  travauxAnnuler: Appel<"travail:annuler">;
}
