// plugins/compositeur-reglages.ts — Les quarante-sept réglages de « Composer à la SoundHelix » : leurs
// listes, dans les deux langues, et leur lecture en réglages de composition.
//
// LOT L2 DU PLAN DU 2026-11-29 (« Composer par styles »), décisions 2 à 7 de Fabien : onze réglages
// globaux, puis quatre par voix pour huit voix à rôle fixe. Chaque liste commence par « Du style »,
// sauf Variations et Longueur, qui n'en ont pas, et « Gamme de la mélodie », ajoutée au lot 2 de la
// gamme de la mélodie (décision 2 de Fabien du 2026-11-30), qui commence par « Du mode ». Le sens de
// chaque valeur est dans `audio/compositeur-dimensions.ts`, et ce module n'en sait rien : il nomme, il lit.
//
// UNE VOIX ABSENTE GRISE SES TROIS AUTRES RÉGLAGES, avec sa raison écrite à côté (décision 3), qu'elle
// soit absente parce qu'on l'a dit ou parce que le style la tait. L'octave de la batterie et des
// percussions est toujours grise : leurs notes nomment des percussions, et une octave n'y a pas de sens.

import type { ParametreDef } from "../core/types";
import type { ReglagesComposition, ReglagesVoix } from "../audio/compositeur-dimensions";
import { PERCUSSIONS_JOUABLES } from "../audio/batterie-midi";
import { CLES } from "../audio/cles";
import {
  MESURES, MODES as MODES_JOUES, PREREGLAGES_BATTERIE, PREREGLAGES_SYNTHE, type PrereglageSynthe, ROLES, type Role, STYLES, styleDe,
} from "../audio/compositeur-styles";
import { GAMMES } from "../audio/gammes";
import { PROGRAMMES_GM } from "../audio/programmes-gm";
import { KITS_SOUNDFONT } from "../audio/kits-soundfont";

type Choix = { fr: string; en: string; id: string };
const choix = (fr: string, en: string, id: string): Choix => ({ fr, en, id });
const DU_STYLE = choix("Du style", "Style's", "style");

/** Un réglage à choix, ses libellés dans les deux langues et ses identifiants ; son nom reste littéral. */
function liste<N extends string>(nom: N, nomEn: string, valeurs: readonly Choix[], defaut: Choix, doc: string, docEn: string): ParametreDef & { nom: N } {
  return {
    nom, nomEn, type: "choix", options: valeurs.map((v) => v.fr), optionsEn: valeurs.map((v) => v.en),
    optionIds: valeurs.map((v) => v.id), defaut: defaut.fr, defautEn: defaut.en, doc, docEn,
  };
}

/** Les rôles, comme les noms des réglages les disent. LITTÉRAUX : `fiche()` déduit les noms de réglage d'eux. */
export const DE_ROLE = {
  melodie: "de la mélodie", contre: "du contrechant", accomp: "des accords", arpege: "de l'arpège",
  nappe: "de la nappe", basse: "de la basse", batterie: "de la batterie", percussions: "des percussions",
} as const satisfies Record<Role, string>;
const EN_ROLE: Readonly<Record<Role, string>> = {
  melodie: "Melody", contre: "Countermelody", accomp: "Chords", arpege: "Arpeggio",
  nappe: "Pad", basse: "Bass", batterie: "Drums", percussions: "Percussion",
};
type De<R extends Role> = (typeof DE_ROLE)[R];

/** Les noms des quarante-sept réglages, littéraux, que la fiche déclare et que l'exécuteur lit. */
export type NomReglage = "Style" | "Mesure" | "Tempo" | "Tonalité" | "Mode" | "Gamme de la mélodie" | "Harmonie" | "Couleur" | "Groove"
  | "Variations" | "Longueur" | "Graine" | `${"Présence" | "Instrument" | "Rythme" | "Octave"} ${De<Role>}`
  | "Grosse caisse" | "Caisse claire" | "Charleston";

/** Les quatre noms des réglages d'une voix. */
export function nomsDeVoix<R extends Role>(r: R) {
  const de = DE_ROLE[r] as De<R>;
  return {
    presence: `Présence ${de}` as `Présence ${De<R>}`, instrument: `Instrument ${de}` as `Instrument ${De<R>}`,
    rythme: `Rythme ${de}` as `Rythme ${De<R>}`, octave: `Octave ${de}` as `Octave ${De<R>}`,
  };
}

