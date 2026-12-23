// audio/compositeur-styles.ts — Les styles du compositeur : ce qu'un tango ou une techno écrit pour
// chaque voix, et les banques communes qui servent quand un style n'a pas la sienne.
//
// LOT L1 DU PLAN DU 2026-11-29 (« Composer par styles »). LA FAUTE D'AVANT, mesurée : sous l'ancienne
// grille de texte, « un tango » et « de la techno » rendaient le même morceau note pour note, les deux
// mots étant ignorés, et la graine 1 tirait toujours la même ligne de banques de trois lignes. Un style
// est désormais un FICHIER DE DONNÉES (décision 8 de Fabien), sous `styles-soundhelix/` : sa mesure, sa
// plage de tempo, son groove, ses banques d'accords par mode et par niveau d'harmonie, et pour chaque
// voix sa présence, son instrument, son octave et ses motifs à quatre niveaux de rythme. Les styles
// sont écrits pour Attic (décision D8 du chantier SoundHelix) : rien n'y vient des XML du programme.
//
// CE QUI EST ICI ET CE QUI N'Y EST PAS. Ce module lit et range les données ; le sens de chaque réglage
// du compositeur est dans `compositeur-dimensions.ts`, et le câblage dans `compositeur-roles.ts`. Les
// fichiers sont tenus par `compositeur-styles.test.ts` : chaque motif se lit, chaque banque se tire,
// chaque instrument est un programme General MIDI.

import ambient from "./styles-soundhelix/ambient.json";
import ballade from "./styles-soundhelix/ballade.json";
import blues from "./styles-soundhelix/blues.json";
import bossa from "./styles-soundhelix/bossa.json";
import communsBruts from "./styles-soundhelix/communs.json";
import country from "./styles-soundhelix/country.json";
import electropop from "./styles-soundhelix/electropop.json";
import funk from "./styles-soundhelix/funk.json";
import house from "./styles-soundhelix/house.json";
import jazz from "./styles-soundhelix/jazz.json";
import marche from "./styles-soundhelix/marche.json";
import musette from "./styles-soundhelix/musette.json";
import reggae from "./styles-soundhelix/reggae.json";
import rock from "./styles-soundhelix/rock.json";
import rumba from "./styles-soundhelix/rumba.json";
import salsa from "./styles-soundhelix/salsa.json";
import samba from "./styles-soundhelix/samba.json";
import tango from "./styles-soundhelix/tango.json";
import techno from "./styles-soundhelix/techno.json";
import trance from "./styles-soundhelix/trance.json";
import valse from "./styles-soundhelix/valse.json";

/** Les huit voix du compositeur, dans l'ordre de l'inspecteur (décision 2). */
export const ROLES = ["melodie", "contre", "accomp", "arpege", "nappe", "basse", "batterie", "percussions"] as const;
export type Role = (typeof ROLES)[number];

/** Les modes (décision 6) : la gamme des notes blanches centrée ailleurs, et le mineur harmonique. */
export const MODES = ["majeur", "mineur", "dorien", "mixolydien", "phrygien", "lydien", "locrien", "mineur-harmonique"] as const;
export type Mode = (typeof MODES)[number];

/** La note sur laquelle chaque mode se centre, en demi-tons depuis do : la transposition part d'elle. */
export const CENTRES: Readonly<Record<Mode, number>> = {
  majeur: 0, mineur: 9, dorien: 2, phrygien: 4, lydien: 5, mixolydien: 7, locrien: 11, "mineur-harmonique": 9,
};

export const NIVEAUX_HARMONIE = ["simple", "riche", "tendue"] as const;
export type NiveauHarmonie = (typeof NIVEAUX_HARMONIE)[number];

export const NIVEAUX_RYTHME = ["sobre", "regulier", "syncope", "dense"] as const;
export type NiveauRythme = (typeof NIVEAUX_RYTHME)[number];

