// plugins/compositeur-reglages.ts — Les quarante-trois réglages de « Composer à la SoundHelix » : leurs
// listes, dans les deux langues, et leur lecture en réglages de composition.
//
// LOT L2 DU PLAN DU 2026-11-29 (« Composer par styles »), décisions 2 à 7 de Fabien : onze réglages
// globaux, puis quatre par voix pour huit voix à rôle fixe. Chaque liste commence par « Du style »,
// sauf Variations et Longueur, qui n'en ont pas. Le sens de chaque valeur est dans
// `audio/compositeur-dimensions.ts`, et ce module n'en sait rien : il nomme, il lit.
//
// UNE VOIX ABSENTE GRISE SES TROIS AUTRES RÉGLAGES, avec sa raison écrite à côté (décision 3), qu'elle
// soit absente parce qu'on l'a dit ou parce que le style la tait. L'octave de la batterie et des
// percussions est toujours grise : leurs notes nomment des percussions, et une octave n'y a pas de sens.

import type { ParametreDef } from "../core/types";
import type { ReglagesComposition, ReglagesVoix } from "../audio/compositeur-dimensions";
import { CLES } from "../audio/cles";
import { MESURES, MODES as MODES_JOUES, ROLES, type Role, STYLES, styleDe } from "../audio/compositeur-styles";
import { GAMMES } from "../audio/gammes";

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

/** Les noms des quarante-trois réglages, littéraux, que la fiche déclare et que l'exécuteur lit. */
export type NomReglage = "Style" | "Mesure" | "Tempo" | "Tonalité" | "Mode" | "Harmonie" | "Couleur" | "Groove"
  | "Variations" | "Longueur" | "Graine" | `${"Présence" | "Instrument" | "Rythme" | "Octave"} ${De<Role>}`;

/** Les quatre noms des réglages d'une voix. */
export function nomsDeVoix<R extends Role>(r: R) {
  const de = DE_ROLE[r] as De<R>;
  return {
    presence: `Présence ${de}` as `Présence ${De<R>}`, instrument: `Instrument ${de}` as `Instrument ${De<R>}`,
    rythme: `Rythme ${de}` as `Rythme ${De<R>}`, octave: `Octave ${de}` as `Octave ${De<R>}`,
  };
}

/** Les programmes General MIDI offerts aux voix qui jouent des hauteurs. */
const INSTRUMENTS: readonly Choix[] = ([
  [0, "Piano", "Piano"], [1, "Piano clair", "Bright piano"], [4, "Piano électrique", "Electric piano"],
  [6, "Clavecin", "Harpsichord"], [8, "Célesta", "Celesta"], [9, "Glockenspiel", "Glockenspiel"],
  [10, "Boîte à musique", "Music box"], [11, "Vibraphone", "Vibraphone"], [12, "Marimba", "Marimba"],
  [13, "Xylophone", "Xylophone"], [16, "Orgue électrique", "Drawbar organ"], [19, "Orgue d'église", "Church organ"],
  [21, "Accordéon", "Accordion"], [22, "Harmonica", "Harmonica"], [23, "Bandonéon", "Bandoneon"],
  [24, "Guitare nylon", "Nylon guitar"], [25, "Guitare acoustique", "Acoustic guitar"], [26, "Guitare jazz", "Jazz guitar"],
  [27, "Guitare électrique", "Electric guitar"], [29, "Guitare saturée", "Overdriven guitar"],
  [32, "Basse acoustique", "Acoustic bass"], [33, "Basse électrique", "Electric bass"], [35, "Basse fretless", "Fretless bass"],
  [38, "Basse synthé", "Synth bass"], [39, "Basse synthé 2", "Synth bass 2"], [40, "Violon", "Violin"],
  [41, "Alto", "Viola"], [42, "Violoncelle", "Cello"], [43, "Contrebasse", "Contrabass"], [45, "Pizzicato", "Pizzicato"],
  [46, "Harpe", "Harp"], [48, "Cordes", "Strings"], [49, "Cordes lentes", "Slow strings"], [52, "Chœur", "Choir"],
  [53, "Voix humaine", "Voice"], [56, "Trompette", "Trumpet"], [57, "Trombone", "Trombone"], [58, "Tuba", "Tuba"],
  [60, "Cor", "Horn"], [61, "Cuivres", "Brass"], [65, "Saxophone alto", "Alto sax"], [66, "Saxophone ténor", "Tenor sax"],
  [68, "Hautbois", "Oboe"], [69, "Cor anglais", "English horn"], [70, "Basson", "Bassoon"], [71, "Clarinette", "Clarinet"],
  [72, "Piccolo", "Piccolo"], [73, "Flûte", "Flute"], [74, "Flûte à bec", "Recorder"], [75, "Flûte de pan", "Pan flute"],
  [80, "Synthé carré", "Square lead"], [81, "Synthé en dent de scie", "Sawtooth lead"], [89, "Nappe chaude", "Warm pad"],
  [90, "Polysynthé", "Polysynth"], [91, "Nappe chorale", "Choir pad"], [105, "Banjo", "Banjo"], [114, "Steel drum", "Steel drum"],
] as const).map(([p, fr, en]) => choix(fr, en, String(p)));