/** Les 128 programmes General MIDI, offerts aux voix qui jouent des hauteurs (`audio/programmes-gm.ts`). */
const INSTRUMENTS: readonly Choix[] = PROGRAMMES_GM.map((p) => choix(p.fr, p.en, String(p.programme)));

const SONS: readonly Choix[] = [1, 2, 3].map((k) => choix(`Son ${k}`, `Sound ${k}`, `son${k}`));

/**
 * LES CINQ PRÉRÉGLAGES DU « SYNTHÉ SOUSTRACTIF » (décision 7 du plan du synthé, Fabien, 2026-12-02) :
 * chacun pose le synthé sur la voix, réglé par le préréglage de `communs.json`.
 */
const NOMS_SYNTHE: Readonly<Record<PrereglageSynthe, readonly [string, string]>> = {
  lead: ["lead", "lead"], basse: ["basse", "bass"], nappe: ["nappe", "pad"], arpege: ["arpège", "arpeggio"], supersaw: ["supersaw", "supersaw"],
};
const SYNTHES: readonly Choix[] = PREREGLAGES_SYNTHE.map((id) => choix(`Synthé : ${NOMS_SYNTHE[id][0]}`, `Synth: ${NOMS_SYNTHE[id][1]}`, `synthe-${id}`));

/** Les kits de la banque 128 du SoundFont, par leur programme : la liste de `audio/kits-soundfont.ts`. */
const KITS: readonly Choix[] = KITS_SOUNDFONT.map((k) => choix(k.fr, k.en, String(k.programme)));

/**
 * LES DEUX PRÉRÉGLAGES DE LA « BATTERIE SYNTHÉTISÉE » (décision 7 du plan de la batterie, Fabien, 2026-12-03) :
 * chacun pose la batterie synthétisée sur la batterie, et les percussions la suivent.
 */
const KITS_SYNTHETISES: readonly Choix[] = PREREGLAGES_BATTERIE.map((id) => choix(`Synthétisée : ${id}`, `Synthesized: ${id}`, `synthetisee-${id}`));

/** Les frappes que les percussions jouent, par leur hauteur General MIDI. */
const FRAPPES: readonly Choix[] = ([
  [37, "Cercle de caisse", "Side stick"], [39, "Claquement de mains", "Hand clap"], [54, "Tambourin", "Tambourine"],
  [56, "Cloche", "Cowbell"], [60, "Bongo aigu", "High bongo"], [61, "Bongo grave", "Low bongo"], [63, "Conga aiguë", "High conga"],
  [64, "Conga grave", "Low conga"], [69, "Cabasa", "Cabasa"], [70, "Maracas", "Maracas"], [75, "Claves", "Claves"],
  [76, "Bloc de bois", "Wood block"], [81, "Triangle", "Triangle"],
] as const).map(([p, fr, en]) => choix(fr, en, String(p)));

const PRESENCES: readonly Choix[] = [DU_STYLE, choix("Absente", "Absent", "absente"), choix("Discrète", "Discreet", "discrete"),
  choix("Présente", "Present", "presente"), choix("Partout", "Everywhere", "partout")];
const RYTHMES: readonly Choix[] = [DU_STYLE, choix("Sobre", "Sparse", "sobre"), choix("Régulier", "Steady", "regulier"),
  choix("Syncopé", "Syncopated", "syncope"), choix("Dense", "Dense", "dense")];
const OCTAVES: readonly Choix[] = [DU_STYLE, ...[-2, -1, 0, 1, 2].map((o) => choix(o > 0 ? `+${o}` : String(o), o > 0 ? `+${o}` : String(o), String(o)))];

/** La présence qu'une voix aura, lue dans les données d'un nœud : la sienne, ou celle du style. */
function presenceDans(data: Record<string, unknown>, r: Role): string {
  const p = (data.parametres ?? {}) as Record<string, unknown>;
  const dite = String(p[nomsDeVoix(r).presence] ?? "style");
  const id = PRESENCES.find((c) => c.id === dite || c.fr === dite || c.en === dite)?.id ?? "style";
  if (id !== "style") return id;
  const nomStyle = String(p["Style"] ?? STYLES[0].id);
  const s = STYLES.find((x) => x.id === nomStyle || x.nom === nomStyle || x.nomEn === nomStyle) ?? STYLES[0];
  return s.voix[r]?.presence ?? "absente";
}