export const PRESENCES = ["absente", "discrete", "presente", "partout"] as const;
export type Presence = (typeof PRESENCES)[number];

/** Les mesures, en temps par mesure et en tics par temps : 6/8 et 12/8 battent la noire pointée. */
export const MESURES = {
  "2/4": { temps: 2, tics: "4" }, "3/4": { temps: 3, tics: "4" }, "4/4": { temps: 4, tics: "4" },
  "5/4": { temps: 5, tics: "4" }, "6/8": { temps: 2, tics: "6" }, "12/8": { temps: 4, tics: "6" },
} as const;
export type Mesure = keyof typeof MESURES;

/** Les grooves, en durées relatives des tics, et la grille sur laquelle ils se comptent. */
export const GROOVES = {
  droit: { valeurs: "100", tics: "4" }, "swing-leger": { valeurs: "110,90", tics: "2" },
  swing: { valeurs: "120,80", tics: "2" }, shuffle: { valeurs: "133,67", tics: "2" },
} as const;
export type Groove = keyof typeof GROOVES;

/**
 * Le rythme d'une voix à un niveau. Un texte est le motif principal de sa sorte (le « Motif » d'une voix
 * sur l'accord, d'un arpège ou d'une mélodie, les « Lignes » d'une batterie) ; un objet porte des
 * réglages, nommés comme dans l'inspecteur, un sous-nœud devant son nom (`hasard.Probabilité de note`).
 */
export type ValeurRythme = string | Readonly<Record<string, string | number>>;

export interface VoixStyle {
  presence: Presence;
  /** Le programme General MIDI ; pour les percussions, la hauteur de la frappe. */
  instrument?: number;
  /**
   * Le préréglage du « Synthé soustractif » que la voix joue sous « Du style » (décision 7 du plan du
   * synthé, 2026-12-02) ; `instrument` reste le programme que son fichier MIDI porte. Des réglages
   * `synthe.<Réglage>` de `reglages` le corrigent quand la voix joue ce préréglage.
   */
  synthe?: PrereglageSynthe;
  /**
   * Le préréglage de la « Batterie synthétisée » que la batterie joue sous « Du style » (décision 7 du plan de
   * la batterie, 2026-12-03), les percussions suivant la batterie ; `instrument` reste son kit du SoundFont.
   */
  kitSynthe?: PrereglageBatterie;
  /** En octaves, depuis la transposition commune du rôle. */
  octave?: number;
  rythmes?: Partial<Record<NiveauRythme, ValeurRythme>>;
  /** Des fragments que la graine assemble, à la place du motif, pour qu'elle change aussi la voix ; `null` les retire. */
  fragments?: Partial<Record<NiveauRythme, string>> | null;
  /** Les contraintes de la voix dans la matrice, à la place de celles du rôle. */
  contraintes?: string;
  reglages?: Readonly<Record<string, string | number>>;
}

export interface Banque { motifs: readonly string[]; tables: readonly string[] }

export interface Style {
  id: string;
  nom: string;
  nomEn: string;
  mesure: Mesure;
  tempo: { min: number; defaut: number; max: number };
  groove: Groove;
  mode: Mode;
  harmonie: Partial<Record<Mode, Partial<Record<NiveauHarmonie, Banque>>>>;
  voix: Partial<Record<Role, VoixStyle>>;
  /** Les autres mesures que le style accepte, chacune avec ses propres motifs (réponse de Fabien du 2026-11-29). */
  mesures?: Partial<Record<Mesure, VarianteMesure>>;
  /** Ce que le style corrige dans les réglages communs de la chaîne de fin (`reverbe.Mix`). */
  fin?: Readonly<Record<string, string | number>>;
  /** Ce que le style corrige dans la salle commune de ses nœuds de rendu (`Durée de la réverbe`). */
  salle?: Readonly<Record<string, number>>;
}