const SONS: readonly Choix[] = [1, 2, 3].map((k) => choix(`Son ${k}`, `Sound ${k}`, `son${k}`));

/** Les kits de la banque 128 du SoundFont, par leur programme. */
const KITS: readonly Choix[] = ([
  [0, "Standard", "Standard"], [8, "Pièce", "Room"], [16, "Puissance", "Power"], [24, "Électronique", "Electronic"],
  [25, "TR-808", "TR-808"], [32, "Jazz", "Jazz"], [40, "Balais", "Brush"], [48, "Orchestre", "Orchestra"],
] as const).map(([p, fr, en]) => choix(fr, en, String(p)));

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

/** Les quatre réglages d'une voix. */
function reglagesDeVoix(r: Role): (ParametreDef & { nom: NomReglage })[] {
  const n = nomsDeVoix(r);
  const en = EN_ROLE[r];
  const sans = siAbsente(r);
  const percussive = r === "batterie" || r === "percussions";
  const instruments = r === "batterie" ? KITS : r === "percussions" ? FRAPPES : [...INSTRUMENTS, ...SONS];
  const docInstrument = r === "batterie" ? "Le kit de la banque 128 du SoundFont, que la batterie joue sur le canal 10."
    : r === "percussions" ? "La hauteur General MIDI de la frappe que les percussions jouent." : "Le programme General MIDI de la voix, ou le son branché sur « Son 1 » à « Son 3 ».";
  const docInstrumentEn = r === "batterie" ? "The SoundFont bank 128 kit the drums play on channel 10."
    : r === "percussions" ? "The General MIDI pitch of the hit the percussion plays." : "The voice's General MIDI program, or the sound connected to « Sound 1 » to « Sound 3 ».";
  return [
    liste(n.presence, `${en} presence`, PRESENCES, DU_STYLE, "Absente, la voix n'est pas posée ; Discrète, elle joue de 10 à 30 % des sections, plus doucement ; Partout, de 80 à 100 %.",
      "Absent, the voice is not placed; Discreet, it plays 10 to 30 % of the sections, softer; Everywhere, 80 to 100 %."),
    { ...liste(n.instrument, `${en} instrument`, [DU_STYLE, ...instruments], DU_STYLE, docInstrument + sans.fr, docInstrumentEn + sans.en), ...absente(r) },
    { ...liste(n.rythme, `${en} rhythm`, RYTHMES, DU_STYLE, "Le motif que le style écrit pour la voix à ce niveau ; un niveau qu'il n'écrit pas prend le plus proche. Chaque style écrit les siens pour chaque voix, celles qu'il tait comprises." + sans.fr,
      "The pattern the style writes for the voice at this level; a level it does not write takes the closest one. Every style writes its own for every voice, those it leaves out included." + sans.en), ...absente(r) },
    percussive
      ? { ...liste(n.octave, `${en} octave`, OCTAVES, DU_STYLE, "Sans effet, quel que soit le « Style » : les notes de la voix nomment des percussions.",
        "No effect, whatever the « Style »: the voice's notes name percussion."),
        inerte: () => true, inerteRaison: "Les notes de la voix nomment des percussions : une octave n'y a pas de sens.",
        inerteRaisonEn: "The voice's notes name percussion: an octave has no meaning there." }
      : { ...liste(n.octave, `${en} octave`, OCTAVES, DU_STYLE, "Déplace la voix de douze demi-tons par octave." + sans.fr,
        "Moves the voice by twelve semitones per octave." + sans.en), ...absente(r) },
  ];
}