const absente = (r: Role) => ({
  inerte: (data: Record<string, unknown>) => presenceDans(data, r) === "absente",
  inerteRaison: `La voix est absente : sa présence vaut « Absente », ou le style la tait. Ce réglage reprend la main quand elle est posée.`,
  inerteRaisonEn: `The voice is absent: its presence is « Absent », or the style leaves it out. This setting takes over again once it is placed.`,
});

/**
 * Ce que la documentation d'un réglage de voix dit de son inertie, les deux réglages qui la causent
 * cités entre guillemets : le croisement (`audio/croisement-compositeur.ts`) l'exige d'une inertie déclarée.
 */
const siAbsente = (r: Role) => ({
  fr: ` Sans effet quand « ${nomsDeVoix(r).presence} » vaut « Absente », ou « Du style » sous un « Style » qui tait la voix.`,
  en: ` No effect when « ${EN_ROLE[r]} presence » is « Absent », or « Style's » under a « Style » that leaves the voice out.`,
});

/** Ce que « Du style » fait du rythme d'une voix qui le tire (décisions F4 et F5 du 2026-12-01). */
const DU_STYLE_TIRE: Partial<Record<Role, { fr: string; en: string }>> = {
  melodie: {
    fr: " À « Du style », la mélodie tire son rythme mesure par mesure parmi les mesures que le style écrit à Régulier, Syncopé et Dense ; sous « Variations » à « Faible », elle joue le motif Régulier.",
    en: " At « Style's », the melody draws its rhythm bar by bar among the bars the style writes at Steady, Syncopated and Dense; under « Variations » at « Low », it plays the Steady pattern.",
  },
  arpege: {
    fr: " À « Du style », l'arpège tire son rythme parmi les mesures que le style écrit, surtout celles de Dense, et le reprend à chaque accord ; dans une autre mesure que celle du style, ou sous « Variations » à « Faible », il joue le motif Régulier.",
    en: " At « Style's », the arpeggio draws its rhythm among the bars the style writes, mostly those of Dense, and starts it again at each chord; in another time signature than the style's, or under « Variations » at « Low », it plays the Steady pattern.",
  },
};

/** Les quatre réglages d'une voix. */
function reglagesDeVoix(r: Role): (ParametreDef & { nom: NomReglage })[] {
  const n = nomsDeVoix(r);
  const en = EN_ROLE[r];
  const sans = siAbsente(r);
  const percussive = r === "batterie" || r === "percussions";
  const instruments = r === "batterie" ? [...KITS, ...KITS_SYNTHETISES] : r === "percussions" ? FRAPPES : [...INSTRUMENTS, ...SYNTHES, ...SONS];
  const docInstrument = r === "batterie" ? "Le kit de la banque 128 du SoundFont, que la batterie joue sur le canal 10, ou la « Batterie synthétisée » sur l'un de ses deux préréglages ; les percussions suivent la batterie. Le programme 64 est le kit que « Preset SoundFont » fait de sons du graphe, joué par le point d'écoute MIDI qui le reçoit."
    : r === "percussions" ? "La hauteur General MIDI de la frappe que les percussions jouent."
    : "Le programme General MIDI de la voix, le « Synthé soustractif » réglé par l'un de ses cinq préréglages, ou le son branché sur « Son 1 » à « Son 3 ».";
  const docInstrumentEn = r === "batterie" ? "The SoundFont bank 128 kit the drums play on channel 10, or the « Synthesized Drums » on one of their two presets; the percussion follows the drums. Program 64 is the kit « SoundFont Preset » makes of the graph's sounds, played by the MIDI listening point that receives it."
    : r === "percussions" ? "The General MIDI pitch of the hit the percussion plays."
    : "The voice's General MIDI program, the « Subtractive Synth » set by one of its five presets, or the sound connected to « Sound 1 » to « Sound 3 ».";
  return [
    liste(n.presence, `${en} presence`, PRESENCES, DU_STYLE, "Absente, la voix n'est pas posée ; Discrète, elle joue de 10 à 30 % des sections, plus doucement ; Partout, de 80 à 100 %.",
      "Absent, the voice is not placed; Discreet, it plays 10 to 30 % of the sections, softer; Everywhere, 80 to 100 %."),
    { ...liste(n.instrument, `${en} instrument`, [DU_STYLE, ...instruments], DU_STYLE, docInstrument + sans.fr, docInstrumentEn + sans.en), ...absente(r) },
    { ...liste(n.rythme, `${en} rhythm`, RYTHMES, DU_STYLE, "Le motif que le style écrit pour la voix à ce niveau ; un niveau qu'il n'écrit pas prend le plus proche. Chaque style écrit les siens pour chaque voix, celles qu'il tait comprises."
        + (DU_STYLE_TIRE[r]?.fr ?? "") + sans.fr,
      "The pattern the style writes for the voice at this level; a level it does not write takes the closest one. Every style writes its own for every voice, those it leaves out included."
        + (DU_STYLE_TIRE[r]?.en ?? "") + sans.en), ...absente(r) },
    percussive
      ? { ...liste(n.octave, `${en} octave`, OCTAVES, DU_STYLE, "Sans effet, quel que soit le « Style » : les notes de la voix nomment des percussions.",
        "No effect, whatever the « Style »: the voice's notes name percussion."),
        inerte: () => true, inerteRaison: "Les notes de la voix nomment des percussions : une octave n'y a pas de sens.",
        inerteRaisonEn: "The voice's notes name percussion: an octave has no meaning there." }
      : { ...liste(n.octave, `${en} octave`, OCTAVES, DU_STYLE, "Déplace la voix de douze demi-tons par octave." + sans.fr,
        "Moves the voice by twelve semitones per octave." + sans.en), ...absente(r) },
    ...(r === "batterie" ? reglagesDesPieces() : []),
  ];
}