/**
 * Une mesure qu'un style accepte en plus de la sienne : les rythmes et les fragments de ses voix, réécrits
 * sur sa grille. Une voix qui n'y est pas garde ceux du style, ce que seuls des réglages, sans motif en
 * tics, permettent (`compositeur-styles.test.ts`). Les banques d'accords se comptent en temps, et servent.
 */
export interface VarianteMesure {
  voix: Partial<Record<Role, Pick<VoixStyle, "rythmes" | "fragments">>>;
}

export interface RoleCommun {
  sorte: string;
  contraintes: string;
  reglages: Readonly<Record<string, string | number>>;
}

export interface Communs {
  roles: Readonly<Record<Role, RoleCommun>>;
  harmonies: Readonly<Record<Mode, Readonly<Record<NiveauHarmonie, Banque>>>>;
  /**
   * Les réglages de la chaîne de fin (décision S4 de Fabien, 2026-11-30), chacun précédé de la clé de son
   * nœud : `reverbe.Mix`, `sonie.Sonie cible`, `limite.Plafond`. Un style en corrige par les siens.
   */
  fin: Readonly<Record<string, string | number>>;
  /**
   * LA SALLE (lot 5 du plan du mélangeur MIDI, décision 2 de Fabien du 2026-12-03, « Option B ») :
   * « Taille de la salle » et « Durée de la réverbe », que le compositeur pose sur tous ses nœuds de rendu,
   * le point d'écoute MIDI et chaque synthé, pour qu'un morceau sonne dans une seule salle. Un style en
   * corrige par les siens. Les envois, la « Réverbe » de ces nœuds et celles du mélangeur MIDI, restent à
   * 0 : sans envoi la salle ne tourne pas, et le rendu ne change pas d'un bit. Tenue par
   * `compositeur-salle.test.ts`.
   */
  salle: Readonly<Record<string, number>>;
  /**
   * Les formes de l'entrée et de la sortie du morceau (décision F2, 2026-12-01), en nombres de voix par
   * section : « Entrée » et « Sortie » de la matrice d'activité. La graine en tire une de chaque ; la
   * première est celle d'avant F2, que « Variations : faible » garde.
   */
  formes: { entrees: readonly string[]; sorties: readonly string[] };
  /**
   * Les rôles qui tirent leur rythme mesure par mesure (décisions F4 et F5, 2026-12-01,
   * `compositeur-tirages.ts`), et pour chacun les niveaux écrits que tire chaque groupe du plan.
   */
  tirages: Readonly<Partial<Record<Role, Readonly<Record<string, readonly NiveauRythme[]>>>>>;
  /**
   * Les préréglages du « Synthé soustractif » (décision 6 du plan du synthé, 2026-12-02, « Option A ») :
   * chacun écrit tous les réglages du nœud, par leur nom dans l'inspecteur, un choix par son identifiant.
   * Le compositeur les pose sur chaque voix jouée au synthé ; un style en corrige par ses données.
   * Tenus par `synthe-prereglages.test.ts`, sur ce que le synthé rend.
   */
  synthes: Readonly<Record<PrereglageSynthe, Readonly<Record<string, string | number>>>>;
  /**
   * LE DOSAGE DES VOIX AU SYNTHÉ (lot 3 du plan du synthé, 2026-12-02), en dB par rôle, appliqué au « Volume »
   * du préréglage : chaque préréglage sonne à −27 LUFS sur sa phrase, et ce gain met la voix où la même
   * voix sonnait au SoundFont, en moyenne sur les cinq styles électroniques. Tenu par
   * `compositeur-synthes-niveau.test.ts`, sur FluidR3. Accordé de nouveau le 2026-12-23, comme les batteries
   * plus bas, quand le niveau du SoundFont a changé (`GAIN_GENERAL_SF2`, `midi-soundfont.ts`).
   */
  dosageSynthe: Readonly<Partial<Record<Role, number>>>;
  /**
   * Les préréglages de la « Batterie synthétisée » (décision 6 du plan de la batterie, 2026-12-03, « Option A ») :
   * chacun écrit ses vingt-sept réglages, par leur nom dans l'inspecteur. Le compositeur les pose sur la
   * batterie et les percussions qu'il joue au synthé ; leur « Volume » est dosé au niveau du kit du
   * SoundFont qu'ils remplacent. Tenus par `batterie-prereglages.test.ts`.
   */
  batteries: Readonly<Record<PrereglageBatterie, Readonly<Record<string, number>>>>;
}