// LES LIBELLÉS VIENNENT DES TABLES CENTRALES, `audio/gammes.ts` et `audio/cles.ts` : le registre des
// nomenclatures (`plugins/nomenclatures.ts`) compte une liste recopiée comme une forme de plus.
const MODES: readonly Choix[] = [DU_STYLE, ...MODES_JOUES.map((id) => {
  const g = GAMMES.find((x) => x.id === id)!;
  return choix(g.fr, g.en, g.id);
})];
const TONIQUES: readonly Choix[] = [DU_STYLE, ...CLES.map((c) => choix(c.fr, c.en, String(c.demiTon)))];

/** Les mesures que les styles acceptent en plus de la leur, lues dans leurs fichiers : « Marche en 6/8 ». */
const acceptees = (langue: "fr" | "en") => STYLES.filter((s) => s.mesures).map((s) =>
  `${langue === "en" ? s.nomEn : s.nom} ${langue === "en" ? "in" : "en"} ${Object.keys(s.mesures!).join(langue === "en" ? " or " : " ou ")}`)
  .join(", ");

/** Les quarante-trois réglages, dans l'ordre de l'inspecteur. */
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
    liste("Harmonie", "Harmony", [DU_STYLE, choix("Simple", "Simple", "simple"), choix("Riche", "Rich", "riche"), choix("Tendue", "Tense", "tendue")], DU_STYLE,
      "La banque d'accords que le style écrit à ce niveau ; un mode qu'il n'écrit pas prend la banque commune.", "The chord bank the style writes at this level; a mode it does not write takes the common bank."),
    liste("Couleur", "Colour", [DU_STYLE, choix("Sombre", "Dark", "sombre"), choix("Claire", "Bright", "claire")], DU_STYLE,
      "Le registre des accords et la force des vélocités ; les accords restent les mêmes.", "The register of the chords and the strength of the velocities; the chords stay the same."),
    liste("Groove", "Groove", [DU_STYLE, choix("Droit", "Straight", "droit"), choix("Swing léger", "Light swing", "swing-leger"), choix("Swing", "Swing", "swing"), choix("Shuffle", "Shuffle", "shuffle")], DU_STYLE,
      "La durée relative des tics, appliquée à toutes les voix.", "The relative length of the ticks, applied to every voice."),
    liste("Variations", "Variations", [choix("Faible", "Low", "faible"), choix("Moyenne", "Medium", "moyenne"), choix("Forte", "High", "forte")], choix("Moyenne", "Medium", "moyenne"),
      "Le nombre de mélodies par section, les plans des motifs tirés, les changements de voix d'une section à l'autre ; Faible ne garde qu'un motif d'accords.",
      "The number of melodies per section, the plans of the drawn patterns, the voice changes from one section to the next; Low keeps a single chord pattern."),
    liste("Longueur", "Length", [choix("Courte", "Short", "courte"), choix("Moyenne", "Medium", "moyenne"), choix("Longue", "Long", "longue")], choix("Moyenne", "Medium", "moyenne"),
      "32, 64 ou 128 mesures.", "32, 64 or 128 bars."),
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
      instrument: (instrument === "style" || instrument.startsWith("son") ? instrument : Number(instrument)) as ReglagesVoix["instrument"],
    };
    return [r, lue];
  })) as Record<Role, ReglagesVoix>;
  return {
    style, mesure: v("Mesure"), tempo: v("Tempo"), tonalite: nombre(v("Tonalité")) as ReglagesComposition["tonalite"],
    mode: v("Mode"), harmonie: v("Harmonie"), couleur: v("Couleur"), groove: v("Groove"),
    variations: paramTexte("Variations", "moyenne") as ReglagesComposition["variations"],
    longueur: paramTexte("Longueur", "moyenne") as ReglagesComposition["longueur"], graine, voix,
  };
}

/** Le style qu'un texte nomme, par son identifiant ou par son nom dans l'une des deux langues. */
export function styleNomme(texte: string): string | undefined {
  const plie = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const t = plie(texte);
  return (styleDe(t) ?? STYLES.find((s) => plie(s.nom) === t || plie(s.nomEn) === t))?.id;
}