/** Les sons de percussion qu'une pièce de la batterie peut jouer : ceux que le synthétiseur sait rendre. */
const SONS_DE_PERCUSSION: readonly Choix[] = [DU_STYLE, ...PERCUSSIONS_JOUABLES.map((p) => choix(p.fr, p.en, String(p.note)))];

/** Les styles dont la batterie, au rythme régulier, n'a pas de charley fermé : « Charleston » y est sans effet. */
const sansCharleston = (langue: "fr" | "en") => STYLES.filter((s) => !/^\s*4[24]\b/m.test(String(s.voix.batterie?.rythmes?.regulier ?? "")))
  .map((s) => (langue === "en" ? s.nomEn : s.nom)).join(", ");

/**
 * LES TROIS PIÈCES DE LA BATTERIE (demande de Fabien du 2026-11-29) : le son de chacune, une note de
 * percussion General MIDI dans le kit choisi. Le kit choisit le jeu de sons, la note le son ; ce que ces
 * réglages rejouent est dit par `PIECES_BATTERIE` de `audio/compositeur-dimensions.ts`.
 */
function reglagesDesPieces(): (ParametreDef & { nom: NomReglage })[] {
  const sans = siAbsente("batterie");
  return [
    { ...liste("Grosse caisse", "Kick", SONS_DE_PERCUSSION, DU_STYLE,
      "Le son que jouent les lignes de grosse caisse de la batterie, les notes 35 et 36 du General MIDI, dans le kit choisi." + sans.fr,
      "The sound the kick lines of the drums play, General MIDI notes 35 and 36, within the chosen kit." + sans.en), ...absente("batterie") },
    { ...liste("Caisse claire", "Snare", SONS_DE_PERCUSSION, DU_STYLE,
      "Le son que jouent les lignes de caisse claire de la batterie, de cercle de caisse et de clap, les notes 37 à 40 ; les roulements le suivent." + sans.fr,
      "The sound the snare, side stick and clap lines of the drums play, notes 37 to 40; the fills follow it." + sans.en), ...absente("batterie") },
    { ...liste("Charleston", "Hi-hat", SONS_DE_PERCUSSION, DU_STYLE,
      `Le son que jouent les lignes de charley fermé de la batterie, les notes 42 et 44 ; le charley ouvert garde le sien.${sans.fr} Sans effet aussi sous un « Style » dont la batterie régulière n'a pas de charley fermé : ${sansCharleston("fr")}.`,
      `The sound the closed hi-hat lines of the drums play, notes 42 and 44; the open hi-hat keeps its own.${sans.en} No effect either under a « Style » whose steady drums have no closed hi-hat: ${sansCharleston("en")}.`), ...absente("batterie") },
  ];
}

// LES LIBELLÉS VIENNENT DES TABLES CENTRALES, `audio/gammes.ts` et `audio/cles.ts` : le registre des
// nomenclatures (`plugins/nomenclatures.ts`) compte une liste recopiée comme une forme de plus.
const MODES: readonly Choix[] = [DU_STYLE, ...MODES_JOUES.map((id) => {
  const g = GAMMES.find((x) => x.id === id)!;
  return choix(g.fr, g.en, g.id);
})];
const TONIQUES: readonly Choix[] = [DU_STYLE, ...CLES.map((c) => choix(c.fr, c.en, String(c.demiTon)))];