/** Les préréglages de la batterie synthétisée, dans l'ordre de la décision 6. */
export const PREREGLAGES_BATTERIE = ["808", "909"] as const;
export type PrereglageBatterie = (typeof PREREGLAGES_BATTERIE)[number];

/** Les préréglages du synthé, dans l'ordre de la décision 6 : un par voix qu'il joue, et le supersaw. */
export const PREREGLAGES_SYNTHE = ["lead", "basse", "nappe", "arpege", "supersaw"] as const;
export type PrereglageSynthe = (typeof PREREGLAGES_SYNTHE)[number];

export const COMMUNS = communsBruts as unknown as Communs;

/**
 * Les styles, dans l'ordre de la liste « Style » : les huit du premier lot (décision 9), le tango en tête,
 * puis les huit du second, puis les quatre styles électroniques.
 */
export const STYLES: readonly Style[] = [tango, valse, bossa, marche, techno, ballade, rock, reggae,
  // LE SECOND LOT (L4, 2026-11-29), sur « lot 4 » de Fabien.
  jazz, blues, funk, samba, salsa, country, musette, rumba,
  // LES STYLES ÉLECTRONIQUES (axe 3, décision E1 du 2026-12-01, « Option 1 ») : les exemples officiels de
  // SoundHelix sont surtout de la pop électronique vers 130 BPM, et la techno était seule de sa famille.
  electropop, house, trance, ambient] as unknown as Style[];

export const styleDe = (id: string): Style | undefined => STYLES.find((s) => s.id === id);

/** L'ordre où un niveau absent cherche un voisin : le plus proche d'abord. */
const VOISINS_HARMONIE: Readonly<Record<NiveauHarmonie, readonly NiveauHarmonie[]>> = {
  simple: ["simple", "riche", "tendue"], riche: ["riche", "simple", "tendue"], tendue: ["tendue", "riche", "simple"],
};

/** La banque d'un style pour un mode et un niveau, le niveau trouvé, et si elle vient des banques communes. */
export function banqueDe(s: Style, mode: Mode, niveau: NiveauHarmonie): { banque: Banque; niveau: NiveauHarmonie; commune: boolean } {
  for (const n of VOISINS_HARMONIE[niveau]) {
    const b = s.harmonie[mode]?.[n];
    if (b) return { banque: b, niveau: n, commune: false };
  }
  return { banque: COMMUNS.harmonies[mode][niveau], niveau, commune: true };
}

const VOISINS_RYTHME: Readonly<Record<NiveauRythme, readonly NiveauRythme[]>> = {
  sobre: ["sobre", "regulier", "syncope", "dense"], regulier: ["regulier", "syncope", "sobre", "dense"],
  syncope: ["syncope", "regulier", "dense", "sobre"], dense: ["dense", "syncope", "regulier", "sobre"],
};

/** Le rythme d'une voix à un niveau, et le niveau trouvé ; aucun quand le style n'en écrit pas. */
export function rythmeDe(v: VoixStyle | undefined, niveau: NiveauRythme): { valeur: ValeurRythme; niveau: NiveauRythme } | null {
  for (const n of VOISINS_RYTHME[niveau]) {
    const r = v?.rythmes?.[n];
    if (r !== undefined) return { valeur: r, niveau: n };
  }
  return null;
}