/**
 * LA GAMME DE LA MÉLODIE (décisions 2 à 4 de Fabien du 2026-11-30) : la table entière de `audio/gammes.ts`,
 * précédée de « Du mode », qui garde la gamme du mode joué. Aucun style n'écrit de gamme à lui : la
 * première valeur ne s'appelle donc pas « Du style ».
 */
const DU_MODE = choix("Du mode", "Mode's", "mode");
const GAMMES_MELODIE: readonly Choix[] = [DU_MODE, ...GAMMES.map((g) => choix(g.fr, g.en, g.id))];

/** Les mesures que les styles acceptent en plus de la leur, lues dans leurs fichiers : « Marche en 6/8 ». */
const acceptees = (langue: "fr" | "en") => STYLES.filter((s) => s.mesures).map((s) =>
  `${langue === "en" ? s.nomEn : s.nom} ${langue === "en" ? "in" : "en"} ${Object.keys(s.mesures!).join(langue === "en" ? " or " : " ou ")}`)
  .join(", ");

/** Les quarante-sept réglages, dans l'ordre de l'inspecteur : trois pour les pièces de la batterie depuis le 2026-11-29, la gamme de la mélodie depuis le lot 2 de son chantier. */
export function parametresDuCompositeur(): (ParametreDef & { nom: NomReglage })[] {
  const styles = STYLES.map((s) => choix(s.nom, s.nomEn, s.id));
  return [
    liste("Style", "Style", styles, styles[0], "Le style dont les réglages « Du style » prennent leur valeur ; l'entrée « Style », branchée, le remplace.",
      "The style the « Style's » settings take their value from; the « Style » input, when connected, replaces it."),
    liste("Mesure", "Metre", [DU_STYLE, ...Object.keys(MESURES).map((m) => choix(m, m, m))], DU_STYLE,
      `Chaque style a sa mesure, et certains en acceptent d'autres, avec leurs propres motifs : ${acceptees("fr")}. Une mesure pour laquelle le style n'écrit pas de motifs est refusée, et le message le dit.`,
      `Every style has its metre, and some accept others, with their own patterns: ${acceptees("en")}. A metre the style writes no patterns for is refused, and the message says so.`),
    liste("Tempo", "Tempo", [DU_STYLE, choix("Lent", "Slow", "lent"), choix("Modéré", "Moderate", "modere"), choix("Vif", "Lively", "vif"), choix("Rapide", "Fast", "rapide")], DU_STYLE,
      "Pris dans la plage de tempo du style, du plus lent au plus rapide.", "Taken within the style's tempo range, from the slowest to the fastest."),
    liste("Tonalité", "Key", TONIQUES, DU_STYLE, "La tonique ; « Du style » garde le centre du mode, sans transposition.", "The tonic; « Style's » keeps the centre of the mode, without transposition."),
    liste("Mode", "Mode", MODES, DU_STYLE, "La gamme des notes blanches centrée sur ré, mi, fa, sol, la, si ou do ; le mineur harmonique ne change que les accords.",
      "The white-key scale centred on D, E, F, G, A, B or C; harmonic minor changes only the chords."),
    { ...liste("Gamme de la mélodie", "Melody scale", GAMMES_MELODIE, DU_MODE,
      "La gamme sur laquelle la mélodie avance d'un degré au suivant, posée sur le centre du mode, puis transposée avec le morceau par « Tonalité » ; « Du mode » garde la gamme du mode. Les pas sur les notes de l'accord et la première note de chaque mélodie restent des notes de l'accord."
        + siAbsente("melodie").fr,
      "The scale the melody moves on from one degree to the next, set on the centre of the mode, then transposed with the piece by « Key »; « Mode's » keeps the scale of the mode. The steps on the notes of the chord and the first note of each melody remain notes of the chord."
        + siAbsente("melodie").en), ...absente("melodie") },
    liste("Harmonie", "Harmony", [DU_STYLE, choix("Simple", "Simple", "simple"), choix("Riche", "Rich", "riche"), choix("Tendue", "Tense", "tendue")], DU_STYLE,
      "La banque d'accords que le style écrit à ce niveau ; un mode qu'il n'écrit pas prend la banque commune.", "The chord bank the style writes at this level; a mode it does not write takes the common bank."),
    liste("Couleur", "Colour", [DU_STYLE, choix("Sombre", "Dark", "sombre"), choix("Claire", "Bright", "claire")], DU_STYLE,
      "Le registre des accords et la force des vélocités ; les accords restent les mêmes.", "The register of the chords and the strength of the velocities; the chords stay the same."),
    liste("Groove", "Groove", [DU_STYLE, choix("Droit", "Straight", "droit"), choix("Swing léger", "Light swing", "swing-leger"), choix("Swing", "Swing", "swing"), choix("Shuffle", "Shuffle", "shuffle")], DU_STYLE,
      "La durée relative des tics, appliquée à toutes les voix.", "The relative length of the ticks, applied to every voice."),
    liste("Variations", "Variations", [choix("Faible", "Low", "faible"), choix("Moyenne", "Medium", "moyenne"), choix("Forte", "High", "forte")], choix("Moyenne", "Medium", "moyenne"),
      "Le nombre de mélodies par section, les plans des motifs tirés, les changements de voix d'une section à l'autre ; Faible ne garde qu'un motif d'accords, et la mélodie et l'arpège y jouent leur motif Régulier au lieu de tirer leur rythme.",
      "The number of melodies per section, the plans of the drawn patterns, the voice changes from one section to the next; Low keeps a single chord pattern, and the melody and the arpeggio play their Steady pattern there instead of drawing their rhythm."),
    liste("Longueur", "Length", [choix("Courte", "Short", "courte"), choix("Moyenne", "Medium", "moyenne"), choix("Longue", "Long", "longue")], choix("Moyenne", "Medium", "moyenne"),
      "64, 128 ou 192 mesures.", "64, 128 or 192 bars."),
    { nom: "Graine" as const, nomEn: "Seed", graine: true, plage: [0, 999999], pas: 1, defaut: 0,
      doc: "La graine du morceau ; celle de chaque nœud s'en tire. 0 = tirée à chaque exécution, et donnée dans le message pour être recopiée ici.",
      docEn: "The seed of the piece; each node's seed is drawn from it. 0 = drawn at every run, and given in the message so it can be copied back here." },
    ...ROLES.flatMap(reglagesDeVoix),
  ];
}

/** Ce que les réglages d'un nœud disent, la graine et le style à part : la graine se résout avant, le style peut venir de l'entrée. */
export function lireReglages(paramTexte: (nom: NomReglage, defaut: string) => string, style: string, graine: number): ReglagesComposition {
  const v = <T extends string>(nom: NomReglage) => paramTexte(nom, "style") as T;
  const nombre = (x: string) => (x === "style" ? "style" : Number(x));
  const voix = Object.fromEntries(ROLES.map((r) => {
    const n = nomsDeVoix(r);
    const instrument = v(n.instrument);
    const lue: ReglagesVoix = {
      presence: v(n.presence), rythme: v(n.rythme), octave: nombre(v(n.octave)) as ReglagesVoix["octave"],
      instrument: (instrument === "style" || instrument.startsWith("son") || instrument.startsWith("synthe") ? instrument : Number(instrument)) as ReglagesVoix["instrument"],
    };
    return [r, lue];
  })) as Record<Role, ReglagesVoix>;
  return {
    style, mesure: v("Mesure"), tempo: v("Tempo"), tonalite: nombre(v("Tonalité")) as ReglagesComposition["tonalite"],
    mode: v("Mode"), gammeMelodie: paramTexte("Gamme de la mélodie", "mode"), harmonie: v("Harmonie"), couleur: v("Couleur"), groove: v("Groove"),
    variations: paramTexte("Variations", "moyenne") as ReglagesComposition["variations"],
    longueur: paramTexte("Longueur", "moyenne") as ReglagesComposition["longueur"], graine, voix,
    pieces: { grosseCaisse: nombre(v("Grosse caisse")), caisseClaire: nombre(v("Caisse claire")), charleston: nombre(v("Charleston")) },
  };
}

/** Le style qu'un texte nomme, par son identifiant ou par son nom dans l'une des deux langues. */
export function styleNomme(texte: string): string | undefined {
  const plie = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const t = plie(texte);
  return (styleDe(t) ?? STYLES.find((s) => plie(s.nom) === t || plie(s.nomEn) === t))?.id;
}
